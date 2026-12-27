// "Playing now" and playtime for local games. Asking Windows which programs are running costs real processor time, and
// it happens while you play: so it's only asked when there is a game to look for, and never at a game's expense.
Object.assign(process.env, { AM_PLAY_MS: process.env.AM_PLAY_MS || '60', AM_LEFT_MS: '300', AM_WATCH_MS: '50', AM_LOCAL_MS: '80', AM_FAST_MS: '999999', AM_ONLINE_MS: '999999', AM_EMU_MS: '999999', AM_EMU_FAST_MS: '999999', AM_SYNC_DELAY: '999999999' });
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-play-')), H = {}, sent = [], noop = () => {};
for (const k of ['LOCALAPPDATA', 'PROGRAMDATA', 'PUBLIC']) delete process.env[k];
Object.assign(process.env, { USERPROFILE: tmp, APPDATA: path.join(tmp, 'appdata'), LODESTAR_DATA_DIR: path.join(tmp, 'data'), LODESTAR_STEAM_DIR: path.join(tmp, 'no-steam'), LODESTAR_FAKE_STEAM: 'stopped', LODESTAR_LEGACY_ADDER_CONFIG: path.join(tmp, 'none.json') });

const image = { resize: () => image, isEmpty: () => true };
class Win extends EE {
  constructor() { super(); this.webContents = Object.assign(new EE(), { send: (...a) => sent.push(a), isLoading: () => false, getURL: () => '', setWindowOpenHandler: noop, capturePage: async () => image }); }
  isVisible() { return false; } isFocused() { return false; } isDestroyed() { return false; } isMinimized() { return false; }
}
for (const m of ['show', 'hide', 'focus', 'loadFile', 'removeMenu', 'setBounds', 'setAlwaysOnTop', 'setIgnoreMouseEvents', 'showInactive']) Win.prototype[m] = noop;
const electron = {
  app: Object.assign(new EE(), { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName: noop, setPath: noop, getPath: () => path.join(tmp, 'data'), getAppPath: () => tmp, whenReady: () => Promise.resolve(), setAppUserModelId: noop, setLoginItemSettings: noop, getVersion: () => '0', isPackaged: false, quit: noop }),
  ipcMain: { handle: (n, f) => { H[n] = (...a) => f({}, ...a); }, on: noop }, BrowserWindow: Win, dialog: {}, clipboard: {}, session: {}, shell: {},
  safeStorage: { isEncryptionAvailable: () => false }, Menu: { buildFromTemplate: (t) => t, setApplicationMenu: noop },
  Tray: class extends EE { setToolTip() {} setContextMenu() {} }, Notification: class extends EE { show() {} static isSupported() { return false; } },
  nativeImage: { createFromPath: () => image, createFromDataURL: () => image }, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
};
// The pretend list of running programs. Like the real tasklist, it only shows special letters when asked in UTF-8, leaves
// out the programs it's told to, and refuses a question with too many of them or with an apostrophe.
let running = [], asked = [], quiet = [], limit = 400;
const told = [];   // how many programs each answer described
const where = {}, looked = [];   // where the running programs are (a list: one after the other), and who was asked about
const pids = new Map(), pidOf = (n) => { if (!pids.has(n)) pids.set(n, 1000 + pids.size); return pids.get(n); };
const windows = {}, lookedWin = [], alive = (id) => [...pids].some(([n, x]) => x === id && running.includes(n));
const kill = process.kill; process.kill = (id, sig) => { if (sig !== 0 || ![...pids.values()].includes(id)) return kill.call(process, id, sig); if (!alive(id)) throw Object.assign(new Error('gone'), { code: 'ESRCH' }); return true; };
const places = (line) => {
  if (/MainWindowHandle/.test(line)) { const l = [...line.matchAll(/\b1\d{3}\b/g)].map((m) => Number(m[0])); lookedWin.push(l); return [...pids].filter(([n, id]) => l.includes(id) && windows[n]).map(([, id]) => id + '|w').concat('end').join('\r\n'); } const l = [...line.matchAll(/\b\d{4}\b/g)].map((m) => Number(m[0])); looked.push(l); return [...pids].filter(([n, id]) => l.includes(id) && where[n] !== 'gone').map(([n, id]) => id + '|' + (where[n] || '')).concat('end').join('\r\n'); };
const tasklist = (line) => {
  const out = [...line.matchAll(/\/fi "?imagename ne (.*?)"?(?= \/fi |"?$)/g)].map((m) => m[1].toLowerCase());
  if (out.length > limit || out.some((n) => n.includes("'"))) return null;
  const rows = running.filter((n) => !out.includes(n.toLowerCase()));
  told.push(rows.length);
  return rows.length ? rows.map((n) => `"${/chcp 65001/.test(line) ? n : n.replace(/[^\x00-\x7f]/g, '?')}","${pidOf(n)}","Console"`).join('\r\n') : 'INFO: No tasks are running which match the specified criteria.';
};
const cp = { ...require('child_process'), execFile: (c, a, o, cb) => { const line = [c, ...a].join(' '); if (/tasklist/.test(line)) { asked.push(line); const l = tasklist(line); cb(l === null ? Object.assign(new Error('Command failed'), { code: 1 }) : null, l || ''); } else cb(null, /Get-Process/.test(line) ? places(line) : ''); return { pid: 4242 }; } };
const osx = { ...os, setPriority: (pid, p) => { quiet.push([pid, p]); } };
const load = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? electron : r === 'child_process' ? cp : r === 'os' ? osx : load.call(this, r, ...a); };
global.fetch = async () => { throw new Error('offline'); };
require(path.join(__dirname, '..', '..', 'main.js'));

const call = async (n, ...a) => { const r = await H[n](...a); if (r && r.ok === false) throw new Error(r.error); return r && 'data' in r ? r.data : r; };
const game = (lib, name, exe, appId) => {
  const d = path.join(lib, name);
  fs.mkdirSync(path.join(d, 'steam_settings'), { recursive: true });
  fs.writeFileSync(path.join(d, exe), 'x'); fs.writeFileSync(path.join(d, 'steam_appid.txt'), appId);
  fs.writeFileSync(path.join(d, 'steam_settings', 'achievements.json'), JSON.stringify([{ name: 'A', displayName: 'Alpha' }]));
};
const playing = async () => (await call('library')).playing.map((r) => path.basename(r));
const until = async (f) => { for (let i = 0; i < 60; i++) { if (await f()) return true; await sleep(50); } return false; };

(async () => {
  if (!process.env.ONLY_QUIT) await sleep(400);
  ok(asked.length === 0, 'no games folder yet: never asks which programs are running');

  const lib = path.join(tmp, 'lib'), more = path.join(tmp, 'more');
  game(lib, 'Rogue', 'RogueGame.exe', '500');
  running = ['System', 'RogueGame.exe'];
  await call('set-dirs', [lib]);
  if (process.env.ONLY_QUIT) {   // t_quit.js: the list of programs is asked for only once here, a few seconds after the start
    where['RogueGame.exe'] = path.join(lib, 'Rogue', 'RogueGame.exe');
    for (let i = 0; i < 100 && !(await playing()).length; i++) await sleep(50);
    ok((await playing()).includes('Rogue'), 'a running game shows as playing now'); const n = asked.length; await sleep(400); ok(asked.length === n, 'while it runs, the list of programs is left alone');
    sent.length = 0; running = ['System']; const t = Date.now(); await until(async () => !(await playing()).length);
    ok(Date.now() - t < 1000 && asked.length === n + 1 && sent.some((s) => s[1].source === 'playing'), `a closed game is noticed without waiting for the next look (${Date.now() - t} ms)`); process.exit();
  }
  ok(await until(async () => (await playing()).includes('Rogue')), 'a running game shows as playing now');
  if (process.platform === 'win32') {
    ok(asked.every((l) => l.startsWith('tasklist /fo csv /nh')), 'plain names are asked the quickest way');
    ok(quiet.length === asked.length + looked.length && quiet.every(([pid, p]) => pid === 4242 && p === os.constants.priority.PRIORITY_BELOW_NORMAL), 'and always at a lower priority than your game');
    game(more, 'Pokémon Café', 'Pokémon Café™.exe', '600');
    running = ['System', 'Pokémon Café™.exe'];
    await call('set-dirs', [lib, more]);
    ok(await until(async () => (await playing()).join() === 'Pokémon Café'), 'a program with special letters in its name is recognized too ' + JSON.stringify(await playing()));
    // Describing every program takes Windows half a second, so it only has to do that once.
    const many = Array.from({ length: 150 }, (_, i) => `Service ${i}.exe`), odd = ["It's here.exe", '100%.exe'];
    running = [...many, ...odd, 'svchost.exe', 'svchost.exe', 'RogueGame.exe'];
    ok(await until(async () => (await playing()).includes('Rogue')), 'a game is found among many other programs');
    told.length = 0; await sleep(400);
    ok(told.length > 2 && told.slice(1).every((n) => n === 3), `from then on only the game and what can't be left out are described (${told.join(' ')} of ${running.length})`);
    running.push('Freshly Started.exe', 'Freshly Started.exe');
    told.length = 0; await sleep(400);
    ok(told.filter((n) => n === 5).length === 1 && told.pop() === 3, `something new is described once (${told.join(' ')})`);
    limit = 40; await sleep(700);
    const refused = asked.length; told.length = 0; await sleep(400);
    ok((await playing()).join() === 'Rogue' && told.length > 2 && told.every((n) => n < running.length && n >= running.length - 40) && asked.length - refused <= told.length + 1, `a Windows that allows fewer names gets fewer (${told.join(' ')})`);
    running = running.filter((n) => n !== 'RogueGame.exe');
    ok(await until(async () => !(await playing()).length), 'and a closed game is noticed');
    limit = 0; running.push('RogueGame.exe');
    ok(await until(async () => (await playing()).includes('Rogue')), "or everything, when it doesn't allow any");
    limit = 400;
    // Another program can be called like one of the game's: Git's sh.exe isn't SUPERHOT's.
    const rogue = path.join(lib, 'Rogue', 'RogueGame.exe');
    const fresh = async (at) => { running = ['System']; await until(async () => !(await playing()).length); await sleep(150); pids.delete('RogueGame.exe'); pids.set('spare' + Math.random(), 1000 + pids.size); pids.set('RogueGame.exe', 2000 + pids.size); where['RogueGame.exe'] = at; looked.length = 0; running = ['System', 'RogueGame.exe']; };
    const saved = () => { try { return JSON.stringify(JSON.parse(fs.readFileSync(path.join(tmp, 'data', 'settings.json'), 'utf8')).playtime); } catch { return ''; } };
    await fresh('C:\\Program Files\\Git\\usr\\bin\\RogueGame.exe'); const was = saved(); await sleep(500);
    ok(!(await playing()).length && saved() === was, 'a program of the same name from somewhere else is not the game');
    ok(looked.length === 1, `and it's looked up once, not every time (${looked.length})`);
    await fresh('gone'); await sleep(400);
    ok(!(await playing()).length, "one that's closed again before it could be looked up doesn't count");
    await fresh(rogue.toUpperCase());
    ok(await until(async () => (await playing()).includes('Rogue')), "the game's own one does");
    await fresh('X:\\Elsewhere\\Rogue\\bin\\RogueGame.exe');
    ok(await until(async () => (await playing()).includes('Rogue')), 'also when its folder is reached another way');
    await fresh('');
    ok(await until(async () => (await playing()).includes('Rogue')), "and one Windows won't tell the place of, like a game run as administrator");
    running = ['System', 'Pokémon Café™.exe'];
    await until(async () => (await playing()).join() === 'Pokémon Café');
  } else {
    game(more, 'Other', 'OtherGame.exe', '600'); running = ['OtherGame.exe'];
    await call('set-dirs', [lib, more]); await until(async () => (await playing()).join() === 'Other');
  }
  if (process.platform === 'win32') {
    // what a game leaves running
    fs.writeFileSync(path.join(lib, 'Rogue', 'RogueService.exe'), 'x'); await call('set-dirs', []); await sleep(200); await call('set-dirs', [lib, more]);
    const at = path.join(lib, 'Rogue') + '\\'; where['RogueGame.exe'] = at + 'RogueGame.exe'; where['RogueService.exe'] = at + 'RogueService.exe'; windows['RogueGame.exe'] = true;
    pids.delete('RogueGame.exe'); running = ['System', 'RogueGame.exe', 'RogueService.exe']; ok(await until(async () => (await playing()).includes('Rogue')), 'a game with a second program'); await sleep(500);
    ok(!lookedWin.length, 'nobody asks about windows while it runs');
    running = ['System', 'RogueService.exe']; ok(await until(async () => !(await playing()).length), 'a program without a window that stays behind is not the game'); await sleep(300);
    ok(!(await playing()).length && lookedWin.length === 1, `and that is looked up once (${lookedWin.length})`);
    pids.delete('RogueGame.exe'); pids.set('RogueGame.exe', 1900); running = ['System', 'RogueService.exe', 'RogueGame.exe']; ok(await until(async () => (await playing()).includes('Rogue')), 'started again, it counts again'); await sleep(400);
    windows['RogueService.exe'] = true; pids.delete('RogueService.exe'); pids.set('RogueService.exe', 1901); await sleep(400); running = ['System', 'RogueService.exe']; await sleep(500);
    ok((await playing()).includes('Rogue'), 'a launcher that hands over to the game, which has a window, still counts');
    running = ['System', 'Pokémon Café™.exe']; await until(async () => (await playing()).join() === 'Pokémon Café');
  }
  sent.length = 0;
  await call('set-dirs', [lib]);
  ok(await until(async () => !(await playing()).length), 'taking a folder out of Lodestar also ends "playing now" for its games');
  ok(sent.some((s) => s[0] === 'changed' && s[1].source === 'playing'), 'and the window hears about it');
  await call('set-dirs', []); await sleep(300);
  const n = asked.length; await sleep(400);
  ok(asked.length === n, 'with the last folder gone it stops asking');
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
