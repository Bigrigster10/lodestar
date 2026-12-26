// New versions: Lodestar asks its GitHub project for the newest release now and then, and says so when there is one.
// The request is one public call with nothing about you in it, a failed one stays quiet, and only GitHub pages are opened.
process.env.AM_SGDB_GAP = '5'; process.env.AM_LOCAL_MS = '999999'; process.env.AM_ONLINE_MS = '999999'; process.env.AM_PLAY_MS = '999999'; process.env.AM_EMU_MS = '999999'; process.env.AM_EMU_FAST_MS = '999999';
process.env.LODESTAR_STEAM_DIR = require('path').join(__dirname, 'no-steam');   // not there: never look at a real one
process.env.LODESTAR_UPDATES = 'someone/lodestar'; process.env.LODESTAR_UPDATE_DELAY = '200';
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'am-')), H = {}, sent = [], opened = [];
process.env.APPDATA = path.join(tmp, 'Roaming'); process.env.LOCALAPPDATA = path.join(tmp, 'Local'); process.env.USERPROFILE = path.join(tmp, 'me'); delete process.env.PROGRAMDATA; delete process.env.PUBLIC;
for (const d of [process.env.APPDATA, process.env.LOCALAPPDATA, process.env.USERPROFILE]) fs.mkdirSync(d, { recursive: true });
const win = { webContents: { on() {}, send: (...a) => sent.push(a), isLoading: () => false }, on() {}, loadFile() {}, isDestroyed: () => false, isVisible: () => true, isFocused: () => true, hide() {}, show() {}, focus() {}, setTitleBarOverlay() {}, setBackgroundColor() {} };
const electron = { app: { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName() {}, setPath() {}, on() {}, getPath: () => tmp, whenReady: () => Promise.resolve(), setAppUserModelId() {}, setLoginItemSettings() {}, isPackaged: true, getVersion: () => '3.0.0' },
  ipcMain: { handle: (n, f) => { H[n] = (...a) => f({}, ...a); } }, BrowserWindow: function () { return win; }, dialog: {}, shell: { openExternal: (u) => { opened.push(u); return Promise.resolve(); } }, safeStorage: { isEncryptionAvailable: () => false },
  Tray: function () { this.setToolTip = () => {}; this.on = () => {}; this.setContextMenu = () => {}; }, Menu: { buildFromTemplate: (t) => t },
  Notification: class extends EE { static isSupported() { return false; } }, nativeImage: { createFromPath: () => ({ resize: () => ({}) }) }, clipboard: {}, screen: {} };
const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? electron : orig.call(this, r, ...a); };
const asked = [];
let answer = { tag_name: 'v3.1.0', name: 'Lodestar 3.1.0', html_url: 'https://github.com/someone/lodestar/releases/tag/v3.1.0', body: 'Series follows your theme.\r\n\r\nAchievement bars.', draft: false, prerelease: false }, status = 200, down = false;
const J = (o, s = 200) => ({ ok: s < 400, status: s, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(o) });
global.fetch = async (u, o = {}) => { u = String(u);
  if (/api\.github\.com/.test(u)) { asked.push({ u, h: o.headers || {} }); if (down) throw new Error('offline'); return J(answer, status); }
  return J({}, 404);
};
require(path.join(__dirname, '..', '..', 'main.js'));
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const call = async (n, ...a) => { const r = await H[n](...a); if (!r.ok) throw new Error(r.error); return r.data; };
const told = () => sent.filter((a) => a[0] === 'changed' && a[1].source === 'update');
(async () => {
  ok(!asked.length, 'nothing is asked at the very start, while Lodestar opens');
  await new Promise((r) => setTimeout(r, 900));
  ok(asked.length === 1 && asked[0].u === 'https://api.github.com/repos/someone/lodestar/releases/latest', 'a moment later it asks GitHub for the newest release, once: ' + JSON.stringify(asked.map((a) => a.u)));
  const h = JSON.stringify(asked[0].h);
  ok(!/cookie|authorization|steam|76561/i.test(h) && !h.toLowerCase().includes(require('os').userInfo().username.toLowerCase()) && /Lodestar/.test(h), 'with nothing about you in the request ' + h);
  let st = await call('update-state');
  ok(st.latest === '3.1.0' && st.current === '3.0.0' && st.url === answer.html_url && /Series follows your theme/.test(st.notes), 'a newer version is noticed, with its page and what is new ' + JSON.stringify(st));
  ok(told().length === 1 && told()[0][1].data.latest === '3.1.0', 'and the window is told');
  await call('update-open'); ok(opened.length === 1 && opened[0] === answer.html_url, 'Download opens its GitHub page');

  for (const [tag, want, what] of [['v3.0.0', null, 'the same version'], ['2.9.9', null, 'an older one'], ['v3.0.10', '3.0.10', '3.0.10 (counted as numbers, not letters)'], ['v4', '4', 'a plain v4']]) {
    answer = { ...answer, tag_name: tag }; st = await call('update-check');
    ok(st.latest === want && !st.error, `${what}: ${want ? 'is new' : 'is nothing new'} ` + JSON.stringify(st.latest));
  }
  answer = { ...answer, tag_name: 'v3.2.0', prerelease: true }; st = await call('update-check'); ok(st.latest === null, 'a test release is not offered');
  answer = { ...answer, tag_name: 'v3.2.0', prerelease: false, html_url: 'https://evil.example/download.exe' }; st = await call('update-check');
  opened.length = 0; await call('update-open');
  ok(st.latest === '3.2.0' && st.url === 'https://github.com/someone/lodestar/releases/latest' && opened[0] === st.url, 'a link that leads anywhere but GitHub is not used: ' + opened[0]);
  answer = { ...answer, html_url: 'https://github.com/someone/lodestar/releases/tag/v3.2.0' };

  status = 404; st = await call('update-check'); ok(st.latest === null && !st.error && st.checked, 'no releases yet: nothing to say, and no error');
  status = 200; down = true; const before = told().length; st = await call('update-check');
  ok(st.error && /GitHub/.test(st.error) && st.latest === null, 'offline: the check says it could not reach GitHub ' + JSON.stringify(st.error));
  down = false; st = await call('update-check'); ok(st.latest === '3.2.0' && !st.error, 'and the next check works again');
  ok(told().length > before, 'every answer reaches the window');
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
