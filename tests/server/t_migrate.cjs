// First start of Lodestar: the newest old achievement data folder (Laurel, achievement-manager or
// Achievement Manager) is copied into %APPDATA%\Lodestar, once, without touching the old folders.
process.env.LODESTAR_STEAM_DIR = require('path').join(__dirname, 'no-steam');   // not there: never look at a real one
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-')), P = { appData: tmp, userData: path.join(tmp, 'Lodestar') };
const w = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); };
const day = 864e5, t0 = Date.now();
// Three old folders of different ages; "achievement-manager" was used most recently.
const old = {
  am: path.join(tmp, 'Achievement Manager'),
  ach: path.join(tmp, 'achievement-manager'),
  laurel: path.join(tmp, 'Laurel'),
};
w(path.join(old.am, 'settings.json'), '{"dirs":["C:\\\\Oldest"]}');
w(path.join(old.laurel, 'settings.json'), '{"dirs":["C:\\\\Middle"]}');
w(path.join(old.ach, 'settings.json'), '{"dirs":["D:\\\\Games"]}');
w(path.join(old.ach, 'library.json'), '{"steam:10":{}}');
w(path.join(old.ach, 'Local State'), '{"os_crypt":{"encrypted_key":"k"}}');
w(path.join(old.ach, 'conn-steam.json'), '{"enc":true,"data":"x"}');
w(path.join(old.ach, 'Partitions', 'epic', 'Cookies'), 'c');
w(path.join(old.ach, 'Network', 'Cookies'), 'n');
for (const junk of ['Cache/a', 'Code Cache/js/b', 'GPUCache/c', 'DawnWebGPUCache/d', 'lockfile']) w(path.join(old.ach, junk), 'x');
const at = (dir, ms) => { for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); if (fs.statSync(p).isFile()) fs.utimesSync(p, ms / 1000, ms / 1000); } };
at(old.am, t0 - 30 * day); at(old.laurel, t0 - 10 * day); at(old.ach, t0 - day);

let name = null;
const electron = { app: { commandLine: { appendSwitch() {} }, setName: (n) => { name = n; }, setPath: (k, v) => { P[k] = v; }, getPath: (k) => P[k], requestSingleInstanceLock: () => false, quit() {}, on() {} }, ipcMain: { handle() {} }, safeStorage: {}, session: {} };
const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? electron : orig.call(this, r, ...a); };
require(process.argv[2]);
const now = path.join(tmp, 'Lodestar'), ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const has = (p) => fs.existsSync(path.join(now, p));
ok(name === 'Lodestar' && P.userData === now, 'data folder is now %APPDATA%\\Lodestar');
ok(fs.readFileSync(path.join(now, 'settings.json'), 'utf8').includes('Games') && has('library.json'), 'the most recently used old folder (achievement-manager) is the one copied');
ok(has('Local State') && has('conn-steam.json'), 'encrypted sign-ins come along with "Local State" (the key that decrypts them)');
ok(has('Partitions/epic/Cookies') && has('Network/Cookies'), 'Epic sign-in and cookies come along');
ok(!has('Cache') && !has('Code Cache') && !has('GPUCache') && !has('DawnWebGPUCache') && !has('lockfile'), 'browser caches and lock files are not copied');
ok(JSON.parse(fs.readFileSync(path.join(now, 'migrated.json'), 'utf8')).from === old.ach, 'remembers where the data came from');
ok(fs.existsSync(path.join(old.ach, 'settings.json')) && fs.existsSync(path.join(old.ach, 'Cache', 'a')) && fs.existsSync(path.join(old.am, 'settings.json')), 'old folders left untouched');
fs.writeFileSync(path.join(now, 'settings.json'), '{"dirs":["E:\\\\New"]}');
delete require.cache[require.resolve(process.argv[2])]; require(process.argv[2]);
ok(fs.readFileSync(path.join(now, 'settings.json'), 'utf8').includes('New'), 'only copies once (never overwrites newer data)');
