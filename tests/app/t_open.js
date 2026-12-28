// When does the Lodestar window open? Runs main.js with a pretend window, so nothing here depends on timing luck.
// (tests/real/t_open.js checks the same thing on the real app, from the outside.)
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAIN = path.join(__dirname, '..', '..', 'main.js'), ARGV = process.argv.slice();
const noop = () => {};

let env = null;   // what the pretend Electron recorded for the run in progress
class Win extends EE {
  constructor(opts) {
    super();
    this.opts = opts; this.visible = opts.show !== false; this.shows = 0;
    const wc = this.webContents = new EE();
    Object.assign(wc, { captures: [], sent: [], send: (...a) => wc.sent.push(a), executeJavaScript: async () => env.may, isLoading: () => false, getURL: () => 'file:///index.html', setWindowOpenHandler: noop,
      capturePage: (rect) => new Promise((done, fail) => wc.captures.push({ rect, done, fail })) });
    env.wins.push(this);
  }
  show() { this.shows++; if (!this.visible) { this.visible = true; this.emit('show'); } }
  hide() { if (this.visible) { this.visible = false; this.emit('hide'); } }
  destroy() { this.gone = true; this.visible = false; this.emit('closed'); }
  getNormalBounds() { return { x: 40, y: 50, width: 1000, height: 700 }; }
  isMaximized() { return !!this.max; }
  maximize() { this.max = true; }
  isVisible() { return this.visible; }
  isDestroyed() { return !!this.gone; }
  isMinimized() { return false; }
  isFocused() { return false; }
  // the title bar's close button; true when the window really closes instead of going to the tray
  pressClose() { let stopped = false; this.emit('close', { preventDefault: () => { stopped = true; } }); if (!stopped) this.visible = false; return !stopped; }
}
Object.assign(Win.prototype, { setFullScreen(on) { this.full = on; if (on && !this.visible) this.show(); }, isFullScreen() { return !!this.full; }, setTitleBarOverlay(o) { this.bar = o; } });
for (const m of ['focus', 'restore', 'loadFile', 'removeMenu', 'flashFrame', 'setBackgroundColor', 'setBounds', 'setAlwaysOnTop', 'setIgnoreMouseEvents', 'showInactive']) Win.prototype[m] = noop;

const image = { resize: () => image, isEmpty: () => true, toPNG: () => Buffer.alloc(0) };
const electron = () => ({
  app: Object.assign(new EE(), { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName: noop, setPath: noop, getPath: () => env.dir, getAppPath: () => env.dir, whenReady: () => Promise.resolve(), setAppUserModelId: noop, setLoginItemSettings: noop, getVersion: () => '0', isPackaged: false, quit: noop, exit: noop }),
  ipcMain: { handle: (n, fn) => { env.ipc[n] = fn; }, on: noop }, BrowserWindow: Win, dialog: {}, clipboard: {}, session: {},
  shell: { openExternal: async () => {}, readShortcutLink: () => { throw new Error('none'); }, writeShortcutLink: () => true },
  safeStorage: { isEncryptionAvailable: () => false }, Menu: { buildFromTemplate: (t) => t, setApplicationMenu: noop },
  Tray: class extends EE { setToolTip() {} setContextMenu() {} }, Notification: class extends EE { show() {} static isSupported() { return false; } },
  nativeImage: { createFromPath: () => image, createFromDataURL: () => image, createEmpty: () => image },
  screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
});
const load = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? env.electron : load.call(this, r, ...a); };
global.fetch = async () => { throw new Error('offline'); };

// Starts main.js afresh and hands back its window.
async function start(args = []) {
  env = { wins: [], ipc: {}, may: { view: 'lib' }, quit: 0, dir: fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-open-')) };
  env.electron = electron();
  process.env.LODESTAR_DATA_DIR = env.dir; process.env.USERPROFILE = env.dir; process.env.APPDATA = path.join(env.dir, 'appdata');
  process.env.LODESTAR_STEAM_DIR = path.join(env.dir, 'no-steam'); process.env.LODESTAR_FAKE_STEAM = 'stopped';
  process.env.LODESTAR_LEGACY_ADDER_CONFIG = path.join(env.dir, 'none.json'); process.env.AM_SYNC_DELAY = '999999999';
  process.argv = [...ARGV, ...args];
  for (const k of Object.keys(require.cache)) if (!k.includes('node_modules')) delete require.cache[k];
  require(MAIN);
  await sleep(60);
  return env.wins[0];
}

(async () => {
  let w = await start();
  ok(w && !w.visible && w.opts.paintWhenInitiallyHidden, 'the window starts hidden while its page loads');
  w.webContents.emit('dom-ready'); await sleep(20);
  ok(w.webContents.captures.length === 1 && !w.visible, 'when the page is ready it asks for a capture, which makes a hidden window draw');
  w.webContents.captures[0].done(image); await sleep(20);
  ok(w.visible && w.shows === 1, 'the window opens once its first screen is drawn');
  await sleep(1600);
  ok(w.shows === 1, 'and is not shown a second time by the time limit');

  w = await start();
  await sleep(1100);
  ok(!w.visible, 'a busy PC: still waiting after about a second');
  await sleep(700);
  ok(w.visible, 'a busy PC: it opens after 1.5 seconds even if nothing is drawn yet');

  w = await start();
  w.webContents.emit('dom-ready'); await sleep(20);
  w.webContents.captures[0].fail(new Error('no capture')); await sleep(20);
  ok(w.visible, 'a capture that fails opens the window too');

  w = await start();
  w.webContents.emit('dom-ready'); await sleep(20);
  env.electron.app.emit('second-instance', {}, []); await sleep(20);
  ok(w.visible, 'starting Lodestar again while it loads opens the window at once');
  w.pressClose();
  w.webContents.captures[0].done(image); await sleep(1600);
  ok(!w.visible, 'closing it to the tray right away sticks: the late first drawing does not bring it back');

  w = await start(['--hidden']);
  w.webContents.emit('dom-ready'); await sleep(1700);
  ok(!w.visible && !w.webContents.captures.length, 'starting with Windows stays in the tray');
  ok(w.opts.paintWhenInitiallyHidden === false, 'where its page is told that nobody sees it');
  env.electron.app.emit('second-instance', {}, []); await sleep(20);
  ok(w.visible, 'and opens when Lodestar is started again');

  w = await start();
  ok(!w.pressClose(), 'the close button keeps Lodestar in the tray');
  env.electron.app.emit('before-quit', { preventDefault: noop });   // any app.quit(), not only the tray's Quit
  ok(w.pressClose(), 'but once Lodestar is told to quit, its window closes for good');

  // big picture mode
  const big = (on) => env.ipc['win-big']({}, on), theme = () => env.ipc['win-chrome']({}, { symbol: '#abcdef', bg: '#101010' });
  w = await start(); w.show(); await theme(); await big(true);
  ok(w.full && w.bar.height === 1 && w.bar.symbolColor === '#00000000', "big picture mode fills the screen, without Windows' buttons on top");
  await theme(); ok(w.bar.height === 1, 'also when the theme changes in there');
  await big(false); ok(!w.full && w.bar.height === 40 && w.bar.symbolColor === '#abcdef', 'and closing it brings the window and its buttons back');
  w = await start(['--hidden']); await big(true); ok(!w.visible && !w.full, 'waiting in the tray, it stays there'); w.show(); ok(w.full, 'and fills the screen once you open it');
  w = await start(['--hidden']); await big(true); await big(false); w.show(); ok(!w.full, 'unless it was closed again before');

  // light on the PC: after a while in the tray the page goes, and comes back where it was
  process.env.AM_WIN_REST_MS = '150';
  w = await start(); w.webContents.emit('dom-ready'); await sleep(20); w.webContents.captures[0].done(image); await sleep(20);
  w.max = true; w.pressClose(); await sleep(40); ok(!w.gone && !w.visible, 'closed to the tray, the page stays a little, in case you come right back');
  await sleep(250); ok(w.gone && !env.quit, 'then it goes, and Lodestar keeps running');
  env.electron.app.emit('second-instance', {}, []); await sleep(20); let n = env.wins[1];
  ok(env.wins.length === 2 && n.opts.width === 1000 && n.opts.x === 40 && n.opts.paintWhenInitiallyHidden, 'opening Lodestar makes a new one, in the same place and size');
  ok(n.opts.webPreferences.additionalArguments.includes('--wake=lib'), 'on the page you left'); ok(!n.visible, 'not before there is something to see'); n.webContents.emit('dom-ready'); await sleep(20); n.webContents.captures[0].done(image); await sleep(20); ok(n.visible && n.max, 'and then it shows, as big as it was');
  await sleep(300); ok(!n.gone, 'an open window is never closed');
  env.may = false; n.pressClose(); await sleep(300); ok(!n.gone, 'nor one with something unfinished in it'); env.may = { view: 'hub' }; await sleep(300); ok(n.gone, 'that goes once it is done');
  w = await start(['--hidden']); await sleep(300); ok(w.gone, 'started with Windows, it goes as well'); env.electron.app.emit('second-instance', {}, []); await sleep(1600); ok(env.wins[1] && env.wins[1].visible, 'and opens when you want it, though Windows started it hidden');
  w = await start(); w.show(); w.emit('blur'); ok(w.webContents.sent.some((a) => a[0] === 'front' && a[1] === false), 'the page hears that another program is in front'); w.emit('focus'); ok(w.webContents.sent.at(-1)[0] === 'front' && w.webContents.sent.at(-1)[1] === true, 'and that you are back');
  process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
