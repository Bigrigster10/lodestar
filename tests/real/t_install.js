// The installer (install.js), with a pretend build and throwaway folders: a first install, the same version again, an
// upgrade, and what happens while Lodestar is running. The shortcut is made by the real Electron. No window opens.
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const asar = require('@electron/asar'), { install, installWhenClosed, shortcut, versionOf } = require('../../install.js');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-inst-')), programs = path.join(base, 'Programs');
const w = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); };
const dest = path.join(programs, 'Lodestar'), folders = () => fs.readdirSync(programs).sort().join(', ');
const says = (f) => { try { f(); return ''; } catch (e) { return e.message; } };

(async () => {
  const build = async (version, mark) => {
    const dir = path.join(base, 'build-' + mark), src = path.join(base, 'src-' + mark);
    w(path.join(src, 'package.json'), JSON.stringify({ name: 'lodestar', version }));
    w(path.join(dir, 'Lodestar.exe'), 'exe ' + mark);
    w(path.join(dir, 'locales', 'en-US.pak'), mark);
    fs.mkdirSync(path.join(dir, 'resources'));
    await asar.createPackage(src, path.join(dir, 'resources', 'app.asar'));
    return dir;
  };
  const a = await build('3.0.0', 'a'), b = await build('3.0.0', 'b'), c = await build('3.1.0', 'c'), d = await build('3.2.0', 'd');
  const exe = (dir = dest) => fs.readFileSync(path.join(dir, 'Lodestar.exe'), 'utf8');

  ok(/Build Lodestar first/.test(says(() => install({ from: path.join(base, 'nothing'), programs }))) && !fs.existsSync(programs), "without a build it says so and doesn't touch anything");
  let r = install({ from: a, programs });
  ok(r.version === '3.0.0' && exe() === 'exe a' && fs.readFileSync(path.join(dest, 'locales', 'en-US.pak'), 'utf8') === 'a' && folders() === 'Lodestar' && !r.old, 'a first install: ' + folders());
  w(path.join(dest, 'leftover.txt'), 'from an earlier build');
  r = install({ from: b, programs });
  ok(exe() === 'exe b' && !fs.existsSync(path.join(dest, 'leftover.txt')) && folders() === 'Lodestar', 'the same version again replaces it completely: ' + folders());
  r = install({ from: c, programs });
  ok(r.version === '3.1.0' && exe() === 'exe c' && exe(r.old) === 'exe b' && folders() === 'Lodestar, Lodestar (old version)', 'an upgrade keeps the version before: ' + folders());
  r = install({ from: d, programs });
  ok(exe() === 'exe d' && exe(r.old) === 'exe c' && folders() === 'Lodestar, Lodestar (old version)', 'the next upgrade keeps only the one before it');
  fs.rmSync(path.join(dest, 'resources'), { recursive: true });
  w(path.join(dest, 'Lodestar.exe'), 'the first Lodestar, a Python program');
  r = install({ from: a, programs });
  ok(exe() === 'exe a' && /Python/.test(exe(r.old)), 'a Lodestar of another kind counts as a different version');

  // ---- while it's running: a real program that runs from the installed folder
  if (process.platform === 'win32') {
    const { spawn } = require('child_process');
    fs.copyFileSync(process.execPath, path.join(dest, 'Lodestar.exe'));
    const run = spawn(path.join(dest, 'Lodestar.exe'), ['-e', 'console.log(1); setInterval(() => {}, 1000)'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    await new Promise((y) => run.stdout.once('data', y));
    const msg = says(() => install({ from: c, programs }));
    ok(/^Lodestar is running\. Quit it from its tray icon/.test(msg) && versionOf(dest) === '3.0.0' && fs.existsSync(path.join(dest, 'Lodestar.exe')) && /Python/.test(exe(r.old)) && folders() === 'Lodestar, Lodestar (old version)', `while Lodestar runs it says so and leaves everything as it is: "${msg}"`);
    const gone = new Promise((y) => run.once('exit', y)), said = [];
    const waiting = installWhenClosed({ from: c, programs, say: (t) => said.push(t), every: 50 });
    await new Promise((y) => setTimeout(y, 400));
    ok(said.length === 1 && /^Lodestar is running\. Quit it from its tray icon \(right-click, Quit\)/.test(said[0]) && /goes on by itself/.test(said[0]) && versionOf(dest) === '3.0.0', "it says so once and waits, and doesn't touch anything: " + said.join(' | '));
    run.kill();
    await gone;
    r = await waiting;
    ok(r.version === '3.1.0' && exe() === 'exe c' && said.length === 1, 'once Lodestar is quit, it goes on by itself');
    const other = await installWhenClosed({ from: path.join(base, 'nothing'), programs, say: (t) => said.push(t), every: 50 }).catch((e) => e.message);
    ok(/Build Lodestar first/.test(other) && said.length === 1, "other problems aren't waited for");

    // ---- a virus scanner or another program is still busy with a file in there
    const busy = spawn(process.execPath, ['-e', 'console.log(1); setTimeout(() => {}, 900)'], { cwd: dest, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    await new Promise((y) => busy.stdout.once('data', y));
    const held = says(() => { r = install({ from: d, programs }); });
    ok(!held && r.version === '3.2.0' && exe() === 'exe d' && folders() === 'Lodestar, Lodestar (old version)', 'it waits a moment for that: ' + (held || folders()));
    // The installer moves folders in a helper process. This gets into those: it refuses a move, or never answers the first time.
    const hook = path.join(base, 'hook.js'), seen = path.join(base, 'hung.txt');
    fs.writeFileSync(hook, `const fs = require('fs'), real = fs.renameSync, { refuse, seen } = JSON.parse(process.env.MOVE_TRICK);
      fs.renameSync = (a, b) => {
        if (refuse && a.endsWith(refuse)) throw Object.assign(new Error('refused'), { code: 'EPERM' });
        if (seen && !(fs.existsSync(seen) ? fs.readFileSync(seen, 'utf8') : '').includes('<' + a + '>')) { fs.appendFileSync(seen, '<' + a + '>'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); }
        return real(a, b);
      };`);
    const tricked = (trick, f) => {
      Object.assign(process.env, { NODE_OPTIONS: '--require ' + JSON.stringify(hook.replace(/\\/g, '/')), MOVE_TRICK: JSON.stringify(trick) });
      try { return f(); } finally { delete process.env.NODE_OPTIONS; delete process.env.MOVE_TRICK; }
    };
    const stuck = tricked({ refuse: '(installing)' }, () => says(() => install({ from: b, programs, patience: 300 })));
    ok(/^Windows wouldn't let the new version be put in place/.test(stuck) && exe() === 'exe d' && !fs.existsSync(dest + ' (replaced)'), 'if that never ends, the installed Lodestar is put back and it says so: ' + stuck);
    const stuck2 = tricked({ refuse: 'Lodestar' }, () => says(() => install({ from: b, programs, patience: 300 })));
    ok(/^Windows wouldn't let the new version be put in place/.test(stuck2) && exe() === 'exe d' && folders() === 'Lodestar, Lodestar (old version)', 'nor does it touch anything when the installed one is held: ' + folders());
    r = install({ from: c, programs });
    ok(r.version === '3.1.0' && exe() === 'exe c' && exe(r.old) === 'exe d', 'the next try works');
    // Right after a program has ended, Windows can hang for good when its folder is moved. Asked again, it does it at once.
    const hung = tricked({ seen }, () => says(() => { r = install({ from: d, programs }); }));
    ok(!hung && exe() === 'exe d' && exe(r.old) === 'exe c' && folders() === 'Lodestar, Lodestar (old version)' && (fs.readFileSync(seen, 'utf8').match(/</g) || []).length === 3, 'a move that Windows never answers is ended and done again: ' + (hung || folders()));
    r = install({ from: c, programs });

    fs.renameSync(dest, dest + ' (replaced)');
    r = install({ from: d, programs });
    ok(exe() === 'exe d' && exe(r.old) === 'exe c' && folders() === 'Lodestar, Lodestar (old version)', 'after a power cut in the middle, the version that was there is used again and kept');
    r = install({ from: c, programs });

    // ---- the shortcut
    const lnk = path.join(base, 'Desktop', 'Lodestar.lnk');
    fs.mkdirSync(path.dirname(lnk));
    ok(shortcut(r.exe, lnk) === lnk && shortcut(r.exe, lnk) === lnk && fs.statSync(lnk).size > 200, 'the shortcut is made, and made again over the old one');
    const look = path.join(base, 'look.js');
    fs.writeFileSync(look, `const { app, shell } = require('electron'); app.setPath('userData', ${JSON.stringify(path.join(base, 'look'))}); app.whenReady().then(() => { console.log('LNK' + JSON.stringify(shell.readShortcutLink(${JSON.stringify(lnk)}))); app.exit(); });`);
    const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
    const got = JSON.parse((/LNK(.+)/.exec(spawnSync(require('electron'), [look], { env, encoding: 'utf8', timeout: 30000 }).stdout) || [0, '{}'])[1]);
    ok(got.target === r.exe && got.cwd === dest && /real artwork/.test(got.description), 'it opens the installed Lodestar ' + JSON.stringify({ target: got.target && path.relative(base, got.target) }));
  }
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
})().catch((e) => { console.log('FAIL crashed:', e && e.stack); process.exit(1); });
