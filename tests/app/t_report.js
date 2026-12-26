// The scan report is made to be sent to someone else: it says what's needed to help, and nothing about who sent it.
process.env.AM_SGDB_GAP = '5'; process.env.AM_LOCAL_MS = '999999'; process.env.AM_ONLINE_MS = '999999'; process.env.AM_PLAY_MS = '999999'; process.env.AM_EMU_MS = '999999'; process.env.AM_EMU_FAST_MS = '999999';
process.env.LODESTAR_STEAM_DIR = require('path').join(__dirname, 'no-steam');   // not there: never look at a real one
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'am-')), H = {}, sent = [];
process.env.APPDATA = path.join(tmp, 'Roaming'); process.env.LOCALAPPDATA = path.join(tmp, 'Local'); process.env.USERPROFILE = path.join(tmp, 'me'); delete process.env.PROGRAMDATA; delete process.env.PUBLIC;
for (const d of [process.env.APPDATA, process.env.LOCALAPPDATA, process.env.USERPROFILE]) fs.mkdirSync(d, { recursive: true });
const win = { webContents: { on: (n, f) => { if (n === 'console-message') pageSays = f; }, send: (...a) => sent.push(a), isLoading: () => false }, on() {}, loadFile() {}, isDestroyed: () => false, isVisible: () => true, isFocused: () => true, hide() {}, show() {}, focus() {}, isMinimized: () => false };
const electron = { app: { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName() {}, setPath() {}, on() {}, getPath: () => tmp, whenReady: () => Promise.resolve(), setAppUserModelId() {}, setLoginItemSettings() {}, isPackaged: true },
  ipcMain: { handle: (n, f) => { H[n] = (...a) => f({}, ...a); } }, BrowserWindow: function () { return win; }, dialog: {}, shell: {}, safeStorage: { isEncryptionAvailable: () => false },
  Tray: function () { this.setToolTip = () => {}; this.on = () => {}; this.setContextMenu = () => {}; }, Menu: { buildFromTemplate: (t) => t },
  Notification: class extends EE { static isSupported() { return false; } }, nativeImage: { createFromPath: () => ({ resize: () => ({}) }) }, clipboard: {}, screen: {} };
electron.app.getVersion = () => '3.0.0';
const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? electron : orig.call(this, r, ...a); };
let pageSays = () => {};
const searches = [];
const J = (o, s = 200) => ({ ok: s < 400, status: s, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(o) });
global.fetch = async (u) => { u = String(u);
  if (/storesearch/.test(u)) { searches.push(decodeURIComponent(u.split('term=')[1])); if (/Digging/i.test(u)) return J({ total: 2, items: [{ type: 'app', id: 9999, name: 'A Game About Digging A Hole Demo' }, { type: 'app', id: 2904890, name: 'A Game About Digging A Hole' }] }); return J({ total: 1, items: [{ type: 'app', id: 1, name: 'Something Else Entirely' }] }); }
  if (/GetSchemaForGame.*appid=2904890/.test(u)) return J({ game: { availableGameStats: { achievements: [{ name: 'ACH_DIG_10', displayName: 'Ten Meters Down', description: 'Dig 10 m', icon: 'https://cdn.steamstatic.com/i.jpg', icongray: 'https://cdn.steamstatic.com/g.jpg' }, { name: 'ACH_GOLD', displayName: 'Gold Rush', description: 'Find gold' }, { name: 'ACH_END', displayName: 'The Bottom', description: 'Reach the bottom', hidden: 1 }] } } });
  if (/GetGlobalAchievementPercentages.*gameid=2904890/.test(u)) return J({ achievementpercentages: { achievements: [{ name: 'ACH_DIG_10', percent: '81.5' }, { name: 'ACH_GOLD', percent: '40.1' }, { name: 'ACH_END', percent: '12.3' }] } });
  if (/GetOwnedGames/.test(u)) return J({ response: { games: [{ appid: 1, name: 'x', playtime_forever: 0 }] } });
  return J({}, 404);
};
require(require('path').join(__dirname, '..', '..', 'main.js'));
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const call = async (n, ...a) => { const r = await H[n](...a); if (!r.ok) throw new Error(r.error); return r.data; };
(async () => {
  await new Promise((r) => setTimeout(r, 300));
  const me = process.env.USERPROFILE, lib = path.join(me, 'Games'), put = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  put(path.join(lib, 'Digger', 'steam_settings', 'steam_appid.txt'), '2904890');
  put(path.join(lib, 'Digger', 'steam_settings', 'achievements.json'), JSON.stringify([{ name: 'A1', displayName: 'One' }]));
  put(path.join(process.env.APPDATA, 'Goldberg SteamEmu Saves', '2904890', 'achievements.json'), JSON.stringify({ A1: { earned: true, earned_time: 5 } }));
  const odd = path.join(tmp, '76561198000000042', 'Odd'); put(path.join(odd, 'steam_settings', 'steam_appid.txt'), '1');
  await call('set-dirs', [lib, path.dirname(odd)]);
  const secret = 'ABCDEF0123456789ABCDEF0123456789';
  pageSays({}, 1, 'just chatting'); pageSays({}, 3, 'Failed to load resource: net::ERR'); pageSays({}, 3, 'Report test: cannot read x of undefined at https://api.steampowered.com/a?key=' + secret + '&b=1 ' + path.join(me, 'x.js'));
  const rep = await call('scan-report');
  ok(/Lodestar 3\.0\.0/.test(rep), 'says which version it is');
  ok(/Windows|win32|linux|darwin/i.test(rep.split('\n').slice(0, 8).join('\n')) && /Connected: /.test(rep), 'the system, and which platforms are connected (only their names)');
  ok(/Digger/.test(rep), 'still lists the games');
  ok(!rep.toLowerCase().includes(me.toLowerCase()) && /%USERPROFILE%[\\/]Games/.test(rep), 'your Windows user folder is left out of every path');
  ok(!rep.includes('76561198000000042') && /\[Steam ID\]/.test(rep), 'and your Steam ID');
  ok(/cannot read x of undefined/.test(rep), 'errors since the start are in it');
  ok(!rep.includes(secret), 'without any key in them');
  ok(!/just chatting|Failed to load resource/.test(rep), 'but not every picture that was missing');
  for (let i = 0; i < 60; i++) pageSays({}, 3, 'again ' + i);
  const n = ((await call('scan-report')).match(/again \d+/g) || []).length; ok(n > 0 && n <= 20, 'only the newest are kept: ' + n);
  process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
