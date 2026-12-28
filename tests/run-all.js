// Runs every Lodestar test suite and prints a summary.
//   node tests/run-all.js            all suites
//   node tests/run-all.js app        only app (main.js) suites      (also: adder, server, ui, real)
// The UI and real-app suites need Playwright (npm install). They run in Electron's own engine, like the app;
// set PW_ENGINE=edge or PW_ENGINE=chromium to run the UI suites in a browser instead.
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), only = process.argv[2];
// Whatever the tests put into the temp folder goes into one folder there, which is deleted at the end.
const TEMP = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-tests-'));
Object.assign(process.env, { TEMP, TMP: TEMP, TMPDIR: TEMP });
process.on('exit', () => { try { fs.rmSync(TEMP, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { console.log('Some test files are still in use: ' + TEMP); } });
const results = [];
// On GitHub, what failed also shows on the build's public page (the full log needs a sign-in).
const tellGitHub = (name, text) => { if (process.env.GITHUB_ACTIONS) console.log(`::error title=${name.replace(/[:,]/g, ' ')}::${text.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A')}`); };
function run(name, file, args = [], cwd = path.dirname(file)) {
  const r = spawnSync(process.execPath, ['--no-warnings', file, ...args], { cwd, encoding: 'utf8', timeout: 600000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const okN = (out.match(/^ok /gm) || []).length, fails = out.split('\n').filter((l) => l.startsWith('FAIL'));
  const crashed = r.status !== 0 && !fails.length;
  results.push({ name, ok: okN, fail: fails.length + (crashed ? 1 : 0) });
  console.log(`${fails.length || crashed ? '✗' : '✓'} ${name}: ${okN} passed${fails.length ? `, ${fails.length} failed` : ''}${crashed ? ' (crashed)' : ''}`);
  for (const f of fails) console.log('    ' + f);
  if (crashed) console.log(out.split('\n').slice(-15).map((l) => '    ' + l).join('\n'));
  if (fails.length || crashed) tellGitHub(name, (fails.length ? fails : out.split('\n').slice(-15)).join('\n'));
}

if (!only || only === 'app') {
  for (const t of ['t_scan', 't_update', 't_lookups', 't_steamart', 't_facts', 't_lengths', 't_storeapp', 't_roms', 't_citron', 't_series', 't_dos', 't_azimuth', 't_addroms', 't_saves', 't_keeper', 't_shops', 't_shopapp', 't_jump', 't_years', 't_party', 't_feat', 't_dig', 't_report', 't_plat', 't_emu', 't_art', 't_big', 't_look', 't_open', 't_play', 't_quit', 't_fresh', 't_hiccup', 't_place', 't_words', 't_shots', 't_drives', 't_family', 't_all', 't_lists', 't_games', 't_homes', 't_finder', 't_finder2', 't_found', 't_found2', 't_found3', 't_small', 't_none', 't_quiet', 't_whose', 't_many', 't_build']) run('app/' + t, path.join(__dirname, 'app', t + '.js'));
}
if (!only || only === 'adder') {
  // The Steam games adder: building blocks, the whole flow against a pretend Steam, and the path through main.js.
  for (const t of ['t_core', 't_flow', 't_ipc', 't_drives']) run('adder/' + t, path.join(__dirname, 'adder', t + '.js'));
}
if (!only || only === 'app') {
  // The Vault's own tests (the Series tab's engine), with Node's test runner: they print "# pass" and "# fail" counts.
  const r = spawnSync(process.execPath, ['--test', ...fs.readdirSync(path.join(__dirname, 'vault')).map((f) => path.join(__dirname, 'vault', f))], { encoding: 'utf8', timeout: 300000 });
  const pass = +((r.stdout || '').match(/^(?:#|ℹ) pass (\d+)/m) || [])[1] || 0, fail = +((r.stdout || '').match(/^(?:#|ℹ) fail (\d+)/m) || [])[1] || (r.status ? 1 : 0);
  results.push({ name: 'vault', ok: pass, fail });
  console.log(`${fail ? '✗' : '✓'} vault (the Series tab's engine): ${pass} passed${fail ? `, ${fail} failed` : ''}`);
  if (fail) tellGitHub('vault', (r.stdout || '').split('\n').filter((l) => /^(✖|not ok)|error:/.test(l.trim())).slice(0, 20).join('\n') || 'failed');
  if (fail) console.log((r.stdout || '').split('\n').filter((l) => /^not ok|error:/.test(l.trim())).slice(0, 10).map((l) => '    ' + l.trim()).join('\n'));
}
if (!only || only === 'server') {
  // The Worker is an ES module that imports ./icon.js, so give it a folder where .js means ES module.
  const w = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-worker-'));
  fs.writeFileSync(path.join(w, 'package.json'), '{"type":"module"}');
  fs.copyFileSync(path.join(ROOT, 'server/src/index.js'), path.join(w, 'worker.mjs'));
  fs.copyFileSync(path.join(ROOT, 'server/src/icon.js'), path.join(w, 'icon.js'));
  const schema = path.join(ROOT, 'server/schema.sql'), worker = path.join(w, 'worker.mjs');
  run('server/t_server', path.join(__dirname, 'server/t_server.mjs'), [worker, schema]);
  run('server/t_e2e (app + server together)', path.join(__dirname, 'server/t_e2e.cjs'), [path.join(ROOT, 'main.js'), worker, schema]);
  run('server/t_migrate (old data folder)', path.join(__dirname, 'server/t_migrate.cjs'), [path.join(ROOT, 'main.js')]);
}
if (!only || only === 'ui') {
  let pw = true;
  try { require.resolve('playwright'); } catch { pw = false; }
  if (!pw) console.log('- ui: skipped (install Playwright: npm install)');
  else {
    // Build the page with a fake window.api (mock2 = base app, mock3 = adds community + connected Steam).
    const site = path.join(__dirname, 'ui', 'site'), out = path.join(__dirname, 'ui', 'out');
    fs.rmSync(site, { recursive: true, force: true }); fs.mkdirSync(site, { recursive: true }); fs.mkdirSync(out, { recursive: true });
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), i = html.lastIndexOf('<script>');
    fs.writeFileSync(path.join(site, 'index.html'), html.slice(0, i) + '<script src="mock2.js"></script>\n' + html.slice(i));
    fs.writeFileSync(path.join(site, 'index3.html'), html.slice(0, i) + '<script src="mock2.js"></script>\n<script src="mock3.js"></script>\n' + html.slice(i));
    for (const f of ['mock2.js', 'mock3.js']) fs.copyFileSync(path.join(__dirname, 'ui', f), path.join(site, f));
    for (const f of ['icon.png', 'overlay.html', 'jump.html', 'adder.js', 'adder.css', 'big.js', 'big.css', 'store.js', 'store.css', 'year.js', 'year.css', 'addroms.js', 'addroms.css', 'night.js', 'night.css', 'connect.js', 'connect.css', 'badges.js', 'badges.css', 'plan.js', 'album.js', 'space.js', 'filters.js', 'extras.css', 'galaxy.js']) fs.copyFileSync(path.join(ROOT, f), path.join(site, f));
    fs.cpSync(path.join(ROOT, 'fonts'), path.join(site, 'fonts'), { recursive: true });
    for (const f of fs.readdirSync(path.join(__dirname, 'ui', 'site-assets'))) fs.copyFileSync(path.join(__dirname, 'ui', 'site-assets', f), path.join(site, f));
    for (const t of ['func2', 't7', 't8', 't9', 't10', 't11', 't12', 't13', 't14', 't15', 't16', 't17', 't18', 't19', 't20', 't21', 't22', 't23', 't24', 't25', 't26', 't27', 't28', 't29', 't30', 't31', 't32', 't33', 't34', 't35', 't36', 't37', 't38', 't39', 't40', 't41', 't42', 't43', 't44', 't45', 't46', 't47', 't48', 't49', 't50', 't51', 't52']) run('ui/' + t, path.join(__dirname, 'ui', t + '.js'), [], out);
    console.log('  (UI screenshots are in tests/ui/out)');
  }
}
if (!only || only === 'real') {
  // The real app: main.js, preload and the page together, on a throwaway data folder and a pretend Steam.
  let ready = true;
  try { require.resolve('playwright'); require.resolve('electron'); } catch { ready = false; }
  if (!ready) console.log('- real: skipped (install Playwright and Electron: npm install)');
  else {
    run('real/t_secrets (sign-ins survive the move)', path.join(__dirname, 'real', 't_secrets.js'), [], ROOT);
    run('real/t_install (the installer)', path.join(__dirname, 'real', 't_install.js'), [], ROOT);
    run('real/t_series (the Series tab)', path.join(__dirname, 'real', 't_series.js'), [], ROOT);
    run('real/t_setup (the setup file)', path.join(__dirname, 'real', 't_setup.js'), [], ROOT);
    run('real/t_open (how the window opens)', path.join(__dirname, 'real', 't_open.js'), [], ROOT);
    run('real/t_drive (a drive that stops answering)', path.join(__dirname, 'real', 't_drive.js'), [], ROOT);
    console.log('  (next, the real app runs for about a minute with a pretend Steam, off screen)');
    run('real/t_app (the real app in use)', path.join(__dirname, 'real', 't_app.js'), [], ROOT);
    console.log('  (its screenshots are in tests/real/out)');
  }
}
const ok = results.reduce((n, r) => n + r.ok, 0), bad = results.reduce((n, r) => n + r.fail, 0);
console.log(`\n${ok} checks passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
