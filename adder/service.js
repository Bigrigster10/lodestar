'use strict';
// The Steam games adder's logic: the current list of games, SteamGridDB lookups, and the jobs that change the
// Steam library. Every change is sent to the window as an event; each event carries a sequence number so the
// window can tell newer from older.
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const names = require('./names');
const scan = require('./scan');
const steam = require('./steam');
const drives = require('../disk/drives');
const { appFolder } = require('../disk/lists');
const { starter, NOT_IN_WINDOWS } = require('../disk/appx');
const { SteamGridDB, ImageCache, SGDBError, KINDS, KEY_PAGE } = require('./sgdb');

const KIND_ORDER = ['cover', 'hero', 'logo', 'wide', 'icon'];
const KIND_WORDS = { cover: 'cover', hero: 'background', logo: 'logo', wide: 'banner', icon: 'icon' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** A problem with the request, shown to the user as-is. */
class ApiError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
class JobError extends Error {
  constructor(message, retry = false) { super(message); this.retry = retry; }
}

/** At most n tasks at a time. */
class Limiter {
  constructor(n) { this.n = n; this.active = 0; this.queue = []; }
  run(fn) {
    return new Promise((resolve, reject) => { this.queue.push([fn, resolve, reject]); this.pump(); });
  }
  pump() {
    while (this.active < this.n && this.queue.length) {
      const [fn, resolve, reject] = this.queue.shift();
      this.active++;
      Promise.resolve().then(fn).then(resolve, reject).finally(() => { this.active--; this.pump(); });
    }
  }
}

const wellFormed = (s) => (typeof s.toWellFormed === 'function' ? s.toWellFormed() : s);
const noControl = (s) => Array.from(wellFormed(String(s ?? ''))).filter((ch) => ch >= ' ' && ch !== '\x7f').join('');

/** Text typed by the user: no control characters, single spaces, limited length. */
function cleanText(s, limit = 200) {
  return Array.from(noControl(s).split(/\s+/).filter(Boolean).join(' ')).slice(0, limit).join('');
}

/** A path typed or picked by the user. Spaces inside are kept exactly (folder names can have double spaces). */
function cleanPath(s) {
  return noControl(s).trim().replace(/^"+|"+$/g, '').trim();
}

/** Normalised path without a trailing slash (except for a drive or share root). */
function normPath(p) {
  let n = path.win32.normalize(p);
  const root = path.win32.parse(n).root;
  while (n.length > root.length && /[\\/]$/.test(n)) n = n.slice(0, -1);
  return n;
}

/** A folder typed by the user -> normalised path ('C:' means the drive root). */
function normDir(p) {
  p = cleanPath(p);
  if (!p) return '';
  if (/^[A-Za-z]:$/.test(p)) p += '\\';
  return normPath(p);
}

// A drive that has stopped answering is never touched: a helper looks first (see disk/drives.js).
async function statQuick(p, ms = 1500) {
  if (!(await drives.ok(p, ms))) return null;
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); });
  try { return await Promise.race([fsp.stat(p).catch(() => null), timeout]); } finally { clearTimeout(timer); }
}
const isDirQuick = async (p, ms) => { const st = await statQuick(p, ms); return !!st && st.isDirectory(); };
const isFileNow = async (p) => { try { return (await drives.ok(p)) && (await fsp.stat(p)).isFile(); } catch { return false; } };
/** Refuses politely when a folder or file is on a drive that isn't answering or isn't connected. */
async function needDrive(p) {
  const why = await drives.why(p);
  if (why) throw new ApiError(`${drives.says(p, why)}. ${drives.advice(p, why)}, then try again.`);
}
/** One of the long searches, outside Lodestar. What goes wrong there comes back as a message for the user. */
async function search(job, p, onProgress) {
  try { return await drives.outside(job, [p], onProgress); } catch (e) {
    if (e.silent) throw new ApiError(`${e.message} ${drives.advice(p)}, then try again.`);
    if (e.known) throw new ApiError(e.message);
    throw e;
  }
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timed out')), ms); })]).finally(() => clearTimeout(timer));
}

const andList = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
const orList = (words) => (words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}`);

// ------------------------------------------------------------------ games

const MS_MATCH = -1;   // a match that comes from Microsoft's store, not from SteamGridDB

class Game {
  constructor(id, name, exe, exes, folder, loose = false, app = null) {
    this.id = id;
    this.name = name;
    this.nameLocked = false;
    this.exe = exe;
    this.exes = exes;
    this.folder = folder;
    this.loose = loose;
    this.app = app;   // an app from Microsoft's store: { store: "family!app", exe }
    this.include = !loose;
    this.userToggled = false;
    this.existing = null;
    this.status = 'pending';   // pending|matching|matched|choose|notfound|noart|nokey|error
    this.message = '';
    this.query = name;
    this.match = null;
    this.candidates = [];
    this.token = 0;
    this.resetArt();
  }

  /** "family!app" when Windows has to start it. Not with another program you picked. */
  get store() { return this.app && steam.exeKey(this.exe) === steam.exeKey(this.app.exe) ? this.app.store : ''; }
  /** What its shortcut in Steam goes by */
  get key() { return this.store ? steam.storeKey(this.store) : steam.exeKey(this.exe); }

  resetArt() {
    this.art = Object.fromEntries(KIND_ORDER.map((k) => [k, null]));
    this.options = {};
    this.artMissing = [];
    this.artErrors = {};
    this.artOff = new Set();
    this.artPicked = new Set();
    this.artState = 'none';   // none|loading|ready
  }

  toJSON() {
    return {
      id: this.id, name: this.name, exe: this.exe, exes: [...this.exes], folder: this.folder, loose: this.loose,
      include: this.include, existing: this.existing ? { ...this.existing } : null,
      status: this.status, message: this.message, query: this.query,
      match: this.match ? { ...this.match } : null,
      candidates: this.candidates.map((c) => ({ ...c })),
      art: Object.fromEntries(KIND_ORDER.map((k) => [k, this.artOff.has(k) || !this.art[k] ? null : { ...this.art[k] }])),
      artMissing: [...this.artMissing], artErrors: { ...this.artErrors }, artOff: [...this.artOff].sort(), artState: this.artState,
    };
  }
}

/** What a job needs from a game, copied when the job starts (the list can change meanwhile). */
function snapOf(g) {
  const cover = g.art.cover;
  return {
    id: g.id, name: g.name, exe: g.exe, store: g.store, status: g.status,
    art: { ...g.art }, options: Object.fromEntries(Object.entries(g.options).map(([k, v]) => [k, [...v]])),
    artOff: new Set(g.artOff), artMissing: [...g.artMissing], artErrors: { ...g.artErrors }, artPicked: new Set(g.artPicked),
    cover: cover && !g.artOff.has('cover') ? cover.thumb : null, existing: g.existing,
  };
}

let nextJobId = 1;
class Job {
  /** okGames: ids of the games open in Steam that the user said may close with it. */
  constructor(kind, snaps, okGames = []) {
    this.id = nextJobId++;
    this.kind = kind;
    this.okGames = new Set(okGames);
    this.gameIds = snaps.map((s) => s.id);
    this.setSnaps(snaps);
    this.phase = 'starting';
    this.message = 'Getting ready…';
    this.progress = 0;
    this.detail = '';
    this.error = null;
    this.retry = false;
    this.result = null;
    this.steamWasRunning = false;
    this.steamStarted = false;
    this.touched = false;   // set once Steam's files may have changed (backups become useful)
    this.running = true;
  }

  setSnaps(snaps) {
    this.snaps = snaps;
    this.items = Object.fromEntries(snaps.map((s) => [s.id, {
      id: s.id, name: s.name, cover: s.cover, state: 'waiting', mode: null, art: { got: [], missing: [], failed: {} },
    }]));
  }

  toJSON() {
    return structuredClone({
      id: this.id, kind: this.kind, phase: this.phase, message: this.message, progress: Math.round(this.progress * 1e4) / 1e4,
      detail: this.detail, items: Object.values(this.items), error: this.error, retry: this.retry, result: this.result,
      running: this.running, steamWasRunning: this.steamWasRunning, steamStarted: this.steamStarted, touched: this.touched,
    });
  }
}

// ------------------------------------------------------------------ the service

class AdderService {
  /**
   * opts: config (AdderConfig), dataDir, emit(event), version, getKey(), saveKey(key), openUrl(url), openPath(p),
   *       isWatched() (is Lodestar's window in front?), knownFolders {desktop, downloads, documents};
   *       listing(family) -> the pictures Microsoft's store has of an app, appFolder(store) -> where Windows has it installed;
   *       for tests: steamDir, registry, process, sgdbFactory, images.
   */
  constructor(opts = {}) {
    this.config = opts.config;
    this.version = opts.version || '';
    this.emitFn = opts.emit || (() => {});
    this.getKey = opts.getKey || (() => '');
    this.saveKeyFn = opts.saveKey || (() => {});
    this.openUrlFn = opts.openUrl || (async () => { throw new Error('not available'); });
    this.openPathFn = opts.openPath || (async () => 'not available');
    this.isWatched = opts.isWatched || (() => true);
    this.knownFolders = opts.knownFolders || {};
    this.listing = opts.listing || (async () => null);
    this.appFolder = opts.appFolder || appFolder;
    this.registry = opts.registry || null;
    this.sgdbFactory = opts.sgdbFactory || ((key) => new SteamGridDB(key));
    this.images = opts.images || new ImageCache(path.join(opts.dataDir || os.tmpdir(), 'image-cache'));
    this.lookups = new Limiter(6);
    this.findSteam = async () => (opts.steamDir !== undefined ? opts.steamDir : steam.findSteam(this.registry || undefined));
    this.steamDir = null;
    this.steamAway = null;   // the drive Steam is on, while that drive isn't answering
    this.process = opts.process || null;
    const key = this.getKey();
    this.sgdb = key ? this.sgdbFactory(key) : null;
    this.keyStatus = this.sgdb ? 'checking' : 'missing';
    this.accounts = [];
    this.accountId = null;
    this.accountExplicit = false;
    this.games = new Map();
    this.folder = null;
    this.scanning = false;
    this.libraryError = null;
    this.job = null;
    this.searchIndex = new Map();
    this.nextGameId = 1;
    this.seq = 0;
    this.steamRunningNow = false;
    this.recentOk = [];
    this.ready = this.init();
  }

  async init() {
    try {
      await this.locate();
      await Promise.all([this.refreshAccounts(), this.updateSteamRunning(), this.refreshRecent()]);
    } catch { /* state() shows what's missing */ }
    this.images.prune().catch(() => {});
    if (this.sgdb) this.checkKey();
  }

  // ----------------------------------------------------------------- basics

  get busy() { return this.scanning || !!(this.job && this.job.running); }

  /** Finds Steam. It looks again later too, in case Steam gets installed while Lodestar is open. */
  async locate() {
    this.steamDir = await this.findSteam();
    if (this.steamDir) this.process ||= steam.makeProcessController(this.steamDir, { openUrl: this.openUrlFn, registry: this.registry });
    return this.steamDir;
  }

  /** Is Steam itself on a drive that isn't answering? Then nothing of it may be touched. */
  async checkSteamDrive() {
    this.steamAway = this.steamDir && !(await drives.ok(this.steamDir)) ? drives.driveOf(this.steamDir) : null;
    return this.steamAway;
  }
  async needSteam() {
    if (await this.checkSteamDrive()) throw new ApiError(`Steam is on ${this.steamAway}, and that drive isn't answering. ${drives.advice(this.steamDir)}, then try again.`);
  }

  paths(accountId) {
    const acc = accountId || this.accountId;
    return this.steamDir && acc ? new steam.AccountPaths(this.steamDir, acc) : null;
  }

  async isSteamRunning() {
    try { return !!(this.process && (await this.process.isRunning())); } catch { return false; }
  }

  /** What's open in Steam right now: [{ id, name }]. Closing Steam can close these too. */
  async openGames() {
    let games = [];
    try { games = this.process ? await this.process.openGames() : []; } catch { /* can't tell: carry on as if nothing is open */ }
    if (games.every((g) => g.name)) return games;
    const names = new Map();   // a game that was added as a shortcut is only named in Steam's shortcuts
    try {
      if (!(await this.checkSteamDrive())) for (const [id, name] of (await steam.ShortcutFile.load(this.paths().shortcuts)).byExe().values()) names.set(id, name);
    } catch { /* no shortcuts yet */ }
    return games.map((g) => ({ id: g.id, name: g.name || names.get(g.id) || '' }));
  }

  /** Changing Steam's library means closing Steam. Returns what to ask first, or null when it's closed or the user agreed to all of it. */
  async restartQuestion(confirmed, okGames) {
    await this.needSteam();
    const [running, openGames] = await Promise.all([this.isSteamRunning(), this.openGames()]);
    return !running || (confirmed && openGames.every((g) => okGames.includes(g.id))) ? null : { needsConfirm: true, openGames };
  }

  /** Close Steam for a job, but never under a game that was opened after the user said yes. */
  async closeSteam(job) {
    const games = (await this.openGames()).filter((g) => !job.okGames.has(g.id));
    if (games.length) {
      const named = games.every((g) => g.name), one = games.length === 1;
      throw new JobError(`${named ? andList(games.map((g) => g.name)) : 'A game'} ${named && !one ? 'are' : 'is'} open in Steam, so I didn't close Steam. Quit ${named && !one ? 'them' : 'it'} when you're ready, then press Try again.`, true);
    }
    this.setPhase(job, 'closing', 'Closing Steam for a moment…');
    if (!(await this.process.shutdown(60000))) throw new JobError("Steam didn't close. If a game is running, quit it, then press Try again.", true);
  }

  /** Start Steam again. If you've moved on to something else it starts in the tray, so its window doesn't pop up over a game. */
  startSteam(job) {
    let watched = true;
    try { watched = !!this.isWatched(); } catch { /* the window is closing */ }
    this.process.start({ quiet: !watched });
    job.steamStarted = true;
  }

  async updateSteamRunning() {
    const now = await this.isSteamRunning();
    const changed = now !== this.steamRunningNow;
    this.steamRunningNow = now;
    return changed;
  }

  async refreshRecent() {
    const folders = this.config.recentFolders.slice();
    const ok = await Promise.all(folders.map((f) => isDirQuick(f)));
    const next = folders.filter((_, i) => ok[i]);
    const changed = JSON.stringify(next) !== JSON.stringify(this.recentOk);
    this.recentOk = next;
    return changed;
  }

  publish(event) {
    event.seq = ++this.seq;
    try { this.emitFn(event); } catch { /* the window is closing */ }
  }
  publishGame(gid) { const g = this.games.get(gid); if (g) this.publish({ type: 'game', game: g.toJSON() }); }
  publishGames() { this.publish({ type: 'games', games: [...this.games.values()].map((g) => g.toJSON()), folder: this.folder }); }
  publishJob(job) { this.publish({ type: 'job', job: job.toJSON() }); }
  publishState() { this.publish({ type: 'state', state: this.state() }); }

  keyHint() {
    const key = this.sgdb ? this.sgdb.key : '';
    return key.length >= 8 ? `••••${key.slice(-4)}` : key ? '••••' : '';
  }

  state() {
    const account = this.accounts.find((a) => a.id === this.accountId);
    const op = this.config.lastOp;
    return {
      version: this.version,
      steamFound: !!this.steamDir,
      steamAway: this.steamAway,
      steamRunning: this.steamRunningNow,
      accounts: this.accounts.map(steam.accountJson),
      accountId: this.accountId,
      accountName: account ? account.name : null,
      key: { status: this.keyStatus, hint: this.keyHint() },
      keyPage: KEY_PAGE,
      folder: this.folder,
      recent: this.recentOk.slice(),
      scanning: this.scanning,
      games: [...this.games.values()].map((g) => g.toJSON()),
      libraryError: this.libraryError,
      job: this.job ? this.job.toJSON() : null,
      undo: op ? { count: op.appids.length, time: op.time, names: op.names.slice(0, 6) } : null,
      seq: this.seq,
    };
  }

  /**
   * For Lodestar's home screen: how many non-Steam games the chosen account has, the cover files of the
   * newest few, and what the last add did. Reads Steam's files only; never changes anything.
   */
  async homeSummary(limit = 6) {
    await this.ready;
    const account = this.accounts.find((a) => a.id === this.accountId);
    const op = this.config.lastOp;
    const out = {
      steamFound: !!this.steamDir,
      steamAway: await this.checkSteamDrive(),
      accounts: this.accounts.length,
      accountName: account ? account.name : null,
      count: 0,
      covers: [],
      lastAdd: op ? { count: op.appids.length, time: op.time, names: op.names.slice(0, 3) } : null,
      error: null,
    };
    const paths = this.paths();
    if (!paths || out.steamAway) return out;
    let sf;
    try { sf = await steam.ShortcutFile.load(paths.shortcuts); } catch (e) {
      if (!(e instanceof steam.SteamError)) throw e;
      out.error = e.message;
      return out;
    }
    const entries = [...sf.each()];
    out.count = entries.length;
    // Steam adds new shortcuts at the end, so walk back from there; look at a few dozen at most.
    const lim = Math.max(0, Math.min(12, Number(limit) || 0));
    for (let i = entries.length - 1, looked = 0; i >= 0 && out.covers.length < lim && looked < 60; i--, looked++) {
      const files = steam.slotFiles(paths.grid, sf.entryAppid(entries[i]), 'cover');
      if (files.length) out.covers.push({ name: steam.ShortcutFile.text(entries[i], 'AppName'), file: files[0] });
    }
    return out;
  }

  // ----------------------------------------------------------------- accounts

  /** Re-read the accounts. True if any game's "already in Steam" state changed. */
  async refreshAccounts() {
    if (!this.steamDir && !(await this.locate())) { this.accounts = []; this.accountId = null; return false; }
    if (await this.checkSteamDrive()) return false;   // what it knows about Steam stays
    const accounts = await steam.listAccounts(this.steamDir, this.registry || undefined);
    this.accounts = accounts;
    if (!this.accountExplicit || !accounts.some((a) => a.id === this.accountId)) {
      this.accountId = accounts.length ? accounts[0].id : null;
      this.accountExplicit = false;
    }
    return this.refreshExisting();
  }

  /** Cheap check the window runs now and then while the adder is open: is Steam open, who is signed in. */
  async poll() {
    await this.ready;
    const who = () => JSON.stringify([this.steamDir, this.steamAway, this.accounts.map((a) => [a.id, a.name, a.active, !!a.avatar]), this.accountId, this.libraryError]);
    const before = who();
    const gamesChanged = await this.refreshAccounts();
    const [runningChanged, recentChanged] = await Promise.all([this.updateSteamRunning(), this.refreshRecent()]);
    if (who() !== before || runningChanged || recentChanged) this.publishState();
    else if (gamesChanged) this.publishGames();
    return { steamRunning: this.steamRunningNow };
  }

  async setAccount(accountId) {
    await this.ready;
    if (this.job && this.job.running) throw new ApiError('Please wait until the current job is finished.', 409);
    if (!this.accounts.some((a) => a.id === String(accountId))) throw new ApiError("That Steam account isn't on this PC.");
    this.accountId = String(accountId);
    this.accountExplicit = true;
    await this.refreshExisting();
    this.publishState();
    return { ok: true };
  }

  /** The account's Steam avatar as a data URL, or null. */
  async avatar(accountId) {
    const acc = this.accounts.find((a) => a.id === String(accountId));
    if (!acc || !acc.avatar || (await this.checkSteamDrive())) return null;
    try { return 'data:image/png;base64,' + (await fsp.readFile(acc.avatar)).toString('base64'); } catch { return null; }
  }

  async refreshExisting() {
    if (await this.checkSteamDrive()) return false;
    const paths = this.paths();
    let existing = new Map(), error = null;
    if (paths) {
      try { existing = (await steam.ShortcutFile.load(paths.shortcuts)).byExe(); } catch (e) {
        if (!(e instanceof steam.SteamError)) throw e;
        error = e.message;
      }
    }
    let changed = false;
    this.libraryError = error;
    for (const g of this.games.values()) {
      const found = existing.get(g.key);
      const was = g.existing;
      g.existing = found ? { appid: found[0], name: found[1] } : null;
      if (JSON.stringify(g.existing) !== JSON.stringify(was)) changed = true;
      if (!g.userToggled) {
        if (g.existing && !was) g.include = false;
        else if (was && !g.existing && !g.loose) g.include = true;
      }
    }
    return changed;
  }

  // ----------------------------------------------------------------- SteamGridDB key

  async checkKey() {
    const client = this.sgdb;
    if (!client) return;
    let status;
    try { await client.validate(); status = 'ok'; } catch (e) { status = e instanceof SGDBError && e.kind === 'auth' ? 'invalid' : 'offline'; }
    if (this.sgdb === client) this.keyStatus = status;
    this.publishState();
  }

  async setApiKey(key) {
    key = String(key ?? '').trim();
    if (!key) {
      this.sgdb = null;
      this.keyStatus = 'missing';
      this.saveKeyFn('');
      this.publishState();
      return { ok: true };
    }
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(key)) throw new ApiError("That doesn't look like a SteamGridDB API key. It's a long code made of letters and numbers.");
    const client = this.sgdbFactory(key);
    try { await client.validate(); } catch (e) {
      if (e instanceof SGDBError && e.kind === 'auth') throw new ApiError("SteamGridDB says that key isn't valid. Copy it again from your SteamGridDB settings page.");
      throw new ApiError(e.message);
    }
    this.sgdb = client;
    this.keyStatus = 'ok';
    this.saveKeyFn(key);
    this.startMatching([...this.games.values()].filter((g) => ['nokey', 'error', 'pending'].includes(g.status)));
    this.publishState();
    return { ok: true };
  }

  /** The key was changed somewhere else in Lodestar (achievements settings). */
  keyChanged() {
    const key = this.getKey();
    if (key === (this.sgdb ? this.sgdb.key : '')) return;
    this.sgdb = key ? this.sgdbFactory(key) : null;
    this.keyStatus = this.sgdb ? 'checking' : 'missing';
    if (this.sgdb) {
      this.startMatching([...this.games.values()].filter((g) => ['nokey', 'error', 'pending'].includes(g.status)));
      this.checkKey();
    }
    this.publishState();
  }

  async recheckKey() {
    if (!this.sgdb) return { status: this.keyStatus };
    this.keyStatus = 'checking';
    this.publishState();
    await this.checkKey();
    return { status: this.keyStatus };
  }

  authFailed() {
    this.keyStatus = 'invalid';
    this.publishState();
  }

  /** A lookup worked, so an earlier "offline" status is out of date. */
  reachedSgdb(client) {
    if (this.sgdb === client && (this.keyStatus === 'offline' || this.keyStatus === 'checking')) {
      this.keyStatus = 'ok';
      this.publishState();
    }
  }

  // ----------------------------------------------------------------- scanning

  async scan(folder) {
    folder = normDir(folder);
    if (!folder) throw new ApiError('Pick a folder first.');
    await this.ready;
    if (this.busy) throw new ApiError("Hang on, I'm still busy with the last thing.", 409);
    this.scanning = true;
    this.publish({ type: 'scan', state: 'start', folder });
    let found;
    try {
      await needDrive(folder);
      found = await search('games', folder, (done, total) => this.publish({ type: 'scan', state: 'progress', done, total }));
    } catch (e) {
      this.scanning = false;
      this.publish({ type: 'scan', state: 'failed' });
      throw e;
    }
    this.scanning = false;
    this.games = new Map();
    for (const f of found) {
      const g = new Game(`g${this.nextGameId++}`, f.name, f.exes[0], f.exes, f.folder, f.loose, f.app);
      this.games.set(g.id, g);
    }
    this.folder = folder;
    this.config.addRecent(folder);
    this.config.save();
    await this.refreshExisting();
    this.startMatching([...this.games.values()], null, false);
    this.publishGames();
    this.publish({ type: 'scan', state: 'done', count: found.length });
    this.refreshRecent().then((changed) => { if (changed) this.publishState(); }, () => {});
    return { count: found.length };
  }

  async addExe(exe) {
    await this.ready;
    exe = cleanPath(exe);
    await needDrive(exe);
    const found = await search('program', exe);
    const key = steam.exeKey(found.exes[0]);
    const dup = [...this.games.values()].find((g) => steam.exeKey(g.exe) === key);
    if (dup) return { id: dup.id };
    const g = new Game(`g${this.nextGameId++}`, found.name, found.exes[0], found.exes, found.folder, false, found.app);
    this.games.set(g.id, g);
    if (!this.folder) this.folder = found.folder;
    await this.refreshExisting();
    this.startMatching([g], null, false);
    this.publishGames();
    return { id: g.id };
  }

  removeGame(gid) {
    this.game(gid);
    this.games.delete(gid);
    this.publishGames();
    return { ok: true };
  }

  // ----------------------------------------------------------------- matching

  game(gid) {
    const g = this.games.get(gid);
    if (!g) throw new ApiError("That game isn't in the list anymore.", 404);
    return g;
  }

  current(gid, token) {
    const g = this.games.get(gid);
    return g && g.token === token ? g : null;
  }

  startMatching(games, query = null, publish = true) {
    for (const g of games) {
      if (!this.games.has(g.id)) continue;
      g.token++;
      if (!this.sgdb) {
        g.status = 'nokey';
        g.message = '';
        if (publish) this.publishGame(g.id);
        continue;
      }
      g.status = 'matching';
      g.message = '';
      g.match = null;
      g.resetArt();
      const token = g.token;
      this.lookups.run(() => this.matchTask(g.id, token, query)).catch(() => {});
      if (publish) this.publishGame(g.id);
    }
  }

  async matchTask(gid, token, query) {
    let mine = token;   // the token this task currently owns (the artwork lookup gets a new one)
    try {
      let g = this.current(gid, token);
      if (!g) return;
      const term = query || g.name;
      const exeStem = path.win32.parse(g.exe).name;
      const client = this.sgdb;
      if (!client) return;
      let results, match;
      try {
        results = await client.search(term);
        match = names.chooseMatch(term, results);
        if (!match) {
          for (const alt of names.fallbackTerms(term, exeStem)) {
            const altResults = await client.search(alt);
            const altMatch = names.chooseMatch(term, altResults);
            if (altMatch) { match = altMatch; results = altResults; break; }
            if (!results.length) results = altResults;
          }
        }
      } catch (e) {
        if (!(e instanceof SGDBError)) throw e;
        g = this.current(gid, token);
        if (!g) return;
        g.status = 'error';
        g.message = e.message;
        this.publishGame(gid);
        if (e.kind === 'auth') this.authFailed();
        return;
      }
      this.reachedSgdb(client);
      // SteamGridDB doesn't have many apps of Microsoft's store, and the nearest name is another game.
      g = this.current(gid, token);
      if (!g) return;
      if (g.store && !query && !(match && names.norm(match.name) === names.norm(term))) {
        const own = await this.listing(g.store.split('!')[0]).catch(() => null);
        if (own && own.cover) match = { id: MS_MATCH, name: own.name || g.name, year: own.release ? new Date(own.release * 1000).getUTCFullYear() : null, verified: false, own };
      }
      g = this.current(gid, token);
      if (!g) return;
      for (const r of results) this.searchIndex.set(r.id, r);
      g.query = term;
      g.candidates = names.rankCandidates(term, results).slice(0, 12);
      let artToken = null;
      if (match) { artToken = this.applyMatch(g, match); mine = artToken; }
      else { g.status = results.length ? 'choose' : 'notfound'; g.message = ''; }
      this.publishGame(gid);
      if (artToken !== null) await this.loadArt(gid, artToken);
    } catch {
      const g = this.current(gid, mine);   // only touch the game if no newer lookup took over
      if (!g) return;
      if (g.status === 'matching') { g.status = 'error'; g.message = 'Something went wrong while looking this up.'; }
      if (g.artState === 'loading') g.artState = 'ready';
      this.publishGame(gid);
    }
  }

  /** Returns the token for the artwork lookup. */
  applyMatch(g, match) {
    g.match = { id: Math.trunc(Number(match.id)), name: match.name || '', year: match.year ?? null, verified: !!match.verified };
    g.own = match.own || null;
    if (!g.nameLocked) g.name = names.displayName(g.match.name, g.name);
    g.status = 'matched';
    g.message = '';
    g.resetArt();
    g.artState = 'loading';
    g.token++;
    return g.token;
  }

  async loadArt(gid, token) {
    let g = this.current(gid, token);
    if (!g || !g.match) return;
    const gameId = g.match.id;
    if (gameId === MS_MATCH) {
      for (const kind of KIND_ORDER) {
        const url = g.own[kind];
        if (url) { g.options[kind] = [{ id: null, url, thumb: kind === 'cover' ? g.own.thumb || url : url, width: null, height: null, mime: null, style: null }]; g.art[kind] = g.options[kind][0]; if (g.include) this.images.get(url).catch(() => {}); } else g.artMissing.push(kind);
      }
      g.artState = 'ready';
      this.publishGame(gid);
      return;
    }
    const client = this.sgdb;
    if (!client) { g.artState = 'ready'; this.publishGame(gid); return; }
    for (const kind of KIND_ORDER) {
      let opts = null, error = null;
      try { opts = await client.art(kind, gameId); } catch (e) {
        if (!(e instanceof SGDBError)) throw e;
        error = e;
      }
      g = this.current(gid, token);
      if (!g) return;
      if (error) g.artErrors[kind] = error.message;
      else if (!opts.length) g.artMissing.push(kind);
      else { g.options[kind] = opts.slice(0, 30); g.art[kind] = opts[0]; }
      if (error && error.kind === 'auth') this.authFailed();
      if (opts && opts.length && g.include) this.images.get(opts[0].url).catch(() => {});   // start downloading early
      if (kind === 'cover') this.publishGame(gid);
    }
    g = this.current(gid, token);
    if (!g) return;
    g.artState = 'ready';
    this.publishGame(gid);
  }

  async loadArtSafe(gid, token) {
    try { await this.loadArt(gid, token); } catch {
      const g = this.current(gid, token);
      if (g && g.artState === 'loading') { g.artState = 'ready'; this.publishGame(gid); }
    }
  }

  rematch(gid, query) {
    const g = this.game(gid);
    if (query != null) {
      query = cleanText(query);
      if (!query) throw new ApiError('Type a name to search for.');
    }
    this.startMatching([g], query ?? null);
    return { ok: true };
  }

  async search(query) {
    query = cleanText(query);
    if (!query) return { results: [] };
    const client = this.sgdb;
    if (!client) throw new ApiError("Add your SteamGridDB API key first (it's free).");
    let results;
    try { results = await client.search(query); } catch (e) {
      if (!(e instanceof SGDBError)) throw e;
      if (e.kind === 'auth') this.authFailed();
      throw new ApiError(e.message, 502);
    }
    for (const r of results) this.searchIndex.set(r.id, r);
    return { results: names.rankCandidates(query, results).slice(0, 20) };
  }

  async coverPreview(sgdbId) {
    const client = this.sgdb;
    const id = Math.trunc(Number(sgdbId));
    if (!client || !Number.isFinite(id)) return { thumb: null };
    try {
      const opts = await client.art('cover', id);
      return { thumb: opts.length ? opts[0].thumb : null };
    } catch { return { thumb: null }; }
  }

  setMatch(gid, sgdbId) {
    const g = this.game(gid);
    let artToken = null;
    if (sgdbId == null) {
      g.token++;
      g.match = null;
      g.resetArt();
      g.status = 'noart';
      g.message = '';
    } else {
      if (!this.sgdb) throw new ApiError("Add your SteamGridDB API key first (it's free).");
      const id = Math.trunc(Number(sgdbId));
      const info = Number.isFinite(id) ? this.searchIndex.get(id) || g.candidates.find((c) => c.id === id) : null;
      if (!info) throw new ApiError('I lost track of that search result. Please search again.');
      artToken = this.applyMatch(g, info);
      if (!g.userToggled && !g.existing) g.include = true;
    }
    this.publishGame(gid);
    if (artToken !== null) this.lookups.run(() => this.loadArtSafe(gid, artToken)).catch(() => {});
    return { ok: true };
  }

  async artOptions(gid, kind) {
    if (!has(KINDS, kind)) throw new ApiError('Unknown artwork type.');
    const g = this.game(gid);
    if (!g.match) return { options: [] };
    if (g.options[kind] !== undefined) return { options: g.options[kind] };
    const gameId = g.match.id;
    const client = this.sgdb;
    if (!client || gameId === MS_MATCH) return { options: [] };
    let opts;
    try { opts = (await client.art(kind, gameId)).slice(0, 30); } catch (e) {
      if (!(e instanceof SGDBError)) throw e;
      throw new ApiError(e.message, 502);
    }
    const now = this.games.get(gid);
    if (now && now.match && now.match.id === gameId) now.options[kind] = opts;
    return { options: opts };
  }

  prefetchFor(g) {
    for (const [k, o] of Object.entries(g.art)) if (o && !g.artOff.has(k)) this.images.get(o.url).catch(() => {});
  }

  setInclude(ids, include) {
    include = !!include;
    for (const gid of ids || []) {
      const g = this.games.get(gid);
      if (!g || g.include === include) continue;
      g.include = include;
      g.userToggled = true;
      if (include) this.prefetchFor(g);
    }
    this.publishGames();
    return { ok: true };
  }

  /** patch: { include?, name?, exe?, art?: { kind: url | null } }. Checked completely before anything changes. */
  async updateGame(gid, patch) {
    patch = patch && typeof patch === 'object' ? patch : {};
    const g = this.game(gid);
    let name = null, exe = null;
    const art = [];
    if (has(patch, 'name')) {
      name = cleanText(String(patch.name ?? ''));
      if (!name) throw new ApiError("The name can't be empty.");
    }
    if (has(patch, 'exe')) {
      exe = normPath(cleanPath(String(patch.exe ?? '')) || '.');
      await needDrive(exe);
      if (!exe.toLowerCase().endsWith('.exe') || !(await isFileNow(exe))) throw new ApiError("That program doesn't exist anymore.");
    }
    if (patch.art && typeof patch.art === 'object') {
      for (const [kind, url] of Object.entries(patch.art)) {
        if (!has(KINDS, kind)) throw new ApiError('Unknown artwork type.');
        if (url === null) { art.push([kind, null]); continue; }
        const option = (g.options[kind] || []).find((o) => o.url === url);
        if (!option) throw new ApiError("That image isn't available anymore. Please pick another.");
        art.push([kind, option]);
      }
    }
    if (this.games.get(gid) !== g) throw new ApiError("That game isn't in the list anymore.", 404);
    if (has(patch, 'include')) {
      g.include = !!patch.include;
      g.userToggled = true;
      if (g.include) this.prefetchFor(g);
    }
    if (name !== null) { g.name = name; g.nameLocked = true; }
    if (exe !== null) {
      g.exe = exe;
      if (!g.exes.some((p) => steam.exeKey(p) === steam.exeKey(exe))) g.exes.unshift(exe);
    }
    for (const [kind, option] of art) {
      if (option === null) { g.artOff.add(kind); continue; }
      g.art[kind] = option;
      g.artOff.delete(kind);
      g.artPicked.add(kind);
      this.images.get(option.url).catch(() => {});
    }
    if (exe !== null) await this.refreshExisting();
    this.publishGame(gid);
    const now = this.games.get(gid);
    return now ? now.toJSON() : {};
  }

  // ----------------------------------------------------------------- jobs

  checkCanStart() {
    if (this.job && this.job.running) throw new ApiError("I'm already working on it.", 409);
    if (this.scanning) throw new ApiError("Hang on, I'm still scanning.", 409);
    if (!this.steamDir || !this.process) throw new ApiError("I couldn't find Steam on this PC.");
  }

  async startAdd(ids, confirmed, okGames = []) {
    await this.ready;
    this.checkCanStart();
    const paths = this.paths();
    if (!paths) throw new ApiError('Pick your Steam account first.');
    if (this.libraryError) throw new ApiError(this.libraryError);
    const games = [...new Set(ids || [])].map((i) => this.games.get(i)).filter(Boolean);
    if (!games.length) throw new ApiError('Select at least one game.');
    for (const g of games) await needDrive(g.exe);
    const missing = [];
    for (const g of games) if (!(await isFileNow(g.exe))) missing.push(g.name);
    if (missing.length) throw new ApiError(`I can't find the program for: ${missing.slice(0, 5).join(', ')}`);
    for (const g of games) if (g.store && !(await this.appFolder(g.store))) throw new ApiError(`${g.name} ${NOT_IN_WINDOWS}`);
    const snaps = games.map(snapOf);
    const accountId = this.accountId;
    const question = await this.restartQuestion(confirmed, okGames);
    if (question) return question;
    this.checkCanStart();
    const job = new Job('add', snaps, okGames);
    this.job = job;
    this.publishJob(job);
    this.runAdd(job, paths, accountId).catch(() => {});
    return { started: true, jobId: job.id };
  }

  setPhase(job, phase, message) {
    job.phase = phase;
    job.message = message;
    this.publishJob(job);
  }

  /** Don't copy games while their artwork lookups are still running. */
  async waitForLookups(ids, timeoutMs = 90000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const pending = ids.map((i) => this.games.get(i)).filter((g) => g && (g.status === 'matching' || g.artState === 'loading'));
      if (!pending.length) return;
      await sleep(150);
    }
  }

  async downloadArt(job) {
    const result = Object.fromEntries(job.snaps.map((s) => [s.id, {}]));
    const plans = new Map();   // first URL -> { promise, uses: [[game id, kind, urls]] }; games can share an image
    for (const snap of job.snaps) {
      const item = job.items[snap.id];
      item.state = 'artwork';
      for (const kind of KIND_ORDER) {
        if (snap.artOff.has(kind)) continue;
        const choice = snap.art[kind];
        if (!choice) {
          if (has(snap.artErrors, kind)) item.art.failed[kind] = snap.artErrors[kind];
          else if (snap.artMissing.includes(kind)) item.art.missing.push(kind);
          continue;
        }
        const urls = [choice.url];
        if (!snap.artPicked.has(kind)) urls.push(...(snap.options[kind] || []).filter((o) => o.url !== choice.url).slice(0, 2).map((o) => o.url));   // not hand-picked: allow fallbacks
        let plan = plans.get(urls[0]);
        if (!plan) { plan = { promise: this.images.get(urls[0]), uses: [] }; plans.set(urls[0], plan); }
        plan.uses.push([snap.id, kind, urls]);
      }
    }
    const total = [...plans.values()].reduce((n, p) => n + p.uses.length, 0);
    job.detail = total ? `0 of ${total} images` : '';
    this.publishJob(job);
    let done = 0, lastPublish = 0;
    await Promise.all([...plans.values()].map(async (plan) => {
      let first = null, firstError = null;
      try { first = await plan.promise; } catch (e) { firstError = e; }
      for (const [gid, kind, urls] of plan.uses) {
        let file = first, error = firstError;
        if (!file) {
          for (const alt of urls.slice(1)) {
            try { file = await withTimeout(this.images.get(alt), 180000); break; } catch (e) { error = e; }
          }
        }
        const item = job.items[gid];
        if (file) { result[gid][kind] = file; item.art.got.push(kind); }
        else item.art.failed[kind] = error instanceof SGDBError ? error.message : "Couldn't download it.";
        done++;
        job.progress = (0.8 * done) / total;
        job.detail = `${done} of ${total} images`;
        if (Date.now() - lastPublish > 80 || done === total) { lastPublish = Date.now(); this.publishJob(job); }
      }
    }));
    return result;
  }

  async runAdd(job, paths, accountId) {
    let closedByUs = false;
    try {
      this.setPhase(job, 'preparing', 'Finishing the artwork lookups…');
      await this.waitForLookups(job.gameIds);
      job.setSnaps(job.gameIds.filter((i) => this.games.has(i)).map((i) => snapOf(this.games.get(i))));
      if (!job.snaps.length) throw new JobError("Those games aren't in the list anymore.");
      this.setPhase(job, 'artwork', 'Downloading artwork…');
      const art = await this.downloadArt(job);

      job.steamWasRunning = await this.isSteamRunning();
      if (job.steamWasRunning) {
        await this.closeSteam(job);
        closedByUs = true;
      }
      job.progress = 0.88;
      this.setPhase(job, 'saving', 'Adding games to your library…');
      job.touched = true;

      const sf = await steam.ShortcutFile.load(paths.shortcuts);
      const replaced = path.join(paths.backups, `replaced-art-${steam.stamp()}`);
      const added = [];
      for (const snap of job.snaps) {
        const item = job.items[snap.id];
        const entry = (snap.store && sf.findByStore(snap.store)) || sf.findByExe(snap.exe);
        let appid;
        if (entry) {
          if (snap.store) sf.startsStore(entry, snap.store);   // it may have been one to its program, which Windows doesn't start
          appid = sf.entryAppid(entry);
          item.mode = 'updated';
          item.steamName = steam.ShortcutFile.raw(entry, 'AppName') === undefined ? snap.name : steam.ShortcutFile.text(entry, 'AppName');
        } else {
          const by = snap.store ? starter(snap.store) : { exe: snap.exe };
          appid = sf.add(snap.name, by.exe, by.args);
          if (snap.store) sf.setIcon(appid, snap.exe);   // until there's a better one
          item.mode = 'added';
          added.push(appid);
        }
        item.appid = appid;
        for (const [kind, src] of Object.entries(art[snap.id])) {
          try {
            const dest = await steam.installArt(paths.grid, appid, kind, src, replaced);
            if (kind === 'icon') sf.setIcon(appid, dest);
          } catch {
            item.art.got = item.art.got.filter((k) => k !== kind);
            item.art.failed[kind] = "Couldn't save it into Steam's artwork folder.";
          }
        }
      }
      const backup = await sf.save(paths.backups);
      const saved = (await steam.ShortcutFile.load(paths.shortcuts)).appids();
      if (added.some((a) => !saved.has(a))) throw new JobError("Steam's library file didn't keep the new games. Please try again.", true);
      for (const item of Object.values(job.items)) item.state = 'done';
      if (added.length) {
        this.config.lastOp = {
          kind: 'add', account: accountId, appids: added, time: Date.now() / 1000,
          names: job.snaps.filter((s) => job.items[s.id].mode === 'added').map((s) => job.items[s.id].name),
        };
        this.config.save();
      }
      job.progress = 0.96;
      if (job.steamWasRunning) {
        this.setPhase(job, 'starting', 'Starting Steam…');
        this.startSteam(job);
      }
      job.result = this.summary(job, backup);
      job.progress = 1;
      job.phase = 'done';
      job.message = 'All done';
    } catch (e) {
      this.failJob(job, e);
    } finally {
      await this.finishJob(job, closedByUs, () => {
        if (job.phase === 'done') for (const s of job.snaps) { const g = this.games.get(s.id); if (g) g.userToggled = false; }
      });
    }
  }

  failJob(job, e) {
    job.phase = 'failed';
    if (e instanceof JobError) { job.error = e.message; job.retry = e.retry; }
    else if (e instanceof steam.SteamError) { job.error = e.message; job.retry = true; }
    else { job.error = `Something unexpected went wrong: ${e && e.message ? e.message : e}`; job.retry = true; }
  }

  async finishJob(job, closedByUs, extra) {
    if (closedByUs && !job.steamStarted) {
      try { this.startSteam(job); } catch { /* the user can start Steam */ }
    }
    try { extra(); } catch { /* bookkeeping only */ }
    try { await this.refreshExisting(); } catch { /* shown on the next poll */ }
    await this.updateSteamRunning();
    job.running = false;   // only now: whoever asks whether it's finished also sees the list the way it is afterwards
    this.publishJob(job);
    this.publishGames();
    this.publishState();
  }

  summary(job, backup) {
    const problems = [];
    for (const snap of job.snaps) {
      const item = job.items[snap.id];
      const { name, art } = item;
      const anyArt = art.got.length || art.missing.length || Object.keys(art.failed).length;
      if (snap.status === 'noart' || (snap.status === 'matched' && !anyArt)) continue;   // no artwork by the user's own choice
      // `text` is about one game; `many` says the same thing when several games share it.
      if (['notfound', 'choose', 'nokey', 'error'].includes(snap.status)) {
        const [one, many] = {
          notfound: ["SteamGridDB doesn't know this game", "SteamGridDB doesn't know these games"],
          choose: ["it wasn't matched to a game on SteamGridDB", "they weren't matched to games on SteamGridDB"],
          nokey: ['no SteamGridDB API key was set', 'no SteamGridDB API key was set'],
          error: ["SteamGridDB couldn't be reached", "SteamGridDB couldn't be reached"],
        }[snap.status];
        problems.push({ game: name, text: `Added without artwork, because ${one}.`, many: `Added without artwork, because ${many}.` });
        continue;
      }
      const missing = KIND_ORDER.filter((k) => art.missing.includes(k)).map((k) => KIND_WORDS[k]);
      if (missing.length) problems.push({ game: name, text: `SteamGridDB has no ${orList(missing)} for this game.`, many: `SteamGridDB has no ${orList(missing)} for these games.` });
      for (const [kind, reason] of Object.entries(art.failed)) {
        const t = `Couldn't get the ${KIND_WORDS[kind]}: ${String(reason).replace(/\.+$/, '')}.`;
        problems.push({ game: name, text: t, many: t });
      }
    }
    const modes = Object.values(job.items).map((i) => i.mode);
    return {
      added: modes.filter((m) => m === 'added').length, updated: modes.filter((m) => m === 'updated').length,
      problems, backup: backup || null, steamStarted: job.steamStarted, steamWasRunning: job.steamWasRunning,
    };
  }

  async startUndo(confirmed, okGames = []) {
    await this.ready;
    this.checkCanStart();
    const op = this.config.lastOp;
    if (!op) throw new ApiError("There's nothing to undo.");
    const question = await this.restartQuestion(confirmed, okGames);
    if (question) return question;
    this.checkCanStart();
    const job = new Job('undo', [], okGames);
    this.job = job;
    this.publishJob(job);
    this.runUndo(job, structuredClone(op)).catch(() => {});
    return { started: true, jobId: job.id };
  }

  async runUndo(job, op) {
    let closedByUs = false;
    try {
      const paths = new steam.AccountPaths(this.steamDir, String(op.account));
      const appids = new Set((op.appids || []).map(Number).filter(Number.isFinite).map((n) => n >>> 0));
      job.steamWasRunning = await this.isSteamRunning();
      if (job.steamWasRunning) {
        await this.closeSteam(job);
        closedByUs = true;
      }
      this.setPhase(job, 'saving', 'Removing the games I added…');
      job.touched = true;
      const sf = await steam.ShortcutFile.load(paths.shortcuts);
      const removed = sf.remove(appids);
      const backup = removed ? await sf.save(paths.backups) : null;
      const moved = path.join(paths.backups, `undone-art-${steam.stamp()}`);
      for (const appid of appids) await steam.removeArt(paths.grid, appid, moved);
      this.config.lastOp = null;
      this.config.save();
      if (job.steamWasRunning) {
        this.setPhase(job, 'starting', 'Starting Steam…');
        this.startSteam(job);
      }
      job.result = { removed, backup: backup || null, steamStarted: job.steamStarted };
      job.progress = 1;
      job.phase = 'done';
      job.message = 'Undone';
    } catch (e) {
      this.failJob(job, e);
    } finally {
      await this.finishJob(job, closedByUs, () => {});
    }
  }

  dismissJob() {
    if (this.job && this.job.running) throw new ApiError("I'm still working on it.", 409);
    this.job = null;
    this.publishState();
    return { ok: true };
  }

  // ----------------------------------------------------------------- small actions

  async openSteam() {
    await this.ready;
    if (!this.steamDir || !this.process) throw new ApiError("I couldn't find Steam on this PC.");
    await this.needSteam();
    try { await this.process.openLibrary(); } catch (e) { throw new ApiError(`Windows couldn't open Steam (${e.message}).`); }
    return { ok: true };
  }

  async openUrl(url) {
    url = String(url || '');
    if (!url.startsWith('https://www.steamgriddb.com/')) throw new ApiError("That link isn't allowed.");
    await this.openUrlFn(url);
    return { ok: true };
  }

  async showBackups() {
    await this.ready;
    const paths = this.paths();
    if (!paths) throw new ApiError('Pick your Steam account first.');
    await this.needSteam();
    const target = (await isDirQuick(paths.backups)) ? paths.backups : paths.config;
    const err = await this.openPathFn(target);
    if (err) throw new ApiError(`Windows couldn't open that (${err}).`);
    return { ok: true };
  }

  // ----------------------------------------------------------------- folder browser

  async places() {
    const out = [];
    const add = async (label, p, kind) => {
      if (p && out.every((x) => x.path.toLowerCase() !== p.toLowerCase()) && (await isDirQuick(p))) out.push({ label, path: p, kind });
    };
    const home = os.homedir();
    for (const [label, key] of [['Desktop', 'desktop'], ['Downloads', 'downloads'], ['Documents', 'documents']]) {
      await add(label, this.knownFolders[key] || path.join(home, label), key);
    }
    // A drive that isn't answering is listed as such, so nobody wonders where it went.
    const letters = await drives.letters(), answers = await Promise.all(letters.map((c) => drives.ok(`${c}\\`, 1200)));
    for (const [i, c] of letters.entries()) {
      if (answers[i]) await add(c, `${c}\\`, 'drive'); else out.push({ label: c, path: `${c}\\`, kind: 'drive', silent: true });
    }
    for (const [i, c] of letters.entries()) if (answers[i]) await add(`${c}\\Games`, `${c}\\Games`, 'games');
    await this.refreshRecent();
    return { places: out, recent: this.recentOk.slice() };
  }

  async listDir(dir, mode) {
    dir = normDir(dir);
    if (dir) await needDrive(dir);
    if (!dir || !(await isDirQuick(dir, 4000))) throw new ApiError("That folder doesn't exist.", 404);
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) {
      if (e.code === 'EPERM' || e.code === 'EACCES') throw new ApiError("Windows won't let me open that folder.", 403);
      throw new ApiError(`I couldn't open that folder (${e.code || e.message}).`);
    }
    const dirs = [], files = [];
    for (const e of entries) {
      if (dirs.length + files.length > 3000) break;
      const full = path.join(dir, e.name);
      try {
        let isDir = e.isDirectory(), isFile = e.isFile();
        if (e.isSymbolicLink()) {   // a link to a drive that isn't answering stays in the list, opening it says what's wrong
          const st = await statQuick(full);
          isDir = st ? st.isDirectory() : !(await drives.ok(full));
          isFile = !!st && st.isFile();
        }
        if (isDir) { if (!scan.hidden(e.name)) dirs.push({ name: e.name, path: full }); }
        else if (isFile && mode === 'exe' && e.name.toLowerCase().endsWith('.exe')) files.push({ name: e.name, path: full, size: (await fsp.stat(full)).size });
      } catch { /* unreadable entry */ }
    }
    const byName = (a, b) => { const x = a.name.toLowerCase(), y = b.name.toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; };
    dirs.sort(byName);
    files.sort(byName);
    const parent = path.win32.dirname(dir);
    return { path: dir, parent: parent !== dir ? parent : null, dirs, files };
  }
}

module.exports = { AdderService, ApiError, JobError, Game, Job, Limiter, cleanText, cleanPath, normDir, normPath, KIND_ORDER, KIND_WORDS };
