// Progress that can't be read for a moment: the game is just writing the file, has it locked, or the drive has a hiccup.
// That must never look like "nothing unlocked", or everything would be announced all over again a few seconds later.
// What was really reset or deleted still counts, a little later. Runs main.js with a pretend Electron.
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await f(); if (v) return v; await sleep(15); } return null; };
const MAIN = path.join(__dirname, '..', '..', 'main.js'), noop = () => {};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-hiccup-'));
const games = path.join(tmp, 'Games'), data = path.join(tmp, 'data'), ps4 = path.join(tmp, 'shadPS4'), xenia = path.join(tmp, 'Xenia'), ps3 = path.join(tmp, 'RPCS3');
for (const d of [games, data, path.join(tmp, 'appdata'), path.join(tmp, 'home', 'Documents')]) fs.mkdirSync(d, { recursive: true });
Object.assign(process.env, {
  LODESTAR_DATA_DIR: data, USERPROFILE: path.join(tmp, 'home'), APPDATA: path.join(tmp, 'appdata'), LOCALAPPDATA: path.join(tmp, 'local'), PUBLIC: path.join(tmp, 'public'), PROGRAMDATA: path.join(tmp, 'pd'),
  LODESTAR_STEAM_DIR: path.join(tmp, 'no-steam'), LODESTAR_FAKE_STEAM: 'stopped', LODESTAR_LEGACY_ADDER_CONFIG: path.join(tmp, 'none.json'),
  AM_LOCAL_MS: '120', AM_EMU_MS: '120', AM_ONLINE_MS: '120', AM_PLAY_MS: '999999', AM_FAST_MS: '999999', AM_EMU_FAST_MS: '999999', AM_SYNC_DELAY: '999999999', AM_SGDB_GAP: '5', AM_DIP_MS: '700',
});
const w = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof c === 'string' || Buffer.isBuffer(c) ? c : JSON.stringify(c)); };

// ---- the pretend games: each with five achievements
const IDS = ['A1', 'A2', 'A3', 'A4', 'A5'], NAMES = { A1: 'First', A2: 'Second', A3: 'Third', A4: 'Fourth', A5: 'Fifth' };
const got = (ids) => JSON.stringify(Object.fromEntries(ids.map((id, i) => [id, { earned: true, earned_time: 1700000000 + i }])), null, 2);
const make = (name, appId) => {
  const root = path.join(games, name);
  w(path.join(root, 'steam_settings', 'achievements.json'), IDS.map((id) => ({ name: id, displayName: NAMES[id], description: 'd' })));
  w(path.join(root, 'steam_appid.txt'), appId);
  w(path.join(root, 'local_save.txt'), './sv');
  return { root, save: path.join(root, 'sv', appId, 'achievements.json') };
};
const alpha = make('Alpha Quest', '100'), beta = make('Beta Run', '200');
w(alpha.save, got(['A1', 'A2', 'A3']));
w(beta.save, got(['A1']));
// PS4: one XML per game
const xml = (n) => '<trophyconf><npcommid>NPWR1_00</npcommid><title-name>Moon Garden</title-name>' + [0, 1, 2, 3].map((i) => `<trophy id="${i}" hidden="no" ttype="B" unlockstate="${i < n}" timestamp="170000000${i}"><name>Seed ${i}</name><detail>Plant it</detail></trophy>`).join('') + '</trophyconf>';
const trop = path.join(ps4, 'user', 'game_data', 'CUSA1', 'TrophyFiles', 'trophy00', 'Xml', 'TROP.XML');
w(trop, xml(3));
// PS3: which trophies are unlocked sits in TROPUSR.DAT, their names in TROPCONF.SFM
function tropusr(n, total = 4) {
  const t4 = 48 + 64, e4 = 0x60, t6 = t4 + total * e4, e6 = 0x70, b = Buffer.alloc(t6 + total * e6);
  b.writeUInt32BE(0x818f54ad, 0); b.writeUInt32BE(2, 8);
  b.writeUInt32BE(4, 48); b.writeUInt32BE(0x50, 52); b.writeUInt32BE(1, 56); b.writeUInt32BE(total, 60); b.writeBigUInt64BE(BigInt(t4), 64);
  b.writeUInt32BE(6, 80); b.writeUInt32BE(0x60, 84); b.writeUInt32BE(1, 88); b.writeUInt32BE(total, 92); b.writeBigUInt64BE(BigInt(t6), 96);
  for (let i = 0; i < total; i++) {
    const p4 = t4 + i * e4, p = t6 + i * e6;
    b.writeUInt32BE(4, p4); b.writeUInt32BE(0x50, p4 + 4); b.writeUInt32BE(i, p4 + 16);
    b.writeUInt32BE(6, p); b.writeUInt32BE(0x60, p + 4); b.writeUInt32BE(i, p + 8); b.writeUInt32BE(i, p + 16); b.writeUInt32BE(i < n ? 1 : 0, p + 20);
    if (i < n) b.writeBigUInt64BE((1700000000n + 62135596800n) * 1000000n, p + 32);
  }
  return b;
}
const usr = path.join(ps3, 'dev_hdd0', 'home', '00000001', 'trophy', 'NPWR2_00', 'TROPUSR.DAT');
w(usr, tropusr(2));
w(path.join(path.dirname(usr), 'TROPCONF.SFM'), '<trophyconf><npcommid>NPWR2_00</npcommid><title-name>Old Souls</title-name>' + [0, 1, 2, 3].map((i) => `<trophy id="${i}" hidden="no" ttype="S"><name>Soul ${i}</name><detail>x</detail></trophy>`).join('') + '</trophyconf>');
// Xbox 360: a .gpd file with the title and the achievements
function gpd(n, total = 4) {
  const u16 = (s) => { const b = Buffer.alloc(s.length * 2 + 2); for (let i = 0; i < s.length; i++) b.writeUInt16BE(s.charCodeAt(i), i * 2); return b; };
  const ents = [], datas = []; let off = 0;
  const add = (ns, id, d) => { ents.push([ns, id, off, d.length]); datas.push(d); off += d.length; };
  for (let i = 0; i < total; i++) {
    const h = Buffer.alloc(0x1c);
    h.writeUInt32BE(0x1c, 0); h.writeUInt32BE(i + 1, 4); h.writeUInt32BE(0, 8); h.writeInt32BE(10, 12); h.writeUInt32BE(i < n ? 0x30008 : 8, 16);
    if (i < n) h.writeBigUInt64BE((1700000000n + 11644473600n) * 10000000n, 20);
    add(1, BigInt(i + 1), Buffer.concat([h, u16('Ring ' + (i + 1)), u16('done'), u16('todo')]));
  }
  add(5, 0x8000n, u16('Halo Test'));
  const head = Buffer.alloc(24 + ents.length * 18);
  head.write('XDBF', 0, 'latin1'); head.writeUInt32BE(0x10000, 4); head.writeUInt32BE(ents.length, 8); head.writeUInt32BE(ents.length, 12); head.writeUInt32BE(0, 16);
  ents.forEach(([ns, id, o, l], i) => { const p = 24 + i * 18; head.writeUInt16BE(ns, p); head.writeBigUInt64BE(id, p + 2); head.writeUInt32BE(o, p + 10); head.writeUInt32BE(l, p + 14); });
  return Buffer.concat([head, ...datas]);
}
const gpdFile = path.join(xenia, 'content', 'E0300000', 'FFFE07D1', '00010000', 'E0300000', '4D5307E6.gpd');
w(gpdFile, gpd(3));

// ---- the awkward moments: the next `times` reads of a matching file or folder go wrong in a certain way
let trouble = null;
const error = (code) => Object.assign(new Error(code + ': pretend'), { code });
const goWrong = (at, how, times = 1) => { trouble = { at, how, times }; return until(() => !trouble); };
const meddle = (o, name) => { const real = o[name]; o[name] = function (p, ...a) {
  if (!trouble || typeof p !== 'string' || !trouble.at.test(p)) return real.call(this, p, ...a);
  const { how } = trouble;
  if (--trouble.times <= 0) trouble = null;
  if (how.code) { const e = error(how.code); if (o === fs.promises) return Promise.reject(e); throw e; }
  const r = real.call(this, p, ...a);
  return r.slice(0, Math.floor(r.length * how.part));
}; };
meddle(fs, 'readFileSync'); meddle(fs, 'readdirSync'); meddle(fs.promises, 'readdir');

let env = null;
class Win extends EE {
  constructor() { super(); this.webContents = Object.assign(new EE(), { send: (c, d) => { if (c === 'changed') env.told.push(d.source); }, isLoading: () => false, getURL: () => '', setWindowOpenHandler: noop, capturePage: async () => null }); }
  isVisible() { return false; } isDestroyed() { return false; } isMinimized() { return false; } isFocused() { return false; }
}
for (const m of ['show', 'hide', 'focus', 'restore', 'loadFile', 'removeMenu', 'flashFrame', 'setTitleBarOverlay', 'setBackgroundColor', 'setBounds', 'setAlwaysOnTop', 'setIgnoreMouseEvents', 'showInactive']) Win.prototype[m] = noop;
const image = { resize: () => image, isEmpty: () => true, toPNG: () => Buffer.alloc(0) };
const electron = (mine) => ({   // `mine`: the Lodestar from before a restart keeps running in here, so each has its own list of popups
  app: Object.assign(new EE(), { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName: noop, setPath: noop, getPath: () => data, getAppPath: () => data, getVersion: () => '3.0.0', whenReady: () => Promise.resolve(), setAppUserModelId: noop, setLoginItemSettings: noop, quit: noop, isPackaged: false }),
  ipcMain: { handle: (n, f) => { env.H[n] = (...a) => f({}, ...a); }, on: noop }, BrowserWindow: Win, dialog: {}, clipboard: {}, session: {},
  shell: { openExternal: async () => {}, openPath: async () => '' }, safeStorage: { isEncryptionAvailable: () => false }, Menu: { buildFromTemplate: (t) => t },
  Tray: class extends EE { setToolTip() {} setContextMenu() {} }, Notification: class extends EE { constructor(o) { super(); mine.notes.push(o.title.replace('Achievement unlocked: ', '')); } show() {} static isSupported() { return true; } },
  nativeImage: { createFromPath: () => image, createFromDataURL: () => image }, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
});
const load = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? env.electron : load.call(this, r, ...a); };
// RetroAchievements: `ra.got` of its four achievements are unlocked; `ra.empty` answers in a row come without any list
const ra = { got: 3, empty: 0, asked: 0 };
global.fetch = async (url) => {
  const u = String(url);
  if (!/retroachievements\.org\/API/.test(u)) throw new Error('offline');
  const answer = (o) => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(o) });
  if (/CompletionProgress/.test(u)) return answer({ Total: 1, Results: [{ GameID: 7, Title: 'Star Hop', NumAwarded: ra.got, MaxPossible: 4, ConsoleName: 'SNES' }] });
  ra.asked++;
  const list = Object.fromEntries([1, 2, 3, 4].map((i) => [i, { ID: i, Title: 'Hop ' + i, Description: 'd', Points: 5, BadgeName: '1', DisplayOrder: i, ...(i <= ra.got ? { DateEarned: '2024-01-0' + i + ' 10:00:00' } : {}) }]));
  return answer({ ID: 7, Title: 'Star Hop', ConsoleName: 'SNES', NumDistinctPlayers: 100, Achievements: ra.empty-- > 0 ? {} : list });
};
function start() {
  if (env) env.dead = true;
  env = { told: [], notes: [], H: {} };
  env.electron = electron(env);
  for (const k of Object.keys(require.cache)) if (!k.includes('node_modules')) delete require.cache[k];
  require(MAIN);
}
const call = async (n, ...a) => { const r = await env.H[n](...a); if (r && r.ok === false) throw new Error(r.error); return r && 'ok' in r && 'data' in r ? r.data : r; };
const library = async () => Object.fromEntries((await call('library')).games.map((g) => [g.gid, g]));
const earned = (g) => (g ? g.achievements.filter((a) => a.earned).length : -1);
const inLib = async (gid) => earned((await library())[gid]);
const emuId = (kind) => async () => { const g = Object.values(await library()).find((x) => x.source === 'emu' && x.gid.startsWith(kind)); return g && g.gid; };
// Watches a game while something happens to it: the fewest unlocked it ever showed, in the library and in the window
async function watched(gid, look, what) {
  let least = 99, shown = 99, on = true;
  const eye = (async () => { while (on) { least = Math.min(least, await inLib(gid)); shown = Math.min(shown, await look()); await sleep(25); } })();
  await what(); await sleep(450);
  on = false; await eye;
  return { least, shown };
}
const scanOf = (root) => async () => earned((await call('scan', games)).find((g) => g.root === root));
const emuOf = (kind) => async () => earned((await call('emu-scan')).games.find((g) => g.gid.startsWith(kind)));

(async () => {
  w(path.join(data, 'settings.json'), { galaxyDefault: true, adderMotion: true, emuDirs: [ps4, ps3, xenia], prefs: { notifyStyle: 'windows' } });
  start();
  await sleep(30);
  await call('set-dirs', [games]);
  ok(await until(async () => await inLib(alpha.root) === 3 && await inLib(beta.root) === 1), 'two games in the library, with 3 and 1 of 5 unlocked');
  const PS4 = await until(emuId('shadps4')), PS3 = await until(emuId('rpcs3')), X360 = await until(emuId('xenia'));
  ok(await inLib(PS4) === 3 && await inLib(PS3) === 2 && await inLib(X360) === 3, 'and three on emulators');
  await sleep(300);
  ok(!env.notes.length, 'nothing announced yet ' + JSON.stringify(env.notes));

  // ---- the same thing happens to a local game and to one on each emulator: a new unlock, and its file is read at a bad moment
  const cases = [
    ['a local game', alpha.root, alpha.save, (n) => got(IDS.slice(0, n)), scanOf(alpha.root), 3, (n) => NAMES[IDS[n - 1]]],
    ['PS4', PS4, trop, xml, emuOf('shadps4'), 3, (n) => 'Seed ' + (n - 1)],
    ['PS3', PS3, usr, tropusr, emuOf('rpcs3'), 2, (n) => 'Soul ' + (n - 1)],
    ['Xbox 360', X360, gpdFile, gpd, emuOf('xenia'), 3, (n) => 'Ring ' + n],
  ];
  for (const [what, gid, file, content, look, had, name] of cases) {
    const at = new RegExp(path.basename(file).replace('.', '\\.') + '$'), mine = (p) => at.test(p) && path.resolve(p) === file;
    const only = { test: (p) => mine(p) };
    env.notes.length = 0;
    let r = await watched(gid, look, async () => {
      await goWrong(only, { part: 0.55 }, 2);    // half written
      await goWrong(only, { part: 0 }, 2);       // just emptied, about to be written
      await goWrong(only, { code: 'EBUSY' }, 2); // locked by the game
      await goWrong(only, { code: 'EIO' }, 2);   // the drive has a hiccup
    });
    ok(r.least === had && r.shown === had && !env.notes.length, `${what}: read at a bad moment, it keeps its progress and nothing is announced again (library ${r.least}, window ${r.shown}, popups ${JSON.stringify(env.notes)})`);
    trouble = { at: only, how: { part: 0.4 }, times: 2 };
    w(file, content(had + 1));
    await until(() => env.notes.length); await sleep(400);
    ok(env.notes.join() === name(had + 1) && await inLib(gid) === had + 1, `${what}: a new unlock is announced once, and only that one ${JSON.stringify(env.notes)}`);
  }

  // ---- the file is gone for a moment: some programs delete it and write it anew
  env.notes.length = 0;
  let r = await watched(alpha.root, scanOf(alpha.root), async () => { fs.rmSync(alpha.save); await sleep(200); w(alpha.save, got(IDS.slice(0, 4))); });
  ok(r.least === 4 && !env.notes.length, `a progress file that's gone for a moment changes nothing (library ${r.least}, popups ${env.notes.length})`);

  // ---- folders that can't be read for a moment
  const folder = (p) => ({ test: (x) => path.resolve(x).toLowerCase() === p.toLowerCase() });
  r = await watched(beta.root, scanOf(beta.root), () => goWrong(folder(beta.root), { code: 'EIO' }, 3));
  ok(r.least === 1 && r.shown === 1, `a game folder that can't be listed for a moment: the game stays (library ${r.least}, window ${r.shown})`);
  r = await watched(beta.root, scanOf(beta.root), async () => {
    trouble = { at: folder(beta.root), how: { code: 'EIO' }, times: 1 };
    await call('scan', games, true);
  });
  ok(!trouble && r.least === 1 && r.shown === 1, `the search itself misses it: the game stays (library ${r.least}, window ${r.shown})`);
  ok(!env.notes.length, 'and nothing is announced again ' + JSON.stringify(env.notes));

  // ---- the first look after a start goes wrong
  await sleep(2300);   // library.json is written a moment after a change
  trouble = { at: { test: (p) => path.resolve(p) === alpha.save }, how: { part: 0.3 }, times: 3 };
  start();
  await until(() => !trouble); await sleep(700);
  ok(await inLib(alpha.root) === 4 && !env.notes.length, `read at a bad moment right after the start: nothing is announced (${await inLib(alpha.root)} unlocked, popups ${JSON.stringify(env.notes)})`);

  // ---- what's really less counts
  w(alpha.save, '{}');
  ok(await until(async () => await inLib(alpha.root) === 0, 5000), 'progress that was really reset is shown as reset');
  ok(env.told.includes('local'), 'and the window hears about it');
  await sleep(200); env.notes.length = 0;
  w(alpha.save, got(['A1']));
  ok(await until(() => env.notes.length, 4000) && env.notes.join() === 'First', 'unlocked again after a reset, it is announced again ' + JSON.stringify(env.notes));

  // ---- the game itself changed
  const defs = path.join(beta.root, 'steam_settings', 'achievements.json'), total = async () => ((await library())[beta.root] || { achievements: [] }).achievements.length;
  env.told.length = env.notes.length = 0;
  w(defs, IDS.slice(0, 4).map((id) => ({ name: id, displayName: NAMES[id], description: 'd' })));
  ok(await until(async () => await total() === 4, 5000) && await until(() => env.told.includes('local'), 1500), 'an update took an achievement out: the list is shorter a moment later, and the window hears about it');
  w(defs, [{ name: 'A1', displayName: 'Other one', description: 'd' }, { name: 'Z2', displayName: 'Other two', description: 'd' }]);
  w(path.join(beta.root, 'steam_appid.txt'), '300');
  const other = (await call('scan', games)).find((g) => g.root === beta.root);
  ok(other && other.achievements.map((a) => a.name).join() === 'Other one,Other two', 'another game in the same folder: none of the old one is mixed in (' + (other && other.achievements.map((a) => a.name)) + ')');
  await sleep(300);
  ok(!env.notes.length, 'and nothing is announced for either ' + JSON.stringify(env.notes));

  fs.rmSync(beta.root, { recursive: true, force: true });
  await call('scan', games, true);
  ok(await until(async () => !(await library())[beta.root], 5000), 'a game that was really deleted leaves the library');

  // ---- a service that sends half an answer
  const realNow = Date.now;
  await call('prov-connect', 'ra', { user: 'nova', key: 'k' });
  await call('prov-game', 'ra', '7');
  await call('watch', 'ra', '7', 'Star Hop', ['1', '2', '3']);
  const poll = async (minutes) => { const n = ra.asked; const base = minutes * 60000; Date.now = () => realNow() + base; await until(() => ra.asked > n); await sleep(150); };
  await poll(5);
  env.notes.length = 0;
  ra.empty = 1; await poll(10);
  const during = await inLib('7');
  await poll(15);
  ok(during === 3 && !env.notes.length, `an answer without achievements changes nothing, and nothing is announced again (${during} unlocked, popups ${JSON.stringify(env.notes)})`);
  ra.got = 4; await poll(20);
  ok(env.notes.join() === 'Hop 4', 'a new unlock there is still announced ' + JSON.stringify(env.notes));
  Date.now = realNow;

  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  process.exit();
})().catch((e) => { console.log('FAIL crashed:', e && e.stack); process.exit(1); });
