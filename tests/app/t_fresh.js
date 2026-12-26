// How soon new things are found, and what that costs: games you've just installed, and progress that emulators save in
// unusual places. The search for the latter goes through thousands of folders, so it must not run without a reason, and
// nobody should have to wait for it. Runs main.js with a pretend Electron.
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await f(); if (v) return v; await sleep(15); } return null; };
const MAIN = path.join(__dirname, '..', '..', 'main.js'), noop = () => {};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-fresh-'));
const at = (...p) => path.join(tmp, ...p), games = at('Games'), data = at('data'), drive = at('drive'), flag = at('silent');
for (const d of [games, data, at('home', 'Documents'), path.join(drive, 'Games')]) fs.mkdirSync(d, { recursive: true });
Object.assign(process.env, {
  LODESTAR_DATA_DIR: data, USERPROFILE: at('home'), APPDATA: at('appdata'), LOCALAPPDATA: at('local'), PUBLIC: at('public'), PROGRAMDATA: at('pd'),
  LODESTAR_STEAM_DIR: at('no-steam'), LODESTAR_FAKE_STEAM: 'stopped', LODESTAR_LEGACY_ADDER_CONFIG: at('none.json'),
  LODESTAR_FAKE_DRIVE: `${drive}|${flag}`, AM_DRIVE_LATE_MS: '300',
  AM_LOCAL_MS: '60', AM_PLAY_MS: '60', AM_FAST_MS: '999999', AM_EMU_MS: '999999', AM_EMU_FAST_MS: '999999', AM_ONLINE_MS: '999999', AM_SYNC_DELAY: '999999999', AM_DIP_MS: '200',
  AM_SAVES_MS: '600000', AM_SAVES_SOON_MS: '400', AM_ROOTS_MS: '600000', AM_ROOTS_SOON_MS: '400',
});
const w = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof c === 'string' ? c : JSON.stringify(c)); };
const IDS = ['A1', 'A2', 'A3'], got = (n) => Object.fromEntries(IDS.slice(0, n).map((id) => [id, { earned: true, earned_time: 1700000000 }]));
const game = (name, appId) => {
  const root = path.join(games, name);
  w(path.join(root, 'steam_settings', 'achievements.json'), IDS.map((id) => ({ name: id, displayName: 'The ' + id, description: 'd' })));
  w(path.join(root, 'steam_appid.txt'), appId);
  w(path.join(root, name.replace(/\W/g, '') + '.exe'), 'x');
  return root;
};
const alpha = game('Alpha Quest', '100'), gamma = game('Gamma Ray', '300');

// ---- saved progress in all sorts of places: some found, some too deep, some in folders that are never looked into
const J = 'achievements.json';
w(at('appdata', 'Odd', '100', J), got(1));                       // Alpha Quest's
w(at('local', 'Zeta', '100', J), got(3));                        // also says it's Alpha Quest's: the first one counts
for (const p of [['appdata', 'a', 'b', 'c', 'd', J], ['appdata', 'b', 'achievements.ini'], ['local', J], ['pd', 'X', 'Y', J], ['home', 'Documents', 'My Games', '7', J], ['public', 'Documents', 'Q', J], ['appdata', 'B2', 'x', J]]) w(at(...p), { Z: { earned: true } });
for (const p of [['appdata', 'a', 'b', 'c', 'd', 'e', J], ['appdata', 'Discord', J], ['local', 'x', 'Cache', J], ['local', 'Temp', J], ['appdata', 'a', 'achievements.txt']]) w(at(...p), { Z: { earned: true } });
for (let i = 0; i < 60; i++) w(at('local', 'many', 'n' + i, i % 7 ? 'other.txt' : J), { Z: { earned: true } });
// What the search used to be: one folder after the other.
function oneByOne() {
  const SKIP = /^(cache|code cache|gpucache|crashpad|temp|tmp|packages|microsoft|google|mozilla|discord|npm|node_modules|nvidia|nvidia corporation|intel|amd|jetbrains|slack|spotify|python|pip|programs)$/i;
  const out = [], queue = [at('appdata'), at('local'), at('pd'), at('public', 'Documents'), at('home', 'Documents')].map((r) => [r, 4]);
  while (queue.length) {
    const [dir, depth] = queue.shift();
    let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) { if (e.isFile()) { if (/^achievements\.(json|ini)$/i.test(e.name)) out.push(path.join(dir, e.name)); } else if (depth > 0 && !SKIP.test(e.name)) queue.push([path.join(dir, e.name), depth - 1]); }
  }
  return out;
}

// ---- how often that search runs (it begins with AppData), and a gate to hold it up
let searches = 0, gate = null, open = noop;
const hold = () => { gate = new Promise((r) => { open = () => { gate = null; r(); }; }); };
const readdir = fs.promises.readdir;
fs.promises.readdir = async (p, ...a) => { if (p === at('appdata')) { searches++; if (gate) await gate; } return readdir.call(fs.promises, p, ...a); };

let env = null;
class Win extends EE {
  constructor() { super(); const mine = env; this.webContents = Object.assign(new EE(), { send: (c, d) => { if (c === 'changed') mine.told.push(d.source); }, isLoading: () => false, getURL: () => '', setWindowOpenHandler: noop, capturePage: async () => null }); }
  isVisible() { return false; } isDestroyed() { return false; } isMinimized() { return false; } isFocused() { return false; }
}
for (const m of ['show', 'hide', 'focus', 'restore', 'loadFile', 'removeMenu', 'flashFrame', 'setTitleBarOverlay', 'setBackgroundColor', 'setBounds', 'setAlwaysOnTop', 'setIgnoreMouseEvents', 'showInactive']) Win.prototype[m] = noop;
const image = { resize: () => image, isEmpty: () => true, toPNG: () => Buffer.alloc(0) };
const electron = (mine) => ({
  app: Object.assign(new EE(), { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName: noop, setPath: noop, getPath: () => data, getAppPath: () => data, getVersion: () => '3.0.0', whenReady: () => Promise.resolve(), setAppUserModelId: noop, setLoginItemSettings: noop, quit: noop, isPackaged: false }),
  ipcMain: { handle: (n, f) => { mine.H[n] = (...a) => f({}, ...a); }, on: noop }, BrowserWindow: Win, dialog: {}, clipboard: {}, session: {},
  shell: { openExternal: async () => {}, openPath: async () => '' }, safeStorage: { isEncryptionAvailable: () => false }, Menu: { buildFromTemplate: (t) => t },
  Tray: class extends EE { setToolTip() {} setContextMenu() {} }, Notification: class extends EE { constructor(o) { super(); mine.notes.push(o.title); } show() {} static isSupported() { return true; } },
  nativeImage: { createFromPath: () => image, createFromDataURL: () => image }, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
});
let running = [];   // the programs that are running
const cp = { ...require('child_process'), execFile: (c, a, o, cb) => { cb(null, /tasklist/.test([c, ...a].join(' ')) ? running.map((n) => `"${n}","1234","Console"`).join('\r\n') : ''); return { pid: 4242 }; } };
const osx = { ...os, setPriority: noop }, load = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? env.electron : r === 'child_process' ? cp : r === 'os' ? osx : load.call(this, r, ...a); };
global.fetch = async () => { throw new Error('offline'); };
function start() {
  env = { told: [], notes: [], H: {} };
  env.electron = electron(env);
  for (const k of Object.keys(require.cache)) if (!k.includes('node_modules')) delete require.cache[k];
  require(MAIN);
}
const call = async (n, ...a) => { const r = await env.H[n](...a); if (r && r.ok === false) throw new Error(r.error); return r && 'ok' in r && 'data' in r ? r.data : r; };
const scan = async (dir = games) => Object.fromEntries((await call('scan', dir)).map((g) => [g.name, g.achievements.filter((a) => a.earned).length]));
const soon = (p, ms) => Promise.race([p.then((v) => v || true), sleep(ms).then(() => null)]);
const told = async () => { const n = env.told.length; return () => until(() => env.told.slice(n).includes('local')); };

(async () => {
  w(path.join(data, 'settings.json'), { galaxyDefault: true, adderMotion: true, prefs: { notifyStyle: 'windows' } });

  // ---- the very first start: nothing is known about saves yet
  hold();
  start();
  await sleep(30);
  fs.writeFileSync(flag, '');
  await call('set-dirs', [games, path.join(drive, 'Games')]);
  const t0 = Date.now();
  ok(await soon(scan(path.join(drive, 'Games')), 2500), `a folder on a silent drive answers without waiting for the search through saves (${Date.now() - t0} ms)`);
  const first = scan();
  ok(!(await soon(first, 300)), 'games wait for that search only the very first time');
  open();
  ok((await first)['Alpha Quest'] === 1 && (await first)['Gamma Ray'] === 0, 'and then have their progress, also from an unusual place ' + JSON.stringify(await first));
  const list = path.join(data, 'saved-progress.json');
  await until(() => fs.existsSync(list) && fs.readFileSync(list, 'utf8'));
  const now = JSON.parse(fs.readFileSync(list, 'utf8')), before = oneByOne();
  ok(before.length > 12 && now.join('\n') === before.join('\n'), `eight folders at a time finds the same files in the same order as one by one (${now.length})`);

  // ---- it doesn't run without a reason
  await sleep(500);
  let n = searches;
  await sleep(700);
  ok(searches === n, 'in the background it leaves the folders alone (' + (searches - n) + ' searches in 0.7 s)');
  await scan(); await scan(); await sleep(100);
  ok(searches === n + 1, 'coming back to look at your games starts one, not more ' + (searches - n));

  running = ['AlphaQuest.exe'];
  await until(async () => (await call('library')).playing.length === 1);
  await sleep(450); n = searches; await sleep(900);
  ok(searches === n, 'playing a game whose progress is known starts none');
  running = ['GammaRay.exe'];
  await until(async () => (await call('library')).playing.some((r) => r === gamma));
  n = searches; await sleep(1300);
  ok(searches - n >= 2 && searches - n <= 5, 'playing one whose progress isn\'t known keeps looking for it (' + (searches - n) + ' in 1.3 s)');
  let heard = await told();
  w(at('appdata', 'Weird', '300', J), got(2));
  ok(await heard(), 'its first progress turns up by itself, and the window hears about it');
  ok((await scan())['Gamma Ray'] === 2, 'there it is ' + JSON.stringify(await scan()));
  n = searches; await sleep(900);
  ok(searches - n <= 1, 'and the looking ends (' + (searches - n) + ')');

  // a game that saves its first progress when you quit it
  const eta = game('Eta', '700');
  await sleep(450); heard = await told(); await scan(); await heard();
  running = ['Eta.exe'];
  await until(async () => (await call('library')).playing.join() === eta);
  await until(() => searches > n); n = searches;
  await until(() => searches > n);   // one has just been made
  w(at('appdata', 'Late', '700', J), got(1)); running = [];
  const t1 = Date.now();
  ok(await until(async () => (await scan()).Eta === 1, 3000), `progress saved on the way out is found right after the game closes (${Date.now() - t1} ms)`);

  await sleep(300);
  const said = env.notes.map((t) => t.replace('Achievement unlocked: The ', '')).join();
  ok(said === 'A1,A2,A1', 'what was unlocked while playing was announced, once: ' + said);

  // ---- games that are installed or removed while Lodestar is open
  await sleep(450);
  const delta = game('Delta Force Two', '400');
  heard = await told();
  const t2 = Date.now(), known = await scan();
  ok(!('Delta Force Two' in known) && Date.now() - t2 < 400, 'coming back after installing a game: what was known is there at once');
  ok(await heard() && 'Delta Force Two' in await scan(), 'and the new game a moment later');
  await sleep(450);
  fs.rmSync(delta, { recursive: true, force: true });
  heard = await told(); await scan();
  ok(await until(async () => !('Delta Force Two' in await scan())), 'one that was deleted goes away');
  ok(env.notes.length === 3, 'neither was announced as something unlocked');

  // ---- the next start: what the last search found counts until there's a new one
  w(at('appdata', 'Closed', '800', J), got(3)); game('Theta', '800');   // came along while Lodestar was closed
  hold(); start(); await sleep(30);
  const t3 = Date.now(), again = await soon(scan(), 2500);
  ok(again && again['Alpha Quest'] === 1 && again['Gamma Ray'] === 2, `the next start doesn't wait for the search (${Date.now() - t3} ms) ` + JSON.stringify(again));
  heard = await told(); open();
  ok(await heard() && (await scan()).Theta === 3, 'what came along while Lodestar was closed turns up as soon as it has run ' + JSON.stringify(await scan()));
  ok(!env.notes.length, 'without announcing it as new ' + JSON.stringify(env.notes));

  fs.rmSync(flag, { force: true });
  await sleep(200);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
