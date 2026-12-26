// A drive that stops answering, isn't connected, or hangs halfway through a search. Runs main.js with a pretend Electron
// on a pretend drive (LODESTAR_FAKE_DRIVE, see disk/drives.js): a folder that is "silent" as long as a certain file exists.
// The rule under test: while a drive is silent, Lodestar itself never touches it, and nothing gets lost.
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events'), cp = require('child_process');
const { pathToFileURL } = require('url');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await f(); if (v) return v; await sleep(20); } return null; };
const MAIN = path.join(__dirname, '..', '..', 'main.js'), noop = () => {};
const LATE = 500;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-drives-'));
const drive = path.join(tmp, 'drive'), flag = path.join(tmp, 'silent'), games = path.join(drive, 'Games'), emu = path.join(drive, 'shadPS4'), data = path.join(tmp, 'data');
for (const d of [games, data, path.join(tmp, 'appdata'), path.join(tmp, 'home', 'Documents')]) fs.mkdirSync(d, { recursive: true });
Object.assign(process.env, {
  LODESTAR_FAKE_DRIVE: `${drive}|${flag}`, AM_DRIVE_LATE_MS: String(LATE), AM_DRIVE_FRESH_MS: '150', AM_DRIVE_STALL_MS: '1200', AM_DRIVE_PAUSE_MS: '300',
  LODESTAR_DATA_DIR: data, USERPROFILE: path.join(tmp, 'home'), APPDATA: path.join(tmp, 'appdata'), LOCALAPPDATA: path.join(tmp, 'local'), PUBLIC: path.join(tmp, 'public'), PROGRAMDATA: path.join(tmp, 'pd'),
  LODESTAR_STEAM_DIR: path.join(tmp, 'no-steam'), LODESTAR_FAKE_STEAM: 'stopped', LODESTAR_LEGACY_ADDER_CONFIG: path.join(tmp, 'none.json'),
  AM_LOCAL_MS: '250', AM_EMU_MS: '250', AM_PLAY_MS: '400', AM_SYNC_DELAY: '999999999', AM_SGDB_GAP: '5', AM_SAVES_SOON_MS: '300',
});
const w = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof c === 'string' ? c : JSON.stringify(c)); };
const silent = (on) => { if (on) fs.writeFileSync(flag, ''); else fs.rmSync(flag, { force: true }); };

// Two games, one with its progress next to it and an icon of its own, and a PS4 emulator folder.
const game = path.join(games, 'Alpha Quest'), save = path.join(game, 'sv', '100', 'achievements.json');
w(path.join(game, 'steam_settings', 'achievements.json'), [{ name: 'A1', displayName: 'First', description: 'd', icon: 'img/a1.png' }, { name: 'A2', displayName: 'Second', description: 'd' }]);
w(path.join(game, 'steam_settings', 'img', 'a1.png'), 'png');
w(path.join(game, 'steam_appid.txt'), '100');
w(path.join(game, 'local_save.txt'), './sv');
w(path.join(game, 'AlphaQuest.exe'), 'MZ');
w(save, { A1: { earned: true, earned_time: 1700000000 } });
w(path.join(games, 'Beta Run', 'steam_settings', 'achievements.json'), [{ name: 'B1', displayName: 'Only', description: 'd' }]);
w(path.join(games, 'Beta Run', 'steam_appid.txt'), '200');
w(path.join(process.env.APPDATA, 'GSE Saves', '200', 'achievements.json'), { B1: { earned: true, earned_time: 1700000001 } });
const xml = (on) => `<trophyconf><npcommid>NPWR1_00</npcommid><title-name>Moon Garden</title-name><trophy id="0" hidden="no" ttype="B" unlockstate="${on}" timestamp="1700000000"><name>Seed</name><detail>Plant it</detail></trophy></trophyconf>`;
const trop = path.join(emu, 'user', 'game_data', 'CUSA1', 'TrophyFiles', 'trophy00', 'Xml', 'TROP.XML');
w(trop, xml(false));

// Every look this program itself takes at the drive, and every process it starts for one.
let watching = false, trap = null;   // trap: { at, run } runs something at the very moment a certain file is about to be read
const touched = [], started = [];
let linked = null;   // a folder that leads to the drive: looking into it counts, too (reading where it leads doesn't)
const onDrive = (p) => typeof p === 'string' && [drive, linked].some((d) => d && (path.resolve(p) + path.sep).toLowerCase().startsWith(d.toLowerCase() + path.sep));
const spy = (o, names, kind) => { for (const n of names) { const real = o[n]; if (typeof real === 'function') o[n] = function (p, ...a) { if (onDrive(p) && !(p === linked && n === 'readlink')) { if (watching) touched.push(`${kind}.${n} ${path.relative(drive, p)}`); if (trap && trap.at.test(p)) trap.run(); } return real.call(this, p, ...a); }; } };
const CALLS = ['access', 'stat', 'lstat', 'readdir', 'readFile', 'open', 'opendir', 'realpath', 'readlink', 'writeFile', 'copyFile', 'cp'];
spy(fs.promises, CALLS, 'promises');
spy(fs, [...CALLS, 'exists', 'existsSync', ...CALLS.map((n) => n + 'Sync'), 'createReadStream'], 'fs');
let hangNext = false, hung = null;
for (const n of ['spawn', 'fork']) {
  const real = cp[n];
  cp[n] = (file, args, opts) => {
    started.push(n === 'fork' ? 'search' : /const f=process/.test(String(args)) ? 'helper' : String(path.basename(file)));
    if (n === 'fork' && hangNext) { hangNext = false; return (hung = real(path.join(tmp, 'hang.js'), [], opts)); }
    return real(file, args, opts);
  };
}
w(path.join(tmp, 'hang.js'), 'process.on("message", () => {}); setInterval(() => {}, 1000);');
const count = (what) => started.filter((x) => x === what).length;

let env = null;
class Win extends EE {
  constructor() { super(); this.at = Date.now(); this.webContents = Object.assign(new EE(), { send: (c, d) => { if (c === 'changed') env.told.push(d); }, isLoading: () => false, getURL: () => '', setWindowOpenHandler: noop, capturePage: async () => null }); env.wins.push(this); }
  isVisible() { return false; } isDestroyed() { return false; } isMinimized() { return false; } isFocused() { return false; }
}
for (const m of ['show', 'hide', 'focus', 'restore', 'loadFile', 'removeMenu', 'flashFrame', 'setTitleBarOverlay', 'setBackgroundColor', 'setBounds', 'setAlwaysOnTop', 'setIgnoreMouseEvents', 'showInactive']) Win.prototype[m] = noop;
const image = { resize: () => image, isEmpty: () => true, toPNG: () => Buffer.alloc(0) };
const electron = () => ({
  app: Object.assign(new EE(), { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName: noop, setPath: noop, getPath: () => data, getAppPath: () => data, getVersion: () => '3.0.0', whenReady: () => Promise.resolve(), setAppUserModelId: noop, setLoginItemSettings: noop, quit: noop, isPackaged: false }),
  ipcMain: { handle: (n, f) => { env.H[n] = (...a) => f({}, ...a); }, on: noop }, BrowserWindow: Win, dialog: {}, clipboard: {},
  session: { defaultSession: { webRequest: { onBeforeRequest: (filter, fn) => { env.filter = filter; env.request = (url) => new Promise((r) => fn({ url }, r)); } } } },
  shell: { openExternal: async () => {}, openPath: async () => '' }, safeStorage: { isEncryptionAvailable: () => false }, Menu: { buildFromTemplate: (t) => t },
  Tray: class extends EE { setToolTip() {} setContextMenu() {} }, Notification: class extends EE { constructor(o) { super(); env.notes.push(o.title); } show() {} static isSupported() { return true; } },
  nativeImage: { createFromPath: () => image, createFromDataURL: () => image }, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
});
const load = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? env.electron : load.call(this, r, ...a); };
global.fetch = async () => { throw new Error('offline'); };
function start() {
  if (env) env.dead = true;
  env = { wins: [], told: [], notes: [], H: {}, t0: Date.now() };
  env.electron = electron();
  for (const k of Object.keys(require.cache)) if (!k.includes('node_modules')) delete require.cache[k];
  require(MAIN);
}
const call = async (n, ...a) => { const r = await env.H[n](...a); if (r && r.ok === false) throw new Error(r.error); return r && 'ok' in r && 'data' in r ? r.data : r; };
const library = async () => Object.fromEntries((await call('library')).games.map((g) => [g.gid, g]));
const awayNow = () => { const l = env.told.filter((x) => x.source === 'away').pop(); return l ? l.data : []; };
const earned = (g) => g.achievements.filter((a) => a.earned).length;

(async () => {
  w(path.join(data, 'settings.json'), { galaxyDefault: true, adderMotion: true, emuDirs: [emu], prefs: { notifyStyle: 'windows' } });
  start();
  await sleep(30);
  watching = true;
  await call('set-dirs', [games]);
  let list = await call('scan', games);
  ok(list.length === 2 && count('search') === 1, `games on another drive are found by a process of their own (${list.map((g) => g.name)}, ${count('search')} search)`);
  ok(!touched.includes('promises.readdir Games') && !touched.includes('fs.readdirSync Games'), 'the library folder itself is never searched from inside Lodestar');
  ok(list.every((g) => !g.away) && /Progress|save/.test(list[0].progressVia || ''), 'and they come with their saved progress');
  let L = await until(async () => { const l = await library(); return l[game] && Object.values(l).some((g) => g.source === 'emu') ? l : null; });
  ok(L && earned(L[game]) === 1, 'both folders are in the library');
  const icon = list.find((g) => g.name === 'Alpha Quest').achievements[0].icon;
  // Lodestar's own drives are left out of it. Which letters those are depends on the PC: on GitHub's the project is on D:.
  const mine = [process.env.SystemDrive, process.env.windir, process.execPath, __dirname, tmp].map((x) => String(x || 'C')[0].toUpperCase()), other = [...'DEFGH'].find((c) => !mine.includes(c));
  ok(env.filter && env.filter.urls.includes(pathToFileURL(drive).href + '/*') && env.filter.urls.includes(`file:///${other}:/*`) && !env.filter.urls.includes('file:///C:/*'), 'pictures from other drives are asked about before they load');
  ok((await env.request(icon)).cancel === false, 'while the drive answers they load');

  // ---- it stops answering
  silent(true);
  ok(await until(() => awayNow().length === 2), 'the window hears that both folders are away ' + JSON.stringify(awayNow().map((x) => [x.drive, x.why])));
  ok(awayNow().every((x) => x.drive === 'Q:' && x.why === 'silent'), 'and why');
  await sleep(150);
  touched.length = started.length = 0;
  let t0 = Date.now();
  list = await call('scan', games);
  const emus = (await call('emu-scan')).games;
  ok(Date.now() - t0 < 150, `both lists still come right away (${Date.now() - t0} ms)`);
  ok(list.length === 2 && list.every((g) => g.away) && earned(list[0]) === 1 && list[0].meta === "Q: isn't answering, so this is what Lodestar saw last.", `with what was seen last: "${list[0] && list[0].meta}"`);
  ok(emus.length === 1 && emus[0].away && emus[0].name === 'Moon Garden' && /^PS4 on shadPS4\. Q: isn't answering/.test(emus[0].meta), 'also for the emulator: ' + (emus[0] && emus[0].meta));
  let msg = '';
  t0 = Date.now();
  try { await call('play', { type: 'local', root: game }); } catch (e) { msg = e.message; }
  ok(Date.now() - t0 < 150 && msg === "Q: isn't answering. Check its cable, or unplug it and plug it back in, then try again.", `Play says what's wrong: "${msg}"`);
  const report = await call('scan-report');
  ok(/Skipped .*Games, because Q: isn't answering/.test(report), 'the scan report says the folder was skipped');
  ok((await env.request(icon)).cancel === true && (await env.request(pathToFileURL(path.join(tmp, 'x.png')).href)).cancel === false, 'its pictures are turned away, others are not');
  ok((await call('image-data', icon)) === null, 'a share image does without them');
  await sleep(1600);   // half a dozen rounds of everything that runs in the background
  ok(!touched.length, `nothing in Lodestar touched the drive in the meantime${touched.length ? ': ' + [...new Set(touched)].join(', ') : ''}`);
  ok(count('helper') === 0 && count('search') === 0, `and no processes pile up (${started.length ? [...new Set(started)].join(', ') : 'none started'})`);
  L = await library();
  ok(L[game] && earned(L[game]) === 1 && Object.keys(L).length === 3, `every game is still in the library (${Object.keys(L).length})`);

  // ---- it comes back, and something was unlocked meanwhile
  w(save, { A1: { earned: true, earned_time: 1700000000 }, A2: { earned: true, earned_time: 1700000500 } });
  w(trop, xml(true));
  env.notes.length = 0;
  silent(false);
  ok(await until(() => awayNow().length === 0), 'when it answers again, the window hears that too');
  ok(await until(() => env.notes.length >= 2), 'unlocks from that time are announced: ' + env.notes.join(', '));
  list = await call('scan', games);
  ok(list.length === 2 && list.every((g) => !g.away) && earned(list.find((g) => g.root === game)) === 2, 'and the games are read from the drive again');

  // ---- unplugged
  fs.renameSync(drive, drive + '-unplugged');
  ok(await until(() => awayNow().length === 2 && awayNow().every((x) => x.why === 'gone')), 'an unplugged drive is told apart ' + JSON.stringify(awayNow().map((x) => x.why)));
  await sleep(700);
  L = await library();
  list = await call('scan', games);
  ok(L[game] && earned(L[game]) === 2 && list.length === 2 && /isn't connected, so this is what/.test(list[0].meta), `its games stay as well: "${list[0] && list[0].meta}"`);
  fs.renameSync(drive + '-unplugged', drive);
  ok(await until(() => awayNow().length === 0), 'and it is picked up again when plugged in');
  // Pulled out at the worst moments: a game is just being read, so it looks deleted, or as if nothing was unlocked yet.
  for (const [what, at] of [['a game', /Alpha Quest.steam_appid\.txt$/], ['its progress', /sv.100.achievements\.json$/], ['an emulator', /TROP\.XML$/]]) {
    await until(() => awayNow().length === 0); await sleep(600);
    env.notes.length = 0;
    trap = { at, run: () => { try { fs.renameSync(drive, drive + '-unplugged'); trap = null; } catch { /* busy: the next time, then */ } } };
    const pulled = await until(() => !trap);
    await sleep(500);
    L = await library();
    const all = Object.keys(L).length === 3 && earned(L[game]) === 2 && earned(L['shadps4:CUSA1:trophy00'] || Object.values(L).find((g) => g.source === 'emu') || { achievements: [] }) === 1;
    fs.renameSync(drive + '-unplugged', drive);
    await until(() => awayNow().length === 0); await sleep(600);
    ok(pulled && all && !env.notes.length, `pulled out while ${what} is being read: nothing is lost, and nothing announced twice (${Object.keys(L).length} games, ${env.notes.length} popups)`);
  }
  // A folder that was really deleted is another matter.
  fs.renameSync(path.join(games, 'Beta Run'), path.join(tmp, 'deleted'));
  await call('scan', games, true);
  ok(await until(async () => { const l = Object.values(await library()), g = l.filter((e) => e.gone); return l.length === 3 && g.length === 1 && /Beta Run$/.test(g[0].gid); }), 'a game deleted from the drive is kept as deleted, the others are not');

  // ---- a game that keeps its saves there, but isn't there itself
  const here = path.join(tmp, 'Here'), gamma = path.join(here, 'Gamma');
  w(path.join(gamma, 'steam_settings', 'achievements.json'), [{ name: 'C1', displayName: 'Saved', description: 'd' }, { name: 'C2', displayName: 'Open', description: 'd' }]);
  w(path.join(gamma, 'steam_appid.txt'), '300');
  w(path.join(gamma, 'local_save.txt'), path.join(drive, 'Saves'));
  w(path.join(drive, 'Saves', '300', 'achievements.json'), { C1: { earned: true, earned_time: 1700000002 } });
  await call('set-dirs', [games, here]);
  list = await call('scan', here);
  ok(list.length === 1 && earned(list[0]) === 1 && !list[0].away && await until(async () => (await library())[gamma]), 'a game elsewhere with its saves on that drive is read as usual');
  env.notes.length = 0;
  silent(true);
  ok(await until(() => awayNow().length === 2), 'and when the drive goes silent');
  list = await call('scan', here);
  ok(list.length === 1 && earned(list[0]) === 1 && list[0].meta === "Q: isn't answering, so this is what Lodestar saw last.", `it keeps its progress: "${list[0] && list[0].meta}"`);
  await sleep(900);
  ok(earned((await library())[gamma]) === 1, 'in the library, too');
  silent(false);
  await until(() => awayNow().length === 0); await sleep(700);
  list = await call('scan', here);
  ok(!list[0].away && earned(list[0]) === 1 && !env.notes.length, `and nothing is announced twice afterwards (${env.notes.length} popups)`);
  await call('set-dirs', [games]);

  // ---- Documents leads to that drive, and that's where a game's progress was found
  const docs = path.join(tmp, 'home', 'Documents'), delta = path.join(here, 'Delta');
  w(path.join(delta, 'steam_settings', 'achievements.json'), [{ name: 'D1', displayName: 'Found', description: 'd' }, { name: 'D2', displayName: 'Open', description: 'd' }]);
  w(path.join(delta, 'steam_appid.txt'), '400');
  w(path.join(drive, 'Docs', 'My Games', '400', 'achievements.json'), { D1: { earned: true, earned_time: 1700000003 } });
  fs.rmdirSync(docs); fs.symlinkSync(path.join(drive, 'Docs'), docs, 'junction');
  await call('set-dirs', [games, here]);
  const deltaNow = async () => (await call('scan', here, true)).find((g) => g.name === 'Delta');
  ok(await until(async () => { const g = await deltaNow(); return g && earned(g) === 1 && /Documents/.test(g.progressFile || ''); }), 'progress in Documents is found, also when that folder leads to another drive');
  await until(async () => (await library())[delta] && earned((await library())[delta]) === 1);
  linked = docs; env.notes.length = 0;
  silent(true);
  await sleep(LATE + 900);   // until it has noticed
  touched.length = 0;
  let d = await deltaNow();
  ok(d && earned(d) === 1 && d.meta === "Q: isn't answering, so this is what Lodestar saw last.", `with the drive silent the game keeps it: "${d && d.meta}"`);
  await sleep(1500);
  d = await deltaNow();
  ok(d && earned(d) === 1 && earned((await library())[delta]) === 1, 'and it stays that way');
  ok(!touched.length, `without looking into that folder${touched.length ? ': ' + [...new Set(touched)].join(', ') : ''}`);
  silent(false);
  ok(await until(async () => { const g = await deltaNow(); return g && !g.away && earned(g) === 1; }), 'when the drive is back, it is read again');
  await sleep(500);
  ok(!env.notes.length, 'nothing is announced twice ' + JSON.stringify(env.notes));

  // ---- it hangs halfway through a search
  hangNext = true;
  t0 = Date.now();
  list = await call('scan', games, true);
  ok(list.length === 1 && list[0].away && Date.now() - t0 < 1200 + 1500, `a search that hangs is given up (${Date.now() - t0} ms), with what was seen last`);
  ok(hung && hung.killed, 'its process is left behind');
  ok(await until(() => awayNow().length === 0), 'once the drive answers again, all is well');
  list = await call('scan', games);
  ok(list.length === 1 && !list[0].away, 'and the search is done anew');

  // ---- it was silent before Lodestar started
  await sleep(1800);   // library.json is written a moment after a change
  watching = false;
  silent(true);
  await sleep(900);   // the Lodestar from before still runs in here, so let it find out first
  touched.length = started.length = 0;
  watching = true;
  t0 = Date.now();
  start();
  await sleep(30);
  ok(env.wins.length === 1 && env.wins[0].at - t0 < 1500, `the window opens as fast as ever (${env.wins[0] ? env.wins[0].at - t0 : '?'} ms)`);
  t0 = Date.now();
  const seen = await call('seen', [games]);
  ok(seen.length === 1 && seen[0].name === 'Alpha Quest' && earned(seen[0]) === 2 && Date.now() - t0 < 100, `what was seen last is there at once (${Date.now() - t0} ms): "${seen[0] && seen[0].meta}"`);
  await call('set-dirs', [games, here]);
  t0 = Date.now();
  const [first, pic] = await Promise.all([call('scan', games), env.request(icon)]);
  ok(first.length === 1 && first[0].away && earned(first[0]) === 2 && Date.now() - t0 < LATE + 700, `its games are there from the start (${Date.now() - t0} ms)`);
  ok(pic.cancel === true, 'without their pictures');
  await sleep(4200);   // past the first background round, 3 s after the start
  ok(!touched.length, `the drive wasn't touched once${touched.length ? ': ' + [...new Set(touched)].join(', ') : ''}`);
  ok(count('helper') === 1, `only one helper is waiting for it (${count('helper')})`);
  L = await library();
  ok(L[game] && earned(L[game]) === 2 && Object.keys(L).length === 5, `and the library is complete (${Object.keys(L).length})`);
  for (const [root, name, where] of [[gamma, 'Gamma', 'its saves there'], [delta, 'Delta', 'its progress in Documents, which leads there']]) {
    d = (await call('scan', here)).find((g) => g.name === name);
    ok(d && earned(d) === 1 && d.meta === "Q: isn't answering, so this is what Lodestar saw last." && L[root] && earned(L[root]) === 1, `a game with ${where} keeps it, too: "${d && d.meta}"`);
  }
  await sleep(900);
  ok(!touched.length, `still without touching the drive${touched.length ? ': ' + [...new Set(touched)].join(', ') : ''}`);
  // A shortcut on C: to a folder on that drive counts as that drive.
  const link = path.join(tmp, 'My Games');
  fs.symlinkSync(games, link, 'junction');
  touched.length = 0;
  await call('set-dirs', [link]);
  list = await call('scan', link);
  ok(awayNow().some((x) => x.dir === link && x.drive === 'Q:') && !touched.length, 'a folder that only leads to that drive is left alone too ' + JSON.stringify(awayNow().map((x) => [path.basename(x.dir), x.drive])));
  ok(env.filter.urls.includes(pathToFileURL(link).href + '/*') && (await env.request(pathToFileURL(path.join(link, 'Alpha Quest', 'x.png')).href)).cancel === true, 'and so are the pictures in it');
  await call('set-dirs', []);
  ok(!awayNow().some((x) => x.dir === link || x.dir === games), 'a folder you take out is forgotten');
  watching = false;
  silent(false);
  await sleep(150);
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL crashed:', e && e.stack); process.exit(1); });
