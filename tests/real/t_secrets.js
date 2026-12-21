// Sign-ins survive the move to Lodestar's data folder. On the first start, main.js copies the old achievement
// data folder, "Local State" included, because that file holds the key that decrypts the saved sign-ins.
// This saves a made-up secret with real Electron encryption (Windows DPAPI) in one folder, copies the folder the
// way main.js does, and reads the secret back in the copy. No real secret is ever touched. No window opens.
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const ROOT = path.join(__dirname, '..', '..'), HOST = path.join(__dirname, 'secrets-host.js');

// the same skip list main.js uses when it copies the old folder
const src = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const m = src.match(/const SKIP_COPY = \/(.+)\/i;/);
if (!m) { console.log('FAIL main.js no longer has SKIP_COPY'); process.exit(1); }
const SKIP_COPY = new RegExp(m[1], 'i');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const run = (dir, mode, file) => {
  try { fs.rmSync(file + '.out', { force: true }); } catch {}
  const r = spawnSync(require('electron'), [HOST, dir, mode, file], { env, timeout: 60000 });
  return fs.existsSync(file + '.out') ? fs.readFileSync(file + '.out', 'utf8') : `no answer (exit ${r.status})`;
};
const copy = (from, to, skip) => {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from)) if (!SKIP_COPY.test(e) && !(skip && skip.test(e))) fs.cpSync(path.join(from, e), path.join(to, e), { recursive: true });
};

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-secrets-'));
try {
  const oldDir = path.join(base, 'old'), newDir = path.join(base, 'new'), bare = path.join(base, 'bare'), secret = path.join(base, 'secret.txt');
  ok(run(oldDir, 'enc', secret) === 'saved', 'a made-up secret is saved with Electron encryption in the old folder');
  ok(fs.existsSync(path.join(oldDir, 'Local State')), 'the old folder has its "Local State" key file');
  copy(oldDir, newDir);
  ok(run(newDir, 'dec', secret) === 'lodestar-secret-check', 'after copying the folder like main.js does, the secret reads back');
  copy(oldDir, bare, /^Local State$/);
  ok(/^error/.test(run(bare, 'dec', secret)), 'without "Local State" it cannot be read, so copying that file is what keeps sign-ins');
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}
