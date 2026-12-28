'use strict';
// Everything that touches Steam: install folder, accounts, the Steam program, the shortcuts.vdf library file
// and the artwork ("grid") folder.
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { storeLink, starter } = require('../disk/appx');
const vdf = require('./vdf');
const textvdf = require('./textvdf');
const drives = require('../disk/drives');

const STEAMID64_BASE = 76561197960265728n;
const ART_SLOTS = { cover: '{}p', wide: '{}', hero: '{}_hero', logo: '{}_logo', icon: '{}_icon' };
const ART_EXTS = ['.png', '.jpg', '.jpeg', '.ico', '.webp', '.gif'];
const WIN = process.platform === 'win32';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A problem worth showing to the user as-is. */
class SteamError extends Error {}

// ------------------------------------------------------------------ registry

const STEAM_KEY = 'HKCU\\Software\\Valve\\Steam';

/**
 * What reg.exe prints for a key, or null. On its own it answers in an old alphabet that turns "HITMAN™" into "HITMANT"
 * and "D:\Игры" into "D:\????", so it's asked from a UTF-8 console. Only fixed key names and app ids go in here.
 */
function regText(query) {
  if (!WIN) return Promise.resolve(null);
  return new Promise((resolve) => execFile(process.env.ComSpec || 'cmd.exe', ['/d', '/c', `chcp 65001>nul & reg query ${query}`], { windowsHide: true, timeout: 8000, maxBuffer: 8 << 20 },
    (err, out) => resolve(err ? null : String(out))));
}

async function regQuery(key) {
  const text = await regText(key);
  if (text === null) return null;
  const values = Object.create(null);
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s+(\S(?:.*?\S)?)\s{4}(REG_[A-Z_]+)(?:\s{4}(.*))?$/.exec(line);
    if (!m) continue;
    const [, name, type, raw = ''] = m;
    values[name.toLowerCase()] = type === 'REG_DWORD' || type === 'REG_QWORD' ? Number.parseInt(raw.trim(), 16) : raw.trimEnd();
  }
  return values;
}

/** Steam's registry values. Runs against a pretend Steam folder use a blank one; the tests make a key of their own. */
class Registry {
  constructor(key = STEAM_KEY) { this.key = key; }
  async steamPaths() {
    const keys = [[this.key, 'steampath'], ['HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam', 'installpath'], ['HKLM\\SOFTWARE\\Valve\\Steam', 'installpath']];
    const found = await Promise.all(keys.map(async ([key, name]) => { const v = await regQuery(key); return v && typeof v[name] === 'string' ? v[name] : ''; }));
    return found.filter(Boolean);
  }
  /** Account id Steam is signed in as right now (0 when Steam is closed). */
  async activeUser() {
    const v = await regQuery(`${this.key}\\ActiveProcess`);
    const n = v && v.activeuser;
    return Number.isInteger(n) && n > 0 ? n : 0;
  }
  async autoLoginUser() {
    const v = await regQuery(this.key);
    return v && typeof v.autologinuser === 'string' ? v.autologinuser : '';
  }
  /** What Steam has open right now, games and small tools alike: [{ id, name }]. The name is '' when Steam has none. */
  async openGames() {
    const v = await regQuery(this.key);
    if (!v || !v.runningappid) return [];   // Steam clears this one when the last game closes
    const named = async (id) => {
      const app = await regQuery(`${this.key}\\Apps\\${id}`);
      return { id, name: app && typeof app.name === 'string' ? app.name.trim() : '' };
    };
    // It only tells one of them. With several open, every app has a mark of its own.
    const [first, marks] = await Promise.all([named(v.runningappid), regText(`${this.key}\\Apps /s /v Running`)]);
    const others = [...String(marks).matchAll(/\\Apps\\(\d+)\r?\n\s+Running\s+REG_DWORD\s+0x1\b/gi)].map((m) => Number(m[1])).filter((id) => id !== first.id);
    return [first, ...(await Promise.all(others.map(named)))];
  }
}

class BlankRegistry {
  async steamPaths() { return []; }
  async activeUser() { return Number(process.env.LODESTAR_FAKE_ACTIVE_USER) || 0; }
  async autoLoginUser() { return ''; }
  async openGames() { return []; }
}

const defaultRegistry = () => (process.env.LODESTAR_STEAM_DIR ? new BlankRegistry() : new Registry());
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };

/** Steam's install folder, or null. LODESTAR_STEAM_DIR points it at a pretend Steam folder (tests, demos). */
async function findSteam(registry) {
  const override = process.env.LODESTAR_STEAM_DIR;
  if (override) return isDir(override) ? path.resolve(override) : null;
  const candidates = [...(await (registry || defaultRegistry()).steamPaths()), 'C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam'];
  for (const c of candidates) {
    const p = path.normalize(c);
    if (!(await drives.ok(p))) return p;   // its drive isn't answering. Windows says Steam is there, so that has to do
    if (isFile(path.join(p, 'steam.exe')) || isDir(path.join(p, 'userdata'))) {
      try { return fs.realpathSync.native(p); } catch { return p; }
    }
  }
  return null;
}

// ------------------------------------------------------------------ accounts

const steamId64 = (accountId) => (STEAMID64_BASE + BigInt(accountId)).toString();

async function readText(p) { try { return await fsp.readFile(p, 'utf8'); } catch { return null; } }

/**
 * Every Steam account on this PC, the likeliest "one in use" first:
 * signed in right now > marked MostRecent > the auto-login account > most recently used.
 */
async function listAccounts(steam, registry) {
  const reg = registry || defaultRegistry();
  const users = new Map();
  const login = await readText(path.join(steam, 'config', 'loginusers.vdf'));
  if (login !== null) {
    const block = textvdf.getCI(textvdf.parse(login), 'users') || {};
    for (const [sid, info] of Object.entries(block)) {
      if (!/^\d+$/.test(sid) || !info || typeof info !== 'object') continue;
      const flat = {};
      for (const [k, v] of Object.entries(info)) if (typeof v === 'string') flat[k.toLowerCase()] = v;
      users.set(BigInt(sid).toString(), flat);
    }
  }
  const [active, autoRaw] = await Promise.all([reg.activeUser(), reg.autoLoginUser()]);
  const auto = autoRaw.toLowerCase();
  let entries = [];
  try { entries = await fsp.readdir(path.join(steam, 'userdata'), { withFileTypes: true }); } catch { /* no userdata */ }
  const accounts = [];
  for (const e of entries) {
    if (!e.isDirectory() || !/^\d+$/.test(e.name) || Number(e.name) === 0 || Number(e.name) > 0xffffffff) continue;
    const acc = Number(e.name), sid = steamId64(acc);
    const info = users.get(sid) || {};
    const local = path.join(steam, 'userdata', e.name, 'config', 'localconfig.vdf');
    let name = (info.personaname || '').trim();
    if (!name) name = textvdf.findPersonaName(await readText(local)) || '';
    let stamp = Number.parseFloat(info.timestamp || '0');
    if (!Number.isFinite(stamp)) stamp = 0;
    let mtime = 0;
    try { mtime = (await fsp.stat(local)).mtimeMs / 1000; } catch { /* never used */ }
    const avatar = path.join(steam, 'config', 'avatarcache', `${sid}.png`);
    accounts.push({
      id: e.name,
      name: name || `Steam account ${acc}`,
      active: acc === active,
      lastUsed: Math.max(stamp, mtime),
      avatar: isFile(avatar) ? avatar : null,
      mostRecent: info.mostrecent === '1',
      autoLogin: !!auto && (info.accountname || '').toLowerCase() === auto,
    });
  }
  const rank = (a) => [a.active ? 0 : 1, a.mostRecent ? 0 : 1, a.autoLogin ? 0 : 1, -a.lastUsed];
  accounts.sort((a, b) => { const x = rank(a), y = rank(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; });
  return accounts;
}

/** The App IDs of the games installed on any of this PC's drives. Steam lists them all in one file, so no other drive is looked at. */
async function installedApps(steam) {
  const dig = (o) => (o && typeof o === 'object' ? Object.entries(o) : []), libraries = textvdf.parse(await readText(path.join(steam, 'steamapps', 'libraryfolders.vdf')) || '');
  return new Set(dig(textvdf.getCI(libraries, 'libraryfolders')).flatMap(([, l]) => dig(textvdf.getCI(l, 'apps')).map(([app]) => app)));
}

/**
 * What Steam keeps on this PC about the games of an account (its 17-digit id), or null if that account never signed in here.
 *   played     Map of app id -> { mins, last }: everything it played, its own games and other people's
 *   family     the 17-digit ids of the others in its Steam family
 *   installed  Set of the app ids installed on any of this PC's drives, whoever they belong to
 */
async function accountGames(steam, sid) {
  const id = /^\d{17}$/.test(sid) ? BigInt(sid) - STEAMID64_BASE : 0n;
  const own = id > 0n ? await readText(path.join(steam, 'userdata', id.toString(), 'config', 'localconfig.vdf')) : null;
  if (own === null) return null;
  const at = (o, ...keys) => keys.reduce((x, k) => textvdf.getCI(x, k), o), entries = (o) => (o && typeof o === 'object' ? Object.entries(o) : []);
  const config = at(textvdf.parse(own), 'UserLocalConfigStore'), played = new Map(), installed = new Set();
  for (const [app, info] of entries(at(config, 'Software', 'Valve', 'Steam', 'apps'))) {
    const mins = Number(at(info, 'Playtime'));
    if (/^\d+$/.test(app) && mins > 0) played.set(app, { mins, last: Number(at(info, 'LastPlayed')) || 0 });
  }
  const family = entries(at(config, 'FamilyGroup', 'members')).map(([, m]) => String(at(m, 'accountid')))
    .filter((a) => /^[1-9]\d{0,9}$/.test(a) && BigInt(a) !== id).map((a) => steamId64(a));
  for (const app of await installedApps(steam)) installed.add(app);
  return { played, family, installed };
}

const accountJson = (a) => ({ id: a.id, name: a.name, active: a.active, lastUsed: a.lastUsed, hasAvatar: !!a.avatar });

// ------------------------------------------------------------------ the Steam program

function steamRunning() {
  if (!WIN) return Promise.resolve(false);
  return new Promise((resolve) => execFile('tasklist', ['/FI', 'IMAGENAME eq steam.exe', '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 10000 }, (err, out) => {
    resolve(!err && /^"steam\.exe"/im.test(String(out)));
  }));
}

class SteamProcess {
  constructor(steamDir, { openUrl, registry } = {}) {
    this.exe = path.join(steamDir, 'steam.exe');
    this.openUrl = openUrl;
    this.registry = registry || defaultRegistry();
  }
  isRunning() { return steamRunning(); }
  openGames() { return this.registry.openGames(); }
  /** Ask Steam to exit and wait until it has. True once it's closed. */
  async shutdown(timeoutMs = 60000) {
    if (!(await this.isRunning())) return true;
    try {
      spawn(this.exe, ['-shutdown'], { cwd: path.dirname(this.exe), windowsHide: true, detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
    } catch { /* fall through to waiting; Steam may still close */ }
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      await sleep(250);
      if (!(await this.isRunning())) {
        await sleep(750);   // let Steam finish releasing its files
        if (!(await this.isRunning())) return true;
      }
    }
    return false;
  }
  /** quiet: start in the tray, the way Steam does when it starts with Windows, instead of opening its window. */
  start({ quiet = false } = {}) {
    spawn(this.exe, quiet ? ['-silent'] : [], { cwd: path.dirname(this.exe), detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  }
  /** Show the Steam library, starting Steam first when it's closed. */
  async openLibrary() {
    try {
      if (!this.openUrl) throw new Error('no opener');
      await this.openUrl('steam://open/games');
    } catch (e) {
      if (await this.isRunning()) throw e;
      this.start();   // steam:// isn't registered (portable Steam): just start it
    }
  }
}

/** Stand-in for tests and demos (LODESTAR_FAKE_STEAM=running|stopped|stuck). */
class FakeSteamProcess {
  constructor({ running = true, closes = true, delay = 600 } = {}) {
    Object.assign(this, { running, closes, delay, starts: 0, shutdowns: 0, libraryOpens: 0, games: [], quiet: null });
  }
  async isRunning() { return this.running; }
  async openGames() { return this.games; }
  async shutdown(timeoutMs = 60000) {
    this.shutdowns++;
    if (!this.running) return true;
    await sleep(Math.min(this.delay, timeoutMs));
    if (this.closes) this.running = false;
    return !this.running;
  }
  start({ quiet = false } = {}) { this.starts++; this.quiet = quiet; this.running = true; }
  async openLibrary() { this.libraryOpens++; this.running = true; }
}

function makeProcessController(steamDir, opts = {}) {
  const fake = String(process.env.LODESTAR_FAKE_STEAM || '').toLowerCase();
  if (fake) {
    let delay = Number.parseFloat(process.env.LODESTAR_FAKE_STEAM_DELAY || '0.6');   // seconds, to look at the progress screen
    if (!Number.isFinite(delay) || delay < 0) delay = 0.6;
    return new FakeSteamProcess({ running: fake === 'running' || fake === 'stuck', closes: fake !== 'stuck', delay: delay * 1000 });
  }
  return new SteamProcess(steamDir, opts);
}

// ------------------------------------------------------------------ shortcuts.vdf

const unquote = (s) => {
  s = String(s || '').trim();
  return s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"' ? s.slice(1, -1) : s;
};

/** Comparison key for a program path: case, slashes and quotes don't matter. */
function exeKey(p) {
  const raw = unquote(p);
  return raw ? path.win32.normalize(raw).toLowerCase() : '';
}

const storeKey = (store) => 'store:' + String(store).toLowerCase();

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

/** Classic non-Steam shortcut id (unsigned 32-bit), as used in artwork file names. bytes = the raw UTF-8 bytes. */
const appidFromBytes = (bytes) => ((crc32(bytes) | 0x80000000) >>> 0);
const shortcutAppid = (exeQuoted, name) => appidFromBytes(Buffer.from(exeQuoted + name, 'utf8'));
const toSigned32 = (n) => n | 0;

/** One account's shortcuts.vdf. Never rewrites what it can't reproduce exactly. */
class ShortcutFile {
  constructor(file) {
    this.path = file;
    this.rootKey = 'shortcuts';
    this.data = new Map([['shortcuts', new Map()]]);
    this.loadedBytes = null;   // null = the file didn't exist
  }

  static async load(file) {
    const sf = new ShortcutFile(file);
    let raw;
    try { raw = await fsp.readFile(file); } catch (e) {
      if (e.code === 'ENOENT') return sf;
      throw new SteamError(`I couldn't open your Steam shortcuts file (${e.code || e.message}).`);
    }
    sf.loadedBytes = raw;
    if (!raw.length) return sf;
    let data;
    try { data = vdf.loads(raw); } catch (e) {
      if (e instanceof vdf.VDFError) throw new SteamError(`Your Steam shortcuts file has a format I can't edit safely, so I left it alone. (${e.message})`);
      throw e;
    }
    const key = [...data.keys()].find((k) => k.toLowerCase() === 'shortcuts');
    if (key === undefined || !(data.get(key) instanceof Map)) throw new SteamError("Your Steam shortcuts file doesn't look like one, so I left it alone.");
    sf.data = data;
    sf.rootKey = key;
    return sf;
  }

  get entries() { return this.data.get(this.rootKey); }
  *each() { for (const e of this.entries.values()) if (e instanceof Map) yield e; }

  /** Raw stored value (byte string / number / Map), key matched case-insensitively. */
  static raw(entry, name) {
    if (entry.has(name)) return entry.get(name);
    const low = name.toLowerCase();
    for (const [k, v] of entry) if (k.toLowerCase() === low) return v;
    return undefined;
  }
  /** A text field as normal text. */
  static text(entry, name) {
    const v = ShortcutFile.raw(entry, name);
    return typeof v === 'string' ? vdf.text(v) : v == null ? '' : String(v);
  }

  entryAppid(entry) {
    const stored = ShortcutFile.raw(entry, 'appid');
    if (typeof stored === 'number' && stored !== 0) return stored >>> 0;
    const bytesOf = (v) => (typeof v === 'string' ? v : v == null ? '' : vdf.bytes(String(v)));
    return appidFromBytes(Buffer.from(bytesOf(ShortcutFile.raw(entry, 'Exe')) + bytesOf(ShortcutFile.raw(entry, 'AppName')), 'latin1'));
  }
  appids() { return new Set([...this.each()].map((e) => this.entryAppid(e))); }

  findByExe(exe) {
    const target = exeKey(exe);
    for (const e of this.each()) if (exeKey(ShortcutFile.text(e, 'Exe')) === target) return e;
    return null;
  }

  /** What an entry starts: a program (its exeKey), or an app from Microsoft's store ("store:family!app"). */
  static keyOf(e) {
    const exe = ShortcutFile.text(e, 'Exe'), store = storeLink(unquote(exe), ShortcutFile.text(e, 'LaunchOptions'));
    return store ? storeKey(store) : exeKey(exe);
  }
  findByStore(store) {
    for (const e of this.each()) if (ShortcutFile.keyOf(e) === storeKey(store)) return e;
    return null;
  }
  /** Makes an entry start an app from Microsoft's store. */
  startsStore(e, store) {
    const by = starter(store), put = (name, v) => e.set([...e.keys()].find((k) => k.toLowerCase() === name.toLowerCase()) ?? name, vdf.bytes(v));
    put('Exe', `"${by.exe}"`); put('StartDir', path.win32.dirname(by.exe) + '\\'); put('LaunchOptions', by.args);
  }

  /** What it starts (see keyOf) -> [appid, name] for every shortcut. */
  byExe() {
    const out = new Map();
    for (const e of this.each()) {
      const key = ShortcutFile.keyOf(e);
      if (key) out.set(key, [this.entryAppid(e), ShortcutFile.text(e, 'AppName')]);
    }
    return out;
  }

  /** Add a shortcut laid out exactly like the ones Steam itself writes. Returns its (unsigned) appid. */
  add(name, exe, options = '') {
    exe = path.win32.normalize(String(exe));
    const exeQuoted = `"${exe}"`;
    let appid = shortcutAppid(exeQuoted, name);
    const taken = this.appids();
    for (let salt = 1; taken.has(appid); salt++) appid = shortcutAppid(exeQuoted, `${name}#${salt}`);   // ids must be unique
    let startDir = path.win32.dirname(exe);
    if (!startDir.endsWith('\\')) startDir += '\\';
    const nums = [...this.entries.keys()].filter((k) => /^\d+$/.test(k)).map(Number);
    const index = String(nums.length ? Math.max(...nums) + 1 : 0);
    this.entries.set(index, new Map([
      ['appid', toSigned32(appid)],
      ['AppName', vdf.bytes(name)],
      ['Exe', vdf.bytes(exeQuoted)],
      ['StartDir', vdf.bytes(startDir)],
      ['icon', ''],
      ['ShortcutPath', ''],
      ['LaunchOptions', vdf.bytes(options)],
      ['IsHidden', 0],
      ['AllowDesktopConfig', 1],
      ['AllowOverlay', 1],
      ['openvr', 0],
      ['Devkit', 0],
      ['DevkitGameID', ''],
      ['DevkitOverrideAppID', 0],
      ['LastPlayTime', 0],
      ['FlatpakAppID', ''],
      ['sortas', ''],
      ['tags', new Map()],
    ]));
    return appid;
  }

  setIcon(appid, iconPath) {
    for (const e of this.each()) {
      if (this.entryAppid(e) !== appid) continue;
      const key = [...e.keys()].find((k) => k.toLowerCase() === 'icon') ?? 'icon';
      e.set(key, vdf.bytes(iconPath));
    }
  }

  /** Remove shortcuts by appid and renumber the rest. Returns how many were removed. */
  remove(appids) {
    const all = [...this.entries.values()];
    const kept = all.filter((e) => !(e instanceof Map && appids.has(this.entryAppid(e))));
    const removed = all.length - kept.length;
    if (removed) this.data.set(this.rootKey, new Map(kept.map((e, i) => [String(i), e])));
    return removed;
  }

  /** Write safely: refuse if someone else changed the file meanwhile, back up the old one, verify. */
  async save(backupDir) {
    const next = vdf.dumps(this.data);
    vdf.loads(next);   // must parse back cleanly
    let current = null;
    try { current = await fsp.readFile(this.path); } catch (e) { if (e.code !== 'ENOENT') throw new SteamError(`I couldn't read your Steam shortcuts file (${e.code || e.message}).`); }
    const same = current === null ? this.loadedBytes === null : this.loadedBytes !== null && current.equals(this.loadedBytes);
    if (!same) throw new SteamError("Steam changed your shortcuts while I was working, so I didn't save anything. Please try again.");
    let backup = null;
    if (current && current.length && backupDir) backup = await writeBackup(backupDir, current);
    await fsp.mkdir(path.dirname(this.path), { recursive: true });
    const tmp = this.path + '.lodestar-tmp';
    const fh = await fsp.open(tmp, 'w');
    try { await fh.writeFile(next); await fh.sync(); } finally { await fh.close(); }
    await replaceWithRetry(tmp, this.path);
    const written = await fsp.readFile(this.path);
    if (!written.equals(next)) throw new SteamError("Saving your Steam shortcuts didn't stick. Please try again.");
    this.loadedBytes = next;
    return backup;
  }
}

async function replaceWithRetry(src, dst) {
  for (let i = 0; i < 25; i++) {
    try { await fsp.rename(src, dst); return; } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) { await fsp.unlink(src).catch(() => {}); throw e; }
      await sleep(200);
    }
  }
  await fsp.unlink(src).catch(() => {});
  throw new SteamError("Windows wouldn't let me save your Steam shortcuts because another program has the file open. Make sure Steam is fully closed, then try again.");
}

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d = new Date()) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

async function writeBackup(backupDir, data, keep = 15) {
  await fsp.mkdir(backupDir, { recursive: true });
  const base = `shortcuts-${stamp()}`;
  let file = path.join(backupDir, `${base}.vdf`);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(backupDir, `${base}-${n}.vdf`);
  await fsp.writeFile(file, data);
  const olds = [];
  for (const n of await fsp.readdir(backupDir)) {
    if (!/^shortcuts-.*\.vdf$/i.test(n)) continue;
    try { olds.push([(await fsp.stat(path.join(backupDir, n))).mtimeMs, n]); } catch { /* gone */ }
  }
  olds.sort((a, b) => b[0] - a[0] || (a[1] < b[1] ? 1 : -1));
  for (const [, n] of olds.slice(keep)) await fsp.unlink(path.join(backupDir, n)).catch(() => {});
  return file;
}

// ------------------------------------------------------------------ artwork files

class AccountPaths {
  constructor(steam, accountId) {
    this.config = path.join(steam, 'userdata', String(accountId), 'config');
    this.shortcuts = path.join(this.config, 'shortcuts.vdf');
    this.grid = path.join(this.config, 'grid');
    this.backups = path.join(this.config, 'shortcut-adder-backups');
  }
}

const slotStem = (appid, slot) => ART_SLOTS[slot].replace('{}', String(appid));
function slotFiles(grid, appid, slot) {
  const stem = slotStem(appid, slot);
  return ART_EXTS.map((ext) => path.join(grid, stem + ext)).filter(isFile);
}

async function moveFile(src, dst) {
  try { await fsp.rename(src, dst); } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    await fsp.copyFile(src, dst);
    await fsp.unlink(src);
  }
}

/** Copy an image into Steam's grid folder under the name Steam looks for. Older art for the slot moves to replacedDir. */
async function installArt(grid, appid, slot, src, replacedDir) {
  await fsp.mkdir(grid, { recursive: true });
  const dest = path.join(grid, slotStem(appid, slot) + path.extname(src).toLowerCase());
  for (const old of slotFiles(grid, appid, slot)) {
    if (replacedDir) {
      try { await fsp.mkdir(replacedDir, { recursive: true }); await moveFile(old, path.join(replacedDir, path.basename(old))); continue; } catch { /* fall back */ }
    }
    if (old.toLowerCase() !== dest.toLowerCase()) await fsp.unlink(old).catch(() => {});
  }
  const tmp = dest + '.lodestar-tmp';
  await fsp.copyFile(src, tmp);
  await replaceWithRetry(tmp, dest);
  return dest;
}

/** Move (or delete) every artwork file of one shortcut. Returns how many files were handled. */
async function removeArt(grid, appid, movedTo) {
  let count = 0;
  for (const slot of Object.keys(ART_SLOTS)) {
    for (const file of slotFiles(grid, appid, slot)) {
      try {
        if (movedTo) { await fsp.mkdir(movedTo, { recursive: true }); await moveFile(file, path.join(movedTo, path.basename(file))); }
        else await fsp.unlink(file);
        count++;
      } catch { /* in use: leave it */ }
    }
  }
  return count;
}

module.exports = {
  SteamError, Registry, BlankRegistry, findSteam, listAccounts, accountGames, installedApps, accountJson, steamId64, STEAMID64_BASE,
  SteamProcess, FakeSteamProcess, makeProcessController, steamRunning,
  unquote, exeKey, storeKey, crc32, shortcutAppid, toSigned32, ShortcutFile, writeBackup, replaceWithRetry, stamp,
  AccountPaths, ART_SLOTS, ART_EXTS, slotFiles, installArt, removeArt,
};
