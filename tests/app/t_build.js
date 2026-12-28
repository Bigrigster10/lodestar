// The build only takes the files listed in package.json. A file that's missing there works fine from the source folder
// and breaks the built app, so this follows everything Lodestar loads and checks that it's on the list.
const fs = require('fs'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const ROOT = path.join(__dirname, '..', '..'), pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const listed = (rel) => pkg.build.files.some((f) => (f.endsWith('/**') ? rel.startsWith(f.slice(0, -2)) : f === rel));

const seen = new Set(), queue = [pkg.main, 'preload.js', 'overlay-preload.js', 'jump-preload.js', 'index.html', 'overlay.html', 'jump.html'];
while (queue.length) {
  let rel = queue.shift().replace(/\\/g, '/');
  if (fs.existsSync(path.join(ROOT, rel.replace(/\.js$/, ''), 'index.js'))) rel = rel.replace(/\.js$/, '') + '/index.js';   // a folder: its index.js
  if (seen.has(rel)) continue;
  seen.add(rel);
  if (!/\.(js|html|css)$/.test(rel)) continue;
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8'), here = path.posix.dirname(rel), add = (p) => queue.push(path.posix.join(here, p));
  if (rel.endsWith('.js')) {
    for (const m of text.matchAll(/require\('(\.[^']+)'\)/g)) add(/\.\w+$/.test(m[1]) ? m[1] : m[1] + '.js');
    for (const m of text.matchAll(/path\.join\(__dirname, '([^']+\.\w+)'\)/g)) add(m[1]);
  } else {
    for (const m of text.matchAll(/(?:src|href)="([^":#$]+\.\w+)"/g)) add(m[1]);
    for (const m of text.matchAll(/url\(['"]?([^'")$:]+\.\w+)['"]?\)/g)) add(m[1]);
  }
}
const files = [...seen].sort(), missing = files.filter((f) => !listed(f)), gone = files.filter((f) => !fs.existsSync(path.join(ROOT, f)));
ok(files.length > 25 && files.includes('disk/walk.js') && files.includes('adder/service.js') && files.includes('galaxy.js'), `everything Lodestar loads was found (${files.length} files)`);
ok(!gone.length, 'and is there' + (gone.length ? ': missing ' + gone : ''));
ok(!missing.length, 'and is on the list for the build' + (missing.length ? ': missing ' + missing : ''));
for (const f of pkg.build.files.filter((x) => !x.endsWith('/**'))) if (!fs.existsSync(path.join(ROOT, f))) ok(false, 'on the list, but not there: ' + f);

// A name that's used but never defined only goes wrong when that line runs. Once, the adder couldn't find Steam on a real
// PC because a helper was never loaded, and no test noticed: each of them brings its own pretend Steam folder. TypeScript
// (it comes with electron-builder) finds such names without running anything.
let ts = null;
try { ts = require('typescript'); } catch { console.log('- names: skipped (npm install)'); }
if (ts) {
  const os = require('os'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-names-')), at = (f) => path.join(ROOT, f);
  const scripts = (page) => {   // the code inside a page, as a file of its own with the same line numbers
    const text = fs.readFileSync(at(page), 'utf8'), out = path.join(tmp, page + '.js');
    let code = '', pos = 0;
    for (const m of text.matchAll(/<script>([\s\S]*?)<\/script>/g)) { const from = m.index + 8; code += text.slice(pos, from).replace(/[^\n]/g, '') + m[1] + ';'; pos = from + m[1].length; }
    fs.writeFileSync(out, code);
    return out;
  };
  const unknown = (what, files, lib, types) => {
    const p = ts.createProgram(files, { allowJs: true, checkJs: true, noEmit: true, skipLibCheck: true, strict: false, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.CommonJS, lib: lib.map((l) => `lib.${l}.d.ts`), types, typeRoots: [at('node_modules/@types')] });
    const own = new Set(files.map((f) => path.resolve(f))), bad = [];
    for (const d of ts.getPreEmitDiagnostics(p)) {
      if (![2304, 2552, 2448, 18004].includes(d.code) || !d.file || !own.has(path.resolve(d.file.fileName))) continue;
      bad.push(`${path.basename(d.file.fileName)}:${d.file.getLineAndCharacterOfPosition(d.start).line + 1} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
    }
    ok(!bad.length, `${what}: every name that's used is defined (${files.length} ${files.length === 1 ? 'file' : 'files'})` + (bad.length ? ': ' + bad.join(' | ') : ''));
  };
  const onPage = ['galaxy.js', 'adder.js', 'big.js', 'store.js', 'year.js', 'addroms.js', 'night.js', 'connect.js', 'badges.js', 'plan.js', 'album.js', 'space.js', 'filters.js', 'vault/ui/app.js'], shared = path.join(tmp, 'shared.d.ts'), program = files.filter((f) => f.endsWith('.js') && !onPage.includes(f));
  unknown('the program', [...program, 'install.js', 'setup.js', 'set-icon.js'].map(at), ['esnext'], ['node']);
  fs.writeFileSync(shared, onPage.flatMap((f) => [...fs.readFileSync(at(f), 'utf8').matchAll(/window\.([A-Z]\w+) = /g)].map((m) => `declare var ${m[1]}: any;`)).join('\n') + '\ndeclare var vault: any;');   // what they hand to the page (and the Series tab's calls, from preload.js)
  unknown('the window', [...onPage.map(at), scripts('index.html'), shared], ['esnext', 'dom', 'dom.iterable'], []);
  unknown('the popup', [scripts('overlay.html')], ['esnext', 'dom', 'dom.iterable'], []);
  unknown('the Jump back in pop-up', [scripts('jump.html')], ['esnext', 'dom', 'dom.iterable'], []);
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Tests that run the app must never look at the Steam of whoever runs them.
const real = [];
for (const dir of ['app', 'adder', 'server', 'real']) for (const f of fs.readdirSync(path.join(ROOT, 'tests', dir))) {
  if (!/^t_.*\.c?js$/.test(f) || f === path.basename(__filename)) continue;
  const text = fs.readFileSync(path.join(ROOT, 'tests', dir, f), 'utf8');
  if (/require\((MAIN|APP|process\.argv\[2\]|.*'main\.js'\))|_electron\.launch/.test(text) && !text.includes('LODESTAR_STEAM_DIR')) real.push(dir + '/' + f);
}
ok(!real.length, 'every test that runs the app brings its own Steam folder' + (real.length ? ': not ' + real.join(', ') : ''));
