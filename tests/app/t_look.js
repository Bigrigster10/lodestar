// Which look does Lodestar start with? Runs main.js with a pretend Electron and reads what it hands to the page.
// Matters most on the first start after an upgrade, when settings come from two earlier apps at once.
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAIN = path.join(__dirname, '..', '..', 'main.js'), noop = () => {};

let env = null;
class Win extends EE {
  constructor(opts) { super(); this.opts = opts; this.webContents = Object.assign(new EE(), { send: noop, isLoading: () => false, getURL: () => '', setWindowOpenHandler: noop, capturePage: async () => image }); env.wins.push(this); }
  isVisible() { return false; } isDestroyed() { return false; } isMinimized() { return false; } isFocused() { return false; }
}
for (const m of ['show', 'hide', 'focus', 'restore', 'loadFile', 'removeMenu', 'flashFrame', 'setTitleBarOverlay', 'setBackgroundColor', 'setBounds', 'setAlwaysOnTop', 'setIgnoreMouseEvents', 'showInactive']) Win.prototype[m] = noop;
const image = { resize: () => image, isEmpty: () => true, toPNG: () => Buffer.alloc(0) };
const electron = () => ({
  app: Object.assign(new EE(), { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName: noop, setPath: noop, getPath: () => env.dir, getAppPath: () => env.dir, whenReady: () => Promise.resolve(), setAppUserModelId: noop, setLoginItemSettings: noop, getVersion: () => '0.0.0', quit: noop, isPackaged: false }),
  ipcMain: { handle: (n, f) => { env.H[n] = (...a) => f({}, ...a); }, on: noop }, BrowserWindow: Win, dialog: {}, clipboard: {}, session: {},
  shell: { openExternal: async () => {}, readShortcutLink: () => { throw new Error('none'); }, writeShortcutLink: () => true },
  safeStorage: { isEncryptionAvailable: () => false }, Menu: { buildFromTemplate: (t) => t, setApplicationMenu: noop },
  Tray: class extends EE { setToolTip() {} setContextMenu() {} }, Notification: class extends EE { show() {} static isSupported() { return false; } },
  nativeImage: { createFromPath: () => image, createFromDataURL: () => image, createEmpty: () => image },
  screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
});
const load = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? env.electron : load.call(this, r, ...a); };
global.fetch = async () => { throw new Error('offline'); };

// Starts main.js on a data folder (a new one by default) and returns the settings it ended up with and what the page was handed.
async function start({ dir, settings, adder } = {}) {
  const fresh = !dir;
  dir = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-look-'));
  const old = path.join(dir, 'old-adder.json');
  if (fresh && settings) fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(settings));
  if (fresh && adder !== undefined) fs.writeFileSync(old, typeof adder === 'string' ? adder : JSON.stringify(adder));
  env = { wins: [], dir, H: {} };
  env.electron = electron();
  process.env.LODESTAR_DATA_DIR = dir; process.env.USERPROFILE = dir; process.env.APPDATA = path.join(dir, 'appdata');
  process.env.LODESTAR_STEAM_DIR = path.join(dir, 'no-steam'); process.env.LODESTAR_FAKE_STEAM = 'stopped';
  process.env.LODESTAR_LEGACY_ADDER_CONFIG = old; process.env.AM_SYNC_DELAY = '999999999';
  for (const k of Object.keys(require.cache)) if (!k.includes('node_modules')) delete require.cache[k];
  require(MAIN);
  await sleep(40);
  const prefs = (await env.H['prefs-get']()).data, arg = (env.wins[0].opts.webPreferences.additionalArguments || []).find((a) => a.startsWith('--look='));
  let look = null;
  try { look = JSON.parse(decodeURIComponent(arg.slice(7))); } catch {}
  return { dir, prefs, arg, look, H: env.H };
}
const tracker = (prefs = {}) => ({ closeToTray: true, prefs: { theme: 'constellation', motion: 'system', accent: 'gold', ...prefs } });

(async () => {
  let r = await start();
  ok(r.prefs.theme === 'galaxy' && r.prefs.motion === 'system' && r.prefs.startIn === 'hub', `someone new: Galaxy, animations follow Windows, opens on the home menu (${r.prefs.theme}, ${r.prefs.motion}, ${r.prefs.startIn})`);
  ok(r.look && r.look.theme === 'galaxy' && r.look.motion === 'system' && r.look.startIn === 'hub', 'the window is made with that look, so the page never has to guess ' + JSON.stringify(r.look));

  // The separate games adder always moved its sky unless told not to, whatever Windows says. The tracker followed Windows.
  r = await start({ settings: tracker(), adder: { api_key: '', motion: true } });
  ok(r.prefs.motion === 'full' && r.look.motion === 'full', `upgrading from both apps: the sky that moved in the games adder keeps moving (${r.prefs.motion})`);
  ok(r.prefs.theme === 'galaxy' && r.look.theme === 'galaxy', 'and the old default theme becomes Galaxy');
  const again = await start({ dir: r.dir });
  ok(again.prefs.motion === 'full' && JSON.parse(fs.readFileSync(path.join(r.dir, 'settings.json'), 'utf8')).prefs.motion === 'full', 'that choice is saved');
  await again.H['prefs-set']({ motion: 'system', theme: 'constellation' });
  r = await start({ dir: r.dir });
  ok(r.prefs.motion === 'system' && r.prefs.theme === 'constellation', `it only happens once: a later change in Settings stays (${r.prefs.motion}, ${r.prefs.theme})`);

  r = await start({ settings: tracker(), adder: { motion: false } });
  ok(r.prefs.motion === 'reduced', `animations switched off in the games adder stay off (${r.prefs.motion})`);
  r = await start({ settings: tracker({ motion: 'reduced' }), adder: { motion: true } });
  ok(r.prefs.motion === 'reduced', `animations switched off in the tracker stay off (${r.prefs.motion})`);
  r = await start({ settings: tracker({ motion: 'full', theme: 'paper' }), adder: { motion: false } });
  ok(r.prefs.motion === 'full' && r.prefs.theme === 'paper' && r.look.theme === 'paper', `a theme and animations picked on purpose stay (${r.prefs.theme}, ${r.prefs.motion})`);
  r = await start({ settings: { ...tracker({ theme: 'galaxy' }), galaxyDefault: true }, adder: { motion: true } });
  ok(r.prefs.motion === 'full', `someone who already started an earlier Lodestar gets it too (${r.prefs.motion})`);
  for (const [what, adder] of [['no animation setting', { api_key: '' }], ['a strange one', { motion: 'yes' }], ['a damaged file', '{oops'], ['something else entirely', '[1,2]']]) {
    r = await start({ settings: tracker(), adder });
    ok(r.prefs.motion === 'system', `old games adder with ${what}: keeps following Windows (${r.prefs.motion})`);
  }

  // It travels as a command line argument: anything in the settings file must come through, and nothing big or private may.
  r = await start({ settings: { ...tracker({ theme: 'paper', themeAccents: { paper: 'a "quoted" %20 & ünï' }, favs: Array(5000).fill('local:D:/Games/Secret Game'), startIn: 'adder', compact: true }), galaxyDefault: true } });
  ok(r.look && r.look.themeAccents.paper === 'a "quoted" %20 & ünï' && r.look.startIn === 'adder' && r.look.compact === true, 'odd characters arrive as they are');
  ok(r.arg && /^[\x21-\x7e]+$/.test(r.arg) && !/["\\]/.test(r.arg) && r.arg.length < 1000 && !/Secret/.test(r.arg), `and only the look goes along, not your games (${r.arg && r.arg.length} letters)`);
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL crashed:', e && e.stack); process.exit(1); });
