// Installs the built Lodestar (dist\win-unpacked) for this Windows user and puts a shortcut on the desktop.
// Build it first (build.bat), then double-click install.bat or run:  node install.js
//
// It copies first and swaps after, so when something goes wrong the installed Lodestar is still there (or is put back). While
// Lodestar is running it waits until it has been quit. When a different version was installed before, that one
// stays next to it as "Lodestar (old version)" until the next upgrade. Installing the same version again just replaces it.
// This isn't a PowerShell script on purpose: PowerShell looks at every drive when it starts, and hangs when one of them
// doesn't answer.
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');

const ABOUT = 'Add games to Steam with real artwork, and track your achievements';
const remove = (dir) => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });

// Windows doesn't let anyone write to a program while it runs. (It does let you rename its folder, so that's no test.)
function quitFirst(exe) {
  try { fs.closeSync(fs.openSync(exe, 'r+')); } catch (e) {
    if (e.code === 'EBUSY') throw Object.assign(new Error('Lodestar is running. Quit it from its tray icon (right-click, Quit), then run this again.'), { running: true });
  }
}

function versionOf(dir) {
  try { return JSON.parse(require('@electron/asar').extractFile(path.join(dir, 'resources', 'app.asar'), 'package.json')).version; } catch { return null; }
}

// Windows doesn't move a folder while anything uses a file in it, and virus scanners look at new files for a moment. And right
// after a program has ended, moving its folder can hang for good (measured: every time in the first milliseconds, never a
// second later). So a helper does it, and one that doesn't answer is ended and sent again.
const MOVE = 'try { require("fs").renameSync(process.argv[1], process.argv[2]); } catch (e) { console.log(e.code); process.exitCode = 1; }';
function move(a, b, patience) {
  for (const end = Date.now() + patience; ;) {
    const r = spawnSync(process.execPath, ['-e', MOVE, a, b], { timeout: 5000, encoding: 'utf8', windowsHide: true });
    if (r.status === 0 || (fs.existsSync(b) && !fs.existsSync(a))) return;
    const code = (r.stdout || '').trim() || 'no answer';
    if (!['EBUSY', 'EPERM', 'EACCES', 'no answer'].includes(code) || Date.now() > end) throw Object.assign(new Error(code), { code });
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
}

function install({ from, programs, patience = 15000 }) {
  const dest = path.join(programs, 'Lodestar'), fresh = dest + ' (installing)', aside = dest + ' (replaced)', old = dest + ' (old version)';
  if (!fs.existsSync(path.join(from, 'Lodestar.exe'))) throw new Error('Build Lodestar first (build.bat), then run this again.');
  const exe = path.join(dest, 'Lodestar.exe');
  quitFirst(exe);
  if (!fs.existsSync(dest) && fs.existsSync(aside)) move(aside, dest, patience);   // the last try was cut off right in the middle
  remove(fresh);
  remove(aside);
  fs.mkdirSync(programs, { recursive: true });
  try {
    fs.cpSync(from, fresh, { recursive: true });
    quitFirst(exe);   // it could have been started in the meantime
  } catch (e) { remove(fresh); throw e; }
  const version = versionOf(fresh), before = fs.existsSync(dest), upgrade = before && versionOf(dest) !== version;
  try {
    if (before) move(dest, aside, patience);
    try { move(fresh, dest, patience); } catch (e) { if (before) move(aside, dest, patience); throw e; }
  } catch (e) {
    try { remove(fresh); } catch { /* the next try does it */ }
    const now = !before ? '' : fs.existsSync(exe) ? ' Your installed Lodestar is as it was.' : ` Your installed Lodestar is in ${aside} for now.`;
    throw new Error(`Windows wouldn't let the new version be put in place, because something still uses that folder (${e.code}).${now} Close windows that show it and try again in a minute.`);
  }
  try {
    if (upgrade) { remove(old); move(aside, old, patience); } else remove(aside);
  } catch { /* the new version is in place, and that's what counts */ }
  return { exe, version, old: fs.existsSync(old) ? old : null };
}

// The same, but when Lodestar is running it waits until you've quit it.
async function installWhenClosed({ say = console.log, every = 1000, ...what }) {
  for (let told = false; ; told = true) {
    try { return install(what); } catch (e) {
      if (!e.running) throw e;
      if (!told) say('Lodestar is running. Quit it from its tray icon (right-click, Quit) and this goes on by itself.');
      await new Promise((r) => setTimeout(r, every));
    }
  }
}

// Making a Windows shortcut takes Electron, so this same file runs in it for a moment (see the end). No window opens.
function shortcut(exe, lnk = '') {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-install-')), env = { ...process.env, LODESTAR_SHORTCUT: JSON.stringify({ exe, lnk, data }) };
  delete env.ELECTRON_RUN_AS_NODE;
  const r = spawnSync(require('electron'), [__filename], { env, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  remove(data);
  const made = /^shortcut: (.+)$/m.exec(r.stdout || '');
  return made ? made[1].trim() : null;
}

module.exports = { install, installWhenClosed, shortcut, versionOf };

if (process.versions.electron && process.env.LODESTAR_SHORTCUT) {
  const { app, shell } = require('electron'), { exe, lnk, data } = JSON.parse(process.env.LODESTAR_SHORTCUT);
  app.setPath('userData', data);
  app.whenReady().then(() => {
    const file = lnk || path.join(app.getPath('desktop'), 'Lodestar.lnk');
    const done = shell.writeShortcutLink(file, fs.existsSync(file) ? 'replace' : 'create', { target: exe, cwd: path.dirname(exe), icon: exe, iconIndex: 0, description: ABOUT });
    if (done) console.log('shortcut: ' + file);
    app.exit(done ? 0 : 1);
  });
} else if (require.main === module) {
  installWhenClosed({ from: path.join(__dirname, 'dist', 'win-unpacked'), programs: path.join(process.env.LOCALAPPDATA, 'Programs') }).then((done) => {
    console.log(`Installed Lodestar ${done.version} in ${path.dirname(done.exe)}`);
    const lnk = shortcut(done.exe);
    console.log(lnk ? 'Desktop shortcut: ' + lnk : "The desktop shortcut couldn't be made. Right-click Lodestar.exe in that folder and choose Send to, Desktop.");
    if (done.old) console.log('The previous version is still in ' + done.old);
  }).catch((e) => { console.log(e.message); process.exitCode = 1; });
}
