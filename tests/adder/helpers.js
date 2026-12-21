// Shared fakes for the Steam games adder tests: a pretend Steam install, a pretend SteamGridDB and image server.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SGDBError } = require('../../adder/sgdb');

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const ICO = Buffer.concat([Buffer.from([0, 0, 1, 0]), Buffer.alloc(64)]);

let failures = 0, passes = 0;
function ok(cond, msg) {
  console.log(cond ? 'ok  ' : 'FAIL', msg);
  if (cond) passes++; else { failures++; process.exitCode = 1; }
}
const eq = (a, b, msg) => {
  const same = JSON.stringify(a) === JSON.stringify(b);
  ok(same, same ? msg : `${msg}\n      got:  ${JSON.stringify(a)}\n      want: ${JSON.stringify(b)}`);
};
async function throws(fn, check, msg) {
  try { await fn(); ok(false, `${msg} (no error)`); } catch (e) { ok(check(e), `${msg}${check(e) ? '' : ` (got: ${e && e.message})`}`); }
}
const made = [];
const tmpdir = (prefix = 'lodestar-adder-') => { const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); made.push(d); return d; };
process.on('exit', () => { for (const d of made) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch { /* still in use */ } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond, timeout = 15000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await cond()) return; await sleep(30); }
  throw new Error('timed out waiting');
}

class FakeRegistry {
  constructor(active = 0, auto = '') { this.active = active; this.auto = auto; }
  async steamPaths() { return []; }
  async activeUser() { return this.active; }
  async autoLoginUser() { return this.auto; }
  async openGames() { return []; }
}

/** accounts: { accountId: persona name written to localconfig.vdf } */
function makeSteam(root, accounts, loginUsers = null) {
  const steamDir = path.join(root, 'Steam');
  fs.mkdirSync(path.join(steamDir, 'config', 'avatarcache'), { recursive: true });
  fs.writeFileSync(path.join(steamDir, 'steam.exe'), 'MZ');
  for (const [acc, persona] of Object.entries(accounts)) {
    const cfg = path.join(steamDir, 'userdata', acc, 'config');
    fs.mkdirSync(cfg, { recursive: true });
    fs.writeFileSync(path.join(cfg, 'localconfig.vdf'), `"UserLocalConfigStore"\n{\n\t"friends"\n\t{\n\t\t"PersonaName"\t\t"${persona}"\n\t}\n}\n`);
  }
  fs.mkdirSync(path.join(steamDir, 'userdata', '0'), { recursive: true });
  if (loginUsers !== null) fs.writeFileSync(path.join(steamDir, 'config', 'loginusers.vdf'), loginUsers);
  return steamDir;
}

function makeGame(root, rel, size = 50000) {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(size - 2)]));
  return p;
}

const response = (status, body = '', headers = {}) => new Response(status === 204 ? null : body, { status, headers });

/** Behaves like cdn2.steamgriddb.com: refuses requests that carry an API key. */
class FakeCDN {
  constructor({ files = {}, fail = new Set() } = {}) {
    this.files = files;
    this.fail = fail;
    this.calls = [];
    this.fetch = async (url, opts = {}) => {
      this.calls.push(String(url));
      const headers = opts.headers || {};
      if (Object.keys(headers).some((h) => h.toLowerCase() === 'authorization')) return response(401, '{"code":"bad_auth_token"}');
      if (this.fail.has(String(url))) return response(404, 'missing');
      return response(200, this.files[String(url)] || PNG);
    };
  }
}

/** Stands in for SteamGridDB. */
class FakeSGDB {
  constructor({ key = 'x'.repeat(32), missingKinds = [], broken = false } = {}) {
    this.key = key;
    this.missingKinds = new Set(missingKinds);
    this.broken = broken;
    this.searches = [];
    this.games = { 'Hollow Knight': 7545, Celeste: 2134, 'just volleyball': 5542988, DOOM: [[1001, 1993], [1002, 2016]] };
  }
  async validate() { if (this.key.startsWith('bad')) throw new SGDBError("SteamGridDB didn't accept your API key.", 'auth', 401); }
  async search(term) {
    if (this.broken) throw new SGDBError("Couldn't reach SteamGridDB. Check your internet connection.", 'network');
    this.searches.push(term);
    const out = [];
    for (const [name, gid] of Object.entries(this.games)) {
      if (name.toLowerCase().includes(term.toLowerCase()) || term.toLowerCase().includes(name.toLowerCase())) {
        if (Array.isArray(gid)) out.push(...gid.map(([id, year]) => ({ id, name, year, verified: true })));
        else out.push({ id: gid, name, year: 2017, verified: true });
      }
    }
    return out;
  }
  async art(kind, gameId) {
    if (this.missingKinds.has(kind)) return [];
    return [0, 1, 2].map((n) => ({ id: n, url: `https://cdn2.steamgriddb.com/${kind}/${gameId}-${n}.png`, thumb: `https://cdn2.steamgriddb.com/thumb/${kind}-${gameId}-${n}.jpg`, width: 600, height: 900, mime: 'image/png', style: 'alternate' }));
  }
}

function summary() { console.log(`\n${passes} passed, ${failures} failed`); }

module.exports = { PNG, JPG, ICO, ok, eq, throws, tmpdir, sleep, waitFor, FakeRegistry, makeSteam, makeGame, FakeCDN, FakeSGDB, response, summary };
