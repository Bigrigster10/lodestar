// The setup file people download: install, update and uninstall, silently, with a pretend program under a name of its own.
// Everything that could touch a real Lodestar (program name, folder, registry key, shortcuts, data folder) comes from that name.
const fs = require('fs'), os = require('os'), path = require('path'), { spawn, spawnSync } = require('child_process');
if (!process.env.NODE_PRESERVE_SYMLINKS) {   // through a short path, like the real build (see setup.js)
  const r = require('../../setup').viaShortPath('tests/real/t_setup.js'); process.exit(r.status ?? 1);
}
const ROOT = path.join(__dirname, '..', '..'), pkg = require(path.join(ROOT, 'package.json'));
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const NAME = 'Lodestar Setup Test', ID = 'app.lodestar.setuptest', RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-setup-')), dest = path.join(process.env.LOCALAPPDATA, 'Programs', 'lodestar-setup-test')   // where it goes by itself, after the name in package.json
  , data = path.join(process.env.APPDATA, NAME);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (f()) return true; return false; };
const reg = (...a) => spawnSync('reg', a, { encoding: 'utf8', windowsHide: true, env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
const has = (f) => fs.existsSync(path.join(dest, f)), read = (f) => { try { return fs.readFileSync(path.join(dest, f), 'utf8'); } catch { return ''; } };
const startMenu = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', NAME + '.lnk');

const OFF = path.join(data, 'no-lookups.txt');
/** Clicks through the setup file like a person, on a desktop nobody sees (page.ps1). */
function byHand(file, tick, ...more) {
  const r = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'page.ps1'), '-Setup', file, '-Tick', tick, ...more], { encoding: 'utf8', windowsHide: true, timeout: 200000 });
  try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch { throw new Error('page.ps1: ' + (r.stderr || r.stdout || r.error)); }
}

async function setup(version, extra) {
  const at = path.join(tmp, version), app = path.join(at, 'app'), { afterPack, extraFiles, files, ...build } = pkg.build;
  fs.mkdirSync(path.join(app, 'resources'), { recursive: true });
  fs.copyFileSync(path.join(process.env.SystemRoot, 'System32', 'where.exe'), path.join(app, NAME + '.exe'));
  fs.writeFileSync(path.join(app, 'resources', 'version.txt'), version); fs.writeFileSync(path.join(app, 'resources', extra), 'x');
  const mine = { ...build, appId: ID, productName: NAME, electronVersion: '33.4.11', directories: { output: path.join(at, 'out'), buildResources: ROOT }, win: { ...build.win, target: 'nsis', icon: path.join(ROOT, 'icon.ico') }, nsis: { ...build.nsis, runAfterFinish: false, include: path.join(ROOT, build.nsis.include), createDesktopShortcut: false } };
  fs.writeFileSync(path.join(at, 'package.json'), JSON.stringify({ name: 'lodestar-setup-test', version, description: 'test', author: 'test', main: 'x.js', build: mine }));
  const { build: run, Platform, Arch } = require('electron-builder');
  await run({ projectDir: at, prepackaged: app, targets: Platform.WINDOWS.createTarget('nsis', Arch.x64), publish: 'never' });
  return path.join(at, 'out', fs.readdirSync(path.join(at, 'out')).find((f) => f.endsWith('.exe')));
}

(async () => {
  const n = pkg.build.nsis;
  ok(n && n.oneClick !== false && n.perMachine !== true, 'a double-click installs it, for this Windows user only, without asking for an administrator');
  ok(n && !n.deleteAppDataOnUninstall, 'uninstalling is not set to delete your data');
  ok(n && n.createDesktopShortcut !== false && n.createStartMenuShortcut !== false, 'it makes the desktop and Start menu shortcuts');
  ok(!!pkg.scripts.setup, 'npm run setup builds it');
  if (!n || !n.include) throw new Error('no setup file yet');
  const policy = require('../../privacy-text').write();
  ok(!/[|*#`]|\]\(/.test(policy) && /Look things up online/.test(policy) && /- Steam\. What is sent: /.test(policy), 'the privacy policy reads well as plain text');
  const one = await setup('1.0.0', 'only-in-1.txt'), two = await setup('2.0.0', 'only-in-2.txt');
  ok(/^Lodestar-Setup-1\.0\.0\.exe$/.test(path.basename(one)), 'the file has a clear name: ' + path.basename(one));

  fs.rmSync(OFF, { force: true });   // left behind when a run was stopped halfway
  fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(path.join(data, 'settings.json'), 'mine');
  const r = spawnSync(one, ['/S'], { windowsHide: true, timeout: 120000 });
  ok(r.status === 0 && read('resources/version.txt') === '1.0.0' && has(NAME + '.exe'), 'it installs');
  ok(has(`Uninstall ${NAME}.exe`), 'with an uninstaller');
  ok(!fs.existsSync(OFF), 'a silent install says nothing about looking things up online');
  ok(fs.existsSync(startMenu), 'and a Start menu entry');
  const entry = reg('query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', '/s', '/f', NAME, '/d').stdout;
  ok(entry.includes(NAME), "it's listed in Windows' installed apps");

  // an update, while the program runs
  const other = path.join(tmp, 'running'); fs.mkdirSync(other); fs.copyFileSync(process.execPath, path.join(other, NAME + '.exe'));
  const busy = spawn(path.join(other, NAME + '.exe'), ['-e', 'setInterval(()=>{},1000)'], { windowsHide: true, stdio: 'ignore' });
  let ended = false; busy.on('exit', () => { ended = true; });
  reg('add', RUN, '/v', ID, '/d', 'test', '/f');
  await sleep(500);
  const up = spawn(two, ['/S'], { windowsHide: true, stdio: 'ignore' }); let code = null; up.on('exit', (c) => { code = c; });
  await until(() => code !== null, 120000);
  ok(code === 0 && ended, 'an update closes the running program first');
  ok(read('resources/version.txt') === '2.0.0' && has('resources/only-in-2.txt') && !has('resources/only-in-1.txt'), 'and replaces the old version, in the same folder, with nothing left over');
  ok(fs.readFileSync(path.join(data, 'settings.json'), 'utf8') === 'mine', 'your data is untouched');
  ok(reg('query', RUN, '/v', ID).status === 0, 'and so is Start with Windows');
  ok(fs.existsSync(startMenu), 'the Start menu entry is still there');

  // by hand: one page with the privacy policy and a tick box
  const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
  fs.rmSync(path.join(dest, 'resources', 'version.txt'));
  let h = byHand(two, 'keep', '-Cancel');
  ok(h.page && h.ended && !has('resources/version.txt') && !fs.existsSync(OFF), 'opened by hand it shows a page first, and Cancel there changes nothing');
  ok(h.policy && h.policy.replace(/\r\n/g, '\n').trim() === policy.trim(), `the whole privacy policy is on it (${(h.policy || '').length} characters)`);
  ok(h.ticked === true && h.buttons.some((b) => /Install/.test(b)) && h.labels.some((l) => /change this in Settings/.test(l)), 'with "Look things up online" ticked, what that means, and an Install button: ' + JSON.stringify(h.buttons));
  h = byHand(two, '0', '-Picture', path.join(out, 'setup-page.bmp'));
  ok(h.code === 0 && read('resources/version.txt') === '2.0.0' && fs.existsSync(OFF), 'without the tick it installs, and leaves word for Lodestar');
  const silently = spawnSync(two, ['/S'], { windowsHide: true, timeout: 120000 });
  ok(silently.status === 0 && fs.existsSync(OFF), 'a silent update keeps your choice');
  h = byHand(two, 'keep');
  ok(h.ticked === false && h.code === 0 && fs.existsSync(OFF), 'the next time the box shows what you chose');
  h = byHand(two, '1');
  ok(h.code === 0 && !fs.existsSync(OFF), 'and ticking it takes the word back');
  ok(fs.readFileSync(path.join(data, 'settings.json'), 'utf8') === 'mine', 'your settings are untouched by all that');

  spawnSync(path.join(dest, `Uninstall ${NAME}.exe`), ['/S'], { windowsHide: true, timeout: 120000 });
  ok(await until(() => !fs.existsSync(dest)), 'uninstalling removes the program' + (fs.existsSync(dest) ? ', but left: ' + (fs.readdirSync(dest).join(', ') || 'an empty folder') : ''));
  ok(await until(() => !fs.existsSync(startMenu)), 'and the Start menu entry');
  ok(await until(() => reg('query', RUN, '/v', ID).status !== 0), 'and Start with Windows, so nothing points at a program that is gone');
  ok(!reg('query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall', '/s', '/f', NAME, '/d').stdout.includes(NAME), "and its line in Windows' installed apps");
  ok(fs.readFileSync(path.join(data, 'settings.json'), 'utf8') === 'mine', 'your data stays, for when you install it again');
})().catch((e) => { console.log('FAIL', e.message.slice(0, 200) + ' … ' + e.message.slice(-900)); process.exitCode = 1; }).finally(() => {
  if (fs.existsSync(path.join(dest, `Uninstall ${NAME}.exe`))) spawnSync(path.join(dest, `Uninstall ${NAME}.exe`), ['/S', '_?=' + dest], { windowsVerbatimArguments: true, windowsHide: true, timeout: 60000 });
  spawnSync('reg', ['delete', RUN, '/v', ID, '/f'], { windowsHide: true });
  for (const d of [data, dest, tmp]) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* Windows clears the temp folder */ }
  process.exit();
});
