// Steam games adder through main.js: window calls -> adder -> pretend Steam -> events back to the window.
// Electron is replaced by a stand-in; Steam and SteamGridDB are pretend; nothing outside a temp folder is touched.
process.env.AM_LOCAL_MS = process.env.AM_ONLINE_MS = process.env.AM_PLAY_MS = process.env.AM_EMU_MS = process.env.AM_SYNC_DELAY = '9999999';
const Module = require('module'), fs = require('fs'), path = require('path'), EE = require('events');
const H = require('./helpers');
const { ok, eq, waitFor } = H;
const vdf = require('../../adder/vdf');
// what the pretend Steam has open, and how it was started again
const { FakeSteamProcess } = require('../../adder/steam'), starts = [], CAT = { id: 3419430, name: 'Bongo Cat' };
let openGames = [], inFront = true;
FakeSteamProcess.prototype.openGames = async () => openGames;
const realStart = FakeSteamProcess.prototype.start;
FakeSteamProcess.prototype.start = function (o) { starts.push(o); return realStart.call(this, o); };

const tmp = H.tmpdir('lodestar-ipc-');
process.env.APPDATA = path.join(tmp, 'appdata'); process.env.LOCALAPPDATA = path.join(tmp, 'local'); process.env.USERPROFILE = path.join(tmp, 'home');
for (const d of [process.env.APPDATA, process.env.LOCALAPPDATA, process.env.USERPROFILE]) fs.mkdirSync(d, { recursive: true });
const steamDir = H.makeSteam(tmp, { 2039000011: 'Main' });
process.env.LODESTAR_STEAM_DIR = steamDir;
process.env.LODESTAR_FAKE_STEAM = 'running';
process.env.LODESTAR_FAKE_STEAM_DELAY = '0.6';
process.env.LODESTAR_FAKE_ACTIVE_USER = '2039000011';
const lib = path.join(tmp, 'Games');
H.makeGame(lib, 'Hollow Knight/hollow_knight.exe');
H.makeGame(lib, 'Celeste/Celeste.exe');
const legacy = path.join(tmp, 'old-adder.json');
fs.writeFileSync(legacy, JSON.stringify({ api_key: 'L'.repeat(32), recent_folders: [lib], last_op: null }));
process.env.LODESTAR_LEGACY_ADDER_CONFIG = legacy;

const handlers = {}, appEvents = {}, sent = [];
const electron = {
  app: { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName() {}, setPath() {}, on: (ev, fn) => { appEvents[ev] = fn; }, getPath: (k) => (k === 'userData' ? path.join(tmp, 'userdata') : path.join(tmp, k)), whenReady: () => Promise.resolve(), setAppUserModelId() {}, setLoginItemSettings() {}, isPackaged: true, getAppPath: () => '/x', getVersion: () => '3.0.0', quit() { electron._quit = (electron._quit || 0) + 1; } },
  ipcMain: { handle: (n, f) => { handlers[n] = (...a) => f({}, ...a); } },
  BrowserWindow: function () { return { webContents: { send: (...a) => sent.push(a), isLoading: () => false, once() {} }, on() {}, loadFile() {}, show() {}, focus() {}, hide() {}, isMinimized: () => false, isDestroyed: () => false, isVisible: () => true, isFocused: () => inFront, setAlwaysOnTop() {}, setBounds() {}, setTitleBarOverlay() {}, setBackgroundColor() {} }; },
  dialog: { showOpenDialog: async (_w, o) => ({ canceled: false, filePaths: [o.properties.includes('openDirectory') ? lib : path.join(lib, 'Celeste', 'Celeste.exe')] }), showSaveDialog: async () => ({ canceled: true }) },
  shell: { openExternal: async (u) => { electron._opened = u; }, openPath: async () => '' },
  safeStorage: { isEncryptionAvailable: () => false },
  Tray: function () { this.setToolTip = () => {}; this.on = () => {}; this.setContextMenu = () => {}; },
  Menu: { buildFromTemplate: (t) => t },
  Notification: class extends EE { show() {} static isSupported() { return true; } },
  nativeImage: { createFromPath: () => ({ resize: () => ({}) }), createFromDataURL: () => ({ isEmpty: () => true }) },
  clipboard: { writeText() {} }, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
  session: { fromPartition: () => ({}) },
};
const orig = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? electron : orig.call(this, r, ...a); };

// Pretend SteamGridDB (API + image server).
const fakeSgdb = new H.FakeSGDB();
const cdn = new H.FakeCDN();
const apiCalls = [];
global.fetch = async (url, opts = {}) => {
  const u = new URL(String(url));
  if (u.hostname === 'www.steamgriddb.com') {
    const auth = (opts.headers && (opts.headers.Authorization || opts.headers.authorization)) || '';
    apiCalls.push([u.pathname, auth]);
    if (auth !== `Bearer ${'L'.repeat(32)}`) return H.response(401, '{}');
    let m;
    if ((m = /\/search\/autocomplete\/(.*)$/.exec(u.pathname))) {
      const term = decodeURIComponent(m[1]);
      const out = (await fakeSgdb.search(term)).map((r) => ({ id: r.id, name: r.name, release_date: 1487959200, verified: r.verified }));
      return H.response(200, JSON.stringify({ success: true, data: out }));
    }
    if ((m = /\/(grids|heroes|logos|icons)\/game\/(\d+)$/.exec(u.pathname))) {
      const kind = { grids: u.searchParams.get('dimensions') && u.searchParams.get('dimensions').includes('920') ? 'wide' : 'cover', heroes: 'hero', logos: 'logo', icons: 'icon' }[m[1]];
      return H.response(200, JSON.stringify({ success: true, data: await fakeSgdb.art(kind, Number(m[2])) }));
    }
    return H.response(404, JSON.stringify({ success: false }));
  }
  if (/steamgriddb\.com$/.test(u.hostname)) return cdn.fetch(url, opts);
  return H.response(404, '{}');
};

require(path.join(__dirname, '..', '..', 'main.js'));
const call = async (n, ...a) => { const r = await handlers[n](...a); if (!r || r.ok === false) throw new Error((r && r.error) || 'no answer'); return r.data; };
const adderEvents = () => sent.filter((s) => s[0] === 'adder').map((s) => s[1]);

(async () => {
  await H.sleep(50);
  const channels = Object.keys(handlers).filter((n) => n.startsWith('adder:'));
  eq(channels.length, 28, 'ipc: all 28 adder calls are registered');
  const preload = fs.readFileSync(path.join(__dirname, '..', '..', 'preload.js'), 'utf8');
  ok(channels.every((c) => preload.includes(`'${c}'`)), 'ipc: every call is exposed to the window');

  let st = await call('adder:state');
  ok(st.steamFound && st.accountId === '2039000011' && st.accounts[0].name === 'Main', 'ipc: finds the (pretend) Steam and its account');
  const conn = JSON.parse(fs.readFileSync(path.join(tmp, 'userdata', 'conn-sgdb.json'), 'utf8'));
  eq(JSON.parse(conn.data).key, 'L'.repeat(32), "ipc: the earlier adder's key moved into Lodestar's key store");
  eq(st.recent, [lib], "ipc: the earlier adder's recent folders came along");
  await waitFor(async () => (await call('adder:state')).key.status === 'ok');
  ok(true, 'ipc: the key is checked with SteamGridDB');
  const sgdbStatus = await call('sgdb-status');
  ok(sgdbStatus.connected, 'ipc: the achievement side sees the same key');

  eq(await call('adder:scan', lib), { count: 2 }, 'ipc: scan finds both games');
  await waitFor(async () => (await call('adder:state')).games.every((g) => g.status === 'matched' && g.artState === 'ready'));
  ok(true, 'ipc: both games matched with artwork');
  const evs = adderEvents();
  ok(evs.length > 5 && evs.every((e, i) => i === 0 || e.seq > evs[i - 1].seq), `ipc: ${evs.length} events reached the window in order`);

  st = await call('adder:state');
  const ids = st.games.map((g) => g.id);
  eq(await call('adder:add', ids, false), { needsConfirm: true, openGames: [] }, 'ipc: asks before closing Steam');
  openGames = [CAT];
  eq(await call('adder:add', ids, true, 'nonsense'), { needsConfirm: true, openGames: [CAT] }, 'ipc: asks about the game open in Steam');
  inFront = false;   // the user has gone back to the game
  const started = await call('adder:add', ids, true, [CAT.id]);
  ok(started.started, 'ipc: adding started');
  const prevented = { n: 0 };
  appEvents['before-quit']({ preventDefault: () => { prevented.n++; } });
  eq(prevented.n, 1, 'ipc: quitting waits while Steam is being changed');
  await waitFor(() => adderEvents().some((e) => e.type === 'job' && !e.job.running));
  const job = adderEvents().filter((e) => e.type === 'job').pop().job;
  eq([job.phase, job.result && job.result.added], ['done', 2], `ipc: two games added${job.error ? ` (${job.error})` : ''}`);
  eq(starts, [{ quiet: true }], "ipc: Lodestar isn't in front, so Steam starts in the tray");
  await waitFor(() => electron._quit === 1);
  ok(true, 'ipc: ...and quits once the job is finished');
  const sf = vdf.loads(fs.readFileSync(path.join(steamDir, 'userdata', '2039000011', 'config', 'shortcuts.vdf')));
  eq(await call('adder:undo', true), { needsConfirm: true, openGames: [CAT] }, 'ipc: asks about the open game before an undo as well');
  eq([...sf.get('shortcuts').values()].map((e) => vdf.text(e.get('AppName'))).sort(), ['Celeste', 'Hollow Knight'], 'ipc: shortcuts written to Steam');
  const sum = await call('adder:summary');
  eq([sum.steamFound, sum.accountName, sum.count, sum.lastAdd && sum.lastAdd.count], [true, 'Main', 2, 2], 'ipc: home screen summary counts the new shortcuts');
  ok(sum.covers.length === 2 && sum.covers.every((c) => /^file:\/\/\/.+p\.(png|jpe?g|webp)\?v=\d+$/i.test(c.url) && c.name), 'ipc: ...and points at their covers in Steam');
  ok(apiCalls.every(([, auth]) => auth), 'ipc: every SteamGridDB API call carried the key');
  ok(cdn.calls.length >= 10, 'ipc: images came from the image server (which refuses the key)');

  eq(await call('adder:pick-folder'), lib, 'ipc: folder picker');
  ok(/Celeste\.exe$/.test(await call('adder:pick-exe')), 'ipc: program picker');
  const bad = await handlers['adder:open-url']('https://example.com');
  ok(bad.ok === false && /isn't allowed/.test(bad.error) && bad.status === 400, 'ipc: errors come back as plain messages');

  await call('sgdb-disconnect');
  await waitFor(async () => (await call('adder:state')).key.status === 'missing');
  ok(true, 'ipc: disconnecting SteamGridDB on the achievement side reaches the adder');
  await call('adder:key', 'L'.repeat(32));
  ok((await call('sgdb-status')).connected, 'ipc: a key saved in the adder reaches the achievement side');
  H.summary();
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL crashed:', e && e.stack); process.exit(1); });
