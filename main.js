const { app, BrowserWindow, ipcMain, dialog, safeStorage, shell, Tray, Menu, Notification, nativeImage, clipboard, screen, session, globalShortcut } = require('electron');
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { pathToFileURL, fileURLToPath } = require('url');
const crypto = require('crypto');
const drives = require('./disk/drives');
const { walkRoots, walkSaves, EMU_INIS } = require('./disk/roots');
const { finder } = require('./disk/found');
const { low, placeTest, isShelfName } = require('./disk/homes');
const { registerAdder } = require('./adder/ipc');
const { findSteam, accountGames, installedApps, steamId64 } = require('./adder/steam');
const appx = require('./disk/appx'), { appFolder } = require('./disk/lists');
const steamArtwork = require('./disk/steamart'), storeFacts = require('./disk/storefacts'), romList = require('./disk/roms'), saveKeeper = require('./disk/keeper'), shopList = require('./disk/shops'), jumpBack = require('./disk/jump'), yearList = require('./disk/years');
const { legacyMotion } = require('./adder/config');

/* ---------- name + data folder ---------- */
const APP_NAME = 'Lodestar';
const APP_ID = 'app.lodestar.desktop';   // Windows taskbar, notifications and start-with-Windows entry
app.setName(APP_NAME);
// Lodestar never records video. Chromium still tries the graphics card's encoder when a video starts, and with some NVIDIA
// drivers that crashes the graphics process, which after three times turns acceleration off for the whole app.
app.commandLine.appendSwitch('disable-accelerated-video-encode');
// The page may tidy up its memory when you pause (Rest in index.html). By itself it lets 200 MB and more pile up.
app.commandLine.appendSwitch('js-flags', '--expose-gc');
// LODESTAR_DATA_DIR runs Lodestar on a separate data folder (tests and demos); nothing is copied into it.
const DATA_OVERRIDE = process.env.LODESTAR_DATA_DIR ? path.resolve(process.env.LODESTAR_DATA_DIR) : '';
app.setPath('userData', DATA_OVERRIDE || path.join(app.getPath('appData'), APP_NAME));
// Lodestar joins the achievement tracker (earlier called Laurel, and before that Achievement Manager) with the
// Steam games adder. On the first start, copy the newest old achievement data folder over: settings, library,
// art caches and the encrypted sign-ins together with "Local State", which holds the key that decrypts them.
// This has to happen before the app is ready, because Electron reads "Local State" while starting.
// The old folders are left as they are.
const OLD_DATA = ['Laurel', 'achievement-manager', 'Achievement Manager'];
const SKIP_COPY = /^(Cache|Code Cache|GPUCache|DawnCache|DawnGraphiteCache|DawnWebGPUCache|GrShaderCache|ShaderCache|Crashpad|blob_storage|Shared Dictionary|logs|lockfile|Singleton\w*)$/i;
(() => {
  try {
    const now = app.getPath('userData');
    if (DATA_OVERRIDE || fs.existsSync(path.join(now, 'settings.json'))) return;
    const age = (dir) => Math.max(...['settings.json', 'library.json'].map((f) => { try { return fs.statSync(path.join(dir, f)).mtimeMs; } catch { return 0; } }));
    const old = OLD_DATA.map((n) => path.join(app.getPath('appData'), n))
      .filter((d) => path.resolve(d).toLowerCase() !== path.resolve(now).toLowerCase() && fs.existsSync(path.join(d, 'settings.json')))
      .sort((a, b) => age(b) - age(a))[0];
    if (!old) return;
    fs.mkdirSync(now, { recursive: true });
    for (const e of fs.readdirSync(old)) {
      if (SKIP_COPY.test(e)) continue;
      try { fs.cpSync(path.join(old, e), path.join(now, e), { recursive: true, force: false, errorOnExist: false }); } catch {}
    }
    fs.writeFileSync(path.join(now, 'migrated.json'), JSON.stringify({ from: old, at: Date.now() }));
  } catch {}
})();

/* ---------- small fs helpers ---------- */
/* A file can be there and still not be readable for a moment: a game is just writing it or has it locked, or the drive has
   a hiccup. Each time, `stumbles` goes up, so whoever reads a game can tell that it didn't see everything (see steady). */
let stumbles = 0;
const { stumble, rt, rj, isFile, dirOk, appIdIn, definitions, saveFolders } = require('./disk/gamefiles')(() => { stumbles++; });
// It could be read but makes no sense. If it changed within the last minute, it's most likely only half written.
const halfWritten = (p) => { try { if (Math.abs(Date.now() - fs.statSync(p).mtimeMs) < 60000) stumbles++; } catch (e) { stumble(e); } };

/* ---------- 1. find game roots (folders with emulator files) ---------- */
const isInside = (parent, child) => { const rel = path.relative(parent, child); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
const tick = () => new Promise((r) => setImmediate(r));

/* Game and emulator folders Lodestar can't look into right now: their drive isn't answering or isn't connected (see
   disk/drives.js). Nothing on such a drive is touched, and its games stay as Lodestar saw them last. */
const away = new Map();   // folder -> 'silent' | 'gone'
const awayList = () => [...away].map(([dir, why]) => ({ dir, why, drive: drives.driveOf(dir) }));
function setAway(dir, why) {
  if (!settings.dirs.includes(dir) && !(settings.emuDirs || []).includes(dir)) why = null;   // taken out of Lodestar meanwhile
  if ((away.get(dir) || null) === why) return;
  const c = rootCache.get(dir);
  if (why) away.set(dir, why); else { away.delete(dir); if (c) c.at = 0; }   // back again: search it anew, a lot can have happened
  tellWindow('away', awayList());
}
async function checkAway(dirs) {
  await Promise.all([followPlaces(), ...dirs.map((d) => drives.follow(d))]);
  guardFiles();   // a folder on C: can turn out to lead to another drive
  await Promise.all([...dirs.map(async (d) => setAway(d, await drives.why(d))), ...places().filter((p) => !drives.own(p)).map((p) => drives.ok(p))]);
}
// Where Lodestar looks without being told to: AppData, Documents and the usual places of emulators. Any of these can lead
// to another drive as well, and that has to be known before something in there is looked at.
const places = () => [...saveRoots(), ...emuPlaces()];
let followed = { at: 0, done: null };
function followPlaces() {
  if (Date.now() - followed.at > 60000) followed = { at: Date.now(), done: Promise.all(places().map((p) => drives.follow(p))) };
  return followed.done;
}

/* The search reads folders in the background, so the window never locks up, and the first one reports progress. On other
   drives it runs in a process of its own. Each library folder's result is remembered for 10 minutes, or 2 when somebody
   comes back to look at their games: maybe they've just installed one (see scan). A second request while one is running
   waits for that one instead of starting over. Answers null when the folder is away. */
const rootCache = new Map();   // folder -> { roots, at, p }
const ROOT_TTL = Number(process.env.AM_ROOTS_MS) || 600000, ROOT_SOON = Number(process.env.AM_ROOTS_SOON_MS) || 120000;
const scanProg = new Map();   // folder -> { dirs, found } while a search runs
let progAt = 0;
const tellScan = () => tellWindow('scan', [...scanProg].map(([d, v]) => ({ dir: d, ...v })));
function rootsFor(dir, force) {
  const c = rootCache.get(dir);
  if (c && c.p) return c.p;
  if (c && !force && Date.now() - c.at < ROOT_TTL) return Promise.resolve(c.roots);
  const entry = c || { roots: [], at: 0 }, first = !entry.at;
  const onProg = first ? (dirs, found) => {
    scanProg.set(dir, { dirs, found });
    if (Date.now() - progAt > 250) { progAt = Date.now(); tellScan(); }
  } : undefined;
  if (first) scanProg.set(dir, { dirs: 0, found: 0 });
  entry.p = (async () => {
    try {
      const why = await drives.why(dir);
      setAway(dir, why);
      if (why) return null;
      const known = Object.values(lib()).filter((g) => g.source === 'local' && !g.found && isInside(path.resolve(dir), g.gid)).map((g) => g.gid);
      const roots = await (drives.own(dir) ? walkRoots(dir, onProg, known) : drives.outside('roots', [dir, known], onProg));
      if (!first && roots.join('|') !== entry.roots.join('|')) blurred.add('local');   // a game was installed or removed
      Object.assign(entry, { roots, at: Date.now() });
      return roots;
    } catch (e) {
      if (e.silent) setAway(dir, 'silent');
      return null;
    } finally { entry.p = null; if (first) { scanProg.delete(dir); tellScan(); } }
  })();
  rootCache.set(dir, entry);
  return entry.p;
}

/* App ID: steam_appid.txt, or AppId= inside the emulator's .ini (see disk/gamefiles.js). Looks in parent folders too,
   because the emulator files often sit in bin\x64 while steam_appid.txt is in the game folder. */
function findAppId(root, base) {
  let d = root;
  for (let i = 0; i < 4; i++) {
    const r = appIdIn(d);
    if (r) return i ? { appId: r.appId, from: r.from + ' in ' + path.basename(d) } : r;
    const up = path.dirname(d);
    if (up === d || !base || !isInside(base, up)) break;
    d = up;
  }
  return { appId: null, from: null };
}

/* ---------- 2. where might progress be saved? ---------- */
// `all` = also those on drives that aren't answering. `own` = the folders the game was told to use: known already for a found one.
function saveBases(root, all = false, own = saveFolders(root)) {
  const bases = [...own];
  // Default global locations
  const appdata = process.env.APPDATA || path.join(os.homedir(), '.local', 'share');
  bases.push(path.join(appdata, 'GSE Saves'), path.join(appdata, 'Goldberg SteamEmu Saves'));
  if (process.env.PUBLIC) {
    const steam = path.join(process.env.PUBLIC, 'Documents', 'Steam');
    bases.push(path.join(steam, 'CODEX'), path.join(steam, 'RUNE'));
  }
  return all ? bases : bases.filter(drives.safe);
}
// A game can keep its saves on another drive than itself. Without that drive it would look as if nothing was unlocked yet.
async function savesAway(root, own) {
  const last = lib()['local:' + root] || {}, found = hints.get(root) || saveIdx.find((e) => e.appId && e.appId === last.appId && !drives.own(e.file));
  for (const b of [...saveBases(root, true, own), ...(found ? [found.file] : [])]) if (!drives.own(b)) { const why = await drives.why(b); if (why) return drives.says(b, why); }
  return '';
}

/* ---------- 3. progress readers ---------- */
function parseIni(text) {
  const out = {}; let sec = null;
  for (const line of text.split(/\r?\n/)) {
    const s = line.match(/^\s*\[(.+?)\]\s*$/);
    if (s) { sec = s[1]; out[sec] = {}; continue; }
    const kv = line.match(/^\s*([^=;#]+?)\s*=\s*(.*?)\s*$/);
    if (sec && kv) out[sec][kv[1].toLowerCase()] = kv[2];
  }
  return out;
}

const truthy = (v) => v === true || v === 1 || v === '1' || String(v).toLowerCase() === 'true';
function readProgressFile(file) {
  const map = {};
  if (/\.json$/i.test(file)) {
    const j = rj(file);
    if (!j) halfWritten(file);
    if (!j || Array.isArray(j)) return null;
    for (const [k, v] of Object.entries(j)) if (v && typeof v === 'object') map[k] = { earned: truthy(v.earned), time: Number(v.earned_time) || 0 };
  } else {
    const t = rt(file);
    if (!t) { halfWritten(file); return null; }
    for (const [k, v] of Object.entries(parseIni(t))) {
      if (k.toLowerCase() === 'steamachievements') continue;
      map[k] = { earned: truthy(v.achieved), time: Number(v.unlocktime) || 0 };
    }
  }
  return Object.keys(map).length ? map : null;
}

/* Fallback: index every achievements.json / achievements.ini under AppData, ProgramData and Documents,
   then match a game to one by App ID (folder name) or by overlapping achievement names. */
function saveRoots() {
  const e = process.env, r = [];
  for (const v of [e.APPDATA, e.LOCALAPPDATA, e.PROGRAMDATA]) if (v) r.push(v);
  for (const v of [e.PUBLIC, e.USERPROFILE]) if (v) r.push(path.join(v, 'Documents'));
  if (e.AM_EXTRA_ROOTS) r.push(...e.AM_EXTRA_ROOTS.split(path.delimiter));
  return [...new Set(r)];
}
const idFromPath = (file) => path.dirname(file).split(path.sep).slice(-3).reverse().find((x) => /^\d{3,}$/.test(x)) || null;
let saveIdx = [], saveIdxAt = 0;
const hints = new Map(), mapCache = new Map();
/* Making that index means looking through thousands of folders. So it's made in the background and only when there's a
   reason: every 10 minutes, or after a minute when somebody comes to look at their games or plays one whose progress
   hasn't turned up yet (`soon`). Until it's done the last one counts, right after a start the one from last time. */
const SAVES_MS = Number(process.env.AM_SAVES_MS) || 600000, SAVES_SOON_MS = Number(process.env.AM_SAVES_SOON_MS) || 60000;
const saveIdxFile = () => path.join(app.getPath('userData'), 'saved-progress.json');
const unfound = new Set();   // games whose progress hasn't been found
let saveIdxP = null, saveIdxKept = false;
const setSaveIndex = (files, at) => { saveIdx = files.map((file) => ({ file, appId: idFromPath(file) })); saveIdxAt = at; };
function freshenSaves(soon) { if (Date.now() - saveIdxAt > (soon ? SAVES_SOON_MS : SAVES_MS)) buildSaveIndex(); }
function buildSaveIndex() {
  if (saveIdxP) return saveIdxP;
  saveIdxP = (async () => {
    const own = [], skipped = [], linked = [];
    for (const r of saveRoots()) (!(await drives.ok(r)) ? skipped : drives.own(r) ? own : linked).push(r);
    const { files: found, whole } = await walkSaves(own);
    for (const r of linked) { try { found.push(...(await drives.outside('saves', [r])).files); } catch { skipped.push(r); } }
    // What it couldn't look at this time stays as it was.
    const had = new Set(found);
    for (const { file } of saveIdx) if (!had.has(file) && (!whole || skipped.some((r) => isInside(path.resolve(r), file)))) found.push(file);
    const changed = found.length !== saveIdx.length || found.some((f, i) => f !== saveIdx[i].file), again = saveIdxAt > 0;
    setSaveIndex(found, Date.now());
    if (changed || !saveIdxKept) { saveIdxKept = true; fs.promises.writeFile(saveIdxFile(), JSON.stringify(found)).catch(() => {}); }
    if (changed) { hints.clear(); emptyFiles.clear(); if (again) blurred.add('local'); setTimeout(() => trackLocal(), 0); }
    return saveIdx;
  })().finally(() => { saveIdxP = null; });
  return saveIdxP;
}
async function saveIndexReady() {
  if (saveIdxAt) return;
  let last = null;
  try { last = JSON.parse(fs.readFileSync(saveIdxFile(), 'utf8')); } catch {}
  if (!Array.isArray(last)) { await buildSaveIndex(); return; }
  saveIdxKept = true;
  setSaveIndex(last.filter((f) => typeof f === 'string'), 1);   // from last time, so it's made anew at the next chance
}
function cachedMap(file) {
  if (!drives.safe(file)) { stumbles++; return null; }
  let st;
  try { st = fs.statSync(file); } catch (e) { stumble(e); return null; }
  const c = mapCache.get(file);
  if (c && c.m === st.mtimeMs) return c.map;
  const before = stumbles, map = readProgressFile(file);
  // Only remembered when it was read for sure: not locked, and not so fresh that the rest may still be on its way.
  if (stumbles === before && Math.abs(Date.now() - st.mtimeMs) > 2000) mapCache.set(file, { m: st.mtimeMs, map }); else mapCache.delete(file);
  return map;
}
/* Games that don't say which they are can be many, and each of them is searched for in all of these files. So within one round
   a file is only read once, and that counts for all of them, also when it can't be read right now. */
let round = 0;
function once(read) {
  const had = new Map();
  let at = -1;
  return (k) => {
    if (at !== round) { had.clear(); at = round; }
    if (had.has(k)) { if (had.get(k).unsure) stumbles++; return had.get(k).got; }
    const before = stumbles, got = read(k);
    had.set(k, { got, unsure: stumbles !== before });
    return got;
  };
}
const peek = once(cachedMap);
/* Whose progress is it? Mostly the file says so: it's filed under the game's App ID. Where a game's own files don't say what
   that is, the names of its achievements can tell, if they are names of its own: "ACH_1" could be anybody's, and the ones in
   Steam's example are in many games. And a file counts for one game only. If another one says it has the App ID the file is
   under, or has had this progress before, it's that one's. */
const BY_NAMES = 'matched by achievement names', BORROWED = '480';   // Steam's test app, which other games borrow
const ANYBODYS = /^(new|ach(v|(ie?|ei)ve?(ments?)?)?s?|troph(y|ies)|steam|stats?|id|name|no|num(ber)?|test|one|two|three|four|five|six|seven|eight|nine|ten)+$/;
const EXAMPLE = /^ACH_(WIN_ONE_GAME|WIN_100_GAMES|HEAVY_FIRE|TRAVEL_FAR_(ACCUM|SINGLE))$/i;
/** What a name says besides its number: "ACH_LEVEL_3" and "ACH_LEVEL_4" both say "level" */
const saying = (n) => (EXAMPLE.test(n) ? '' : n.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 1 && !ANYBODYS.test(w)).join(' '));
const telling = (names) => new Set(names.map(saying).filter(Boolean)).size > 2;
const bland = new WeakMap();   // what's in a file -> true if all of its names together don't say anything
const tells = (map, hit) => { if (!bland.has(map)) bland.set(map, !telling(Object.keys(map))); return !bland.get(map) && telling(hit); };
/** The names in a file that are achievements of a game, if nearly all of them are. Else null. */
function inCommon(map, names) {
  const keys = Object.keys(map || {}), hit = keys.filter((k) => names.has(k));
  return hit.length && hit.length >= Math.min(3, names.size) && hit.length >= keys.length * 0.9 ? hit : null;
}
const oneFolder = (a, b) => isInside(a, b) || isInside(b, a);   // the same game: its folder, and the one in it that has the emulator
const foundNow = () => foundList || (foundList = foundOn() ? onPc.games() : []);
const foundIn = () => foundRoots || (foundRoots = new Set(foundNow().flatMap((f) => [f.root, ...f.was]).map(low)));   // their folders, also those from before they were moved
/** Is this file another game's? */
function anothers(file, root) {
  const id = idFromPath(file), found = foundNow(), was = ((found.find((f) => f.root === root) || {}).was || []).map(low);
  // Not the one it was itself before you moved it, and not one that is gone
  const other = (r, e = lib()['local:' + r]) => !oneFolder(r, root) && !was.includes(low(r)) && !(e && (e.gone || (e.found && !foundIn().has(low(r)))));
  return [...hints].some(([r, h]) => h.file === file && other(r)) || Object.values(lib()).some((e) => e.source === 'local' && (e.save === file || (id && id !== BORROWED && e.appId === id)) && other(e.gid, e))
    || (!!id && id !== BORROWED && found.some((f) => f.emu && f.emu.appId === id && other(f.root)));
}
/** Would a file with these names fit another game here as well? */
const defsIn = once((r) => (drives.safe(r) && definitions(r)) || []), nameSets = new WeakMap();
const namesOf = (list) => { let s = nameSets.get(list); if (!s) nameSets.set(list, s = new Set(list.map((a) => a.name || a.id))); return s; };
function fitsOthers(map, root) {
  const fits = (r, names) => names.size > 0 && !oneFolder(r, root) && !!inCommon(map, names);
  return foundNow().some((f) => f.emu && f.emu.defs && fits(f.root, namesOf(f.emu.defs))) || Object.values(lib()).some((e) => e.source === 'local' && !e.gone && e.achievements && fits(e.gid, new Set(e.achievements.map((a) => a.id))))
    || [...rootCache.values()].flatMap((c) => c.roots).some((r) => fits(r, namesOf(defsIn(r))));
}
/** Are its names enough to say that this file is this game's? */
function speakFor(root, { file, appId }, map, hit) {
  const sure = tells(map, hit) || (lib()['local:' + root] || {}).save === file;
  if (!sure && appId && appId !== BORROWED) return false;   // that's most of them, so the rest isn't even looked at
  return !anothers(file, root) && (sure || !fitsOthers(map, root));
}
function discoverProgress(root, appId, defNames) {
  const idx = saveIdx;
  const hint = hints.get(root);
  if (hint && hint.via === BY_NAMES && anothers(hint.file, root)) hints.delete(root); else if (hint) {
    const before = stumbles, map = cachedMap(hint.file);
    if (map) return { map, file: hint.file, via: hint.via };
    if (stumbles !== before) return null;   // it's still this file, it just can't be read right now
    hints.delete(root);
  }
  let pick = null;
  if (appId) for (const e of idx) if (e.appId === appId && peek(e.file)) { pick = { file: e.file, via: 'found by App ID' }; break; }
  if (!pick && defNames && defNames.size) {
    let best = 0, bestM = 0;
    for (const e of idx) {
      if (e.appId && appId && e.appId !== appId) continue;
      const map = peek(e.file), hit = inCommon(map, defNames);
      if (!hit || !speakFor(root, e, map, hit)) continue;
      let m = 0; try { m = fs.statSync(e.file).mtimeMs; } catch {}
      if (hit.length > best || (hit.length === best && m > bestM)) { best = hit.length; bestM = m; pick = { file: e.file, via: BY_NAMES }; }
    }
  }
  if (!pick) return null;
  hints.set(root, pick);
  return { map: cachedMap(pick.file), file: pick.file, via: pick.via };
}

function readProgress(root, appId, defNames, own) {
  for (const base of saveBases(root, false, own)) {
    for (const dir of appId ? [path.join(base, appId), path.join(base, appId, 'Stats'), base] : [base]) {
      for (const f of ['achievements.json', 'achievements.ini']) {
        const file = path.join(dir, f);
        const map = isFile(file) ? readProgressFile(file) : null;
        if (map) { unfound.delete(root); return { map, file, via: 'save folder' }; }
      }
    }
  }
  const found = discoverProgress(root, appId, defNames);
  if (found) unfound.delete(root); else unfound.add(root);
  return found || { map: {}, file: null, via: null };
}

/* ---------- 4. build one game ---------- */
const GENERIC = /^(x86|x64|amd64|win(32|64|gdk|dows(noeditor|client)?)?|bin(32|64|aries)?|game|release|shipping|retail|engine|plugins|managed|content|data|thirdparty|steamworks|steamv?\d+|sdk|redist|.+_data)([-_ ]?(x?86|x?64|dx\d+|shipping|release|retail|win(32|64)|(32|64)bit))*$/i;
// Which added folder does this game live under? (shortest match = the library folder)
const baseFor = (root) => settings.dirs.map((d) => path.resolve(d))
  .filter((d) => { const rel = path.relative(d, root); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); })
  .sort((x, y) => x.length - y.length)[0] || null;
// Name = the game's folder: the first folder under the one you added (a library), or the added folder
// itself when you picked the game directly. Folders like bin, x64, Win64, Plugins, Game_Data are skipped.
// Download/release folder names ("Some-Game-SteamRIP.com", "Game.v1.2-GROUP", "Game [Repack]") → "Some Game"
const WRAPPER = /(steamrip|repack|fitgirl|dodi|elamigos|gog|igg|skidrow|codex|plaza|rune|tenoke|empress|flt|razor1911|darksiders|p2p|\.com|\.net|\.org)\b/i;
function cleanName(n) {
  let t = String(n || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/[-_. ]+(steamrip(\.com)?|repack|fitgirl|dodi|elamigos|gog|igg-?games|skidrow|codex|plaza|rune|tenoke|empress|flt|razor1911|darksiders|p2p)\b.*$/i, '')
    .replace(/[-_. ]+v?\d+(\.\d+){1,3}[a-z]?\b.*$/i, '').replace(/[-_. ]+build[-_. ]?\d+.*$/i, '');
  if (!/\s/.test(t.trim())) t = t.replace(/[-_.]+/g, ' ');
  return t.replace(/\s+/g, ' ').trim() || String(n);
}
function niceName(root, base) {
  const rel = base ? path.relative(base, root) : '';
  const segs = rel && !rel.startsWith('..') ? rel.split(path.sep).filter(Boolean) : [];
  if (segs.length && !GENERIC.test(segs[0])) {
    if (WRAPPER.test(segs[0]) && segs[1] && !GENERIC.test(segs[1])) return cleanName(segs[1]);   // Wrapper-SteamRIP.com\Real Game Name
    return cleanName(segs[0]);
  }
  let p = base || root;
  while (GENERIC.test(path.basename(p)) && path.dirname(p) !== p) p = path.dirname(p);
  return cleanName(path.basename(p) || path.basename(root));
}

/* No App ID anywhere? Look the game's name up on the Steam store (public, no login) and remember it. */
const nameIdFile = () => path.join(app.getPath('userData'), 'appid-by-name.json');
let nameIds = null, nameBusy = false;
/* "Look things up online" in Settings: what Lodestar asks by itself, without you having connected anything. New versions, names,
   how rare achievements are, and pictures. It's off while this file is there. A file, because the setup file can leave one, too (installer.nsh). */
const offFile = () => path.join(app.getPath('userData'), 'no-lookups.txt');
let lookupsOff = null;
const lookups = () => { if (lookupsOff === null) lookupsOff = fs.existsSync(offFile()); return !lookupsOff; };
function lookupSwitch(on) {
  if (on) fs.rmSync(offFile(), { force: true });
  else { fs.mkdirSync(path.dirname(offFile()), { recursive: true }); fs.writeFileSync(offFile(), 'While this file is here, Lodestar looks nothing up online by itself. Settings, Your data has the switch for it.\r\n'); }
  lookupsOff = !on;
  if (!on) return;
  noAnswer.clear(); rarityTried.clear(); leftAsked = 0;   // what had to wait is asked now
  checkUpdate().catch(() => {}); trackLocal(); tellWindow('meta');
}
/** May this picture come from the internet? Steam's also may when you connected Steam: that was your choice. */
const pictureOk = (url) => lookups() || (/^https:\/\/([a-z0-9-]+\.)*(steamstatic\.com|steampowered\.com|akamaihd\.net)\//i.test(url) ? fs.existsSync(connFile('steam')) : !/^https:\/\/raw\.githubusercontent\.com\//i.test(url));
const nameQ = [], noAnswer = new Set();   // noAnswer: since the start, the store couldn't be asked about these
const nid = () => { if (!nameIds) { try { nameIds = JSON.parse(fs.readFileSync(nameIdFile(), 'utf8')); } catch { nameIds = {}; } } return nameIds; };
const normed = new Map();   // names are compared a lot, and it's always the same ones
const normName = (n) => {
  if (normed.has(n)) return normed.get(n);
  if (normed.size > 20000) normed.clear();
  const k = String(n || '').toLowerCase().replace(/&/g, 'and').replace(/[™®©]/g, '').replace(/\b(the|edition|deluxe|goty|game of the year|definitive|complete|remastered|ultimate|director'?s cut)\b/g, '').replace(/[^a-z0-9]/g, '');
  normed.set(n, k);
  return k;
};
/* `aside`: only pictures depend on it. Those wait until the games on this PC have their names. */
const nameLater = [];
function appIdByName(name, aside) {
  const k = normName(name);
  if (k.length < 3) return null;
  const hit = nid()[k];
  if (hit && (hit.id || Date.now() - hit.at < 7 * 864e5)) return hit;
  if (!lookups()) { noAnswer.add(k); return null; }
  const q = aside ? nameLater : nameQ;
  if (!q.includes(name)) { q.push(name); pumpNames(); }
  return null;
}
async function pumpNames() {
  if (nameBusy) return;
  nameBusy = true;
  let got = false;
  try {
    for (let n = 1; nameQ.length || nameLater.length; n++) {
      const later = !nameQ.length, name = (later ? nameLater : nameQ).shift(), k = normName(name);
      if (noAnswer.has(k) && later) continue;
      try {
        if (!lookups()) throw new Error('switched off meanwhile');
        const { text } = await http('https://store.steampowered.com/api/storesearch/?l=english&cc=US&term=' + encodeURIComponent(name), 'Steam');
        const items = ((parse(text) || {}).items || []).filter((i) => i && i.id && (!i.type || i.type === 'app'));
        const exact = items.find((i) => normName(i.name) === k);   // only an exact name match counts, to avoid linking the wrong game
        nid()[k] = exact ? { id: String(exact.id), name: exact.name, at: Date.now() } : { id: null, at: Date.now() };
        if (exact) got = true;
        try { fs.writeFileSync(nameIdFile(), JSON.stringify(nid())); } catch {}
      } catch { noAnswer.add(k); }   // offline: try again later
      if (later && got && n % 20 === 0) tellWindow('library');
      await sleep(Number(process.env.AM_SGDB_GAP) || (later ? 1200 : 400));
    }
  } finally { nameBusy = false; if (got || [...foundHush.values()].includes(null)) { setTimeout(() => trackLocal(), 0); tellWindow('meta'); tellWindow('library'); } }
}

function achOf(defs, map, appId, iconUrl = (u) => u || null) {
  let list;
  if (defs) {
    list = defs.map((d) => {
      const p = map[d.name] || {};
      return {
        id: d.name, name: d.displayName || d.name, desc: d.description || '',
        hidden: d.hidden === 1 || d.hidden === '1' || d.hidden === true,
        earned: !!p.earned, time: p.time || 0, icon: iconUrl(d.icon), iconGray: iconUrl(d.icongray),
      };
    });
  } else {   // no definitions anywhere: fall back to the raw achievement ids
    const pretty = (id) => id.replace(/^(ach(ievement)?s?|achv|trophy|steam)[_-]+/i, '').replace(/[_-]+/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) || id;
    list = Object.entries(map).map(([id, p]) => ({ id, name: pretty(id), desc: 'Connect the Steam tab to see the real name and description', hidden: false, earned: p.earned, time: p.time, icon: null, iconGray: null }));
  }
  if (appId && list.length) {   // how rare each one is, from Steam's public global stats (no login needed)
    const rm = rarityFor(appId);
    if (rm) for (const a of list) a.rarity = rm[a.id] ?? null; else queueRarity(appId);
  }
  return list;
}
function buildGame(root, base) {
  const ss = path.join(root, 'steam_settings');
  let { appId, from: appIdFrom } = findAppId(root, base);
  if (!appId) {
    const hit = appIdByName(settings.names[root] || niceName(root, base));
    if (hit && hit.id) { appId = hit.id; appIdFrom = `Steam store name match ("${hit.name}")`; }
  }
  let defs = definitions(root), defsFrom = defs ? 'steam_settings' : null;
  if (!defs) {
    if (appId) {   // no definitions on disk: borrow official names and icons from Steam (needs the Steam tab connected)
      const sc = schemaFor(appId);
      // An empty list from Steam means the game has no achievements. What a copy's save has for it anyway isn't one.
      if (sc) { defs = sc; defsFrom = 'Steam schema'; } else queueSchema(appId);
    }
  }
  const prog = readProgress(root, appId, defs ? new Set(defs.map((d) => d.name)) : null);
  let here = [];
  try { here = fs.readdirSync(root).map((f) => f.toLowerCase()); } catch (e) { stumble(e); }
  const isEmu = dirOk(ss) || EMU_INIS.some((f) => here.includes(f));
  if (!isEmu && !prog.file) return null;   // a plain Steam install: nothing for us to read

  const iconUrl = (rel) => {
    if (!rel) return null;
    if (/^https?:\/\//i.test(rel)) return rel;
    const p = path.resolve(ss, rel);
    return drives.safe(p) && isFile(p) ? pathToFileURL(p).href : null;
  };
  const list = achOf(defs, prog.map, appId, iconUrl);
  if (!list.length && !prog.file) return null;
  return {
    appId, appIdFrom, name: settings.names[root] || niceName(root, base), folderName: niceName(root, base), renamed: !!settings.names[root],
    root, progressFile: prog.file, progressVia: prog.via, defsFrom, definitionsFile: defsFrom === 'steam_settings' ? path.join(ss, 'achievements.json') : null, achievements: list,
  };
}

/* Unlocked achievements don't get fewer. When a game suddenly has fewer, or a shorter list, it was most likely read at a
   bad moment: its file was just being written, or a service sent half an answer. Taken at its word, everything would be
   announced all over again a moment later. So the game keeps what it had, and less only counts when it stays that way: then
   it was really reset, or it has changed. `whole` says whether everything could be read. */
const DIP_MS = Number(process.env.AM_DIP_MS) || 8000;
const dips = new Map();   // game -> since when it has had less, and how many times that was seen
const blurred = new Set();   // 'local' or 'emu': what the window shows of them isn't quite right, so it's told to look again as soon as it can
function steady(key, list, whole = true, appId = null) {
  const last = lib()[key] || {}, had = last.achievements;
  if (!Array.isArray(had) || !had.length) return list;
  const now = new Map(list.map((a) => [String(a.id), a]));
  const less = list.length < had.length || had.some((a) => a.earned && !(now.get(a.id) || {}).earned);
  const another = whole && list.length && ((appId && last.appId && appId !== last.appId) || !had.some((a) => now.has(a.id)) || (!!last.save && anothers(last.save, last.gid)));   // it was renamed or matched anew, or what it had is another one's
  if (!less || another) { dips.delete(key); return list; }
  if (!dips.has(key)) dips.set(key, { at: Date.now(), seen: 0 });
  const dip = dips.get(key), from = key.split(':')[0];
  if (whole) dip.seen++;
  if (dip.seen > 2 && Date.now() - dip.at >= DIP_MS) { if (from === 'local' || from === 'emu') blurred.add(from); return list; }
  const ids = new Set(had.map((a) => a.id));
  return [...had.map((a) => { const n = now.get(a.id) || a; return a.earned && !n.earned ? { ...n, earned: true, time: a.time } : n; }), ...list.filter((a) => !ids.has(String(a.id)))];
}
// A game as it is on the disk now. When it can't be read (`off` says why, if that's known), the library still knows it.
function readGame(root, base, off = '') {
  const last = lib()['local:' + root], before = stumbles, g = off && last ? null : buildGame(root, base);
  if (g) { g.achievements = steady('local:' + root, g.achievements, stumbles === before, g.appId); return g; }
  return last && (off || stumbles !== before) ? seenGame(last, base, off || UNREAD) : null;
}
const UNREAD = "It can't be read right now";

// Same game found twice (e.g. a parent folder and bin\x64): keep the one that has real definitions.
const score = (g) => (g.defsFrom ? 1000 : 0) + g.achievements.length;
// A folder was read for the first time: its games go into the library as soon as no folder is being read any more.
let newFolder = false, scans = 0, newTimer = null;
async function scan(dir, force) {
  scans++; clearTimeout(newTimer);
  try { return await scanDir(dir, force); } finally {
    if (!--scans && newFolder) newTimer = setTimeout(() => { newFolder = false; trackLocal(); }, 300);
  }
}
async function scanDir(dir, force) {
  const had = rootCache.get(dir);
  // What the last search found will do for now, so nobody waits. Further down, the next one is started when it's time.
  const roots = had && had.at && !force ? had.roots : await rootsFor(dir, force);
  if (roots) await saveIndexReady();
  if (roots && !(had && had.at)) newFolder = true;
  await checkAway([dir]);   // also when it's away: this is what keeps its pictures from being loaded
  if (!roots || away.has(dir)) return lastSeen(dir);
  const byKey = new Map();
  let i = 0; round++;
  for (const r of roots) {
    if (++i % 8 === 0) await tick();   // let the window breathe between games
    if (!drives.safe(r)) return lastSeen(dir);
    const off = await savesAway(r), g = readGame(r, dir, off);
    if (!g) continue;
    if (!g.seen) { applyMeta(g); queueMeta(g); } else if (!off) blurred.add('local');
    const key = g.appId || g.root;
    const prev = byKey.get(key);
    if (!prev || score(g) > score(prev)) byKey.set(key, g);
  }
  // Somebody is looking at their games. Look for new games and new saves as well; what that turns up is shown in a moment.
  freshenSaves(true);
  const c = rootCache.get(dir);
  if (c && !c.p && Date.now() - c.at > ROOT_SOON) rootsFor(dir, true).then(() => trackLocal()).catch(() => {});
  await checkAway([dir]);
  if (away.has(dir)) return lastSeen(dir);
  if (settings.dirs.includes(dir)) { for (const g of byKey.values()) adopt(g); inWindow.set(dir, [...byKey.values()]); }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// The games of a folder as the library remembers them: while the folder can't be looked into, and right after the start,
// so the window has something to show before the folders have been read.
// `off` says why it can't be read ("D: isn't answering"), or is '' when it just hasn't been read yet.
const seenLast = (off) => `${off}, so this is what Lodestar saw last.`;
const whyAway = (dir) => drives.says(dir, away.get(dir));
function seenGame(e, dir, off) {
  const g = { appId: e.appId, appIdFrom: null, name: settings.names[e.gid] || e.name, folderName: niceName(e.gid, dir), renamed: !!settings.names[e.gid],
    root: e.gid, progressFile: null, progressVia: null, defsFrom: null, definitionsFile: null, achievements: e.achievements || [], seen: true, away: !!off, meta: off ? seenLast(off) : 'Looking for new progress…' };
  return applyMeta(g);
}
const lastSeen = (dir, off = whyAway(dir)) => Object.values(lib()).filter((e) => e.source === 'local' && !e.gone && !e.found && isInside(path.resolve(dir), e.gid))
  .map((e) => seenGame(e, dir, off)).sort((a, b) => a.name.localeCompare(b.name));

/* ---------- window + IPC ---------- */
ipcMain.handle('pick-folder', async () => {
  const r = await dialog.showOpenDialog({ title: 'Choose game folders', properties: ['openDirectory', 'multiSelections'] });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle('scan', (_e, dir, force) => scan(dir, !!force));


/* ---------- Online sources: Steam, RetroAchievements, GOG (all read-only) ---------- */
const connFile = (id) => path.join(app.getPath('userData'), 'conn-' + id + '.json');
function loadConn(id) {
  try {
    const c = JSON.parse(fs.readFileSync(connFile(id), 'utf8'));
    return JSON.parse(c.enc ? safeStorage.decryptString(Buffer.from(c.data, 'base64')) : c.data);
  } catch { return null; }
}
function saveConn(id, obj) {
  const raw = JSON.stringify(obj);
  const enc = safeStorage.isEncryptionAvailable();
  fs.mkdirSync(path.dirname(connFile(id)), { recursive: true });
  fs.writeFileSync(connFile(id), JSON.stringify({ enc, data: enc ? safeStorage.encryptString(raw).toString('base64') : raw }));
}
function needConn(id) {
  const c = loadConn(id);
  if (!c) throw new Error('Not connected.');
  return c;
}

const UA = { 'User-Agent': 'Mozilla/5.0 (Lodestar)', 'Accept-Language': 'en' };
async function http(url, what, headers = {}, ms = 20000) {
  let r;
  try { r = await fetch(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(ms) }); }
  catch { throw new Error('Could not reach ' + what + '. Check your internet connection.'); }
  return { status: r.status, text: await r.text() };
}
const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };
const pc = (o, k) => (o == null ? undefined : o[k] ?? o[k[0].toLowerCase() + k.slice(1)]);  // PascalCase or camelCase
const hours = (min) => Math.round((min || 0) / 6) / 10;
function toUnix(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v > 1e12 ? Math.floor(v / 1000) : v;
  let s = String(v).trim();
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s)) s = s.replace(' ', 'T') + 'Z';
  const t = Date.parse(s);
  return Number.isFinite(t) ? Math.floor(t / 1000) : 0;
}

/* Pull `window.x.y = {...}` / `[...]` out of an HTML page by balancing brackets. */
function extractJson(text, marker) {
  const re = new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*=\\s*([\\[{])', 'g');
  let m;
  while ((m = re.exec(text))) {
    const start = m.index + m[0].length - 1, open = m[1], close = open === '{' ? '}' : ']';
    let depth = 0, inStr = false, esc = false;
    for (let k = start; k < text.length; k++) {
      const ch = text[k];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === open) depth++;
      else if (ch === close && --depth === 0) { const j = parse(text.slice(start, k + 1)); if (j) return j; break; }
    }
  }
  return null;
}

/* ----- Steam ----- */
async function steamGet(endpoint, params, ms) {
  const u = new URL('https://api.steampowered.com/' + endpoint + '/');
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const { status, text } = await http(u, 'Steam', {}, ms);
  const j = parse(text);
  if (j) return j;
  if (status === 401 || status === 403) throw new Error('Steam rejected the API key. Check that you copied it correctly.');
  throw new Error('Steam sent an unexpected response (' + status + '). Try again in a moment.');
}
async function steamResolve(input, key) {
  const t = String(input || '').trim();
  if (/^\d{17}$/.test(t)) return t;
  let m = t.match(/steamcommunity\.com\/profiles\/(\d{17})/);
  if (m) return m[1];
  m = t.match(/steamcommunity\.com\/id\/([^/?#]+)/);
  const j = await steamGet('ISteamUser/ResolveVanityURL/v1', { key, vanityurl: m ? m[1] : t });
  if (j.response && j.response.success === 1) return j.response.steamid;
  throw new Error('Could not find that Steam profile. Try your 17-digit Steam ID or the full profile link.');
}
const STEAM_PRIVATE = 'Steam returned no data. In Steam, open Profile, Edit Profile, Privacy Settings and set Game details to Public.';
const STEAM_KEPT = "Steam keeps your achievements in this game private, so Lodestar can't show them.";
// The games someone owns. null: their game list isn't public.
async function steamList(key, steamid, more = {}, ms) {
  // Without skip_unvetted_apps=0, Steam leaves out games it calls "profile features limited".
  const { response } = await steamGet('IPlayerService/GetOwnedGames/v1', { key, steamid, include_appinfo: 1, skip_unvetted_apps: 0, ...more }, ms);
  if (!response) throw new Error('Steam sent an unexpected response. Try again in a moment.');
  return response.games || (response.game_count === 0 ? [] : null);
}

/* Steam's own list only has games you own, and asking it for a family's library takes a sign-in Lodestar doesn't want. But
   Steam's files on this PC say who is in your Steam family, what you played and what's installed. What the others own is
   public, unless they hide it. What was found out is kept in steam-apps.json until you disconnect:
     family  { ids: { app id: name }, hidden }: the last family list that came through, and how many hide theirs
     apps    app id -> { at, name, share } as the store describes it; ok: Steam shows it to you; kept: you marked it as private,
             so Lodestar acts as if there were no such game until Steam says otherwise (see askKept) */
const steamFile = () => path.join(app.getPath('userData'), 'steam-apps.json');
let steamMemo = null, steamHome = null, steamSeen = null;
const ASIDE_MS = Number(process.env.AM_FAMILY_MS) || 5000;   // your own games don't wait longer than this for anything about the family's
const sm = () => {
  if (!steamMemo) {
    let m = null;
    try { m = JSON.parse(fs.readFileSync(steamFile(), 'utf8')); } catch {}
    steamMemo = { family: (m && m.family) || null, apps: (m && m.apps) || {} };
  }
  return steamMemo;
};
const keepMemo = () => { if (loadConn('steam')) try { fs.writeFileSync(steamFile(), JSON.stringify(sm())); } catch {} };   // not if you've disconnected meanwhile
const forgetSteam = () => { steamMemo = steamSeen = null; try { fs.unlinkSync(steamFile()); } catch {} };
const recent = (a) => !!a && Date.now() - a.at < 30 * 864e5;
const keptPrivate = (id) => !!id && !!(sm().apps[id] || {}).kept;

async function steamFamily(c, memo) {
  steamHome = steamHome || await findSteam();
  const here = steamHome && await drives.ok(steamHome) ? await accountGames(steamHome, c.steamId) : null, last = memo.family || { ids: {}, hidden: 0 };
  if (!here) return { here, ...last };
  let missed = false;
  const lists = await Promise.all(here.family.map((id) => steamList(c.key, id, {}, ASIDE_MS).catch(() => { missed = true; return []; })));
  const ids = {}, hidden = lists.filter((l) => !l).length;
  for (const g of lists.flat()) if (g) ids[g.appid] = g.name || 'App ' + g.appid;
  if (missed) return { here, ids: { ...last.ids, ...ids }, hidden: Math.max(last.hidden, hidden) };   // no answer isn't an empty list
  memo.family = { ids, hidden }; keepMemo();
  return { here, ids, hidden };
}
// Can these games be shared, and what are they called? `listed` are on somebody's list. `guessed` are installed here while
// nobody is known to own them: they belong to someone who hides their list. Or they're yours, marked as private in Steam.
// Steam refuses to talk about those, and then Lodestar doesn't either: not even their name is kept.
async function steamApps(c, { apps }, listed, guessed) {
  const told = new Map(), at = Date.now();
  const ask = [...listed.filter((id) => !recent(apps[id]) || apps[id].share === undefined), ...guessed.filter((id) => !recent(apps[id]) || apps[id].ok === undefined)];
  try {
    for (let i = 0; i < ask.length; i += 100) {
      const j = await steamGet('IStoreBrowseService/GetItems/v1', { input_json: JSON.stringify({ ids: ask.slice(i, i + 100).map((id) => ({ appid: Number(id) })), context: { language: 'english', country_code: 'US' }, data_request: {} }) }, ASIDE_MS);
      for (const x of (j.response && j.response.store_items) || []) told.set(String(x.appid || x.id), x);
    }
  } catch {}   // without the store, what's known from before has to do
  const shared = (x) => ((x.categories && x.categories.feature_categoryids) || []).includes(62);   // "Family Sharing"
  for (const id of listed) if (told.has(id)) { const x = told.get(id); apps[id] = { at, name: x.name || '', share: !x.name || shared(x) }; }   // no name: no longer sold
  const maybe = guessed.filter((id) => {
    const x = told.get(id);
    if (!x) return false;
    if (shared(x) && !x.is_free && (x.type === 0 || x.type === 6)) return true;   // a game or a program, not a demo or a tool
    apps[id] = { at, ok: false };
    return false;
  });
  for (let i = 0; i < maybe.length; i += 8) await Promise.all(maybe.slice(i, i + 8).map(async (id) => {
    try { apps[id] = refused(await steamPlayer(c, id, ASIDE_MS)) ? { at, ok: false, kept: true } : { at, ok: true, name: told.get(id).name }; } catch {}   // no answer: it's asked again next time
  }));
  if (told.size) keepMemo();
  return apps;
}
// Everything for the Steam tab and the background sync. kind: 'own', 'family', or 'played' for what you played without
// owning it (any more).
async function steamLibrary(c) {
  const memo = sm();   // forgetSteam() starts a new one. What's still under way for another account then goes nowhere
  const family = steamFamily(c, memo).catch(() => ({ here: null, ...memo.family }));
  const list = await steamList(c.key, c.steamId, { include_played_free_games: 1 });
  if (!list) throw new Error(STEAM_PRIVATE);
  const { here, ids = {}, hidden = 0 } = await family, played = here ? here.played : new Map();
  const games = list.map((g) => ({ id: String(g.appid), name: g.name || 'App ' + g.appid, kind: 'own', mins: g.playtime_forever || 0, last: g.rtime_last_played || 0, ...(g.playtime_forever ? null : played.get(String(g.appid))) }));   // you can hide your playtime from the website
  const have = new Set(games.map((g) => g.id)), missing = (l) => [...l].filter((id) => !have.has(id) && !keptPrivate(id));
  const listed = missing(Object.keys(ids)), guessed = here && hidden ? missing(here.installed).filter((id) => !ids[id]) : [];
  const apps = await steamApps(c, memo, listed, guessed);
  const add = (id, name, kind) => { have.add(id); games.push({ id, name, kind, mins: 0, last: 0, ...played.get(id) }); };   // your playtime, not the owner's
  for (const id of listed) if (!apps[id] || apps[id].share) add(id, (apps[id] && apps[id].name) || ids[id], 'family');
  for (const id of guessed) if (apps[id] && apps[id].ok) add(id, apps[id].name, 'family');
  for (const id of missing(played.keys())) if (id !== '480') add(id, '', 'played');   // 480 is Steam's test app, which other games borrow
  if (memo === steamMemo) steamSeen = { kinds: new Map(games.map((g) => [g.id, g.kind])), family: games.filter((g) => g.kind === 'family').length, hidden, here: !!here };
  return games;
}
// Puts the games that are yours or your family's in the library as they are in the list, played or not. What you played from
// your family waits until it's clear that you haven't marked it as private.
function steamListed(c, all) {
  if ((loadConn('steam') || {}).steamId !== c.steamId) return false;
  let news = false;
  for (const g of all) if (!keptPrivate(g.id) && (g.kind === 'own' || (g.kind === 'family' && !g.mins))) news = record('steam', g.id, { name: g.name }, { last: lastHere(g.id, g.last), played: g.mins > 0, family: g.kind === 'family' }) || news;
  return news;
}
async function steamGames(c) {
  const list = await steamLibrary(c), all = new Map(list.map((g) => [g.id, g]));
  if (steamListed(c, list)) tellWindow('library');
  const rows = [...all.values()].filter((g) => g.kind !== 'played');
  for (const e of Object.values(lib())) {
    // What you played without owning it is listed once Steam has shown its achievements: steamSync puts it in the library.
    const g = all.get(e.gid);
    if (e.source === 'steam' && e.total && (g ? g.kind === 'played' : e.earned && !keptPrivate(e.gid))) rows.push({ mins: 0, last: e.last, ...g, id: e.gid, name: e.name });
  }
  return rows.map((g) => ({ id: g.id, name: g.name, sub: hours(g.mins) ? hours(g.mins) + ' h played' : 'Not played', last: g.last, hours: hours(g.mins), ...(g.kind === 'family' ? { family: true } : {}) }))
    .sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name));
}
function steamNote() {   // under the list on the Steam tab
  const { family = 0, hidden = 0 } = steamSeen || {};
  return [family && (family === 1 ? '1 game from your Steam family is marked Family.' : family + ' games from your Steam family are marked Family.'),
    hidden && (hidden === 1 ? "One family member's game list is private, so their games only show up once you install or play them, or when that person sets"
      : hidden + " family members' game lists are private, so their games only show up once you install or play them, or when those people set") + ' Game details to Public in Steam.'].filter(Boolean).join(' ');
}
async function steamPct(appid) {
  try {
    const j = await steamGet('ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2', { gameid: appid });
    const arr = (j.achievementpercentages && j.achievementpercentages.achievements) || [];
    return new Map(arr.map((a) => [a.name, Math.round(Number(a.percent) * 10) / 10]).filter(([, p]) => Number.isFinite(p)));
  } catch { return new Map(); }
}
// What you've unlocked in a game. Steam answers for any game, whoever owns it.
const steamPlayer = async (c, appid, ms) => (await steamGet('ISteamUserStats/GetPlayerAchievements/v1', { key: c.key, steamid: c.steamId, appid, l: 'english' }, ms)).playerstats || {};
const refused = (ps) => ps.success === false && /not public/i.test(ps.error || '');
const STEAM_FROM = { own: 'From your Steam account', family: 'From your Steam family', played: 'Played on your Steam account, but not in your library' };
async function steamGame(c, appid) {
  const [schema, ps, pct] = await Promise.all([
    steamGet('ISteamUserStats/GetSchemaForGame/v2', { key: c.key, appid, l: 'english' }),
    steamPlayer(c, appid),
    steamPct(appid),
  ]);
  // Steam says the same about a private profile and about a single private game. Your game list could be read? Then it's the game.
  if (refused(ps)) throw Object.assign(new Error(steamSeen ? STEAM_KEPT : STEAM_PRIVATE), { refused: true, kept: !!steamSeen });
  const got = new Map((ps.achievements || []).map((a) => [a.apiname, a]));
  const defs = (schema.game && schema.game.availableGameStats && schema.game.availableGameStats.achievements) || [];
  if (ps.success === false && defs.length && !/no stats/i.test(ps.error || '')) throw new Error("Steam couldn't say what you've unlocked in this game. Try again in a moment.");   // that's not the same as nothing
  const list = defs.length
    ? defs.map((d) => {
        const p = got.get(d.name) || {};
        return { id: d.name, name: d.displayName || d.name, desc: d.description || p.description || '',
          hidden: d.hidden === 1, earned: p.achieved === 1, time: p.unlocktime || 0, icon: d.icon || null, iconGray: d.icongray || null, rarity: pct.get(d.name) ?? null };
      })
    : (ps.achievements || []).map((a) => ({ id: a.apiname, name: a.name || a.apiname, desc: a.description || '',
        hidden: false, earned: a.achieved === 1, time: a.unlocktime || 0, icon: null, iconGray: null, rarity: pct.get(a.apiname) ?? null }));
  return { play: { type: 'steam', id: appid }, appId: String(appid), idText: 'App ID ' + appid, name: ps.gameName || (schema.game && schema.game.gameName) || 'App ' + appid,   // the second is often a placeholder
    meta: STEAM_FROM[steamSeen ? steamSeen.kinds.get(String(appid)) || 'played' : 'own'], achievements: list };
}

/* ----- RetroAchievements ----- */
async function raGet(file, params) {
  const u = new URL('https://retroachievements.org/API/' + file);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const { status, text } = await http(u, 'RetroAchievements');
  const j = parse(text);
  const bad = 'RetroAchievements rejected the username or API key. Check both and try again.';
  if (status === 401 || status === 403) throw new Error(bad);
  if (j === null) throw new Error('RetroAchievements sent an unexpected response (' + status + ').');
  if (!Array.isArray(j) && typeof j.message === 'string' && status >= 400) throw new Error(/unauth/i.test(j.message) ? bad : 'RetroAchievements: ' + j.message);
  return j;
}
async function raGames(c) {
  const rows = [];
  for (let off = 0, total = 1; off < total && off < 5000;) {
    const j = await raGet('API_GetUserCompletionProgress.php', { y: c.key, u: c.user, c: 500, o: off });
    const part = pc(j, 'Results') || [];
    total = pc(j, 'Total') ?? part.length;
    if (!part.length) break;
    rows.push(...part); off += part.length;
  }
  for (const r of rows) record('ra', String(pc(r, 'GameID')), { name: pc(r, 'Title') }, { earned: pc(r, 'NumAwarded') || 0, total: pc(r, 'MaxPossible') || 0, last: toUnix(pc(r, 'MostRecentAwardedDate')) });
  return rows
    .map((r) => ({ id: String(pc(r, 'GameID')), name: pc(r, 'Title') || 'Game ' + pc(r, 'GameID'), last: toUnix(pc(r, 'MostRecentAwardedDate')),
      sub: `${pc(r, 'ConsoleName') || 'Unknown system'}, ${pc(r, 'NumAwarded') || 0} of ${pc(r, 'MaxPossible') || 0}`,
      recent: String(pc(r, 'MostRecentAwardedDate') || '') }))
    .sort((a, b) => b.recent.localeCompare(a.recent))
    .map(({ id, name, sub, last }) => ({ id, name, sub, last }));
}
async function raGame(c, gid) {
  const j = await raGet('API_GetGameInfoAndUserProgress.php', { y: c.key, u: c.user, g: gid });
  const badge = (n) => `https://media.retroachievements.org/Badge/${n}.png`;
  const players = pc(j, 'NumDistinctPlayers') || pc(j, 'NumDistinctPlayersCasual') || 0;
  const list = Object.values(pc(j, 'Achievements') || {})
    .sort((a, b) => (pc(a, 'DisplayOrder') || 0) - (pc(b, 'DisplayOrder') || 0))
    .map((a) => {
      const pts = pc(a, 'Points'), got = pc(a, 'DateEarned');
      return { id: String(pc(a, 'ID')), name: pc(a, 'Title') || '', desc: (pc(a, 'Description') || '') + (pts ? ` (${pts} pts)` : ''),
        hidden: false, earned: !!got, time: toUnix(got), icon: badge(pc(a, 'BadgeName')), iconGray: badge(pc(a, 'BadgeName') + '_lock'),
        rarity: players ? Math.min(100, Math.round(((pc(a, 'NumAwarded') || 0) / players) * 1000) / 10) : null };
    });
  return { idText: 'Game ID ' + gid, name: pc(j, 'Title') || 'Game ' + gid, meta: pc(j, 'ConsoleName') ? pc(j, 'ConsoleName') + ' game from RetroAchievements' : 'From RetroAchievements', achievements: list };
}

/* ----- GOG (public profile pages, unofficial) ----- */
const GOG_PRIVATE = 'GOG did not return your library. Make sure your GOG profile and game list are set to public in your GOG privacy settings.';
const gogUrl = (u) => String(u || '').replace(/\\\//g, '/').replace(/^\/\//, 'https://') || null;
const userStat = (stats, id) => (stats && !Array.isArray(stats) ? stats[id] || Object.values(stats)[0] || null : null);

async function gogConnect({ profile }) {
  const t = String(profile || '').trim();
  const m = t.match(/gog\.com\/(?:[a-z]{2}(?:-[A-Za-z]{2})?\/)?u\/([^/?#]+)/i);
  const user = decodeURIComponent((m ? m[1] : t).replace(/^@/, ''));
  if (!user || /[\s/]/.test(user)) throw new Error('Enter your GOG username or profile link.');
  const { text } = await http('https://www.gog.com/u/' + encodeURIComponent(user), 'GOG');
  const pu = extractJson(text, 'window.profilesData.profileUser');
  if (!pu || !pu.userId) throw new Error('Could not find that GOG profile, or it is private. Check the name and make sure the profile is public.');
  const conn = { user: pu.username || user, userId: String(pu.userId) };
  return { conn, games: await gogGames(conn) };
}
async function gogGames(c) {
  const items = [];
  for (let p = 1, pages = 1; p <= pages && p <= 40; p++) {
    const { text } = await http(`https://www.gog.com/u/${encodeURIComponent(c.user)}/games/stats?page=${p}`, 'GOG', { Accept: 'application/json' });
    const j = parse(text);
    if (!j || !j._embedded || !j._embedded.items) throw new Error(GOG_PRIVATE);
    pages = j.pages || 1;
    items.push(...j._embedded.items);
  }
  return items.filter((it) => it.game).map((it) => ({ it, st: userStat(it.stats, c.userId) || {} }))
    .sort((a, b) => (b.st.playtime || 0) - (a.st.playtime || 0))
    .map(({ it, st }) => {
      const id = String(it.game.id), name = it.game.title, has = !!it.game.achievementSupport, pct = (has && Number(st.achievementsPercentage)) || 0, mins = Number(st.playtime) || 0;
      gogPct.set(id, pct);
      record('gog', id, { name, achievements: has ? undefined : [] }, { played: mins > 0 || pct > 0, secs: mins * 60, thumb: gogUrl(it.game.image) });
      return { id, name, sub: !has ? 'No achievements' : mins || pct ? `${pct}% unlocked, ${hours(mins)} h played` : 'Not played' };
    });
}
// GOG's list only says how many percent you have. The games where that has changed, and the ones nobody has looked at yet, are
// looked at one by one, in the background.
const gogPct = new Map();
async function gogFill(c) {
  let n = 0;
  for (const [id, pct] of gogPct) {
    const e = lib()['gog:' + id];
    if (!e || (e.achievements && (!pct || e.mark === pct))) continue;
    try { const g = await gogGame(c, id); if (!loadConn('gog')) return; record('gog', id, g, { mark: pct }); if (++n % 10 === 0) tellWindow('library'); } catch {}   // next time
    await sleep(Number(process.env.AM_LIST_GAP) || 1500);
  }
}
async function gogGame(c, gid) {
  const e = lib()['gog:' + gid] || {}, name = e.name || 'GOG game ' + gid;
  if (Array.isArray(e.achievements) && !e.achievements.length) return { idText: 'GOG product ' + gid, name, meta: 'From your public GOG profile', achievements: [] };
  const { text } = await http(`https://www.gog.com/u/${encodeURIComponent(c.user)}/game/${encodeURIComponent(gid)}`, 'GOG');
  const arr = extractJson(text, 'window.profilesData.achievements');
  if (!Array.isArray(arr)) throw new Error('Could not read achievements for this game. Check that your GOG profile and game list are public.');
  const list = arr.map((it) => {
    const a = it.achievement || {}, st = userStat(it.stats, c.userId);
    const dk = st && Object.keys(st).find((k) => /date|time/i.test(k));
    return { id: String(a.id), name: a.name || '', desc: a.description || '', hidden: a.visible === false,
      earned: !!(st && st.isUnlocked), time: dk ? toUnix(st[dk]) : 0,
      icon: gogUrl(a.imageUrlUnlocked), iconGray: gogUrl(a.imageUrlLocked),
      rarity: Number.isFinite(Number(a.rarity)) && a.rarity !== null && a.rarity !== '' ? Math.round(Number(a.rarity) * 10) / 10 : null };
  });
  return { idText: 'GOG product ' + gid, name, meta: 'From your public GOG profile', achievements: list };
}

/* ----- Xbox (through OpenXBL, a third-party service; you get a key on xbl.io) ----- */
const XBL = 'https://xbl.io/api/v2/';
// A short, key-free extract of what OpenXBL sent back, so a failure can be diagnosed from the error alone.
const xblPeek = (key, text) => String(text || '').split(key).join('•••').replace(/\s+/g, ' ').slice(0, 160);
async function xblGet(key, p) {
  const { status, text } = await http(XBL + p, 'OpenXBL', { 'X-Authorization': key, Accept: 'application/json', 'Accept-Language': 'en-US' });
  if (status === 401 || status === 403) throw new Error(`OpenXBL rejected the API key (${status}: ${xblPeek(key, text) || 'no details'}). Copy the key again from your xbl.io profile page.`);
  if (status === 429) throw new Error('OpenXBL hourly limit reached (the free plan allows about 150 requests an hour). Try again later.');
  let j = parse(text);
  if (!j) throw new Error(`OpenXBL sent an unexpected response (${status}): ${xblPeek(key, text)}`);
  if (status >= 400) throw new Error(`OpenXBL error ${status}: ${xblPeek(key, j.error || j.message || text)}`);
  for (let i = 0; i < 2 && j && !Array.isArray(j) && typeof j === 'object'; i++) {   // some replies are wrapped: {content: {...}} / {data: {...}}
    const inner = j.content || j.data || j.result;
    if (inner && typeof inner === 'object' && !j.profileUsers && !j.titles && !j.achievements) j = inner; else break;
  }
  j.__raw = text;
  return j;
}
// Find the signed-in player's XUID in whatever shape came back.
function findXuid(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 4) return null;
  if (Array.isArray(o)) { for (const x of o) { const r = findXuid(x, depth + 1); if (r) return r; } return null; }
  for (const k of ['xuid', 'XUID', 'id', 'hostId', 'userXuid']) if (/^\d{12,20}$/.test(String(o[k] ?? ''))) return String(o[k]);
  for (const k of ['profileUsers', 'people', 'profile', 'user', 'account', 'content', 'data']) { const r = findXuid(o[k], depth + 1); if (r) return r; }
  return null;
}
const findTag = (o) => {
  const u = (o && (o.profileUsers || o.people || [])[0]) || o || {};
  return ((u.settings || []).find((x) => /gamertag/i.test(x.id)) || {}).value || u.gamertag || u.modernGamertag || u.displayName || null;
};
// Xbox 360 titles (including ones you played on an Xbox One/Series through back-compat) live in a
// different achievement service. The title list says which one through achievement.sourceVersion (1 = 360).
const xbIsOld = (t) => (t.achievement && Number(t.achievement.sourceVersion) === 1)
  || (Array.isArray(t.devices) && t.devices.length > 0 && t.devices.every((d) => /360/.test(d)));
const xbRoute = new Map();   // titleId -> 'new' | '360', learned when one service comes back empty
async function xboxConnect({ key }) {
  key = String(key || '').trim();
  if (!key) throw new Error('Paste your OpenXBL API key.');
  let acc = null, accErr = null, xuid = null, tag = null;
  try { acc = await xblGet(key, 'account'); xuid = findXuid(acc); tag = findTag(acc); } catch (e) { accErr = e; if (/rejected|limit/.test(e.message)) throw e; }
  if (!xuid) {   // fall back: the achievements list also names your XUID
    try { const t = await xblGet(key, 'achievements'); xuid = findXuid(t); } catch (e) { accErr = accErr || e; }
  }
  if (!xuid) throw new Error('OpenXBL did not return your Xbox account. ' + (accErr ? accErr.message : 'It replied: ' + xblPeek(key, acc && acc.__raw)) + ' (Send me this message if the key is right.)');
  const conn = { key, xuid, tag: tag || 'Xbox' };
  return { conn, games: await xboxGames(conn) };
}
async function xboxGames(c) {
  let j = await xblGet(c.key, 'achievements');
  let titles = j.titles || (j.content && j.content.titles) || [];
  // Long histories can come in pages.
  for (let page = 0, tok = j.pagingInfo && j.pagingInfo.continuationToken; tok && page < 4; page++) {
    try { j = await xblGet(c.key, 'achievements?continuationToken=' + encodeURIComponent(tok)); } catch { break; }
    const more = j.titles || [];
    if (!more.length) break;
    titles = titles.concat(more);
    tok = j.pagingInfo && j.pagingInfo.continuationToken;
  }
  const seen = new Set(), out = [];
  for (const t of titles) {
    const a = t.achievement || {};
    // Keep anything with achievements or progress. Xbox 360 titles often report a total of 0 here even when they have some.
    if (!(a.totalAchievements > 0 || a.currentAchievements > 0 || a.totalGamerscore > 0 || a.currentGamerscore > 0)) continue;
    if (seen.has(String(t.titleId))) continue;
    seen.add(String(t.titleId));
    const last = toUnix(t.titleHistory && t.titleHistory.lastTimePlayed);
    const old = xbIsOld(t);
    const id = String(t.titleId) + (old ? ':360' : '');
    const cur = a.currentAchievements || 0, tot = a.totalAchievements || 0;
    xbHave.set(String(t.titleId), cur);
    record('xbox', id, { name: t.name, art: { thumb: t.displayImage || null } }, { earned: cur, total: tot, last });
    out.push({ id, name: t.name, sub: (tot ? `${cur} of ${tot} unlocked` : `${cur} unlocked`) + `, ${a.currentGamerscore || 0}${a.totalGamerscore ? ' of ' + a.totalGamerscore : ''} G` + (old ? ', Xbox 360' : ''), last, thumb: t.displayImage || null });
  }
  return out.sort((a, b) => b.last - a.last);
}
const xbHave = new Map();   // titleId -> achievements the title list says you have
function xbParse(a) {
  const icon = (a.mediaAssets || []).find((m) => /icon/i.test(m.type || m.name)) || (a.mediaAssets || [])[0];
  const gs = ((a.rewards || []).find((r) => /gamerscore/i.test(r.type)) || {}).value || a.gamerscore;
  const st = String(a.progressState || '');
  const earned = st ? /^achieved$/i.test(st) : !!(a.unlocked || a.unlockedOnline || a.isUnlocked);
  const t = earned ? toUnix((a.progression && a.progression.timeUnlocked) || a.timeUnlocked) : 0;
  const pct = a.rarity && Number(a.rarity.currentPercentage);
  const desc = (earned || !a.lockedDescription ? a.description : a.lockedDescription) || '';
  return { id: String(a.id), name: a.name || '', desc: desc + (gs ? ` (${gs} G)` : ''),
    hidden: !!a.isSecret, earned, time: t > 0 && t < 4102444800 ? t : 0, icon: icon ? icon.url : (a.imageUrl || null), iconGray: null,
    rarity: Number.isFinite(pct) ? Math.round(pct * 10) / 10 : null };
}
async function xbFetch(c, titleId, kind) {
  const base = kind === '360' ? `achievements/x360/${c.xuid}/title/${titleId}` : `achievements/player/${c.xuid}/${titleId}`;
  let j = await xblGet(c.key, base), all = j.achievements || [];
  const firstName = (((all[0] || {}).titleAssociations) || [{}])[0].name;
  // Big games come in pages; follow them (a few at most, to stay inside the free hourly limit).
  for (let page = 0, tok = j.pagingInfo && j.pagingInfo.continuationToken; tok && page < 5; page++) {
    try { j = await xblGet(c.key, base + '?continuationToken=' + encodeURIComponent(tok)); } catch { break; }
    if (!(j.achievements || []).length) break;
    all = all.concat(j.achievements);
    tok = j.pagingInfo && j.pagingInfo.continuationToken;
  }
  const ids = new Set();
  const list = all.map(xbParse).filter((a) => !ids.has(a.id) && ids.add(a.id));
  return { list, name: firstName };
}
async function xboxGame(c, gid) {
  const [titleId, old] = String(gid).split(':');
  if (!/^\d+$/.test(titleId)) throw new Error('Bad Xbox title id.');
  const first = xbRoute.get(titleId) || (old ? '360' : 'new'), other = first === '360' ? 'new' : '360';
  let r = await xbFetch(c, titleId, first).catch((e) => ({ list: [], err: e }));
  const have = xbHave.get(titleId) || 0;
  const earnedHere = r.list.filter((a) => a.earned).length;
  // Empty list, or fewer unlocks than the title list says you have: the game is on the other service.
  if (!r.list.length || (have > 0 && earnedHere < have)) {
    const r2 = await xbFetch(c, titleId, other).catch(() => null);
    if (r2 && r2.list.length && r2.list.filter((a) => a.earned).length >= earnedHere) { r = r2; xbRoute.set(titleId, other); }
    else xbRoute.set(titleId, first);   // checked both once; don't spend requests on it again
  } else xbRoute.set(titleId, first);
  if (!r.list.length && r.err) throw r.err;
  return { idText: 'Title ID ' + titleId, name: r.name || 'Xbox title ' + titleId, meta: 'From your Xbox account, through OpenXBL', achievements: r.list };
}

/* ----- PlayStation (psn-api; your NPSSO is swapped once for a sign-in that is saved encrypted) ----- */
let psnLib = null;
const psn = () => psnLib || (psnLib = require('psn-api'));
const psnErr = (e) => {
  const m = String((e && e.message) || e || '');
  if (/npsso|access code|authorize|401|invalid_grant/i.test(m)) return new Error('PlayStation did not accept that. Get a fresh NPSSO token (step 2) and try again within a few minutes.');
  return new Error('PlayStation: ' + (m || 'request failed'));
};
async function psnConnect({ npsso }) {
  const t = String(npsso || '').trim().replace(/^.*"npsso"\s*:\s*"([^"]+)".*$/s, '$1');   // accept the whole {"npsso":"..."} text too
  if (!/^[A-Za-z0-9]{40,100}$/.test(t)) throw new Error('That does not look like an NPSSO token. It is the 64-character value after "npsso".');
  let tok;
  try { tok = await psn().exchangeAccessCodeForAuthTokens(await psn().exchangeNpssoForAccessCode(t)); } catch (e) { throw psnErr(e); }
  if (!tok || !tok.refreshToken) throw new Error('PlayStation did not return a sign-in. Get a fresh NPSSO token and try again.');
  const conn = psnSave(tok);   // the NPSSO itself is never stored
  return { conn, games: await psnGames(conn) };
}
function psnSave(tok, prev = {}) {
  const now = Date.now();
  return { ...prev, accessToken: tok.accessToken, accessExp: now + (tok.expiresIn || 3600) * 1000,
    refreshToken: tok.refreshToken || prev.refreshToken, refreshExp: tok.refreshTokenExpiresIn ? now + tok.refreshTokenExpiresIn * 1000 : prev.refreshExp || now + 50 * 864e5 };
}
async function psnAuth(c) {
  if (c.accessToken && c.accessExp - Date.now() > 120000) return { accessToken: c.accessToken };
  if (!c.refreshToken || (c.refreshExp && c.refreshExp < Date.now())) throw new Error('Your PlayStation sign-in has expired (they last about two months). Disconnect and connect again with a new NPSSO token.');
  let tok;
  try { tok = await psn().exchangeRefreshTokenForAuthTokens(c.refreshToken); } catch (e) { throw psnErr(e); }
  if (!tok || !tok.accessToken) throw new Error('Your PlayStation sign-in has expired. Disconnect and connect again with a new NPSSO token.');
  Object.assign(c, psnSave(tok, c));
  saveConn('psn', c);
  return { accessToken: c.accessToken };
}
const psnSum = (o) => (o ? (o.bronze || 0) + (o.silver || 0) + (o.gold || 0) + (o.platinum || 0) : 0);
async function psnGames(c) {
  const auth = await psnAuth(c), all = [];
  try {
    for (let off = 0, total = 1; off < total && off < 5000;) {
      const r = await psn().getUserTitles(auth, 'me', { limit: 800, offset: off });
      if (r && r.error) throw new Error(r.error.message || 'request failed');
      const part = (r && r.trophyTitles) || [];
      all.push(...part); total = r.totalItemCount || part.length; off += part.length;
      if (!part.length) break;
    }
  } catch (e) { throw psnErr(e); }
  const rows = all.map((t) => {
    const id = t.npCommunicationId + ':' + (t.npServiceName || 'trophy2'), last = toUnix(t.lastUpdatedDateTime);
    const earned = psnSum(t.earnedTrophies), total = psnSum(t.definedTrophies);
    record('psn', id, { name: t.trophyTitleName, art: { thumb: t.trophyTitleIconUrl || null } }, { earned, total, last, played: true });
    return { id, name: t.trophyTitleName, sub: `${t.trophyTitlePlatform || 'PlayStation'}, ${earned} of ${total} trophies`, last, thumb: t.trophyTitleIconUrl || null };
  }).sort((a, b) => b.last - a.last);
  return [...rows, ...await psnBought(auth, all)];
}
/* PlayStation lists a game's trophies once you've started it. The PS4 and PS5 games you bought but never started come from
   another list. That one has other numbers, so for names it doesn't know yet Sony is asked which trophies belong to them. */
const psnTwinFile = () => path.join(app.getPath('userData'), 'psn-titles.json');
let psnTwins = null;
const twins = () => { if (!psnTwins) { try { psnTwins = JSON.parse(fs.readFileSync(psnTwinFile(), 'utf8')); } catch { psnTwins = {}; } } return psnTwins; };
async function psnTrophiesOf(auth, titleIds) {
  const r = await psn().getUserTrophiesForSpecificTitle(auth, 'me', { npTitleIds: titleIds.join(',') });
  if (!r || !Array.isArray(r.titles)) throw new Error('request failed');
  for (const t of r.titles) { const x = (t.trophyTitles || [])[0]; twins()[t.npTitleId] = { at: Date.now(), ...(x ? { to: x.npCommunicationId + ':' + (x.npServiceName || 'trophy2') } : {}) }; }
}
async function psnBought(auth, started) {
  const games = [];
  let whole = true;
  try {   // without `membership`: asked for one, Sony sends an empty list
    for (let start = 0; start < 3000; start += 100) {
      const r = await psn().getPurchasedGames(auth, { platform: ['ps4', 'ps5'], size: 100, start, sortBy: 'ACTIVE_DATE', sortDirection: 'desc' });
      const part = r && r.data && r.data.purchasedTitlesRetrieve && r.data.purchasedTitlesRetrieve.games;
      if (!Array.isArray(part)) throw new Error('request failed');
      games.push(...part.filter((g) => g && g.name && /^[A-Z]{4}\d{5}_\d{2}$/.test(g.titleId || '')));
      if (part.length < 100) break;
    }
  } catch { whole = false; }
  const groups = new Map();   // the PS4 and the PS5 version are one game
  for (const g of games) { const k = g.conceptId || normName(g.name); groups.set(k, [...(groups.get(k) || []), g]); }
  const names = new Set(started.map((t) => normName(t.trophyTitleName)));
  const rest = [...groups.values()].filter((l) => !l.some((g) => names.has(normName(g.name))));
  const ask = rest.flat().map((g) => g.titleId).filter((id) => { const t = twins()[id]; return !t || (!t.to && Date.now() - t.at > 864e5); });
  try { for (let i = 0; i < ask.length && i < 200; i += 5) await psnTrophiesOf(auth, ask.slice(i, i + 5)); } catch {}   // next time
  if (ask.length) try { fs.writeFileSync(psnTwinFile(), JSON.stringify(twins())); } catch {}
  const here = new Set(), out = [];
  for (const l of rest) {
    if (l.some((g) => (twins()[g.titleId] || {}).to)) continue;   // started, under another name
    const g = [...l].sort((a, b) => (a.titleId < b.titleId ? 1 : -1))[0], id = 'own:' + g.titleId, thumb = (g.image && g.image.url) || null;
    here.add(id);
    record('psn', id, { name: g.name }, { played: false, thumb });
    out.push({ id, name: g.name, sub: `${[...new Set(l.map((x) => x.platform).filter(Boolean))].sort().join(' and ') || 'PlayStation'}, not played`, last: 0, thumb });
  }
  if (whole) prune((e) => e.source === 'psn' && e.gid.startsWith('own:') && !here.has(e.gid));
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
async function psnGame(c, gid) {
  if (String(gid).startsWith('own:')) {   // bought, and not started when the list was read
    const title = String(gid).slice(4);
    try { await psnTrophiesOf(await psnAuth(c), [title]); } catch (e) { throw psnErr(e); }
    const to = (twins()[title] || {}).to;
    if (!to) throw new Error("PlayStation shows a game's trophies once you've started it on your console.");
    return { ...await psnGame(c, to), gid: to };
  }
  const [comm, svc] = String(gid).split(':');
  if (!/^NPWR\d{5}_\d{2}$/.test(comm)) throw new Error('Bad PlayStation title id.');
  const auth = await psnAuth(c), opt = { npServiceName: svc === 'trophy' ? 'trophy' : 'trophy2' };
  let defs, mine;
  try {
    [defs, mine] = await Promise.all([psn().getTitleTrophies(auth, comm, 'all', opt), psn().getUserTrophiesEarnedForTitle(auth, 'me', comm, 'all', opt)]);
  } catch (e) { throw psnErr(e); }
  if ((defs && defs.error) || (mine && mine.error)) throw new Error('PlayStation: ' + ((defs.error || mine.error).message || 'request failed'));
  const got = new Map(((mine && mine.trophies) || []).map((t) => [t.trophyId, t]));
  const TYPE = { platinum: 'Platinum', gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };
  const list = ((defs && defs.trophies) || []).map((d) => {
    const m = got.get(d.trophyId) || {}, rate = Number(m.trophyEarnedRate);
    return { id: String(d.trophyId), name: d.trophyName || 'Trophy ' + d.trophyId, desc: (d.trophyDetail || '') + (TYPE[d.trophyType] ? ` (${TYPE[d.trophyType]})` : ''),
      hidden: !!d.trophyHidden, earned: !!m.earned, time: m.earned ? toUnix(m.earnedDateTime) : 0, icon: d.trophyIconUrl || null, iconGray: null,
      rarity: Number.isFinite(rate) ? Math.round(rate * 10) / 10 : null };
  });
  return { idText: comm, name: (lib()['psn:' + gid] || {}).name || 'PlayStation title', meta: 'From your PlayStation account', achievements: list };
}

/* ----- Epic Games (reads your PUBLIC Epic profile the way the Epic store site does; no login) ----- */
const EPIC_HOME = 'https://store.epicgames.com/en-US/';
const EPIC_PRIVATE = 'Epic did not return your achievements. In the Epic store open your profile, then Privacy settings, and make sure both your profile and your achievements are set to Public.';
// Epic's store protects its data API from scripts, so the app asks from inside a hidden copy of the Epic
// store page, exactly like your browser would. If Epic wants a human check, that window is shown to you.
let epicWin = null, epicMayShow = false;
function epicWindow() {
  if (epicWin && !epicWin.isDestroyed()) return epicWin;
  const ses = session.fromPartition('persist:epic');
  ses.setUserAgent(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome || '130.0.0.0'} Safari/537.36`);
  epicWin = new BrowserWindow({ show: false, width: 1100, height: 820, title: 'Epic Games check', autoHideMenuBar: true, icon: ICON,
    webPreferences: { session: ses, contextIsolation: true, nodeIntegration: false, sandbox: true } });
  epicWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  epicWin.webContents.on('will-navigate', (e, url) => { if (!/^https:\/\/([a-z0-9-]+\.)*(epicgames\.com|unrealengine\.com|cloudflare\.com|hcaptcha\.com|arkoselabs\.com)\//i.test(url)) e.preventDefault(); });
  epicWin.on('close', (e) => { if (!quitting) { e.preventDefault(); epicWin.hide(); } });
  epicWin.on('closed', () => { epicWin = null; });
  epicWin.loadURL(EPIC_HOME).catch(() => {});
  return epicWin;
}
const epicWhere = async (w) => { try { return String(await w.webContents.executeJavaScript('document.title + " | " + location.host', true)); } catch { return ''; } };
const epicBlocked = (t) => !/store\.epicgames\.com/.test(t) || /just a moment|attention required|checking your browser|verify you are human|access denied/i.test(t);
async function epicPage() {
  const w = epicWindow();
  for (let i = 0; i < 30; i++) {   // wait for the page, and for Epic's automatic check to pass on its own
    if (!w.webContents.isLoading()) { const t = await epicWhere(w); if (t && !epicBlocked(t)) { if (w.isVisible()) w.hide(); return w; } }
    await sleep(Number(process.env.AM_EPIC_WAIT) || 700);
  }
  if (epicMayShow) { w.show(); w.focus(); }
  throw new Error(epicMayShow ? 'Epic wants to check that you are human. Finish the check in the Epic window that just opened, then press Connect (or Try again).' : 'Epic is asking for a human check. Open the Epic tab to finish it.');
}
// Epic's site only answers queries it knows ("persisted queries"): each request names the query and sends
// the SHA-256 of its exact text. These are the texts Epic's own profile page uses. If Epic changes them,
// the app picks up the new text from Epic's page script when it can, and falls back to these.
const EPIC_Q = {
  "playerProfilePrivate": "query playerProfilePrivate($epicAccountId: String!, $locale: String!, $page: Int!) {\n  PlayerProfile {\n    playerProfile(epicAccountId: $epicAccountId) {\n      privacy {\n        accessLevel\n      }\n      relationship\n      achievementsSummaries {\n        __typename\n        ... on PlayerAchievementResponseSuccess {\n          status\n          data {\n            totalUnlocked\n            totalXP\n            sandboxId\n            baseOfferForSandbox(locale: $locale) {\n              keyImages {\n                url\n                type\n                alt\n              }\n            }\n            product(locale: $locale) {\n              name\n              slug\n            }\n            productAchievements(locale: $locale) {\n              totalAchievements\n              totalProductXP\n            }\n            playerAwards {\n              awardType\n              unlockedDateTime\n              achievementSetId\n            }\n          }\n        }\n        ... on ServiceError {\n          status\n          message\n        }\n      }\n      friendsSummaries(page: $page) {\n        __typename\n        ... on PlayerFriendResponseSuccess {\n          status\n          data {\n            page\n            nextPage\n            previousPage\n            totalPages\n            totalItems\n            content {\n              epicAccountId\n              displayName\n              avatar {\n                small\n                medium\n                large\n              }\n            }\n          }\n        }\n        ... on ServiceError {\n          status\n          message\n        }\n      }\n    }\n  }\n  Friends {\n    summary {\n      outgoing {\n        accountId\n      }\n      blocklist {\n        accountId\n      }\n    }\n  }\n}",
  "Achievement": "query Achievement($sandboxId: String!, $locale: String!) {\n  Achievement {\n    productAchievementsRecordBySandbox(sandboxId: $sandboxId, locale: $locale) {\n      productId\n      sandboxId\n      totalAchievements\n      totalProductXP\n      achievementSets {\n        achievementSetId\n        isBase\n        totalAchievements\n        totalXP\n      }\n      platinumRarity {\n        percent\n      }\n      achievements {\n        achievement {\n          sandboxId\n          deploymentId\n          name\n          hidden\n          isBase\n          achievementSetId\n          unlockedDisplayName\n          lockedDisplayName\n          unlockedDescription\n          lockedDescription\n          unlockedIconId\n          lockedIconId\n          XP\n          flavorText\n          unlockedIconLink\n          lockedIconLink\n          tier {\n            name\n            hexColor\n            min\n            max\n          }\n          rarity {\n            percent\n          }\n        }\n      }\n    }\n  }\n}",
  "playerProfileAchievementsByProductId": "query playerProfileAchievementsByProductId($epicAccountId: String!, $productId: String!) {\n  PlayerProfile {\n    playerProfile(epicAccountId: $epicAccountId) {\n      epicAccountId\n      displayName\n      relationship\n      avatar {\n        small\n        medium\n        large\n      }\n      productAchievements(productId: $productId) {\n        __typename\n        ... on PlayerProductAchievementsResponseSuccess {\n          data {\n            epicAccountId\n            sandboxId\n            totalXP\n            totalUnlocked\n            achievementSets {\n              achievementSetId\n              isBase\n              totalUnlocked\n              totalXP\n            }\n            playerAwards {\n              awardType\n              unlockedDateTime\n              achievementSetId\n            }\n            playerAchievements {\n              playerAchievement {\n                achievementName\n                epicAccountId\n                progress\n                sandboxId\n                unlocked\n                unlockDate\n                XP\n                achievementSetId\n                isBase\n              }\n            }\n          }\n        }\n      }\n    }\n  }\n}"
};
async function epicQL(name, variables) {
  const w = await epicPage();
  const js = `(async (name, vars, fallback) => {
    try {
      const cache = window.__amQ || (window.__amQ = {});
      let q = cache[name];
      if (!q) {
        try {
          const src = [...document.scripts].map((s) => s.src).find((u) => /ClientIndex[^/]*\\.js/.test(u));
          if (src) {
            const t = await fetch(src).then((r) => r.text()), i = t.indexOf('query ' + name + '(');
            if (i >= 0) { const x = t.slice(t.lastIndexOf('\`', i) + 1, t.indexOf('\`', i)).trim(); if (!x.includes('$' + '{')) q = x; }
          }
        } catch (e) {}
        q = cache[name] = q || fallback;
      }
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(q)))].map((b) => b.toString(16).padStart(2, '0')).join('');
      const body = { operationName: name, variables: vars, extensions: { persistedQuery: { version: 1, sha256Hash: hash } }, query: q };
      const r = await fetch('/graphql', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
      return { status: r.status, text: await r.text() };
    } catch (e) { return { status: 0, text: String(e) }; }
  })(${JSON.stringify(name)}, ${JSON.stringify(variables)}, ${JSON.stringify(EPIC_Q[name] || '')})`;
  let res;
  try { res = await w.webContents.executeJavaScript(js, true); } catch { throw new Error('Could not reach Epic. Check your internet connection.'); }
  const j = parse(res && res.text);
  if (j && j.data) {
    if (j.errors && j.errors.length) Object.defineProperty(j.data, '__errors', { value: j.errors, enumerable: false });
    return j.data;
  }
  if (!res || res.status === 0) throw new Error('Could not reach Epic. Check your internet connection.');
  if (res.status === 403 || res.status === 429 || /<html/i.test(res.text || '')) {
    try { w.webContents.reload(); } catch {}
    throw new Error('Epic\'s bot check stopped the request. Press Connect (or Try again) in a moment; if an Epic window opens, finish the check there.');
  }
  if (j && j.errors && j.errors.length) throw new Error('Epic: ' + String(j.errors[0].message || 'request failed').slice(0, 200));
  throw new Error('Epic sent an unexpected response (' + res.status + ').');
}
const epicNamesFile = () => path.join(app.getPath('userData'), 'epic-games.json');
let epicNames = null;
const en = () => { if (!epicNames) { try { epicNames = JSON.parse(fs.readFileSync(epicNamesFile(), 'utf8')); } catch { epicNames = {}; } } return epicNames; };
const enSave = () => { try { fs.writeFileSync(epicNamesFile(), JSON.stringify(en())); } catch {} };
async function epicConnect({ profile }) {
  const m = String(profile || '').match(/[0-9a-f]{32}/i);
  if (!m) throw new Error('Paste your Epic public profile link (it contains a 32-character account ID), or the ID itself.');
  const conn = { accountId: m[0].toLowerCase() };
  return { conn, games: await epicGames(conn) };
}
// Plan B: open your public profile page and read the data Epic put into the page itself.
async function epicFromPage(url, key) {
  const w = await epicPage();
  try {
    await w.loadURL(url).catch(() => {});
    for (let t = 0; t < 20; t++) {
      const got = await w.webContents.executeJavaScript(`(() => { const q = window.__REACT_QUERY_INITIAL_QUERIES__; const hit = q && (q.queries || []).find((x) => Array.isArray(x.queryKey) && x.queryKey[0] === ${JSON.stringify(key)}); return hit && hit.state ? JSON.stringify(hit.state.data || null) : null; })()`, true).catch(() => null);
      if (got) return parse(got);
      await sleep(500);
    }
    return null;
  } finally { w.loadURL(EPIC_HOME).catch(() => {}); }
}
const epicSays = (errs) => (errs || []).map((e) => e && e.message).filter(Boolean).join('; ').slice(0, 220);
const epicPic = (imgs) => { const l = (imgs || []).filter((k) => k && k.url); return ((l.find((k) => /Tall/i.test(k.type)) || l.find((k) => /Thumbnail/i.test(k.type)) || l[0]) || {}).url || null; };
async function epicGames(c) {
  let d = null, why = '';
  try { d = await epicQL('playerProfilePrivate', { epicAccountId: c.accountId, locale: 'en-US', page: 1 }); } catch (e) { why = e.message; }
  let pp = d && d.PlayerProfile && d.PlayerProfile.playerProfile;
  if (!pp) {   // plan B
    const d2 = await epicFromPage(`https://store.epicgames.com/en-US/u/${c.accountId}`, 'playerProfilePrivate').catch(() => null);
    const p2 = d2 && d2.PlayerProfile && d2.PlayerProfile.playerProfile;
    if (p2) pp = p2;
  }
  if (!pp) {
    const said = d && d.__errors ? epicSays(d.__errors) : '';
    if (/404/.test(said)) throw new Error('Epic could not find a public profile with that ID. Copy the link from your profile page again (Epic store, click your name, then Profile). If it is right, your profile is set to private: in the Epic store open your profile, then Privacy settings, and set it to Public.');
    throw new Error(why || (said ? 'Epic said: ' + said : EPIC_PRIVATE));
  }
  const sum = pp.achievementsSummaries || {};
  if (sum.__typename && sum.__typename !== 'PlayerAchievementResponseSuccess' || !Array.isArray(sum.data)) {
    throw new Error(EPIC_PRIVATE + (sum.message ? ' (Epic said: ' + String(sum.message).slice(0, 160) + ')' : '') + ' Your profile itself is visible, but its achievements are not.');
  }
  const out = [];
  for (const r of sum.data) {
    if (!r || !r.sandboxId) continue;
    const name = (r.product && r.product.name) || (en()[r.sandboxId] || {}).name || 'Epic game';
    const total = (r.productAchievements && r.productAchievements.totalAchievements) || 0, thumb = epicPic(r.baseOfferForSandbox && r.baseOfferForSandbox.keyImages);
    en()[r.sandboxId] = Object.assign(en()[r.sandboxId] || {}, { name, total, thumb, at: Date.now() });
    record('epic', r.sandboxId, { name, art: thumb ? { thumb } : undefined }, { earned: r.totalUnlocked || 0, total });
    out.push({ id: r.sandboxId, name, sub: total ? `${r.totalUnlocked || 0} of ${total} unlocked` : `${r.totalUnlocked || 0} unlocked`, thumb });
  }
  enSave();
  const have = new Set(out.map((g) => g.id));
  for (const e of Object.values(lib())) if (e.source === 'epic' && e.pc && !have.has(e.gid)) out.push({ id: e.gid, name: e.name, sub: e.total ? `${e.earned} of ${e.total} unlocked` : e.played ? 'Played' : 'Not played', thumb: e.thumb });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
// Your profile only has the games in which you've unlocked something. How many the others on the launcher's list have is in Epic's store.
async function epicFill() {
  let n = 0;
  for (const e of uncounted('epic', (x) => x.pc && !x.total).concat(Object.values(lib()).filter((x) => x.source === 'epic' && x.pc && x.played && !x.earned && !x.total && !x.achievements))) {
    if (!/^[0-9a-z]{16,40}$/i.test(e.gid)) continue;
    const d = await epicQL('Achievement', { sandboxId: e.gid, locale: 'en-US' }), a = d.Achievement, rec = a && a.productAchievementsRecordBySandbox;   // blocked or offline: that ends it, until next time
    if (!loadConn('epic')) return;
    if (lib()[e.key] && (rec || (a && !d.__errors))) counted(lib()[e.key], rec ? rec.totalAchievements || (rec.achievements || []).length : 0);
    if (++n % 10 === 0) tellWindow('library');
    await sleep(Number(process.env.AM_LIST_GAP) || 1500);
  }
}
async function epicGame(c, sandboxId) {
  if (!/^[0-9a-z]{16,40}$/i.test(sandboxId)) throw new Error('Bad Epic game id.');
  const defs = await epicQL('Achievement', { sandboxId, locale: 'en-US' });
  const rec = defs && defs.Achievement && defs.Achievement.productAchievementsRecordBySandbox;
  const known = (en()[sandboxId] || {}).name || (lib()['epic:' + sandboxId] || {}).name || 'Epic game';
  if (!rec && defs && defs.Achievement && !defs.__errors) return { idText: 'Epic sandbox ' + sandboxId, name: known, meta: 'From your Epic library', achievements: [] };   // it has none
  if (!rec) throw new Error('Epic did not return achievements for this game.' + (defs && defs.__errors ? ' Epic said: ' + epicSays(defs.__errors) : ''));
  const got = new Map();
  if (rec.productId) {
    const mine = await epicQL('playerProfileAchievementsByProductId', { epicAccountId: c.accountId, productId: rec.productId }).catch(() => null);
    const pa = mine && mine.PlayerProfile && mine.PlayerProfile.playerProfile && mine.PlayerProfile.playerProfile.productAchievements;
    const data = pa && pa.data;
    for (const p of (data && data.playerAchievements) || []) { const a = p.playerAchievement || p; if (a && a.achievementName) got.set(a.achievementName, a); }
  }
  const list = (rec.achievements || []).map((x) => {
    const a = x.achievement || x, m = got.get(a.name) || {}, earned = !!m.unlocked, pct = a.rarity && Number(a.rarity.percent);
    return { id: String(a.name), name: a.unlockedDisplayName || a.lockedDisplayName || a.name, desc: (a.unlockedDescription || a.lockedDescription || '') + (a.XP ? ` (${a.XP} XP)` : ''),
      hidden: !!a.hidden, earned, time: earned ? toUnix(m.unlockDate) : 0, icon: a.unlockedIconLink || null, iconGray: a.lockedIconLink || null,
      rarity: Number.isFinite(pct) ? Math.round(pct * 10) / 10 : null };
  });
  return { idText: 'Epic sandbox ' + sandboxId, name: known, meta: 'From your public Epic profile', achievements: list };
}

/* Epic's website only shows games in which you've unlocked something. Which ones you have is known by the launcher: it keeps
   its list on this PC, next to the pictures. That's read here, without signing in anywhere. `null`: nothing to be read. */
const epicIsGame = (x) => { const c = (x.categories || []).map((k) => String(k && k.path)); return c.includes('games') && !c.some((p) => /^(addons|digitalextras)/.test(p)) && !(x.mainGameItem && x.mainGameItem.id && x.mainGameItem.id !== x.id); };
let epicPcSig = '';
function epicPcRead() {
  const base = path.join(process.env.LOCALAPPDATA || '', 'com.epicgames.eglv2', 'cache', 'prod'), old = path.join(process.env.PROGRAMDATA || '', 'Epic', 'EpicGamesLauncher', 'Data', 'Catalog', 'catcache.bin');
  let accounts = [];
  const lastFile = path.join(base, '..', '..', 'last-played.json');
  try { accounts = fs.readdirSync(path.join(base, 'account')).map((d) => path.join(base, 'account', d)).filter((d) => isFile(path.join(d, 'library-cache.json'))); } catch {}
  const files = accounts.length ? [path.join(base, 'catalog-cache.json'), ...accounts.flatMap((d) => [path.join(d, 'library-cache.json'), path.join(d, 'playtime-cache.json')]), lastFile] : [old];
  const sig = files.map((f) => { try { const s = fs.statSync(f); return f + s.mtimeMs + '/' + s.size; } catch { return ''; } }).join('|');
  if (!sig || sig === epicPcSig) return null;
  const rows = [], read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  if (accounts.length) {
    const cat = read(files[0]).items || {}, lasts = new Map();
    try { for (const per of Object.values(read(lastFile))) for (const [id, t] of Object.entries(per)) { const at = Math.floor(Date.parse(t) / 1000); if (at > 0 && at > (lasts.get(id) || 0)) lasts.set(id, at); } } catch {}
    for (const d of accounts) {
      let mins = null;
      try { mins = new Map(read(path.join(d, 'playtime-cache.json')).items.map((x) => [x.artifactId, x.totalTime || 0])); } catch {}
      for (const x of read(path.join(d, 'library-cache.json')).items || []) {
        const a = x.appId || {}, item = (cat[a.itemId] || {}).item;
        if (item && epicIsGame(item)) rows.push({ id: a.namespaceId, name: x.title || item.title, thumb: epicPic(item.keyImages), secs: mins ? mins.get(a.appName) || 0 : undefined, last: lasts.get(a.appName) || 0, played: mins ? (mins.get(a.appName) || 0) > 0 : lasts.has(a.appName) || undefined });
      }
    }
  } else for (const x of JSON.parse(Buffer.from(fs.readFileSync(old, 'utf8'), 'base64').toString('utf8'))) if (epicIsGame(x)) rows.push({ id: x.namespace, name: x.title, thumb: epicPic(x.keyImages) });
  // Test versions and soundtracks share the game's number. The game is the one with the shortest name.
  const games = new Map();
  for (const r of rows) if (r.name && /^[0-9a-z]{3,40}$/i.test(r.id || '')) { const g = games.get(r.id); games.set(r.id, !g ? r : { ...(r.name.length < g.name.length ? r : g), played: r.played || g.played, secs: Math.max(r.secs || 0, g.secs || 0) || undefined, last: Math.max(r.last || 0, g.last || 0) }); }
  if (!games.size) return null;
  epicPcSig = sig;
  return games;
}
function epicPc() {
  let news = false, games = null;
  const off = settings.prefs.epicPc === false, on = !!loadConn('epic');
  if (off) epicPcSig = ''; else { try { games = epicPcRead(); } catch {} }   // just being written: next time
  if (games) for (const g of games.values()) { const e = lib()['epic:' + g.id]; news = record('epic', g.id, { name: e && e.total ? e.name : g.name }, { thumb: g.thumb, played: g.played, secs: g.secs, last: g.last, pc: true }) || news; }
  if (off || games) news = prune((e) => e.source === 'epic' && e.pc && !e.earned && !(on && e.total) && (off || !games.has(e.gid))) || news;
  if (news) tellWindow('library');
}

/* ----- registry + IPC ----- */
const providers = {
  steam: {
    label: (c) => 'Steam ID ' + c.steamId,
    note: steamNote,
    async connect({ key, profile }) {
      key = String(key || '').trim();
      const conn = { key, steamId: await steamResolve(profile, key) };
      forgetSteam();
      return { conn, games: await steamGames(conn) };
    },
    games: steamGames,
    game: (c, id) => steamGame(c, Number(id)),
  },
  ra: {
    label: (c) => 'RetroAchievements: ' + c.user,
    async connect({ user, key }) {
      const conn = { user: String(user || '').trim(), key: String(key || '').trim() };
      return { conn, games: await raGames(conn) };
    },
    games: raGames,
    game: raGame,
  },
  gog: {
    label: (c) => 'GOG: ' + c.user,
    connect: gogConnect,
    games: gogGames,
    game: gogGame,
    pollMin: 5,
  },
  xbox: {
    label: (c) => 'Xbox: ' + c.tag,
    connect: xboxConnect,
    games: xboxGames,
    game: xboxGame,
    pollMin: 10, watchMax: 2,   // OpenXBL's free plan is about 150 requests an hour
  },
  psn: {
    label: () => 'PlayStation account',
    connect: psnConnect,
    games: psnGames,
    game: psnGame,
    pollMin: 5, watchMax: 3,
  },
  epic: {
    label: (c) => 'Epic: ' + c.accountId.slice(0, 8) + '…',
    connect: epicConnect,
    games: epicGames,
    game: epicGame,
    pollMin: 5, watchMax: 3,
  },
};
const prov = (id) => { if (!providers[id]) throw new Error('Unknown source.'); return providers[id]; };

const handle = (name, fn) => ipcMain.handle(name, async (_e, ...a) => {
  try { return { ok: true, data: await fn(...a) }; } catch (e) { return { ok: false, error: e.message }; }
});
const noteOf = (id) => (prov(id).note ? prov(id).note() : '');   // something to say about the list of games, as of the last time it was read
handle('prov-status', (id) => { const c = loadConn(id); return { connected: !!c, label: c ? prov(id).label(c) : null, note: c ? noteOf(id) : '' }; });
handle('prov-connect', async (id, fields) => {
  const p = prov(id);
  if (id === 'epic') epicMayShow = true;
  let conn, games;
  try { ({ conn, games } = await p.connect(fields || {})); } finally { if (id === 'epic') epicMayShow = false; }
  saveConn(id, conn);
  if (id === 'steam') setTimeout(() => steamSync(true), 1500);
  return { label: p.label(conn), note: noteOf(id), games: withArt(id, games) };
});
handle('prov-games', async (id) => withArt(id, await prov(id).games(needConn(id))));
// A game keeps the name it has in your list. Asked about a single game, some services only know a working title.
const listedAs = (id, gid, g) => { const n = (lib()[id + ':' + gid] || {}).name; return n && !/^(App \d+|GOG game \d+|Epic game)$/.test(n) ? { ...g, name: n } : g; };
handle('prov-game', async (id, gid) => {
  if (id === 'epic') epicMayShow = true;
  try {
    const g = await prov(id).game(needConn(id), String(gid));
    const nm = (lib()[id + ':' + gid] || {}).name || g.name, m = artFor(id + ':' + gid, artAppId(id, gid, null), nm);
    if (m) g.art = artOut(m); else queueArt(id + ':' + gid, artAppId(id, gid, null), nm);
    g.achievements = steady(id + ':' + gid, g.achievements);
    if (g.gid && g.gid !== String(gid)) prune((e) => e.key === id + ':' + gid);   // by now it has another number
    record(id, g.gid || String(gid), listedAs(id, g.gid || String(gid), g));
    return g;
  } finally { if (id === 'epic') epicMayShow = false; }
});
handle('prov-disconnect', (id) => { try { fs.unlinkSync(connFile(id)); } catch {} if (id === 'steam') forgetSteam(); prune((e) => e.source === id); if (id === 'epic') { epicPcSig = ''; epicPc(); } return true; });
handle('open-external', (url) => {
  if (shopList.linkOk(url) || /^https:\/\/store\.steampowered\.com\/app\/\d+\/$/.test(url) || /^https:\/\/(steamcommunity\.com|retroachievements\.org|www\.gog\.com|www\.steamgriddb\.com)\//.test(url) || /^https:\/\/www\.google\.com\/search\?q=/.test(url)
    || /^https:\/\/github\.com\/Bigrigster10\/lodestar\/blob\/main\/PRIVACY\.md$/.test(url) || url === 'https://ko-fi.com/righismith' || /^https:\/\/(xbl\.io|ca\.account\.sony\.com|www\.playstation\.com|store\.epicgames\.com|www\.epicgames\.com)\//.test(url)) shell.openExternal(url);
  return true;
});

/* ---------- settings (saved in the app's data folder) ---------- */
const ICON = path.join(__dirname, 'icon.png');
const DEFAULT_PREFS = {
  accent: 'gold', compact: false, motion: 'system', notifyStyle: 'overlay', sound: 'chime', volume: 0.7, overlayPos: 'bottom-right',
  favs: [], hiddenGames: [], sidebarSort: 'name', showHidden: false, chase: {}, mergeSteam: true,
  theme: 'galaxy', themeAccents: {}, homeSort: 'recent', homePlat: 'all', homeStatus: 'all', discordStatus: true,
  jumpKey: jumpBack.KEY,   // opens the Jump back in pop-up from anywhere. '' = none
  wishes: [],   // the Store page: games you want
  wishSale: true,   // say so when one of them is on sale
  hours: {},    // how long you say you've played a game: { key: { secs, was: what had been counted by then } }
  badges: null, // the badges you have, as far as you've seen them
  oneEach: true, splitGames: [],   // a game on two platforms is shown once, except these
  party: {},   // how many can play a game, when you know better
  collections: [], libSkip: [],   // the Library tab: your collections, and the games it shouldn't recommend
  foundGames: true, localShow: 'all',   // look for installed games without being told where they are
  startIn: 'hub',   // what Lodestar opens to: hub (the home menu), adder, achievements or last
};
const settings = { artOverride: {}, emuDirs: [], closeToTray: true, startup: false, notify: true, toldTray: false, dirs: [], watch: {}, exes: {}, names: {}, playtime: {}, foundOff: {}, prefs: { ...DEFAULT_PREFS } };
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function loadSettings() {
  try { Object.assign(settings, JSON.parse(fs.readFileSync(settingsFile(), 'utf8'))); } catch {}
  settings.prefs = { ...DEFAULT_PREFS, ...(settings.prefs || {}) };
  settings.playtime = settings.playtime || {};
  const upgrading = !settings.galaxyDefault || !settings.adderMotion;
  // Lodestar's own look, Galaxy, replaces the old default theme once. A theme someone picked on purpose stays.
  if (!settings.galaxyDefault) {
    settings.galaxyDefault = true;
    if (!settings.prefs.theme || settings.prefs.theme === 'constellation') settings.prefs.theme = 'galaxy';
  }
  // The earlier Steam games adder had its own animation switch and didn't look at Windows' one. Keep that choice, also
  // once: its sky would stand still otherwise for anyone who has Windows' animations off.
  if (!settings.adderMotion) {
    settings.adderMotion = true;
    const on = settings.prefs.motion === 'system' ? legacyMotion() : null;
    if (on !== null) settings.prefs.motion = on ? 'full' : 'reduced';
  }
  if (upgrading) saveSettings();
}
// What the page needs for its first screen. It travels with the window (see preload.js), because asking takes a moment
// and the window would open in the wrong theme.
const firstLook = () => {
  const { theme, themeAccents, accent, motion, compact, startIn } = settings.prefs;
  return { theme, themeAccents, accent, motion, compact, startIn };
};
function saveSettings() {
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(settings)); } catch {}
}

/* ---------- window, tray, notifications ---------- */
let win = null, tray = null, quitting = false;
const live = new Set();   // keeps Notification objects alive until closed

function showWindow() {
  clearTimeout(restTimer);
  if (!win) { createWindow(false, true); return; }   // it shows itself, with something to see in it
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}
// Windows plays its own sound with a notification, unless it's told not to.
function toast(title, body, onClick = showWindow, silent = settings.prefs.sndWin === false) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: ICON, silent });
  live.add(n); n.on('close', () => live.delete(n)); n.on('click', onClick);
  n.show();
}
const isWatched = () => !!win && !win.isDestroyed() && win.isVisible() && win.isFocused();   // Lodestar is in front of you
function notifyUnlocks(game, list) {
  if (!settings.notify) return;
  const style = settings.prefs.notifyStyle || 'overlay';
  let heard = settings.prefs.sound === 'none';   // one sound is enough, however many there are
  if ((style === 'overlay' || style === 'both') && !isWatched()) { try { showOverlay(game, list); heard = true; } catch {} }   // in front, the page celebrates it itself
  if (style === 'windows' || style === 'both') {
    if (list.length > 3) return toast(list.length + ' achievements unlocked', game, undefined, heard);
    for (const a of list) { toast('Achievement unlocked: ' + a.name, (a.desc ? a.desc + '\n' : '') + game, undefined, heard); heard = true; }
  }
}

/* ---------- popup over your game (a small always-on-top window) ---------- */
let overlay = null, ovTimer = null, ovRest = null;
const SOUND = path.join(__dirname, 'chime.wav');
function overlayWin() {
  if (overlay && !overlay.isDestroyed()) return overlay;
  overlay = new BrowserWindow({
    width: 420, height: 120, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true,
    alwaysOnTop: true, show: false, hasShadow: false, backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'overlay-preload.js'), contextIsolation: true, backgroundThrottling: false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);
  overlay.loadFile('overlay.html');
  overlay.on('closed', () => { overlay = null; });
  return overlay;
}
function showOverlay(game, list) {
  const file = settings.prefs.sound === 'custom' ? settings.prefs.soundFile : null;
  if (!file || drives.own(file)) return popUp(game, list, file);
  drives.ok(file).then((yes) => popUp(game, list, yes ? file : null)).catch(() => {});
}
function popUp(game, list, soundFile) {
  const P = settings.prefs, w = overlayWin();
  const items = list.slice(0, 3).map((a) => ({ name: a.name, desc: a.desc || '', icon: a.icon && /^(https?|file):/.test(a.icon) ? a.icon : null, rarity: a.rarity ?? null }));
  const more = list.length - items.length, wd = 420, h = items.length * 92 + (more > 0 ? 40 : 0) + 28;
  const area = screen.getPrimaryDisplay().workArea, pos = P.overlayPos || 'bottom-right', m = 24;
  w.setBounds({
    x: Math.round(pos.includes('left') ? area.x + m : area.x + area.width - wd - m),
    y: Math.round(pos.includes('top') ? area.y + m : area.y + area.height - h - m), width: wd, height: h,
  });
  const sound = P.sound === 'none' ? null
    : soundFile && isFile(soundFile) ? pathToFileURL(soundFile).href : pathToFileURL(SOUND).href;
  const send = () => {
    if (w.isDestroyed()) return;
    w.webContents.send('show', { game, items, more, sound, volume: P.volume ?? 0.7, pos, motion: P.motion });
    w.showInactive(); w.setAlwaysOnTop(true, 'screen-saver');
  };
  if (w.webContents.isLoading()) w.webContents.once('did-finish-load', send); else send();
  clearTimeout(ovTimer); clearTimeout(ovRest);
  ovTimer = setTimeout(() => { if (!w.isDestroyed()) w.hide(); ovRest = setTimeout(() => { if (!w.isDestroyed()) tryOn(w, 'destroy'); }, 60000); if (ovRest.unref) ovRest.unref(); }, 7000 + items.length * 400);   // loaded, it takes 40 MB
}
const tellFront = (yes) => { if (win && !win.isDestroyed()) win.webContents.send('front', yes); };
const tellWindow = (source, data) => { if (win && !win.isDestroyed()) win.webContents.send('changed', { source, data }); };

// The window's own title bar is hidden; Lodestar draws its top bar in the page and Windows draws the
// minimize, maximize and close buttons over it. Their color and the window background follow the theme
// (the page reports them, see win-chrome) and are remembered so the next start opens in the same colors.
const HEX = /^#[0-9a-f]{6}$/i;
const CHROME_H = 40;
const chrome = () => {
  const c = settings.chrome || {};
  return { symbol: HEX.test(c.symbol) ? c.symbol : '#eef1ff', bg: HEX.test(c.bg) ? c.bg : '#060a1f' };
};
const tryOn = (o, m, ...a) => { try { if (o && typeof o[m] === 'function') return o[m](...a); } catch {} return undefined; };

/* ---------- light on the PC ---------- */
// The page is most of what Lodestar takes up. After a few minutes in the tray it's closed; the tracking doesn't need it.
// Opening Lodestar makes a new one: the same page, place and size.
let restTimer = null, resting = false, wake = null;
const tidy = () => { try { require('v8').setFlagsFromString('--expose-gc'); require('vm').runInNewContext('gc')(); } catch {} };
function restSoon() {
  clearTimeout(restTimer);
  restTimer = setTimeout(async () => {
    const w = win, away = () => w && w === win && !w.isDestroyed() && !w.isVisible() && settings.closeToTray && !quitting;
    if (!away()) return;
    const at = await Promise.resolve(tryOn(w.webContents, 'executeJavaScript', 'window.mayRest ? window.mayRest() : false')).catch(() => false);
    if (!away()) return;
    if (!at) return restSoon();   // something unfinished in it
    wake = { view: /^[a-z]+$/.test(at.view || '') ? at.view : '', bounds: tryOn(w, 'getNormalBounds'), max: !!tryOn(w, 'isMaximized') };
    bigWanted = false;
    resting = true; try { w.destroy(); } finally { resting = false; }
    setTimeout(tidy, 1000);
  }, Number(process.env.AM_WIN_REST_MS) || 180000);
  if (restTimer.unref) restTimer.unref();
}

function createWindow(hidden = process.argv.includes('--hidden'), front = false) {
  const c = chrome(), was = wake || {}; wake = null;
  win = new BrowserWindow({
    width: 1240, height: 800, ...was.bounds, minWidth: 820, minHeight: 560, show: false, title: 'Lodestar',
    backgroundColor: c.bg, icon: ICON,
    paintWhenInitiallyHidden: !hidden,   // started with Windows, it waits in the tray with its page asleep: no stars drawn for nobody
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: c.symbol, height: CHROME_H },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegrationInSubFrames: true, additionalArguments: ['--look=' + encodeURIComponent(JSON.stringify(firstLook())), ...(was.view ? ['--wake=' + was.view] : [])] },
  });
  tryOn(win, 'removeMenu');   // no hidden menu bar popping up on Alt
  tryOn(win, 'on', 'focus', () => { tryOn(win, 'flashFrame', false); tellFront(true); });
  tryOn(win, 'on', 'blur', () => tellFront(false));
  tryOn(win, 'on', 'hide', restSoon); if (hidden) restSoon();
  const wc = win.webContents;
  // The window opens with its first screen already drawn. Don't wait for 'ready-to-show' here: whether a hidden window
  // draws on its own is luck (it took 0.8 to over 5 s in the built app), but it always draws for a page capture.
  // On a busy PC it opens after 1.5 s regardless, in the theme's background color.
  let shown = hidden;
  const reveal = () => { if (shown || !win || win.isDestroyed()) return; shown = true; if (was.max) tryOn(win, 'maximize'); win.show(); if (front) tryOn(win, 'focus'); };
  tryOn(win, 'once', 'show', () => { shown = true; });
  if (!hidden) {
    tryOn(wc, 'once', 'dom-ready', () => Promise.resolve(tryOn(wc, 'capturePage', { x: 0, y: 0, width: 4, height: 4 })).then(reveal, reveal));
    setTimeout(reveal, 1500);
  }
  // The page never navigates: a file dropped on the window or a stray link must not replace Lodestar.
  tryOn(wc, 'on', 'will-navigate', (e, url) => { if (url !== wc.getURL()) e.preventDefault(); });
  tryOn(wc, 'setWindowOpenHandler', () => ({ action: 'deny' }));
  tryOn(wc, 'on', 'console-message', (e, level, text) => { if (level === 3) trouble('window', text); });   // for the scan report
  tryOn(wc, 'on', 'render-process-gone', (e, d) => trouble('window', 'it stopped: ' + (d && d.reason)));
  win.loadFile('index.html');
  win.on('close', (e) => {
    if (quitting || !settings.closeToTray) return;
    e.preventDefault();
    win.hide();
    if (!settings.toldTray) {
      settings.toldTray = true; saveSettings();
      toast('Still running', 'Lodestar keeps tracking your achievements from the tray. Right-click the tray icon to quit.');
    }
  });
  win.on('closed', () => { win = null; if (!resting && !settings.closeToTray && !quitting) { quitting = true; app.quit(); } });
}

// Windows shows Lodestar's notifications with its name and icon only when a Start menu shortcut carries its
// app id. The folder build has no installer to make one, so Lodestar keeps its own shortcut pointing at itself.
// A run on a separate data folder (LODESTAR_DATA_DIR: tests, demos) leaves the Start menu and login items alone.
function ensureStartMenu() {
  if (process.platform !== 'win32' || !app.isPackaged || process.env.PORTABLE_EXECUTABLE_FILE || DATA_OVERRIDE) return;
  try {
    const lnk = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', APP_NAME + '.lnk');
    const exe = process.execPath, same = (a, b) => !!a && !!b && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
    let cur = null;
    try { cur = shell.readShortcutLink(lnk); } catch {}
    if (cur && same(cur.target, exe) && cur.appUserModelId === APP_ID) return;
    shell.writeShortcutLink(lnk, cur ? 'replace' : 'create', {
      target: exe, cwd: path.dirname(exe), icon: exe, iconIndex: 0, appUserModelId: APP_ID,
      description: 'Add games to Steam with real artwork, and track your achievements',
    });
  } catch {}
}
function applyStartup() {
  if (DATA_OVERRIDE) return;
  app.setLoginItemSettings({
    openAtLogin: !!settings.startup,
    path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath,
    args: app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden'],
  });
}
function refreshMenu() {
  const toggle = (label, key, after) => ({
    label, type: 'checkbox', checked: !!settings[key],
    click: (item) => { settings[key] = item.checked; saveSettings(); if (after) after(); },
  });
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Lodestar', click: showWindow },
    { label: 'Jump back in', click: () => jump.open(), ...(jump.state().ok && jump.state().key ? { accelerator: jump.state().key, registerAccelerator: false } : {}) },
    { label: 'Add games to Steam', click: () => openView('adder') },
    { label: 'Achievements', click: () => openView('ach') },
    { label: 'Big picture mode', click: () => openView('big') },
    { type: 'separator' },
    toggle('Notify on new unlocks', 'notify'),
    toggle('Keep running in tray when closed', 'closeToTray'),
    toggle('Start with Windows', 'startup', applyStartup),
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}
// Bring the window up on one of Lodestar's screens (tray menu).
function openView(view) {
  showWindow();
  const send = () => { if (win && !win.isDestroyed()) win.webContents.send('nav', view); };
  if (win.webContents.isLoading && win.webContents.isLoading()) win.webContents.once('did-finish-load', send); else send();
}
function createTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 32, height: 32 }));
  tray.setToolTip('Lodestar');
  tray.on('click', showWindow);
  refreshMenu();
}

/* ---------- background tracking ---------- */
const known = new Map();   // "source:game" -> Set of earned achievement ids
const watched = new Map();   // for a game on this PC -> { file, at }: where its progress comes from, and since when it's being followed
const seenIn = new Map();    // such a file -> { key, earned }: the game it counted for last, and what was unlocked in it then
let onlineBusy = false, localBusy = false, localAgain = false;
const lastPoll = {};

// First time we see a game is the baseline (silent). After that, anything newly earned is announced.
function diffAndNotify(key, game, achievements, file = null) {
  const earned = new Set(achievements.filter((a) => a.earned).map((a) => a.id));
  const prev = known.get(key), from = watched.get(key) || { file, at: Date.now() }, seen = file && seenIn.get(file);
  known.set(key, earned); watched.set(key, { file: file || from.file, at: from.at });
  if (file) seenIn.set(file, { key, earned });
  if (!prev) return false;
  const fresh = achievements.filter((a) => a.earned && !prev.has(a.id));
  // Its progress can turn up later than the game: nobody knew which game it is, or where it saves. What had been in that file before
  // isn't news. Nor is what was announced for another game that had this file until now.
  const old = !!file && file !== from.file && !bornSince(file, from.at), told = seen && seen.key !== key ? seen.earned : new Set();
  const news = fresh.filter((a) => !told.has(a.id) && (!old || a.time * 1000 > from.at - 120000));
  if (news.length) notifyUnlocks(game, news);
  return fresh.length > 0 || earned.size < prev.size;   // is there something new for the window?
}
const bornSince = (file, at) => { try { return drives.safe(file) && fs.statSync(file).birthtimeMs > at; } catch { return false; } };

let lastLocal = [];   // the games in your folders
// A game you're playing whose progress hasn't turned up yet
const awaited = () => [...playing.keys()].some((root) => unfound.has(root));
/* One round: the games in your folders, the ones Lodestar found by itself, and what's left of those that are gone. `only` =
   just these (used every few seconds while you're playing them). `routine` = the one that comes by every 10 seconds without
   anything having happened. Found games can wait for their turn then, because there can be hundreds (see trackFound). */
async function trackLocal(only, routine) {
  if (localBusy) { if (!only && !routine) localAgain = true; return; }
  localBusy = true; round++;
  const news = { local: false, library: false, unread: false };
  try {
    let searching = false;
    if (settings.dirs.length) searching = await trackDirs(only, news);
    else if (!only) {
      lastLocal = [];
      await saveIndexReady(); freshenSaves(awaited());
      if (settings.dirs.length) { localAgain = true; return; }   // a folder was added just now
      if (prune((e) => e.source === 'local' && !e.found && e.gone !== 'left')) news.local = news.library = true;   // from a round that was under way when the last folder was taken out
    }
    await trackFound(only, routine, news);
    if (!only && !news.unread && blurred.delete('local')) news.local = true;   // now everything can be read again
    if (!only && !searching && goneGames()) news.local = news.library = true;
  } catch {} finally {
    if (news.local) tellWindow('local');
    if (news.library) tellWindow('library');
    localBusy = false;
    if (localAgain) { localAgain = false; setTimeout(() => trackLocal(), 0); }
  }
}

/** The games in your folders. Says whether one of these hasn't been searched yet: until then nobody knows what's missing. */
async function trackDirs(only, news) {
  await checkAway(settings.dirs);
  const here = settings.dirs.filter((d) => !away.has(d)), isAway = (root) => settings.dirs.some((d) => away.has(d) && isInside(path.resolve(d), root));
  // Folder searches run in the background; this round uses whatever has been found so far.
  if (!only) for (const d of here) { const c = rootCache.get(d); if (!c || (!c.p && Date.now() - c.at > ROOT_TTL)) rootsFor(d).then((roots) => { if (roots) trackLocal(); }).catch(() => {}); }
  await saveIndexReady();
  freshenSaves(awaited());
  const roots = [...new Set(here.flatMap((d) => (rootCache.get(d) || { roots: [] }).roots))];
  const searching = here.some((d) => { const c = rootCache.get(d); return !c || !c.at; });
  const best = new Map(), unread = new Set();
  let i = 0;
  for (const root of only ? only.filter((r) => roots.includes(r)) : roots) {
    if (++i % 8 === 0) await tick();
    if (!drives.safe(root) || (await savesAway(root))) { unread.add(root); continue; }
    const g = readGame(root, baseFor(root));
    if (!g) continue;
    if (g.seen) { unread.add(root); continue; }
    applyMeta(g);
    const k = only ? root : g.appId || root, prev = best.get(k);
    if (!prev || score(g) > score(prev)) best.set(k, g);
  }
  // A drive that was unplugged while it was being read: what came out doesn't count. It would look as if its games
  // were deleted or nothing was unlocked, and later everything would be announced again.
  await checkAway(here);
  for (const [k, g] of best) if (isAway(g.root)) best.delete(k);
  const stays = (root) => unread.has(root) || isAway(root);
  for (const g of best.values()) {
    adopt(g);
    const pt = settings.playtime[g.root];
    const lastUnlock = Math.max(0, ...g.achievements.filter((a) => a.earned).map((a) => a.time || 0));
    if (record('local', g.root, g, { last: Math.max(pt ? pt.last : 0, lastUnlock), found: '' })) news.library = true;
    if (diffAndNotify('local:' + g.root, g.name, g.achievements, g.progressFile)) news.local = true;
  }
  if (unread.size) news.unread = true;
  if (!only && !searching) {
    const found = [...best.values()].map((g) => ({ root: g.root, name: g.name })), keep = new Set(found.map((g) => g.root));
    lastLocal = [...found, ...lastLocal.filter((g) => stays(g.root) && !keep.has(g.root))];
    const missing = (e) => e.source === 'local' && !e.gone && !e.found && !keep.has(e.gid) && !stays(e.gid);
    // Deleted. What you unlocked stays in the library; a game without any of that goes.
    for (const e of Object.values(lib())) if (e.earned && missing(e) && inDirs(e.gid)) { e.gone = 'deleted'; hints.delete(e.gid); libSig.delete(e.key); flushLib(); news.library = news.local = true; }
    if (prune(missing)) news.library = true;
    inWindow.clear();   // by now the library knows all of them
  }
  return searching;
}

/* ---------- games Lodestar finds by itself ---------- */
/* disk/found.js looks for what's installed on this PC: the games you added to Steam, what other launchers installed, and
   folders full of games. In the library they stand next to the games from your folders, with `found` saying how each was
   found. Most are simply installed. One with an emulator has achievements, and is followed like those in your folders.
   Nothing here looks at a game's own drive: the finder has written down everything that has to be known about it. */
const onPc = finder({
  file: path.join(app.getPath('userData'), 'found-games.json'),
  off: () => ({ ...Object.fromEntries((settings.placed || []).flatMap((p) => p.from.map((r) => [low(r), { root: r, moved: true }]))), ...settings.foundOff }), placed: () => settings.placed || [],
  busy: () => playing.size > 0,
  onNews: () => { foundAnew(); trackLocal(); },
  onState: () => tellFound(),
});
const foundOn = () => settings.prefs.foundGames !== false;
let foundList = null, foundRoots = null, foundAll = null, foundHush = new Map();   // foundHush: the ones that aren't shown, with what foundPrivate says about them
const foundAnew = () => { foundList = foundRoots = foundAll = null; };
/** Is it a copy of a game you marked as private in Steam? Its emulator's files say which game it is. If they don't, Steam's store may
    know the name, or its progress is filed under a private one. null: that's yet to be found out, and until then it isn't shown. */
function foundPrivate(f) {
  const { emu } = f, fresh = !lib()['local:' + f.root];   // one that has been listed before isn't taken away meanwhile
  if (!emu) return f.unread && fresh ? null : false;
  if (emu.appId || !emu.dir) return keptPrivate(emu.appId);
  const name = settings.names[f.root] || f.name, k = normName(name), hit = nid()[k] || appIdByName(name);
  if (hit && hit.id) return keptPrivate(hit.id);
  const names = new Set((emu.defs || []).map((d) => d.name));
  if (saveIdx.some((e) => keptPrivate(e.appId) && telling(inCommon(peek(e.file), names) || []))) return true;
  return fresh && (!saveIdxAt || (!hit && k.length > 2 && !noAnswer.has(k))) ? null : false;
}
/** Folder in lower case -> what's known about the game in it (see `view` in disk/found.js). */
function foundGames() {
  if (foundAll) return foundAll;
  const secrets = Object.values(sm().apps).some((a) => a.kept);
  foundAll = new Map(); foundHush = new Map();
  for (const f of foundNow()) { const hush = secrets ? foundPrivate(f) : false; (hush === false ? foundAll : foundHush).set(low(f.root), hush === false ? f : hush); }
  return foundAll;
}
const oneGame = (f, g) => (f.emu && f.emu.appId && g.appId ? f.emu.appId === g.appId : normName(f.name) === normName(g.name));
const inWindow = new Map();   // folder you added -> its games, as the window got them last
/** The ones to show. A game with an emulator in a folder you added is known from there, and shouldn't be listed twice. */
function foundShown() {
  const yours = new Map();
  for (const e of Object.values(lib())) if (e.source === 'local' && !e.found && !e.gone) yours.set(low(e.gid), e);
  for (const list of inWindow.values()) for (const g of list) yours.set(low(g.root), g);
  if (!yours.size) return foundGames();
  const dirs = [...yours];
  return new Map([...foundGames()].filter(([k, f]) => !yours.has(k) && !dirs.some(([d, g]) => d.startsWith(k + '\\') || (k.startsWith(d + '\\') && oneGame(f, g)))));
}
/** What the finder knows about a local game: about itself, or about the one that a game in your folders is. */
function foundFor(root) {
  const k = low(root), all = foundGames();
  if (all.has(k)) return all.get(k);
  for (const [at, f] of all) if (k.startsWith(at + '\\')) return f;
  const e = lib()['local:' + root];
  if (e) for (const [at, f] of all) if (at.startsWith(k + '\\') && oneGame(f, e)) return f;
  return null;
}

/* A game can get another folder. You moved it, or you added the folder it's in, and there it's known by the one its emulator
   is in. What you told Lodestar about it moves along: its name and program, how long you've played it, your pictures for it,
   and whether it's a favorite, hidden, or has achievements you're chasing. What the new one has already counts more. */
function inherit(root, olds) {
  const P = settings.prefs, to = 'local:' + root, art = settings.artOverride = settings.artOverride || {};
  let any = false, page = false;
  const move = (all, from, at, change = (x) => x) => {
    if (all[from] === undefined) return;
    if (all[at] === undefined) all[at] = change(all[from]);
    delete all[from]; any = true;
  };
  for (const old of new Set(olds)) {
    if (!old || old === root) continue;
    const from = 'local:' + old, same = isInside(old, root) || isInside(root, old), pt = settings.playtime[old], mine = settings.playtime[root];
    move(settings.names, old, root);
    move(settings.exes, old, root, (p) => (!same && low(p).startsWith(low(old) + '\\') ? root + p.slice(old.length) : p));
    if (pt && mine) settings.playtime[root] = { secs: Math.max(pt.secs, mine.secs), last: Math.max(pt.last, mine.last) };
    move(settings.playtime, old, root);
    move(art, from, to);
    if ((P.hours || {})[from]) { P.hours = { ...P.hours }; move(P.hours, from, to); page = true; }
    for (const k of ['plan', 'gameNotes', 'party']) if ((P[k] || {})[from] !== undefined) { P[k] = { ...P[k] }; move(P[k], from, to); page = true; }
    if ((P.collections || []).some((c) => (c.keys || []).includes(from))) { P.collections = P.collections.map((c) => ((c.keys || []).includes(from) ? { ...c, keys: c.keys.filter((x) => x !== to).map((x) => (x === from ? to : x)) } : c)); any = page = true; }
    for (const k of ['favs', 'hiddenGames', 'libSkip']) {
      if (!(P[k] || []).includes(from)) continue;
      P[k] = P[k].filter((x) => x !== from && x !== to).concat(k === 'hiddenGames' && old.startsWith('left:') ? [] : to);   // hidden while it wasn't even installed
      any = page = true;
    }
    for (const [k, c] of Object.entries(P.chase || {})) {
      if (!k.startsWith(from + '|')) continue;
      P.chase = { ...P.chase }; move(P.chase, k, to + k.slice(from.length), (x) => ({ ...x, gk: to, gid: root })); page = true;
      if (!(k in P.chase) && c) any = true;
    }
  }
  if (any || page) saveSettings();
  if (page) tellWindow('prefs');   // the window has these, too
}
/** A game in a folder you added that's new in the library. Was it found before? */
function adopt(g) {
  const had = lib()['local:' + g.root], f = !g.seen && (!had || had.found || had.gone) ? foundFor(g.root) : null;
  if (!f || f.root === g.root) return;
  inherit(g.root, [f.root]);
  if (settings.names[g.root]) Object.assign(g, { name: settings.names[g.root], renamed: true });
}
/** A found game that's new in the library. Is it one that was known before? */
function welcome(f) {
  const k = low(f.root), P = settings.prefs, at = (x) => String(x).startsWith('local:') && x.slice(6);
  const filed = [settings.names, settings.exes, settings.playtime].flatMap((o) => Object.keys(o)).concat([...(P.favs || []), ...(P.hiddenGames || []), ...(P.libSkip || []), ...Object.keys(P.plan || {}), ...Object.keys(P.gameNotes || {}), ...Object.keys(P.party || {}), ...(P.collections || []).flatMap((c) => c.keys || []), ...Object.values(P.chase || {}).map((c) => (c && c.gk) || '')].map(at).filter(Boolean));
  const within = filed.filter((r) => low(r) === k || low(r).startsWith(k + '\\'));   // from when its folder was one of yours
  // Deleted, or never seen installed, but its progress is known: that is this one's from now on.
  const ghost = f.emu && f.emu.appId ? null : Object.values(lib()).find((e) => e.source === 'local' && e.gone && e.appId && e.gid !== f.root && oneGame(f, e));
  inherit(f.root, [...within, ...f.was, ...(ghost ? [ghost.gid] : [])]);
  if (ghost) record('local', f.root, { name: f.name, appId: ghost.appId, achievements: ghost.achievements || undefined }, { found: f.how, linked: ghost.appId, last: ghost.last, played: ghost.played });
  // You moved it: until it has been read in its new place, what's known from the old one counts.
  const old = !ghost && f.was.map((r) => lib()['local:' + r]).find((e) => e && (!e.gone || e.earned) && e.achievements);
  if (old) record('local', f.root, { name: f.name, appId: old.appId, achievements: old.achievements, progressFile: old.save, progressVia: old.save && BY_NAMES }, { found: f.how, linked: old.linked, last: old.last, played: old.played, thumb: old.thumb });
  if (f.was.length) { const w = new Set(f.was.map(low)); prune((e) => e.source === 'local' && e.gone && w.has(low(e.gid))); }
}

const foundInfo = (f) => ({ how: f.how, on: f.on, where: f.dir || (f.only ? path.dirname(f.root) : f.root), exe: f.exe });
// The entry of another platform that is the same game
const twinOf = (f) => (/^(epic|gog|xbox)$/.test(f.on) && f.id ? `${f.on}:${f.id}` : '');
/** A found game, read anew: its emulator's files were read by the finder, and what you've unlocked is where the emulator saves it. */
function buildFound(f, taken) {
  const { root } = f, last = lib()['local:' + root] || {}, emu = f.emu || {}, renamed = !!settings.names[root], name = settings.names[root] || f.name;
  // Without an emulator it can still have progress, from a copy that had one. Then the library knows its App ID.
  let appId = emu.appId || last.linked || (!emu.dir && last.earned && last.appId) || null, appIdFrom = emu.appId ? emu.from : appId ? 'its saved progress' : null;
  if (!appId && emu.dir) { const hit = appIdByName(name); if (hit && hit.id) { appId = hit.id; appIdFrom = `Steam store name match ("${hit.name}")`; } }
  const g = { appId, appIdFrom, name, folderName: f.name, renamed, named: f.how !== 'folder', root, progressFile: null, progressVia: null, defsFrom: null, definitionsFile: null, achievements: [] };
  if (!emu.dir && !appId) return g;   // nothing to read
  if (appId && taken.has(appId)) return Object.assign(g, { double: true });
  const official = emu.defs || !appId ? null : schemaFor(appId), defs = emu.defs || official;   // an empty list from Steam: the game has none (see buildGame)
  const prog = readProgress(root, appId, defs && new Set(defs.map((d) => d.name)), emu.saves || []);
  if (!emu.dir) unfound.delete(root);   // nobody is waiting for any
  if (!emu.dir && !prog.file) return g;
  if (appId && !emu.defs && !official) queueSchema(appId);
  g.achievements = achOf(defs, prog.map, appId, (p) => (!p ? null : /^https?:\/\//i.test(p) ? p : fileHref(p)));
  return Object.assign(g, { progressFile: prog.file, progressVia: prog.via, defsFrom: emu.defs ? 'steam_settings' : defs ? 'Steam schema' : null, definitionsFile: emu.defs ? path.join(emu.dir, 'steam_settings', 'achievements.json') : null });
}

const FOUND_READ_MS = Number(process.env.AM_FOUND_READ_MS) || 60000;
const foundRead = new Map();   // folder -> the game as it was read last, since the start
let foundReadAt = 0;
async function trackFound(only, routine, news) {
  if (routine && Date.now() - foundReadAt < FOUND_READ_MS) return;
  if (!only) { foundReadAt = Date.now(); foundAnew(); }   // by now it may be known that one of them is private
  const all = [...foundShown().values()], at = (f) => lib()['local:' + f.root], idOf = (f) => (f.emu && f.emu.appId) || (at(f) || {}).appId || '';
  // Of several copies of a game, one has the achievements: the one that had them before, else one with an emulator, else the one you played last.
  const want = only && new Set(only.map(low)), ids = only && new Set(all.filter((f) => want.has(low(f.root))).map(idOf).filter(Boolean)), rank = (f) => ((at(f) || {}).total ? 0 : 2) + (f.emu && f.emu.dir ? 0 : 1);
  const list = all.filter((f) => !only || want.has(low(f.root)) || ids.has(idOf(f))).sort((a, b) => rank(a) - rank(b) || b.last - a.last);
  const taken = new Set(Object.values(lib()).filter((e) => e.source === 'local' && !e.found && !e.gone && e.total && e.appId).map((e) => e.appId)), fresh = [];
  let i = 0;
  for (const f of list) {
    if (++i % 8 === 0) await tick();
    const key = 'local:' + f.root, emu = f.emu || {}, off = emu.dir || idOf(f) ? await savesAway(f.root, emu.saves || []) : '';
    if (!foundGames().has(low(f.root))) continue;   // taken out meanwhile
    if (keptPrivate((at(f) || {}).linked)) prune((x) => x.key === key);   // the progress it was given is that of a private one by now: then it's simply installed
    if (!at(f)) welcome(f);
    const last = at(f);
    if (off) news.unread = true;
    if (off && last && last.total) { if (last.appId) taken.add(last.appId); continue; }
    const before = stumbles, g = applyMeta(off ? buildFound({ ...f, emu: null }, taken) : buildFound(f, taken));
    if (!off && !g.double) g.achievements = steady(key, g.achievements, stumbles === before, g.appId);
    const kept = !g.achievements.length && !g.double && last && last.earned > 0 && !emu.dir;   // there's nothing to read any more, but what you unlocked counts
    if (kept) g.achievements = last.achievements;
    if (g.achievements.length && g.appId) taken.add(g.appId);
    if (last && /^file:/.test(last.thumb || '') && !(g.art && g.art.thumb)) last.thumb = null;   // Steam doesn't have that picture any more
    const pt = settings.playtime[f.root], lastUnlock = Math.max(0, ...g.achievements.filter((a) => a.earned).map((a) => a.time || 0)), was = last && [last.name, last.thumb, last.total, last.earned, last.gone, last.found].join('|');
    if (record('local', f.root, { ...g, achievements: g.achievements.length ? g.achievements : null }, {
      last: Math.max(pt ? pt.last : 0, lastUnlock, f.last), played: pt || f.last ? true : undefined, found: f.how, on: f.on, twin: twinOf(f), none: !g.achievements.length,
    })) {
      const e = at(f);
      news.library = true;
      if (was !== [e.name, e.thumb, e.total, e.earned, e.gone, e.found].join('|')) news.local = true;
    }
    if (g.achievements.length && diffAndNotify(key, g.name, g.achievements, g.progressFile)) news.local = true;
    if (!foundRead.has(f.root)) fresh.push(g);
    foundRead.set(f.root, g);
  }
  if (fresh.length) { news.local = true; if (loadConn('sgdb')) fresh.forEach(queueMeta); }
  if (only) return;

  // Which ones aren't there any more? With something unlocked they stay in the library, like the games from your folders.
  const here = foundShown(), sure = onPc.state().whole, moved = new Set([...foundGames().values()].flatMap((f) => f.was.map(low)));
  for (const e of Object.values(lib())) {
    const k = low(e.gid), f = here.get(k);
    if (e.source !== 'local' || !e.found || e.gone || (f && f.root === e.gid)) continue;
    const lost = foundOn() && !foundGames().has(k) && !moved.has(k) && !(k in (settings.foundOff || {})) && !foundHush.has(k) && !keptPrivate(e.appId);
    if (lost && !sure) continue;   // the finder hasn't been everywhere yet
    if (lost && e.earned) { e.gone = 'deleted'; hints.delete(e.gid); libSig.delete(e.key); flushLib(); } else prune((x) => x.key === e.key);
    foundRead.delete(e.gid);
    news.local = news.library = true;
  }
}

/** For the window's list: like a game from `scan`, with `found` saying how it was found. Without achievements it's only installed. */
function foundView(f) {
  const e = lib()['local:' + f.root] || {}, read = foundRead.get(f.root), off = onPc.away(f);
  const g = { appId: e.appId || (f.emu && f.emu.appId) || null, appIdFrom: null, progressFile: null, progressVia: null, defsFrom: null, definitionsFile: null, achievements: e.achievements || [], ...read,
    name: settings.names[f.root] || f.name, folderName: f.name, renamed: !!settings.names[f.root], named: f.how !== 'folder', root: f.root, last: e.last || f.last || 0, found: foundInfo(f) };
  if (!read || off) g.seen = true;
  if (off) Object.assign(g, { away: true, meta: seenLast(drives.says(f.root, off)) }); else if (!read && e.total) g.meta = 'Looking for new progress…';
  return applyMeta(g);
}
const foundState = () => {
  const { busy, step, done, total, failed, at, whole, away: off } = onPc.state();
  return { on: foundOn(), busy, step, done, total, failed, at, whole, games: foundShown().size, away: off, removed: Object.entries(settings.foundOff || {}).map(([k, x]) => ({ root: x.root || k, name: x.name })) };
};
// How far the search is. It has a lot to say while it's reading, so the window hears of it four times a second at most.
let foundSay = null, foundSaid = 0, foundAway = '[]';
function tellFound() {
  foundSay = foundSay || setTimeout(() => {
    foundSay = null; foundSaid = Date.now();
    const s = foundState(), off = JSON.stringify(s.away);
    tellWindow('found', s);
    if (off !== foundAway) { foundAway = off; tellWindow('local'); }   // a drive came or went: that's written on its games
  }, Math.max(0, 250 - (Date.now() - foundSaid)));
}
const FOUND_SOON_MS = Number(process.env.AM_FOUND_SOON_MS) || 120000, FOUND_FRESH_MS = Number(process.env.AM_FOUND_FRESH_MS) || 5000;
handle('found-games', () => {
  const state = foundState();
  // Somebody came to look at their games: maybe one was just installed, or something was just unlocked.
  if (state.on && !state.busy && state.at && Date.now() - state.at > FOUND_SOON_MS) onPc.look().catch(() => {});
  if (state.on && Date.now() - foundReadAt > FOUND_FRESH_MS) trackLocal();
  return { games: [...foundShown().values()].map(foundView), state };
});
handle('found-look', () => { if (foundOn()) onPc.look({ force: true }).catch(() => {}); return foundOn(); });
function foundChanged() { foundAnew(); saveSettings(); tellFound(); trackLocal(); }
// A game you took out of the list (see local-forget) comes back.
handle('found-back', (root) => {
  const k = low(root), x = (settings.foundOff || {})[k];
  if (!x) return false;
  settings.foundOff = { ...settings.foundOff }; delete settings.foundOff[k];
  if (x.appId && settings.leftOff) { settings.leftOff = { ...settings.leftOff }; delete settings.leftOff[x.appId]; }
  foundChanged();
  return true;
});
/** You flipped the switch. Without it the found games leave the library. None of them counts as deleted, and they're back as soon as it's on again. */
function foundSwitch() {
  if (foundOn()) onPc.start({ first: 1 }); else { onPc.stop().catch(() => {}); foundRead.clear(); }
  foundChanged();
}

/* Games that aren't in your folders, and whose progress is known nevertheless: deleted since Lodestar saw them ('deleted'),
   or long before, with the file that has their progress still on this PC ('left'). Steam's store says what those are called. */
const leftFile = () => path.join(app.getPath('userData'), 'left-names.json');
let leftNames = null, leftAsked = 0;
const ln = () => { if (!leftNames) { try { leftNames = JSON.parse(fs.readFileSync(leftFile(), 'utf8')); } catch { leftNames = {}; } } return leftNames; };
async function askLeft(ids) {
  leftAsked = Date.now();
  try {
    const j = await steamGet('IStoreBrowseService/GetItems/v1', { input_json: JSON.stringify({ ids: ids.slice(0, 100).map((id) => ({ appid: Number(id) })), context: { language: 'english', country_code: 'US' }, data_request: {} }) });
    const told = new Map(((j.response && j.response.store_items) || []).map((x) => [String(x.appid || x.id), x]));
    if (!j.response || !j.response.store_items) return;
    for (const id of ids.slice(0, 100)) { const x = told.get(id) || {}; ln()[id] = { at: Date.now(), name: x.name || '', game: !x.name || x.type === 0 }; }   // no name: no longer sold
    try { fs.writeFileSync(leftFile(), JSON.stringify(ln())); } catch {}
    leftAsked = 0; setTimeout(() => trackLocal(), 0);
  } catch {}   // offline: asked again in 10 minutes
}
// A file that says nothing is unlocked: the game was played.
const emptyFiles = new Map();
function emptyHanded(file) {
  if (!drives.safe(file)) return false;
  if (!emptyFiles.has(file)) { const t = rt(file); if (!t) return false; emptyFiles.set(file, /^\s*(\[SteamAchievements\]\s*(Count\s*=\s*0\s*)?|\{\s*\}\s*)$/i.test(t)); }
  return emptyFiles.get(file);
}
function goneGames() {
  let news = false;
  const L = () => Object.values(lib()).filter((e) => e.source === 'local'), off = settings.leftOff || {};
  const same = (a, b) => (a.appId && b.appId ? a.appId === b.appId : normName(a.name) === normName(b.name));
  const here = L().filter((e) => !e.gone), ids = new Set(L().filter((e) => e.gone !== 'left').map((e) => e.appId)), used = new Set([...hints.values()].map((h) => h.file)), best = new Map(), ask = [];
  for (const { file, appId } of saveIdx) {
    if (!appId || appId === '480' || off[appId] || used.has(file) || keptPrivate(appId)) continue;   // 480 is Steam's test app, which other games borrow
    if (ids.has(appId)) continue;
    const map = cachedMap(file) || (emptyHanded(file) ? {} : null);
    if (!map) continue;
    const n = Object.values(map).filter((a) => a.earned).length;
    if (!n && lib()['steam:' + appId]) continue;   // it's on your Steam list, and that says as much
    if (!best.has(appId) || n > best.get(appId).n) best.set(appId, { n, map, file });
  }
  for (const [appId, { n, map, file }] of best) {
    const who = ln()[appId];
    if (!recent(who)) ask.push(appId);
    if (!who || !who.game || (!who.name && !n)) continue;
    const defs = schemaFor(appId), root = 'left:' + appId;
    if (!defs) queueSchema(appId);
    if (defs && !defs.length) { if (lib()['local:' + root]) { prune((e) => e.key === 'local:' + root); news = true; } continue; }   // Steam says it has no achievements: what's saved isn't any
    const achievements = !defs && !Object.keys(map).length ? undefined : achOf(defs, map, appId);
    const g = applyMeta({ appId, root, name: settings.names[root] || who.name || 'App ' + appId, folderName: who.name, renamed: !!settings.names[root], achievements });
    const mine = here.find((e) => same(e, g));
    if (mine) {   // installed, and this is its progress
      if (mine.found && !mine.appId) { mine.linked = appId; libSig.delete(mine.key); flushLib(); localAgain = true; }
      continue;
    }
    let last = Math.max(0, ...(achievements || []).filter((a) => a.earned).map((a) => a.time || 0));
    if (!last) try { last = Math.floor(fs.statSync(file).mtimeMs / 1000); } catch {}
    if (record('local', root, g, { gone: 'left', played: true, last })) { news = true; queueArt('local:' + root, appId, g.name); }
  }
  // Back in your folders, or deleted by now and known from there.
  const now = L(), real = now.filter((e) => !e.gone), deleted = now.filter((e) => e.gone === 'deleted');
  if (prune((e) => e.source === 'local' && e.gone && (real.some((x) => same(x, e)) || (e.found && keptPrivate(e.appId)) || (e.gone === 'left' && (keptPrivate(e.appId) || (!e.earned && lib()['steam:' + e.appId]) || deleted.some((x) => same(x, e))))))) news = true;
  if (ask.length && lookups() && Date.now() - leftAsked > 600000) askLeft(ask);
  return news;
}
const GONE_SAYS = { deleted: "This game isn't in your folders any more. Everything you unlocked is kept here.", uninstalled: "This game isn't on this PC any more. Everything you unlocked is kept here.", left: "Lodestar found your progress on this PC, but the game isn't in any of your folders." };
handle('gone-games', () => Object.values(lib()).filter((e) => e.source === 'local' && e.gone).map((e) => applyMeta({
  appId: e.appId, name: settings.names[e.gid] || e.name, folderName: e.name, renamed: !!settings.names[e.gid], root: e.gid, progressFile: null, achievements: e.achievements || [], seen: true, gone: e.gone, meta: GONE_SAYS[e.found ? 'uninstalled' : e.gone], named: !!e.found && e.found !== 'folder',
})));
// Takes a game out of the list: one that's gone, or a found one. What you've unlocked in it isn't listed on its own then, either.
handle('local-forget', (gid) => {
  const e = lib()['local:' + gid], f = e && e.gone ? null : foundGames().get(low(gid));
  if (!f && !(e && e.gone)) return false;
  const appId = (e && e.appId) || (f && f.emu && f.emu.appId) || null;
  if (appId) { settings.leftOff = { ...settings.leftOff, [appId]: 1 }; saveSettings(); }
  if (f) {
    settings.foundOff = { ...settings.foundOff, [low(f.root)]: { root: f.root, name: settings.names[f.root] || (e && e.name) || f.name, exe: f.exe, appId } };
    foundRead.delete(f.root); foundChanged();
  }
  prune((x) => x.key === 'local:' + (f ? f.root : gid));
  tellWindow('library');
  return true;
});

async function trackOnline() {
  if (onlineBusy) return;
  onlineBusy = true;
  try {
    for (const id of Object.keys(providers)) {
      const conn = loadConn(id), P = providers[id];
      if (!conn) continue;
      if (!(settings.watch[id] || []).length) continue;   // nothing open yet: don't start the wait
      if (Date.now() - (lastPoll[id] || 0) < (P.pollMin || 2) * 60000 - 5000) continue;
      lastPoll[id] = Date.now();
      for (const w of (settings.watch[id] || []).slice(0, P.watchMax || 5)) {
        try {
          const g = await providers[id].game(conn, w.id);
          g.achievements = steady(id + ':' + w.id, g.achievements);
          record(id, w.id, listedAs(id, w.id, g));
          if (diffAndNotify(id + ':' + w.id, w.name, g.achievements)) tellWindow(id);
        } catch {}   // offline or rate-limited: try again next round
      }
    }
  } finally { onlineBusy = false; }
}

handle('set-dirs', (dirs) => {
  settings.dirs = (Array.isArray(dirs) ? dirs : []).filter((d) => typeof d === 'string');
  for (const d of [...rootCache.keys()]) if (!settings.dirs.includes(d)) rootCache.delete(d);
  for (const d of [...away.keys()]) setAway(d, away.get(d));
  for (const d of [...inWindow.keys()]) if (!settings.dirs.includes(d)) inWindow.delete(d);
  saveSettings(); exeCache.clear();
  prune((e) => e.source === 'local' && !e.found && e.gone !== 'left' && !inDirs(e.gid));
  setTimeout(() => trackLocal(), 0);
  return true;
});
// The UI tells us which online games you have open; those are the ones we poll in the background.
handle('watch', (id, gid, name, earnedIds) => {
  if (!providers[id]) return false;
  const list = (settings.watch[id] || []).filter((w) => w.id !== gid);
  list.unshift({ id: String(gid), name: String(name || gid) });
  settings.watch[id] = list.slice(0, providers[id].watchMax || 5); saveSettings();
  if (!known.has(id + ':' + gid) && Array.isArray(earnedIds)) known.set(id + ':' + gid, new Set(earnedIds.map(String)));
  return true;
});

/* ---------- Official achievement names from Steam, for games that have no definitions on disk ---------- */
const schemaFile = () => path.join(app.getPath('userData'), 'schema-cache.json');
let schemaCache = null, schemaBusy = false;
const schemaQ = [], schemaTried = new Map();
const sc = () => { if (!schemaCache) { try { schemaCache = JSON.parse(fs.readFileSync(schemaFile(), 'utf8')); } catch { schemaCache = {}; } } return schemaCache; };
const schemaFor = (appId) => { const e = sc()[appId]; return e && !(e.open && !e.defs.length) && Date.now() - e.at < 30 * 864e5 ? e.defs : null; };
function queueSchema(appId) {
  const had = sc()[appId], own = loadConn('steam');
  if (!own && (!lookups() || (had && had.open && Date.now() - had.at < 7 * 864e5))) return;   // the open list has nothing for it
  if (schemaQ.includes(appId)) return;
  const once = (own ? 'own:' : 'open:') + appId;
  if (Date.now() - (schemaTried.get(once) || 0) < 600000) return;
  schemaTried.set(once, Date.now());
  schemaQ.push(appId); pumpSchema();
}
/** Without Steam connected: the list Steam's own pages use, which anyone can ask for. When that has nothing, the game can still have achievements. */
async function openSchema(id) {
  const j = await steamGet('IPlayerService/GetGameAchievements/v1', { appid: id, language: 'english' }), pic = (f) => (f ? `https://cdn.akamai.steamstatic.com/steamcommunity/public/images/apps/${id}/${f}` : undefined);
  return ((j.response && j.response.achievements) || []).map((a) => ({ name: String(a.internal_name), displayName: a.localized_name, description: a.localized_desc, hidden: !!a.hidden, icon: pic(a.icon), icongray: pic(a.icon_gray) }));
}
async function pumpSchema() {
  if (schemaBusy) return;
  schemaBusy = true;
  let got = false;
  try {
    while (schemaQ.length) {
      const id = schemaQ.shift(), c = loadConn('steam');
      if (!c && !lookups()) break;
      try {
        const j = c && await steamGet('ISteamUserStats/GetSchemaForGame/v2', { key: c.key, appid: id, l: 'english' });
        const arr = (j && j.game && j.game.availableGameStats && j.game.availableGameStats.achievements) || [];
        sc()[id] = !c ? { at: Date.now(), open: true, defs: await openSchema(id) } : { at: Date.now(), defs: arr.map((d) => ({ name: d.name, displayName: d.displayName, description: d.description, hidden: d.hidden === 1, icon: d.icon, icongray: d.icongray })) };
        try { fs.writeFileSync(schemaFile(), JSON.stringify(sc())); } catch {}
        got = true;
      } catch {}   // offline / bad key: retried in 10 minutes
      await new Promise((r) => setTimeout(r, Number(process.env.AM_SGDB_GAP) || 400));
    }
  } finally { schemaBusy = false; if (got) tellWindow('meta'); }
}

/* ---------- What hidden achievements ask for ----------
   GetSchemaForGame leaves that out. The list Steam's own pages use has it, for anyone. Asked when you open such a game. */
const wordsFile = () => path.join(app.getPath('userData'), 'hidden-texts.json'), wordsAsked = new Map();
let words = null;
handle('ach-texts', async (appId) => {
  const id = String(appId ?? '');
  if (!/^\d{1,10}$/.test(id)) return {};
  if (!words) { try { words = JSON.parse(fs.readFileSync(wordsFile(), 'utf8')) || {}; } catch { words = {}; } }
  const had = words[id];
  if (had && Date.now() - had.at < 30 * 864e5) return had.t;
  if (!lookups()) return had ? had.t : {};
  if (!wordsAsked.has(id)) {
    wordsAsked.set(id, steamGet('IPlayerService/GetGameAchievements/v1', { appid: id, language: 'english' }).then((j) => {
      const l = j.response && j.response.achievements;
      if (!Array.isArray(l)) return had ? had.t : {};
      words[id] = { at: Date.now(), t: Object.fromEntries(l.filter((a) => a.hidden && a.localized_desc).map((a) => [String(a.internal_name), String(a.localized_desc)])) };
      try { fs.writeFileSync(wordsFile(), JSON.stringify(words)); } catch {}
      return words[id].t;
    }).catch(() => (had ? had.t : {})).finally(() => wordsAsked.delete(id)));
  }
  return wordsAsked.get(id);
});

/* ---------- Your screenshots, and how much room games take (disk/shots.js, disk/space.js) ---------- */
const shotFinder = require('./disk/shots'), space = require('./disk/space');
let shots = new Map();   // id -> the picture. The window only knows the ids, so it can't open anything else
const videosDir = () => (process.env.LODESTAR_DATA_DIR ? path.join(process.env.USERPROFILE || os.homedir(), 'Videos') : app.getPath('videos'));
handle('shots', async () => {
  const v = videosDir(), l = await shotFinder.find({ steam: await steamFolder().catch(() => null), videos: (await drives.ok(v)) ? v : null }), now = new Map();
  const out = l.map((x) => { const id = sha(low(x.file), 16); now.set(id, x); return { id, big: fileHref(x.file), small: x.thumb ? fileHref(x.thumb) : '', app: x.app, name: x.name, at: x.at }; });
  shots = now; return out;
});
const shotOf = (id) => { const x = shots.get(String(id)); if (!x) throw new Error("That picture isn't there any more."); return x; };
handle('shot-small', async (id) => {   // a small copy, made the first time it comes into view
  const x = shotOf(id), dir = path.join(app.getPath('userData'), 'shot-thumbs'), to = path.join(dir, sha(low(x.file) + x.at, 20) + '.jpg');
  if (!fs.existsSync(to)) {
    const img = await nativeImage.createThumbnailFromPath(x.file, { width: 480, height: 270 });
    if (img.isEmpty()) return fileHref(x.file);
    await fs.promises.mkdir(dir, { recursive: true }); await fs.promises.writeFile(to, img.toJPEG(85));
  }
  return fileHref(to);
});
handle('shot-show', (id) => { shell.showItemInFolder(shotOf(id).file); return true; });
handle('shot-copy', (id) => { const img = nativeImage.createFromPath(shotOf(id).file); if (img.isEmpty()) throw new Error("Lodestar couldn't read that picture."); clipboard.writeImage(img); return true; });

const roomFile = () => path.join(app.getPath('userData'), 'space.json');
let room = null, measuring = null;
const roomNow = () => { if (!room) { try { room = JSON.parse(fs.readFileSync(roomFile(), 'utf8')) || {}; } catch { room = {}; } } return room; };   // folder in lower case -> { bytes, at }
const localRooms = () => Object.values(lib()).filter((e) => e && e.source === 'local' && !e.gone && !String(e.gid).startsWith('left:')).map((e) => { const f = foundGames().get(low(e.gid)); return { key: 'local:' + e.gid, name: e.name, dir: f ? foundInfo(f).where : e.gid }; });
/** Steam asks before it does anything. */
handle('steam-uninstall', (app) => { if (!/^\d{1,10}$/.test(String(app))) throw new Error('That is not a Steam game.'); shell.openExternal('steam://uninstall/' + app); return true; });
handle('space', async () => {
  const steam = await steamFolder().catch(() => null), own = steam ? await space.installed(steam, (d) => drives.ok(d)) : [], had = roomNow();
  const games = own.map((x) => ({ key: 'steam:' + x.app, name: x.name, bytes: x.bytes, drive: drives.driveOf(x.dir) })), out = [];
  for (const x of localRooms()) { const r = had[low(x.dir)]; games.push({ key: x.key, name: x.name, bytes: r ? r.bytes : null, at: r ? r.at : 0, drive: drives.driveOf(x.dir) }); }
  for (const d of new Set([...games.map((g) => g.drive), (process.env.SystemDrive || 'C:').toUpperCase()])) {
    if (!/^[A-Z]:$/.test(d) || !(await drives.ok(d + '\\'))) continue;
    try { const s = await fs.promises.statfs(d + '\\'); out.push({ name: d, free: s.bavail * s.bsize, total: s.blocks * s.bsize }); } catch { /* it doesn't say */ }
  }
  return { games, drives: out.sort((a, b) => a.name.localeCompare(b.name)), busy: measuring };
});
/** Adds up the games Steam doesn't know, one after another. */
handle('space-measure', () => {
  if (measuring) return false;
  const l = localRooms(), lost = new Set(); measuring = { done: 0, total: l.length };
  (async () => {
    for (const x of l) {
      const d = drives.driveOf(x.dir);
      if (!lost.has(d) && await drives.ok(x.dir)) try { const bytes = await drives.outside('bytes', [x.dir]); if (bytes !== null) roomNow()[low(x.dir)] = { bytes, at: Date.now() }; } catch (e) { if (e.silent) lost.add(d); }
      measuring.done++; tellWindow('space', { ...measuring });
    }
  })().finally(() => { try { fs.writeFileSync(roomFile(), JSON.stringify(roomNow())); } catch { /* measured again next time */ } measuring = null; tellWindow('space', null); });
  return true;
});

/* ---------- Scan report: what was found, and why a game might be missing ---------- */
// The last things that went wrong since Lodestar started, for the report. They're only kept in memory.
const troubles = [];
function trouble(where, e) {
  const text = String((e && e.stack) || e).slice(0, 600);
  if (/^Failed to load resource/.test(text)) return;   // a picture that isn't there
  troubles.push(new Date().toTimeString().slice(0, 8) + ' ' + where + ': ' + text);
  if (troubles.length > 20) troubles.shift();
}
process.on('uncaughtExceptionMonitor', (e) => trouble('program', e));
// People send this report to someone else: their Windows name, Steam ID and keys stay out of it.
function nameless(text) {
  const plain = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\\|\//g, '[\\\\/]');
  for (const home of new Set([process.env.USERPROFILE, os.homedir()])) if (home && home.length > 3) text = text.replace(new RegExp(plain(home), 'gi'), '%USERPROFILE%');
  return text.replace(/([\\/]Users[\\/])(?!Public\b)[^\\/\r\n]+/gi, '$1[name]').replace(/\b7656119\d{10}\b/g, '[Steam ID]').replace(/([\\/]userdata[\\/])\d+/gi, '$1[Steam ID]')
    .replace(/\b(key|token|password|npsso|auth\w*)=[^&\s"']+/gi, '$1=[hidden]').replace(/\b[0-9a-f]{32,}\b/gi, '[hidden]');
}
async function scanReport() {
  const L = [], log = (x = '') => L.push(x);
  log('Lodestar ' + (app.getVersion ? app.getVersion() : '') + ' scan report');
  log(new Date().toString());
  log((process.platform === 'win32' ? 'Windows ' : process.platform + ' ') + os.release() + ', ' + Math.round(os.totalmem() / 2 ** 30) + ' GB of memory, running for ' + Math.round(process.uptime() / 60) + ' min');
  log('Connected: ' + (Object.keys(providers).filter((id) => loadConn(id)).join(', ') || 'nothing') + (loadConn('sgdb') ? ', with SteamGridDB' : ', without SteamGridDB'));
  log('');
  log('Errors since the start: ' + (troubles.length || 'none'));
  troubles.forEach((t) => log('  ' + t.replace(/\n/g, '\n    ')));
  log('');
  log('Folders added (' + settings.dirs.length + '):');
  settings.dirs.forEach((d) => log('  ' + d));
  log('Steam login saved (lets the app fetch official achievement names): ' + (loadConn('steam') ? 'yes' : 'no'));
  const seen = new Set(), all = [];
  for (const d of settings.dirs) {
    const roots = await rootsFor(d, true);
    if (!roots) log('Skipped ' + d + ', because ' + drives.says(d, away.get(d)) + '. Its games stay as they were last seen.');
    for (const r of roots || []) if (!seen.has(r)) { seen.add(r); all.push({ r, d }); }
  }
  log('');
  log('Possible game folders found: ' + all.length);
  for (const { r, d } of all) {
    if (!(await drives.ok(r))) { log(''); log('* ' + r); log('    skipped: ' + drives.says(r)); continue; }
    const g = buildGame(r, d), id = g ? { appId: g.appId, from: g.appIdFrom } : findAppId(r, d);
    log('');
    log('* ' + r);
    log('    name: ' + (g ? g.name : '(not shown)') + '    App ID: ' + (id.appId ? id.appId + ' (from ' + id.from + ')' : 'not found'));
    if (!g) {
      const nm = niceName(r, d), k = normName(nm), hit = nid()[k];
      log('    result: ignored, no emulator achievements or saved progress found for it');
      if (!id.appId) log('    Steam store lookup for "' + nm + '": ' + (hit ? (hit.id ? 'matched App ID ' + hit.id : 'no exact match found') : 'pending (needs internet), open the report again in a moment'));
    }
    else {
      log('    definitions: ' + (g.defsFrom ? g.defsFrom + ', ' + g.achievements.length + ' achievements' : 'none on disk' + (g.appId && !loadConn('steam') ? ', and Steam is not connected, so internal ids are shown (connect the Steam tab for real names)' : ', so internal ids are shown')));
      log('    progress: ' + (g.progressFile ? g.progressFile + ' (' + g.progressVia + ', ' + g.achievements.filter((a) => a.earned).length + ' earned)' : 'NOT FOUND'));
    }
    if (!g || !g.progressFile) { log('    save folders checked:'); saveBases(r).forEach((b) => log('      ' + (dirOk(b) ? '[exists]  ' : '[missing] ') + b)); }
  }
  foundReport(log);
  const idx = await buildSaveIndex();
  log('');
  log('Saved-progress files found in AppData / ProgramData / Documents: ' + idx.length);
  idx.slice(0, 40).forEach((e) => log('  ' + e.file + (e.appId ? '  (App ID ' + e.appId + ')' : '')));
  log('Searched: ' + (saveRoots().join('  |  ') || '(nothing)'));
  return nameless(L.join('\n'));
}
const FROM = { steam: 'your Steam shortcuts', folder: 'a folder full of games', gog: "GOG's list", ea: "EA's list", epic: "Epic's list", xbox: "the Xbox app's list", ubisoft: "Ubisoft's list", amazon: "Amazon's list", riot: "Riot's list", battlenet: "Battle.net's list" };
const LEFT_OUT = { gone: "it isn't there any more", steam: 'a game of Steam itself', windows: 'a part of Windows', file: 'not a program', tool: 'a program, not a game', emulator: 'an emulator', shared: 'one program that starts several things',
  hidden: 'you hid it in Steam', place: "not a folder of its own", removed: 'you took it out of the list', away: "its drive can't be asked right now" };
function foundReport(log) {
  log('');
  if (!foundOn()) return log('Looking for installed games is switched off in the settings.');
  const s = onPc.state(), all = [...foundShown().values()];
  log('Games Lodestar found by itself: ' + all.length + (s.busy ? ' so far, it is still looking' : s.at ? ', last looked ' + new Date(s.at).toString() : ', it has not looked yet') + (s.failed ? '. The last look did not work' : ''));
  for (const f of all) {
    const g = foundRead.get(f.root) || {}, emu = f.emu || {}, e = lib()['local:' + f.root] || {};
    log('');
    log('* ' + foundInfo(f).where);
    log('    name: ' + (settings.names[f.root] || e.name || f.name) + '    App ID: ' + (g.appId ? g.appId + ' (from ' + g.appIdFrom + ')' : 'none'));
    log('    from ' + (FROM[f.how] || f.how) + (f.exe ? ', starts with ' + path.basename(f.exe) : f.store ? ', starts as a Windows app' : ''));
    if (onPc.away(f)) log('    ' + drives.says(f.root, onPc.away(f)) + ', so this is what was seen last');
    if (emu.dir || g.progressFile) log('    ' + (g.double ? 'its achievements are counted with another copy' : 'achievements: ' + (g.achievements || []).length + ', progress: ' + (g.progressFile ? g.progressFile + ' (' + g.progressVia + ', ' + g.achievements.filter((a) => a.earned).length + ' earned)' : 'NOT FOUND')));
  }
  const secret = [...foundHush.values()].filter(Boolean).length, open = foundHush.size - secret;
  log('');
  log('Left out: ' + (s.out.length + foundHush.size));
  if (secret) log(`  ${secret === 1 ? 'A game' : secret + ' games'} you marked as private in Steam. Lodestar doesn't say which`);
  if (open) log(`  ${open === 1 ? 'A game that is' : open + ' games that are'} still being looked at. You have games marked as private in Steam, so first it has to be clear that ${open === 1 ? "it isn't one of them" : "they aren't among them"}`);
  for (const x of s.out) log('  ' + x.name + '  (' + x.where + '): ' + (LEFT_OUT[x.why] || x.why));
}
handle('scan-report', () => scanReport());
handle('copy-text', (t) => { clipboard.writeText(String(t)); return true; });

/* =====================================================================
   EMULATORS: trophies/achievements saved on this PC by RPCS3 (PS3), shadPS4 (PS4) and Xenia (Xbox 360)
   ===================================================================== */
const emuIconDir = () => path.join(app.getPath('userData'), 'emu-icons');
const fileUrl = (p) => (p && isFile(p) ? pathToFileURL(p).href : null);
const xmlText = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&').trim();
const tag = (xml, t) => { const m = String(xml).match(new RegExp('<' + t + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + t + '>')); return m ? xmlText(m[1]) : ''; };
const attrs = (s) => { const o = {}; for (const m of String(s).matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)) o[m[1].toLowerCase()] = m[2]; return o; };
const GRADE = { P: 'Platinum', G: 'Gold', S: 'Silver', B: 'Bronze' };
// PlayStation emulators store times a few different ways; turn any of them into Unix seconds.
function psTime(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  let t = n > 1e16 ? n / 1e6 - 62135596800 : n > 1e14 ? n / 1e6 : n > 1e11 ? n / 1000 : n;   // RTC ticks since year 1 / µs / ms / s
  return t > 1104537600 && t < 4102444800 ? Math.floor(t) : 0;   // only 2005–2100 makes sense
}
// <trophyconf> XML (PS3 TROPCONF.SFM / TROP.SFM, PS4 TROP.XML): names, grade, hidden, and on shadPS4 the unlock state
function parseTrophyXml(raw) {
  const i = raw.indexOf('<trophyconf');
  if (i < 0) return null;
  const xml = raw.slice(i), out = { commid: tag(xml, 'npcommid'), title: tag(xml, 'title-name'), trophies: new Map(), hasUnlock: false };
  for (const m of xml.matchAll(/<trophy\s([^>]*)>([\s\S]*?)<\/trophy>/g)) {
    const a = attrs(m[1]), id = parseInt(a.id, 10);
    if (!Number.isFinite(id)) continue;
    const ukey = Object.keys(a).find((k) => /unlock(ed|state)?$/.test(k) && k !== 'unlocktime');
    const tkey = Object.keys(a).find((k) => /timestamp|unlocktime|time$/.test(k));
    if (ukey) out.hasUnlock = true;
    out.trophies.set(id, { id, name: tag(m[2], 'name'), detail: tag(m[2], 'detail'), grade: (a.ttype || '').toUpperCase(), hidden: /^(yes|true|1)$/i.test(a.hidden || ''),
      unlocked: ukey ? /^(true|1|yes)$/i.test(a[ukey]) : null, time: tkey ? psTime(a[tkey]) : 0 });
  }
  return out;
}
const readText = (p) => { try { const b = fs.readFileSync(p); return b.length > 8e6 ? '' : b.toString('utf8'); } catch (e) { stumble(e); return ''; } };
const listDir = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch (e) { stumble(e); return []; } };

// ---- RPCS3: dev_hdd0/home/<user>/trophy/<NPWR…>/  TROPUSR.DAT (unlocks) + TROPCONF.SFM / TROP.SFM (names)
function readTropusr(file) {
  let b;
  try { b = fs.readFileSync(file); } catch (e) { stumble(e); return null; }
  if (b.length < 48 || b.readUInt32BE(0) !== 0x818f54ad) return null;
  const out = new Map(), take = (p) => {
    if (p + 48 > b.length || b.readUInt32BE(p) !== 6) return false;
    const id = b.readUInt32BE(p + 16), state = b.readUInt32BE(p + 20), ts = Number(b.readBigUInt64BE(p + 32));
    out.set(id, { unlocked: state === 1, time: state === 1 ? psTime(ts) : 0 });
    return true;
  };
  const tables = b.readUInt32BE(8);
  for (let t = 0; t < tables && 48 + t * 32 + 32 <= b.length; t++) {
    const h = 48 + t * 32, type = b.readUInt32BE(h), size = b.readUInt32BE(h + 4), count = b.readUInt32BE(h + 12), off = Number(b.readBigUInt64BE(h + 16));
    if (type !== 6) continue;
    for (let i = 0; i < count && i < 2000; i++) take(off + i * (size + 16));
  }
  if (!out.size) for (let p = 48; p + 48 <= b.length; p += 4) if (b.readUInt32BE(p) === 6 && b.readUInt32BE(p + 4) === 0x60) take(p);   // fallback scan
  return out;
}
function rpcs3Games(root) {
  const games = [];
  const homes = [];
  for (const cand of [root, ...listDir(root).filter((e) => e.isDirectory()).map((e) => path.join(root, e.name))]) {
    const h = path.join(cand, 'dev_hdd0', 'home');
    if (dirOk(h)) homes.push(h);
  }
  for (const home of homes) {
    const users = listDir(home).filter((e) => e.isDirectory() && /^\d{8}$/.test(e.name));
    for (const u of users) {
      for (const t of listDir(path.join(home, u.name, 'trophy')).filter((e) => e.isDirectory())) {
        const dir = path.join(home, u.name, 'trophy', t.name), usr = readTropusr(path.join(dir, 'TROPUSR.DAT'));
        if (!usr) { halfWritten(path.join(dir, 'TROPUSR.DAT')); continue; }
        const conf = parseTrophyXml(readText(path.join(dir, 'TROPCONF.SFM'))) || { trophies: new Map() };
        const lang = parseTrophyXml(readText(path.join(dir, 'TROP.SFM'))) || { trophies: new Map() };
        const ids = new Set([...conf.trophies.keys(), ...lang.trophies.keys()]);
        if (!ids.size) for (const k of usr.keys()) ids.add(k);
        const ach = [...ids].sort((a, b) => a - b).map((id) => {
          const c = conf.trophies.get(id) || {}, l = lang.trophies.get(id) || {}, u = usr.get(id) || {}, grade = c.grade || l.grade;
          return { id: String(id), name: l.name || c.name || 'Trophy ' + id, desc: (l.detail || c.detail || '') + (GRADE[grade] ? ` (${GRADE[grade]})` : ''),
            hidden: !!(c.hidden || l.hidden), earned: !!u.unlocked, time: u.time || 0,
            icon: fileUrl(path.join(dir, `TROP${String(id).padStart(3, '0')}.PNG`)), iconGray: null };
        });
        const gid = 'rpcs3:' + t.name + (users.length > 1 ? ':' + u.name : '');
        games.push({ gid, emulator: 'RPCS3', system: 'PS3', name: lang.title || conf.title || t.name, commid: t.name, file: path.join(dir, 'TROPUSR.DAT'),
          thumb: fileUrl(path.join(dir, 'ICON0.PNG')), achievements: ach, user: users.length > 1 ? u.name : null });
      }
    }
  }
  return games;
}

// ---- shadPS4: user/game_data/<TITLE>/TrophyFiles/trophyNN/Xml/TROP.XML and per-user copies under user/home/…
function walkFiles(dir, depth, test, out, budget) {
  if (depth < 0 || budget.n-- <= 0) return;
  for (const e of listDir(dir)) {
    const p = path.join(dir, e.name);
    if (e.isFile()) { if (test(e.name, p)) out.push(p); }
    else if (e.isDirectory() && depth > 0 && !/^(shader|cache|log|patches|mods|dlc|addcont|game|games|sce_sys|ShaderCache|GPU)/i.test(e.name)) walkFiles(p, depth - 1, test, out, budget);
  }
}
function shadps4Games(root) {
  const users = [];
  for (const cand of [path.join(root, 'user'), root, ...listDir(root).filter((e) => e.isDirectory()).map((e) => path.join(root, e.name, 'user'))])
    if (dirOk(path.join(cand, 'game_data')) || dirOk(path.join(cand, 'home'))) users.push(cand);
  const byComm = new Map();
  for (const u of [...new Set(users)]) {
    const files = [], budget = { n: 6000 };
    walkFiles(path.join(u, 'game_data'), 5, (n) => /\.xml$/i.test(n), files, budget);
    walkFiles(path.join(u, 'home'), 5, (n) => /\.xml$/i.test(n), files, budget);
    for (const f of files) {
      const x = parseTrophyXml(readText(f));
      if (!x || !x.trophies.size) { halfWritten(f); continue; }
      const commid = x.commid || path.basename(f, path.extname(f));
      const g = byComm.get(commid) || { commid, title: '', names: new Map(), unlock: null, iconDir: null, file: null };
      if (!g.title && x.title) g.title = x.title;
      for (const [id, t] of x.trophies) { const n = g.names.get(id); if (!n || (!n.name && t.name)) g.names.set(id, t); }
      const icons = path.join(path.dirname(f), '..', 'Icons');
      if (!g.iconDir && dirOk(icons)) g.iconDir = icons;
      if (x.hasUnlock && (!g.unlock || /[\\/]home[\\/]/i.test(f))) { g.unlock = x.trophies; g.file = f; }   // the per-user copy wins
      if (!g.file) g.file = f;
      byComm.set(commid, g);
    }
  }
  return [...byComm.values()].map((g) => ({
    gid: 'shadps4:' + g.commid, emulator: 'shadPS4', system: 'PS4', name: g.title || g.commid, commid: g.commid, file: g.file,
    thumb: g.iconDir ? fileUrl(path.join(g.iconDir, 'ICON0.PNG')) : null,
    achievements: [...g.names.values()].sort((a, b) => a.id - b.id).map((t) => {
      const u = (g.unlock && g.unlock.get(t.id)) || {};
      return { id: String(t.id), name: t.name || 'Trophy ' + t.id, desc: (t.detail || '') + (GRADE[t.grade] ? ` (${GRADE[t.grade]})` : ''), hidden: !!t.hidden,
        earned: !!u.unlocked, time: u.unlocked ? u.time || 0 : 0, icon: g.iconDir ? fileUrl(path.join(g.iconDir, `TROP${String(t.id).padStart(3, '0')}.PNG`)) : null, iconGray: null };
    }),
  }));
}

// ---- Xenia (Xbox 360): profile GPD files (XDBF format, big-endian) – one <TITLEID>.gpd per game
function readUtf16be(b, p) { let s = ''; for (; p + 1 < b.length; p += 2) { const c = b.readUInt16BE(p); if (!c) return [s, p + 2]; s += String.fromCharCode(c); } return [s, p]; }
function readGpd(file) {
  let b;
  try { b = fs.readFileSync(file); } catch (e) { stumble(e); return null; }
  if (b.length < 24 || b.toString('latin1', 0, 4) !== 'XDBF') return null;
  const tableLen = b.readUInt32BE(8), count = b.readUInt32BE(12), freeLen = b.readUInt32BE(16), data = 24 + tableLen * 18 + freeLen * 8;
  if (count > tableLen || data > b.length) return null;
  const out = { title: '', ach: [], images: new Map() };
  for (let i = 0; i < count; i++) {
    const e = 24 + i * 18, ns = b.readUInt16BE(e), id = b.readBigUInt64BE(e + 2), off = data + b.readUInt32BE(e + 10), len = b.readUInt32BE(e + 14);
    if (off + len > b.length || !len) continue;
    if (ns === 1 && id < 0x100000000n && len >= 0x1c) {   // achievement (ids ≥ 2^32 are sync bookkeeping)
      const flags = b.readUInt32BE(off + 16), ft = b.readBigUInt64BE(off + 20);
      let p = off + b.readUInt32BE(off), name, unlocked, locked;
      [name, p] = readUtf16be(b, p); [unlocked, p] = readUtf16be(b, p); [locked] = readUtf16be(b, p);
      const earned = (flags & 0x30000) !== 0, t = earned && ft ? Math.floor(Number(ft) / 1e7 - 11644473600) : 0;
      out.ach.push({ id: String(b.readUInt32BE(off + 4)), imageId: b.readUInt32BE(off + 8), gamerscore: b.readInt32BE(off + 12), name, desc: earned || !locked ? unlocked : locked,
        hidden: (flags & 8) === 0, earned, time: t > 1104537600 && t < 4102444800 ? t : 0 });
    } else if (ns === 5 && id === 0x8000n) out.title = readUtf16be(b, off)[0];
    else if (ns === 2) out.images.set(Number(id), [off, len]);
  }
  out.buf = b;
  return out;
}
function xeniaGames(root) {
  const contents = [];
  for (const cand of [path.join(root, 'content'), root, ...listDir(root).filter((e) => e.isDirectory()).map((e) => path.join(root, e.name, 'content'))])
    if (dirOk(cand) && (path.basename(cand).toLowerCase() === 'content' || cand === root)) contents.push(cand);
  const files = [], budget = { n: 8000 };
  for (const c of [...new Set(contents)]) walkFiles(c, 7, (n) => /^[0-9a-f]{8}\.gpd$/i.test(n) && !/^fffe07d1/i.test(n), files, budget);
  const games = [];
  for (const f of [...new Set(files)]) {
    const g = readGpd(f);
    if (!g || !g.ach.length) { if (!g) halfWritten(f); continue; }
    const titleId = path.basename(f, '.gpd').toUpperCase();
    // cache icons as small files so the app can show them
    const icon = (imgId) => {
      const r = g.images.get(imgId);
      if (!r) return null;
      const out = path.join(emuIconDir(), `${titleId}_${imgId}.png`);
      if (!isFile(out)) { try { fs.mkdirSync(emuIconDir(), { recursive: true }); fs.writeFileSync(out, g.buf.subarray(r[0], r[0] + r[1])); } catch { return null; } }
      return pathToFileURL(out).href;
    };
    games.push({ gid: 'xenia:' + titleId + ':' + crypto.createHash('md5').update(f).digest('hex').slice(0, 6), emulator: 'Xenia', system: 'Xbox 360', name: g.title || 'Xbox 360 title ' + titleId, file: f,
      thumb: icon(0x8000), achievements: g.ach.map((a) => ({ id: a.id, name: a.name || 'Achievement ' + a.id, desc: a.desc + (a.gamerscore ? ` (${a.gamerscore} G)` : ''), hidden: a.hidden, earned: a.earned, time: a.time, icon: icon(a.imageId), iconGray: null })) });
  }
  return games;
}

// ---- where to look
function emuPlaces() {
  const e = process.env, home = e.USERPROFILE || os.homedir(), docs = path.join(home, 'Documents');
  return [
    e.APPDATA && path.join(e.APPDATA, 'shadPS4'), e.APPDATA && path.join(e.APPDATA, 'RPCS3'), path.join(docs, 'Xenia'), path.join(docs, 'xenia-canary'),
    path.join(home, 'RPCS3'), path.join(home, 'Emulators'), path.join(docs, 'Emulators'), path.join(home, 'Desktop', 'RPCS3'),
    path.join(home, '.config', 'rpcs3'), path.join(home, '.local', 'share', 'shadPS4'),
  ].filter(Boolean);
}
const emuRoots = () => [...new Set([...(settings.emuDirs || []), ...emuPlaces().filter((d) => drives.safe(d) && dirOk(d))])];
let emuCache = { at: 0, games: [] };
function emuScan(force) {
  if (!force && Date.now() - emuCache.at < 4000) return emuCache.games;
  const seen = new Map(), missing = (settings.emuDirs || []).find((d) => away.has(d)) || emuPlaces().find((d) => !drives.safe(d)), before = stumbles;
  for (const r of emuRoots()) {
    if (away.has(r) || !drives.safe(r)) continue;
    for (const fn of [rpcs3Games, shadps4Games, xeniaGames]) {
      let list = [];
      try { list = fn(r); } catch {}
      for (const g of list) if (!seen.has(g.gid)) seen.set(g.gid, g);
    }
  }
  const games = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  for (const g of games) {
    const m = artFor('emu:' + g.gid, null, g.name);
    if (m) { g.art = artOut(m); g.iconThumb = g.thumb; g.thumb = m.thumb || g.thumb; } else queueArt('emu:' + g.gid, null, g.name);
    g.meta = `${g.system} on ${g.emulator}. Progress from ${g.file}`;
    g.idText = g.commid || '';
    g.achievements = steady('emu:' + g.gid, g.achievements, stumbles === before);
  }
  if (missing || stumbles !== before) {
    const rest = Object.values(lib()).filter((e) => e.source === 'emu' && !seen.has(e.gid));
    games.push(...rest.map((e) => emuLastSeen(e, missing ? whyAway(missing) : UNREAD)));
    games.sort((a, b) => a.name.localeCompare(b.name));
    if (rest.length && !missing) blurred.add('emu');
  }
  emuCache = { at: Date.now(), games };
  return games;
}
// An emulator game that can't be read right now, as the library remembers it. `off` says why.
const EMU_NAMES = { rpcs3: ['RPCS3', 'PS3'], shadps4: ['shadPS4', 'PS4'], xenia: ['Xenia', 'Xbox 360'] };
function emuLastSeen(e, off) {
  const [emulator, system] = EMU_NAMES[e.gid.split(':')[0]] || ['an emulator', 'Emulated'], m = artFor('emu:' + e.gid, null, e.name);
  return { gid: e.gid, emulator, system, name: e.name, file: null, thumb: (m && m.thumb) || e.thumb, art: m ? artOut(m) : undefined, achievements: e.achievements || [], idText: '',
    seen: true, away: true, meta: `${system} on ${emulator}. ${seenLast(off)}` };
}
async function trackEmu() {
  try {
    await checkAway(settings.emuDirs || []);
    const here = (settings.emuDirs || []).filter((d) => !away.has(d)), games = emuScan(true);
    await checkAway(here);
    if (here.some((d) => away.has(d))) return;   // unplugged while it was being read, so that doesn't count
    let changed = false, libChanged = false;
    if (!games.some((g) => g.seen) && blurred.delete('emu')) changed = true;   // now everything can be read again
    for (const g of games) {
      if (g.seen) continue;
      const lastUnlock = Math.max(0, ...g.achievements.filter((a) => a.earned).map((a) => a.time || 0));
      if (record('emu', g.gid, { name: g.name, art: { thumb: g.thumb }, achievements: g.achievements }, { last: lastUnlock })) libChanged = true;
      if (diffAndNotify('emu:' + g.gid, g.name, g.achievements)) changed = true;
    }
    const keep = new Set(games.map((g) => g.gid));
    if (prune((e) => e.source === 'emu' && !keep.has(e.gid))) libChanged = true;
    if (changed) tellWindow('emu');
    if (libChanged) tellWindow('library');
  } catch {}
}
handle('emu-scan', async () => { await checkAway(settings.emuDirs || []); return { games: emuScan(true), roots: emuRoots(), dirs: settings.emuDirs || [] }; });
handle('emu-add', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose emulator folders (RPCS3, shadPS4 or Xenia)', properties: ['openDirectory', 'multiSelections'] });
  if (r.canceled) return settings.emuDirs || [];
  settings.emuDirs = [...new Set([...(settings.emuDirs || []), ...r.filePaths])];
  saveSettings(); setTimeout(trackEmu, 0);
  return settings.emuDirs;
});
handle('emu-remove', (dir) => { settings.emuDirs = (settings.emuDirs || []).filter((d) => d !== dir); setAway(dir, null); saveSettings(); setTimeout(trackEmu, 0); return settings.emuDirs; });

/* ---------- Rarity for local games: Steam's public global percentages (no login needed) ---------- */
const rarityFile = () => path.join(app.getPath('userData'), 'rarity-cache.json');
let rarityCache = null, rarityBusy = false;
const rarityQ = [], rarityTried = new Map();
const rc = () => { if (!rarityCache) { try { rarityCache = JSON.parse(fs.readFileSync(rarityFile(), 'utf8')); } catch { rarityCache = {}; } } return rarityCache; };
const rarityFor = (appId) => { const e = rc()[appId]; return e && Date.now() - e.at < 7 * 864e5 ? e.pct : null; };
function queueRarity(appId) {
  if (!lookups() || rarityQ.includes(appId) || Date.now() - (rarityTried.get(appId) || 0) < 600000) return;
  rarityTried.set(appId, Date.now());
  rarityQ.push(appId); pumpRarity();
}
async function pumpRarity() {
  if (rarityBusy) return;
  rarityBusy = true;
  let got = false;
  try {
    while (rarityQ.length) {
      if (!lookups()) { rarityQ.length = 0; break; }
      const id = rarityQ.shift(), m = await steamPct(id);
      if (m.size) { rc()[id] = { at: Date.now(), pct: Object.fromEntries(m) }; got = true; try { fs.writeFileSync(rarityFile(), JSON.stringify(rc())); } catch {} }
      await sleep(Number(process.env.AM_SGDB_GAP) || 400);
    }
  } finally { rarityBusy = false; if (got) tellWindow('meta'); }
}

/* ---------- Library: every game seen from every source (powers Home, history, merge, export) ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const libFile = () => path.join(app.getPath('userData'), 'library.json');
let library = null, libTimer = null;
const libSig = new Map();
const lib = () => { if (!library) { try { library = JSON.parse(fs.readFileSync(libFile(), 'utf8')); } catch { library = {}; } } return library; };
const flushLib = () => { clearTimeout(libTimer); libTimer = setTimeout(() => { try { fs.writeFileSync(libFile(), JSON.stringify(lib())); } catch {} }, 1500); };
function record(source, gid, g, extra = {}) {
  const key = source + ':' + gid, prev = lib()[key] || {};
  const ach = Array.isArray(g.achievements) ? g.achievements.map((a) => ({
    id: String(a.id), name: a.name, desc: a.desc || '', hidden: !!a.hidden, earned: !!a.earned, time: a.time || 0, icon: a.icon || null, rarity: a.rarity ?? null,
  })) : null;
  const e = {
    key, source, gid: String(gid), appId: g.appId || prev.appId || (source === 'steam' ? String(gid) : null), name: g.name || prev.name || String(gid),
    thumb: (g.art && g.art.thumb) || prev.thumb || extra.thumb || null,
    total: ach ? ach.length : extra.total || (prev.achievements || []).length || prev.total || 0,   // Xbox's list says 0 when it doesn't know
    earned: ach ? ach.filter((a) => a.earned).length : extra.earned ?? prev.earned ?? 0,
    achievements: ach || prev.achievements || null, last: extra.last || prev.last || 0,
  };
  if (extra.none) Object.assign(e, { total: 0, earned: 0, achievements: null });   // it was looked at, and it has none
  if (extra.total && e.achievements && !e.achievements.length) e.achievements = null;   // it had none before
  if (extra.asked ?? prev.asked) e.asked = extra.asked ?? prev.asked;   // when the platform was asked how many it has, see counted
  // Games that are only listed: nobody has asked for their achievements yet, so `achievements` is null and `total` 0.
  const played = e.earned > 0 || (extra.played ?? prev.played);
  if (played !== undefined) e.played = played;
  if (extra.family ?? prev.family) e.family = true;   // from your Steam family
  if (extra.pc ?? prev.pc) e.pc = true;   // listed by a launcher on this PC
  if (extra.mark ?? prev.mark) e.mark = extra.mark ?? prev.mark;
  if (extra.secs ?? prev.secs) e.secs = extra.secs ?? prev.secs;   // how long you've played it, as its platform counts
  // Local, and only the names of its achievements say that this file is its progress (see anothers). It stays its file for as long as it has what's in there.
  const save = g.progressVia === BY_NAMES ? g.progressFile : g.progressFile || !e.earned ? '' : prev.save;
  if (save) e.save = save;
  if (extra.gone) e.gone = extra.gone;   // local, and not in your folders: 'deleted', or 'left' when only its progress was found
  if (extra.found ?? prev.found) {   // local, and nobody added its folder: how Lodestar found it ('' for one in your folders)
    e.found = extra.found ?? prev.found;
    for (const k of ['on', 'twin', 'linked']) if (extra[k] ?? prev[k]) e[k] = extra[k] ?? prev[k];   // what it comes from, its entry there, and the App ID of its progress
  }
  const sig = JSON.stringify([e.name, e.thumb, e.total, e.earned, e.last, e.appId, e.played, e.family, e.pc, e.mark, e.secs, e.gone, e.found, e.on, e.twin, e.linked, e.save, e.asked, e.achievements && e.achievements.map((a) => [a.earned ? a.time || 1 : 0, a.rarity, a.name])]);
  if (libSig.get(key) === sig && lib()[key]) return false;
  libSig.set(key, sig);
  lib()[key] = e; flushLib();
  return true;
}
function prune(test) {
  let n = 0;
  for (const [k, e] of Object.entries(lib())) if (test(e)) { delete lib()[k]; libSig.delete(k); if (e.source === 'local') hints.delete(e.gid); n++; }
  if (n) flushLib();
  return n > 0;
}

/* A game you never played has nothing unlocked, but it does have achievements. So the platform is asked how many, once a month
   at most and slowly. Only the number is kept: the rest loads when you open the game. No answer isn't the same as none. */
const uncounted = (source, test = () => true) => Object.values(lib()).filter((e) => e.source === source && !e.played && !e.earned && !(e.achievements && e.achievements.length) && Date.now() - (e.asked || 0) > 30 * 864e5 && test(e));
const counted = (e, total) => record(e.source, e.gid, total ? {} : { achievements: [] }, { total, asked: Date.now() });

// Steam: pull achievements for every game you've played, slowly, in the background (about twice a day).
const SYNC_WITH = 4;   // 2: with games you don't own. 3: with the ones that have no achievements. 4: with how many the ones you never played have. A new number makes the next start go through everything again
let syncing = false, syncState = null;
/** Is what you marked as private still private? Asked about once a month. No clear answer isn't a yes: then it's asked again with the next sync. */
async function askKept(c, same) {
  let any = false;
  for (const [id, { kept, at }] of Object.entries(sm().apps)) {
    if (!kept || Date.now() - at < 25 * 864e5) continue;
    const says = await steamGame(c, Number(id)).then(() => 'public', (e) => (e.refused ? 'private' : ''));
    if (!same()) return any;
    if (says === 'private') sm().apps[id].at = Date.now(); else if (says) { delete sm().apps[id]; any = true; }
    if (says) keepMemo();
    await sleep(Number(process.env.AM_SYNC_GAP) || 350);
  }
  return any;
}
async function steamSync(force) {
  const c = loadConn('steam');
  if (!c || syncing) return;
  if (!force && settings.steamSyncWith === SYNC_WITH && Date.now() - (settings.steamSyncAt || 0) < 12 * 3600e3) return;
  const who = () => (loadConn('steam') || {}).steamId, same = () => who() === c.steamId;   // you can disconnect or switch accounts in the middle of it
  syncing = true;
  let newList = false, hush = false;   // the Steam tab has something to add or to take out; so have the games found on this PC
  try {
    hush = await askKept(c, same);
    if (!same()) return;
    const all = await steamLibrary(c), known = new Set(all.map((g) => g.id)), kept = [];
    if (!same()) return;
    // In the library, but on none of the lists any more. With something unlocked it stays, unless it has become private.
    for (const e of Object.values(lib())) if (e.source === 'steam' && !known.has(e.gid)) {
      if (e.earned) all.push({ id: e.gid, name: e.name, kind: 'played', mins: 1, last: e.last });
      else if (steamSeen.here && prune((x) => x.key === e.key)) newList = true;
    }
    steamListed(c, all);
    const games = all.filter((g) => g.mins > 0).sort((a, b) => b.last - a.last);
    const unplayed = uncounted('steam', (e) => known.has(e.gid));
    syncState = { done: 0, total: games.length + unplayed.length };
    tellWindow('library');
    for (const g of games) {
      const key = 'steam:' + g.id, had = !!lib()[key];
      try {
        const d = await steamGame(c, Number(g.id));
        if (!same()) return;
        // Without achievements, it's only worth a mention when it's really yours: 'played' has tools and the like as well.
        if (d.achievements.length || (g.kind !== 'played' && !(lib()[key] || {}).total)) {
          record('steam', g.id, { ...d, name: g.name || d.name }, { last: lastHere(g.id, g.last), played: true, family: g.kind === 'family' });
          if (!had && g.kind === 'played') newList = true;
        }
      } catch (e) { if (e.kept && g.kind !== 'own') kept.push(g); }
      syncState.done++;
      if (syncState.done % 10 === 0) tellWindow('library');
      await sleep(Number(process.env.AM_SYNC_GAP) || 350);
      if (!same()) return;
    }
    for (const e of unplayed) {
      const j = await steamGet('ISteamUserStats/GetSchemaForGame/v2', { key: c.key, appid: e.gid, l: 'english' }).catch(() => null);
      if (!same()) return;
      const now = lib()[e.key];   // it may have been opened, started or taken out in the meantime
      if (j && j.game && now && !now.earned && !(now.achievements && now.achievements.length)) counted(now, ((j.game.availableGameStats || {}).achievements || []).length);
      if (++syncState.done % 10 === 0) tellWindow('library');
      await sleep(Number(process.env.AM_SYNC_GAP) || 350);
      if (!same()) return;
    }
    if (kept.length) {   // private. Or your whole profile is by now, and then nothing may be thrown out
      if (!await steamList(c.key, c.steamId) || !same()) return;
      for (const { id, kind } of kept) {
        sm().apps[id] = { at: Date.now(), ok: false, kept: true };
        if (prune((x) => x.key === 'steam:' + id) || kind === 'family') newList = true;
      }
      keepMemo(); hush = true;
    }
    Object.assign(settings, { steamSyncAt: Date.now(), steamSyncWith: SYNC_WITH }); saveSettings();
  } catch {} finally {
    syncing = false; syncState = null; tellWindow('library');
    if (newList) tellWindow('games', 'steam');
    if (hush) trackLocal();
    if (who() && !same()) steamSync(true);   // the other account had to wait for this
  }
}
handle('epic-window', async () => {   // let you sign in to Epic yourself, on Epic's own page
  const w = epicWindow();
  w.show(); w.focus();
  return true;
});
/* The whole library is a few MB, and the window asks after every little change. So it gets everything once, and after that only the games
   that changed (`games`) and the keys of those that went (`gone`). It says in `since` what it has; if that isn't what was sent last, it gets everything. */
let sent = { rev: 0, was: new Map() };
function libraryNews(since) {
  const all = Object.values(lib()).map(shown), was = new Map(all.map((e) => [e.key, sha(JSON.stringify(e), 20)]));
  const fresh = all.filter((e) => sent.was.get(e.key) !== was.get(e.key)), gone = [...sent.was.keys()].filter((k) => !was.has(k));
  const only = !!since && since === sent.rev;
  if (!sent.rev || fresh.length || gone.length) sent = { rev: sent.rev + 1, was };
  return only ? { since, rev: sent.rev, games: fresh, gone } : { rev: sent.rev, games: all };
}
handle('library', (o) => (originals.look(), lookHere(), {
  ...libraryNews(o && o.since), here: steamHere.here, steamTime: steamHere.time, sync: syncState, playing: [...playing.keys()], playtime: settings.playtime, steamSyncAt: settings.steamSyncAt || 0, away: awayList(),
  connected: Object.keys(providers).filter((id) => loadConn(id)),
}));
handle('seen', (dirs) => (Array.isArray(dirs) ? dirs.filter((d) => typeof d === 'string') : []).flatMap((d) => lastSeen(d, away.has(d) ? whyAway(d) : '')));
handle('steam-sync', () => { steamSync(true); return true; });
let listing = null;
function listSync() {
  return listing = listing || (async () => {
    epicPc();
    for (const id of ['ra', 'xbox', 'psn', 'epic', 'gog']) {
      const c = loadConn(id);
      if (!c) continue;
      try { await providers[id].games(c); if (id === 'gog') { tellWindow('library'); await gogFill(c); } if (id === 'epic') { tellWindow('library'); await epicFill(); } } catch {}
      if (!loadConn(id)) prune((e) => e.source === id);   // disconnected in the middle of it
    }
    tellWindow('library');
  })().finally(() => { listing = null; });
}
handle('list-sync', async () => { await listSync(); return true; });

/* ---------- Playtime + "playing now" for local games (checks running programs every 15 s, and every 2 s whether the ones it saw are still there) ---------- */
const playing = new Map();   // game folder -> last time we saw it running
const exeCache = new Map();
let lastPtSave = 0, emuRunning = false;
function gameExes(root) {
  const c = exeCache.get(root);
  if (c && Date.now() - c.at < 600000) return c.names;
  if (!drives.safe(root)) return c ? c.names : new Set();
  const names = new Set();
  if (settings.exes[root]) names.add(path.basename(settings.exes[root]).toLowerCase());
  let d = root, base = root;
  for (let i = 0; i < 5 && inDirs(d); i++) {
    const xs = exesIn(d);
    xs.forEach((x) => names.add(path.basename(x).toLowerCase()));
    if (xs.length) { base = d; break; }
    const up = path.dirname(d); if (up === d) break; d = up;
  }
  for (const n of [...names]) if (/^(launcher|start|game|play|setup|launch)\.exe$/.test(n)) names.delete(n);   // too generic to trust
  exeCache.set(root, { at: Date.now(), names, base });
  return names;
}
// The programs running right now, to look for `names` in. Describing every one of them takes Windows' tasklist half a second
// of processor time. So it's told to leave out the programs that were there before and aren't games, which leaves next to
// nothing to do. It also runs at a lower priority than the game you're playing.
const EMU_EXE = /^(rpcs3|shadps4|xenia(_canary)?)(\.exe)?$/i;
const others = new Map();   // programs seen so far -> how many of each. A game among them is asked about all the same.
let most = 300;             // how many can be left out at once: Windows refuses somewhere above 400
function runningProcs(names) {
  const win = process.platform === 'win32', wanted = new Set(names), left = [], opts = { windowsHide: true, timeout: 8000, maxBuffer: 16 << 20 };
  let cmd = 'ps', args = ['-A', '-o', 'comm='];
  if (win) {
    const utf8 = names.some((n) => /[^\x00-\x7f]/.test(n));
    let room = utf8 ? 7800 : 30000;   // it limits how long a command can be, too
    for (const [n] of [...others].sort((a, b) => b[1] - a[1])) if (left.length < most && !wanted.has(n) && !EMU_EXE.test(n) && (room -= n.length + 24) > 0) left.push('imagename ne ' + n);
    [cmd, args] = ['tasklist', ['/fo', 'csv', '/nh', ...left.flatMap((f) => ['/fi', f])]];
    // On its own it answers "Pok?mon.exe"; only a UTF-8 console gets every letter.
    if (utf8) {
      [cmd, args] = [process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"chcp 65001>nul & tasklist /fo csv /nh${left.map((f) => ` /fi "${f}"`).join('')}"`]];
      opts.windowsVerbatimArguments = true;
    }
  }
  return new Promise((res) => {
    const child = execFile(cmd, args, opts, (err, out) => {
      if (err && left.length) { most = err.killed ? 0 : left.length >> 1; return res(runningProcs(names)); }   // not like that, then
      if (err) return res(null);
      const found = new Map();   // name -> its process numbers
      for (const line of String(out).split(/\r?\n/)) {
        const m = win ? line.match(/^"([^"]+)"(?:,"(\d+)")?/) : [0, line.trim().split('/').pop()], n = ((m && m[1]) || '').toLowerCase();
        if (n) found.set(n, [...(found.get(n) || []), Number(m[2]) || 0]);
      }
      if (others.size > 1500) others.clear();
      for (const [n, ids] of found) if (/^[ -~]+$/.test(n) && !/[%*?']/.test(n)) others.set(n, ids.length);   // "?" stands for a letter it couldn't say
      res(found);
    });
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
  });
}
// A name isn't proof: SUPERHOT has a sh.exe, and so does Git. So Windows is asked where a program is that's called like one
// of a game's, once for each time it's started. Process number -> its path, '' when Windows won't tell (a game run as administrator).
const placeOf = new Map();
function askPlaces(ids) {
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id)|$($_.Path)" }; 'end'`;
  return new Promise((res) => {
    const child = execFile(ps, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 10000 }, (err, out) => {
      const lines = String(out || '').split(/\r?\n/), told = lines.includes('end');
      for (const id of ids) placeOf.set(id, told ? 'gone' : '');   // no answer at all: go by the name
      for (const l of lines) { const m = l.match(/^(\d+)\|(.*)$/); if (m) placeOf.set(Number(m[1]), low(m[2].trim())); }
      res();
    });
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
  });
}
/** Is the program at `file` one of this game's? Its folder may be reached another way (a link, another drive letter), so its name in the path will do. */
function isOf(root, file) {
  if (!file) return file === '';
  const f = foundGames().get(low(root)), c = exeCache.get(root), own = settings.exes[root];
  const dirs = [root, c && c.base, own && path.dirname(own), f && f.exe && path.dirname(f.exe)].filter(Boolean).map((d) => low(d).replace(/\\+$/, ''));
  return dirs.some((d) => file.startsWith(d + '\\') || (path.basename(d) && file.includes('\\' + path.basename(d) + '\\')));
}
// Programs that run many a game, or are called like those of many. None of them says which game it is.
const ANY_EXE = /^(azimuth|launcher|start|game|play|setup|launch|main|app|client|nw|electron|pythonw?|javaw?|dosbox.*|scummvm|love|godot|gamelaunchhelper)\.exe$/;
/** The programs of the games in your folders and of the found ones: folder -> names. */
function localExes() {
  const exes = new Map(lastLocal.map((g) => [g.root, [...gameExes(g.root)]])), count = new Map();
  const ones = [...foundShown().values()].map((f) => [f.root, [...new Set([...(settings.exes[f.root] ? [low(path.basename(settings.exes[f.root]))] : []), ...f.exes])].filter((n) => !ANY_EXE.test(n))]);
  for (const [, list] of [...exes, ...ones]) for (const n of list) count.set(n, (count.get(n) || 0) + 1);
  for (const [root, list] of ones) exes.set(root, list.filter((n) => count.get(n) === 1));
  return exes;
}
const { isAzimuth, argsFor, playing: azPlaying } = require('./disk/azimuth');
// The programs a game was seen running, to notice at once when it's closed: asking after one process number costs next to nothing.
const seenRunning = new Map(), since = new Map(), leftover = new Set(), suspect = new Set();   // folder -> process numbers; number -> first seen; helpers the game left behind; folders to look at again
const alive = (id) => { try { process.kill(id, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } };
function watchPlaying() {
  for (const [root, ids] of seenRunning) for (const id of ids) if (!alive(id)) { ids.delete(id); suspect.add(root); }
  if (suspect.size && !tracking) trackPlaying();
}
/** Which of these programs have a window? null when Windows doesn't say. */
function withWindow(ids) {
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = `Get-Process -Id ${ids.join(',')} -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { "$($_.Id)|w" }; 'end'`;
  return new Promise((res) => {
    const child = execFile(ps, ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 10000 }, (err, out) => { const l = String(out || '').split(/\r?\n/); res(l.includes('end') ? new Set(l.filter((x) => /^\d+\|w$/.test(x)).map((x) => parseInt(x, 10))) : null); });
    try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
  });
}
/** The game closed one of its programs. What's left counts only if it has a window: crash reporters and services often stay for
    minutes. One that just started may still open its window, so it gets half a minute. */
async function dropLeftovers(root, ids) {
  if (!ids.length) { suspect.delete(root); return ids; }
  if (ids.some((id) => Date.now() - since.get(id) < (Number(process.env.AM_LEFT_MS) || 30000))) return ids;
  suspect.delete(root); const w = await withWindow(ids);
  if (!w || ids.some((id) => w.has(id))) return ids;
  ids.forEach((id) => leftover.add(id)); return [];
}
let tracking = null;
const trackPlaying = () => tracking = tracking || trackNow().finally(() => { tracking = null; });
async function trackNow() {
  const exes = localExes(), az = [...foundShown().values()].filter((f) => isAzimuth(f.exe) && !settings.exes[f.root]).map((f) => ({ root: f.root, dir: foundInfo(f).where, exe: f.exe, name: f.name }));
  const names = [...exes.values()].flat(); if (az.length) names.push('azimuth.exe');
  const procs = names.length || emuRoots().length ? await runningProcs(names) : new Set();   // nothing to look for: don't even ask
  if (!procs) return;
  emuRunning = [...procs.keys()].some((n) => EMU_EXE.test(n));
  const idsOf = (list) => list.flatMap((n) => procs.get(n) || []);
  if (process.platform === 'win32') {
    const live = new Set(names.flatMap((n) => procs.get(n) || []));
    for (const m of [placeOf, since, leftover]) for (const id of m.keys()) if (!live.has(id)) m.delete(id);
    for (const id of live) if (!since.has(id)) since.set(id, Date.now());
    const ask = [...exes].flatMap(([root, list]) => { const ids = idsOf(list); return ids.some((id) => placeOf.has(id) && isOf(root, placeOf.get(id))) ? [] : ids.filter((id) => id && !placeOf.has(id)); });
    if (ask.length) await askPlaces([...new Set(ask)].slice(0, 200));
  }
  const inAz = az.length && procs.has('azimuth.exe') ? await azPlaying(az).catch(() => '') : '';   // one program for all of its games
  const now = Date.now();
  let changed = false;
  for (const [root, list] of exes) {
    let ids = idsOf(list).filter((id) => !leftover.has(id) && isOf(root, placeOf.get(id) || ''));
    if ([...(seenRunning.get(root) || [])].some((id) => root !== inAz && !ids.includes(id))) suspect.add(root);   // seen here before the quick check did
    if (process.platform === 'win32' && playing.has(root) && suspect.has(root)) ids = await dropLeftovers(root, ids);
    if (root !== inAz && !inBox.has(root) && !ids.length) continue;
    // One that Windows lists but that isn't there when asked after is left to the slow check
    if (process.platform === 'win32') seenRunning.set(root, new Set((root === inAz ? procs.get('azimuth.exe') || [] : ids).filter((id) => id && alive(id))));
    const p = settings.playtime[root] || (settings.playtime[root] = { secs: 0, last: 0 });
    const prev = playing.get(root);
    if (prev) p.secs += Math.min(120, (now - prev) / 1000); else changed = true;
    p.last = Math.floor(now / 1000);
    playing.set(root, now);
  }
  for (const [root, at] of playing) if (at !== now) {   // closed, or its folder was taken out of Lodestar
    playing.delete(root); seenRunning.delete(root); suspect.delete(root); changed = true; keeper.played('local:' + root);
    if (unfound.has(root)) buildSaveIndex();   // its first progress may have been saved on the way out
  }
  if (changed || (playing.size && now - lastPtSave > 300000)) { lastPtSave = now; saveSettings(); }
  if (changed) tellWindow('playing');
  updatePresence().catch(() => {});
}

/* ---------- Discord status ("Hunting achievements in …") ---------- */
// Server owner: create a free application at https://discord.com/developers/applications, upload the Lodestar icon
// under Rich Presence > Art Assets with the name "lodestar", and paste the Application ID here.
const DISCORD_APP_ID = '';
const dc = { sock: null, tried: 0, key: '', game: null, since: 0 };
const dcAppId = () => String(process.env.LODESTAR_DISCORD_ID || process.env.LAUREL_DISCORD_ID || DISCORD_APP_ID || '');
// LODESTAR_DISCORD_PIPE lets the tests use their own pipe instead of the real Discord's.
const dcPipe = (i) => process.env.LODESTAR_DISCORD_PIPE ? process.env.LODESTAR_DISCORD_PIPE + i : process.platform === 'win32' ? `\\\\?\\pipe\\discord-ipc-${i}` : path.join(process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || '/tmp', `discord-ipc-${i}`);
const dcFrame = (op, obj) => { const j = Buffer.from(JSON.stringify(obj)), h = Buffer.alloc(8); h.writeUInt32LE(op, 0); h.writeUInt32LE(j.length, 4); return Buffer.concat([h, j]); };
async function dcConnect() {
  const net = require('net');
  for (let i = 0; i < 10; i++) {
    const s = await new Promise((res) => { const c = net.createConnection(dcPipe(i)); c.once('connect', () => res(c)); c.once('error', () => res(null)); });
    if (!s) continue;
    const ready = await new Promise((res) => {
      let buf = Buffer.alloc(0);
      const t = setTimeout(() => res(false), 4000);
      s.on('data', (d) => {
        buf = Buffer.concat([buf, d]);
        while (buf.length >= 8) {
          const op = buf.readUInt32LE(0), len = buf.readUInt32LE(4);
          if (buf.length < 8 + len) break;
          const m = parse(buf.slice(8, 8 + len).toString('utf8'));
          buf = buf.slice(8 + len);
          if (m && m.evt === 'READY') { clearTimeout(t); res(true); }
          else if (op === 2 || (m && m.evt === 'ERROR')) { clearTimeout(t); res(false); }
          else if (op === 3) s.write(dcFrame(4, m || {}));   // ping -> pong
        }
      });
      s.on('error', () => { clearTimeout(t); res(false); });
      s.write(dcFrame(0, { v: 1, client_id: dcAppId() }));
    });
    if (ready) { s.on('close', () => { if (dc.sock === s) { dc.sock = null; dc.key = ''; } }); return s; }
    s.destroy();
  }
  return null;
}
function dcSend(activity) {
  if (!dc.sock) return;
  try { dc.sock.write(dcFrame(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: activity || null }, nonce: crypto.randomUUID() })); } catch {}
}
// Which game are you playing right now? A running local game first, otherwise the game Steam says is running.
const steamReg = (key, name) => (process.platform !== 'win32' ? Promise.resolve(0) : new Promise((res) => execFile('reg', ['query', 'HKCU\\Software\\Valve\\Steam' + key, '/v', name], { windowsHide: true, timeout: 5000 }, (err, out) => {
  const m = !err && String(out || '').match(/REG_DWORD\s+0x([0-9a-f]+)/i);
  res(m ? parseInt(m[1], 16) : 0);
})));
const steamRunningApp = async () => { const id = await steamReg('', 'RunningAppID'); return id > 0 ? String(id) : null; };
async function nowPlaying() {
  const L = lib(), tell = (e) => (e && !keptPrivate(e.appId) ? e : null);   // you marked it as private in Steam: your friends don't hear of it from Lodestar, either
  let best = null;
  for (const [root, at] of playing) if (!best || at > best.at) best = { at, key: 'local:' + root };
  if (best && L[best.key]) return tell(L[best.key]);
  const app = await steamRunningApp();
  if (app) return tell(L['steam:' + app] || Object.values(L).find((e) => e.source === 'local' && String(e.appId) === app));
  return null;
}
async function updatePresence() {
  if (!dcAppId() || settings.prefs.discordStatus === false) { if (dc.sock) { dcSend(null); dc.key = ''; } return; }
  const g = await nowPlaying().catch(() => null);
  const key = g ? `${g.key}|${g.earned}|${g.total}` : '';
  if (key === dc.key) return;
  if (!dc.sock) {
    if (!g || Date.now() - dc.tried < 60e3) return;   // only connect when there's something to show; retry at most once a minute
    dc.tried = Date.now();
    dc.sock = await dcConnect().catch(() => null);
    if (!dc.sock) return;
  }
  if (!g) { dcSend(null); dc.key = ''; dc.game = null; return; }
  if (dc.game !== g.key) { dc.game = g.key; dc.since = Date.now(); }
  const total = g.total || 0, earned = Math.min(g.earned || 0, total || Infinity), pct = total ? Math.round((earned / total) * 100) : 0;
  const site = commUrl();
  dcSend({
    details: String(g.name || 'A game').slice(0, 120),
    state: total ? (earned === total ? `100% complete, all ${total} achievements` : `${earned} of ${total} achievements, ${pct}%`) : 'Hunting achievements',
    timestamps: { start: dc.since },
    assets: { large_image: 'lodestar', large_text: 'Lodestar: every achievement in one place' },
    buttons: /^https:\/\//.test(site) ? [{ label: 'Get Lodestar', url: site }] : undefined,
    instance: false,
  });
  dc.key = key;
}

/* ---------- Community (optional). Talks to a Lodestar community server; see server/SETUP.md ---------- */
// Server owner: paste your server address here before building, e.g. 'https://lodestar-community.yourname.workers.dev'.
const COMMUNITY_URL = '';
const commUrl = () => String(settings.prefs.communityUrl || process.env.LODESTAR_COMMUNITY || process.env.LAUREL_COMMUNITY || COMMUNITY_URL || '').trim().replace(/\/+$/, '');
const commTok = () => (loadConn('community') || {}).token || null;
const commForget = () => { try { fs.unlinkSync(connFile('community')); } catch {} };
async function commApi(method, p, body) {
  const base = commUrl();
  if (!base) throw new Error('Community features are not set up in this copy of Lodestar.');
  const tok = commTok();
  let r;
  try {
    r = await fetch(base + p, { method, headers: { ...(tok ? { authorization: 'Bearer ' + tok } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25000) });
  } catch { throw new Error('Could not reach the community server. Check your internet connection.'); }
  let j = null;
  try { j = await r.json(); } catch {}
  if (r.status === 401 && tok) { commForget(); tellWindow('community', { signedOut: true }); }
  if (!r.ok) { const e = new Error((j && j.error) || 'Community server error (' + r.status + ').'); e.code = j && j.code; throw e; }
  return j;
}
// Sign in with Steam in your normal web browser. Steam sends you back to the community server, which hands a
// sign-in token to this app through a one-time address on this PC (127.0.0.1). Lodestar never sees your password.
let commLogin = null;
function commSignIn() {
  const base = commUrl();
  if (!base) throw new Error('Community features are not set up in this copy of Lodestar.');
  if (commLogin) commLogin.cancel('Started a new sign-in.');
  const http = require('http'), state = crypto.randomBytes(24).toString('base64url');
  return new Promise((resolve, reject) => {
    let timer = null;
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/done') { res.writeHead(404); res.end(); return; }
      const token = u.searchParams.get('token') || '';
      const good = u.searchParams.get('state') === state && /^[A-Za-z0-9_-]{20,100}$/.test(token);
      res.writeHead(good ? 200 : 400, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><meta charset="utf-8"><title>Lodestar</title><body style="margin:0;display:grid;place-items:center;height:100vh;background:radial-gradient(120% 90% at 30% 20%,#14205a,#060a1f 70%);color:#eef1ff;font:16px 'Segoe UI Variable Text','Segoe UI',system-ui,sans-serif;text-align:center"><div><svg width="56" height="56" viewBox="0 0 32 32" aria-hidden="true"><path fill="#f2b45a" d="M16 1c.6 6.6 2.1 10.1 3.5 11.5S24.4 15.4 31 16c-6.6.6-10.1 2.1-11.5 3.5S16.6 24.4 16 31c-.6-6.6-2.1-10.1-3.5-11.5S7.6 16.6 1 16c6.6-.6 10.1-2.1 11.5-3.5S15.4 7.6 16 1z"/></svg><h2 style="font-family:Bahnschrift,'Segoe UI',sans-serif;font-weight:600;margin:14px 0 6px">${good ? 'You’re signed in to Lodestar' : 'Sign-in failed'}</h2><p style="color:#a9b2d6;margin:0">${good ? 'You can close this tab and go back to the app.' : 'Go back to Lodestar and try again.'}</p></div>`);
      if (good) { saveConn('community', { token }); done(); resolve(true); setTimeout(() => commSync(true).catch(() => {}), 500); }
    });
    const done = () => { clearTimeout(timer); commLogin = null; setTimeout(() => { try { srv.close(); } catch {} }, 1000); };
    commLogin = { cancel: (why) => { done(); reject(new Error(why || 'Sign-in cancelled.')); } };
    timer = setTimeout(() => commLogin && commLogin.cancel('Sign-in timed out. Press "Sign in with Steam" to try again.'), 5 * 60e3);
    srv.on('error', () => commLogin && commLogin.cancel('Could not start sign-in on this PC.'));
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      shell.openExternal(`${base}/auth/steam?port=${port}&state=${state}`);
    });
  });
}
let commBusy = null;
function commSync(force) {
  if (!commTok() || !commUrl()) return Promise.resolve(null);
  if (commBusy) return commBusy;
  commBusy = (async () => {
    let r, n = 0;
    try {
      do {
        r = await commApi('POST', '/api/sync', { force: !!force && n === 0 });
        n++;
        if (!r.done) { tellWindow('community', { syncing: true, remaining: r.remaining }); await sleep(Number(process.env.AM_COMM_GAP) || 400); }
      } while (!r.done && n < 500);
      return r;
    } finally { commBusy = null; tellWindow('community', { syncing: false }); }
  })();
  return commBusy;
}
const commQs = (o) => '?' + new URLSearchParams(Object.entries(o || {}).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)])).toString();
handle('comm-status', async () => {
  const url = commUrl(), signedIn = !!commTok();
  if (!url || !signedIn) return { configured: !!url, url, signedIn: false, syncing: !!commBusy };
  const j = await commApi('GET', '/api/me').catch((e) => ({ error: e.message }));
  return { configured: true, url, signedIn: !!commTok(), syncing: !!commBusy, ...j };
});
handle('comm-signin', () => commSignIn());
handle('comm-signin-cancel', () => { if (commLogin) commLogin.cancel(); return true; });
handle('comm-sync', (force) => commSync(force));
handle('comm-board', (q) => commApi('GET', '/api/leaderboard' + commQs({ board: q && q.board, scope: q && q.scope, offset: q && q.offset })));
handle('comm-game', (source, gid, scope) => {
  if (!/^(steam|ra)$/.test(source) || !/^\d{1,12}$/.test(String(gid))) throw new Error('Only Steam and RetroAchievements games have community boards.');
  return commApi('GET', `/api/game/${source}/${gid}` + commQs({ scope }));
});
handle('comm-feed', (scope) => commApi('GET', '/api/feed' + commQs({ scope })));
handle('comm-following', () => commApi('GET', '/api/following'));
handle('comm-follow', (code) => commApi('POST', '/api/follow', { code: String(code || '') }));
handle('comm-unfollow', (code) => { if (!/^[a-z0-9]{4,16}$/.test(String(code))) throw new Error('Bad code.'); return commApi('DELETE', '/api/follow/' + code); });
handle('comm-steam-friends', () => commApi('POST', '/api/follow/steam'));
handle('comm-set', (patch) => commApi('PATCH', '/api/me', { public: !!(patch && patch.public) }));
handle('comm-ra-link', (username) => commApi('POST', '/api/ra/link', { username: String(username || '') }));
handle('comm-ra-verify', async () => { const r = await commApi('POST', '/api/ra/verify'); setTimeout(() => commSync(true).catch(() => {}), 300); return r; });
handle('comm-ra-unlink', () => commApi('DELETE', '/api/ra'));
handle('comm-signout', async () => { await commApi('POST', '/api/logout').catch(() => {}); commForget(); return true; });
handle('comm-delete', async () => { await commApi('DELETE', '/api/me'); commForget(); return true; });
handle('comm-open', (code) => {
  const base = commUrl();
  if (base && /^[a-z0-9]{4,16}$/.test(String(code || ''))) shell.openExternal(`${base}/u/${code}`);
  else if (base && code === 'privacy') shell.openExternal(`${base}/privacy`);
  return true;
});
handle('comm-set-url', (u) => {
  u = String(u || '').trim().replace(/\/+$/, '');
  if (u && !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(u) && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/i.test(u)) throw new Error('Enter the server address, like https://lodestar-community.yourname.workers.dev');
  if (u !== commUrl()) commForget();
  settings.prefs.communityUrl = u; saveSettings();
  return true;
});

/* ---------- Preferences, test popup, custom sound ---------- */
const PREF_KEYS = ['tip', 'plan', 'gameNotes', 'achReveal', 'sndWin', 'sndBig', 'sndVid', 'hours', 'badges', 'wishSale', 'connectSeen', 'connectHush', 'party', 'oneEach', 'splitGames', 'wishes', 'esde', 'switchGames', 'collections', 'libSkip', 'epicPc', 'foundGames', 'localShow', 'startIn', 'discordStatus', 'theme', 'themeAccents', 'homeSort', 'homePlat', 'homeStatus', 'accent', 'compact', 'motion', 'notifyStyle', 'sound', 'volume', 'overlayPos', 'favs', 'hiddenGames', 'sidebarSort', 'showHidden', 'chase', 'mergeSteam', 'libPage'];
handle('prefs-get', () => ({ ...settings.prefs, firstConnect: !settings.prefs.connectSeen && !Object.keys(providers).some((id) => loadConn(id)), lookups: lookups(), notify: settings.notify, closeToTray: settings.closeToTray, startup: settings.startup }));
/* ---------- your wishlist: what Steam has on it, and a word when something on it is on sale ---------- */
handle('steam-wishes', async () => {
  const c = loadConn('steam');
  if (!c) throw new Error('Connect Steam first, so that Lodestar knows whose wishlist to ask for.');
  const r = await fetch(`https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=${c.steamId}`, { headers: { 'User-Agent': 'Lodestar/' + app.getVersion() }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error("Steam didn't answer. Try again in a while.");
  const l = ((parse(await r.text()) || {}).response || {}).items || [];
  if (!l.length) throw new Error('Steam shows nothing on your wishlist. It is empty, or your Steam profile is private (Steam: Edit Profile, Privacy Settings, Game details).');
  const ids = l.sort((a, b) => (a.priority || 1e9) - (b.priority || 1e9) || b.date_added - a.date_added).map((x) => String(x.appid)).slice(0, 300), by = new Map((await shops.prices(ids)).map((x) => [x.app, x]));
  return ids.map((id) => by.get(id)).filter(Boolean);
});
/** Only while you aren't playing. A sale is news once: until it's over, or gets better. */
async function wishWatch() {
  const l = (settings.prefs.wishes || []).filter((w) => w.app), told = settings.wishTold = settings.wishTold || {};
  if (!l.length || settings.prefs.wishSale === false || !lookups() || playing.size || (await steamRunningApp())) return;
  const now = await shops.prices(l.map((w) => w.app).slice(0, 300)), news = [], on = new Set(l.map((w) => w.id)), was = JSON.stringify(told);
  for (const id of Object.keys(told)) if (!on.has(id)) delete told[id];
  for (const x of now) {
    const off = (x.price && x.price.off) || 0, w = l.find((y) => y.id === x.id), before = told[x.id] ?? ((w && w.price && w.price.off) || 0);
    if (off > before) news.push(x);
    told[x.id] = off;
  }
  if (JSON.stringify(told) !== was) saveSettings();
  if (!news.length) return;
  const see = () => openView('wishes');
  if (news.length === 1) toast(`${news[0].name} is ${news[0].price.off}% off`, `${news[0].price.now} on Steam. It's on your wishlist.`, see);
  else toast(`${news.length} games on your wishlist are on sale`, news.slice(0, 4).map((x) => `${x.name} -${x.price.off}%`).join(', '), see);
}
/* ---------- the Store page: see disk/shops.js. Asked only while the page is open. ---------- */
const shops = shopList({
  file: () => path.join(app.getPath('userData'), 'store.json'), may: () => lookups(), country: () => (app.getLocaleCountryCode ? app.getLocaleCountryCode() : 'US'),
  get: async (url, kind) => {
    const base = process.env.LODESTAR_SHOPS; if (base) url = base + '/' + url.replace(/^https:\/\//, '');   // the tests have their own shops
    const r = await fetch(url, { headers: { 'User-Agent': 'Lodestar/' + app.getVersion() }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('answered ' + r.status); return kind === 'text' ? r.text() : r.json();
  },
});
handle('shop-front', (taste) => shops.front(Array.isArray(taste) ? taste : []));
handle('shop-list', (kind, tag, page) => shops.list(String(kind), String(tag || ''), page));
handle('shop-find', (q) => shops.search(String(q || '')));
handle('shop-game', (id, known) => shops.game(String(id || ''), known && typeof known === 'object' ? known : null));
/** Where to get Lodestar, for the pictures people share: its own page on GitHub. */
const homePage = () => { const [who, what] = String(UPD.repo || '').split('/'); return who && what ? `https://${who.toLowerCase()}.github.io/${what}` : ''; };
handle('app-info', () => ({ site: commUrl() || homePage(), discord: !!dcAppId(), version: app.getVersion ? app.getVersion() : '', updates: !!UPD.repo }));

/* ---------- new versions: ask the GitHub project for its newest release now and then ---------- */
// One public request with nothing about you in it, and none by itself while lookups are off. Lodestar only says so; the download is yours to start, on GitHub's own page.
const UPD = { repo: process.env.LODESTAR_UPDATES ?? (require('./package.json').lodestarUpdates || ''), state: { current: '', latest: null, url: '', notes: '', checked: 0, error: '' }, timer: null };
const verParts = (v) => (/^v?\d+(\.\d+)*$/i.test(String(v || '').trim()) ? String(v).trim().replace(/^v/i, '').split('.').map(Number) : null);
function newer(a, b) {   // is version a newer than b?
  const x = verParts(a), y = verParts(b);
  if (!x || !y) return false;
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
  return false;
}
async function checkUpdate() {
  const st = UPD.state, page = `https://github.com/${UPD.repo}/releases`;
  st.current = app.getVersion ? app.getVersion() : '';
  if (!UPD.repo) return st;
  let r;
  try { r = await fetch(`https://api.github.com/repos/${UPD.repo}/releases/latest`, { headers: { 'User-Agent': 'Lodestar/' + st.current, Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) }); }
  catch { st.error = 'Could not reach GitHub. Check your internet connection.'; st.latest = null; st.checked = Date.now(); tellWindow('update', st); return st; }
  st.checked = Date.now(); st.error = ''; st.latest = null;
  if (r.status === 404) { tellWindow('update', st); return st; }   // no releases yet
  const j = r.ok ? parse(await r.text()) : null;
  if (!j) { st.error = `GitHub did not answer (${r.status}). Try again later.`; tellWindow('update', st); return st; }
  const tag = String(j.tag_name || '');
  if (!j.draft && !j.prerelease && newer(tag, st.current)) {
    st.latest = tag.replace(/^v/i, '');
    st.url = typeof j.html_url === 'string' && j.html_url.startsWith(`https://github.com/${UPD.repo}/`) ? j.html_url : page + '/latest';
    st.notes = String(j.body || '').replace(/\r\n/g, '\n').trim().slice(0, 1500);
  }
  tellWindow('update', st);
  return st;
}
function startUpdateChecks() {
  if (!UPD.repo || UPD.timer) return;
  UPD.timer = setTimeout(function again() { if (lookups()) checkUpdate().catch(() => {}); UPD.timer = setTimeout(again, 12 * 3600e3); UPD.timer.unref && UPD.timer.unref(); }, Number(process.env.LODESTAR_UPDATE_DELAY) || 20000);
  UPD.timer.unref && UPD.timer.unref();
}
handle('update-state', () => ({ ...UPD.state, current: app.getVersion ? app.getVersion() : '' }));
handle('update-check', () => checkUpdate());
handle('update-open', () => {
  const u = UPD.state.latest ? UPD.state.url : `https://github.com/${UPD.repo}/releases/latest`;
  if (UPD.repo && u.startsWith('https://github.com/')) shell.openExternal(u);
  return true;
});
// The logo as a data URL, so drawing it on the share image never blocks saving the picture.
handle('icon-data', () => { try { return 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'icon.png')).toString('base64'); } catch { return null; } });
handle('prefs-set', (patch) => {
  patch = patch && typeof patch === 'object' ? patch : {};
  for (const [k, v] of Object.entries(patch)) {
    if (['notify', 'closeToTray', 'startup'].includes(k)) settings[k] = !!v;
    else if (PREF_KEYS.includes(k)) settings.prefs[k] = v;
  }
  if ('startup' in patch) applyStartup();
  if ('lookups' in patch) lookupSwitch(!!patch.lookups);
  if ('epicPc' in patch) epicPc();
  if ('foundGames' in patch) foundSwitch();
  if ('esde' in patch || 'switchGames' in patch) roms.look().then(() => tellWindow('roms'));
  if ('discordStatus' in patch) { dc.key = '#'; updatePresence().catch(() => {}); }
  saveSettings();
  if (tray) refreshMenu();
  return true;
});
handle('pick-sound', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose an unlock sound', properties: ['openFile'], filters: [{ name: 'Sounds', extensions: ['wav', 'mp3', 'ogg', 'm4a', 'flac'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  settings.prefs.soundFile = r.filePaths[0]; settings.prefs.sound = 'custom'; saveSettings();
  return r.filePaths[0];
});
// The page tells the window which colors its theme uses (window buttons and the background behind the page).
let chromeSave = null, bigWanted = false;
// Windows leaves its three window buttons on top in full screen, too. There they get no color and next to no height.
const titleButtons = () => tryOn(win, 'setTitleBarOverlay', { color: '#00000000', symbolColor: bigWanted ? '#00000000' : chrome().symbol, height: bigWanted ? 1 : CHROME_H });
// Big picture mode fills the screen. A window that waits in the tray does so once it's shown: going full screen would show it.
handle('win-big', (on) => {
  bigWanted = !!on;
  if (!win || win.isDestroyed()) return false;
  const now = () => { if (!win || win.isDestroyed()) return; titleButtons(); if (tryOn(win, 'isFullScreen') !== bigWanted) tryOn(win, 'setFullScreen', bigWanted); };
  if (win.isVisible() || !bigWanted) now(); else win.once('show', now);
  return true;
});
handle('win-chrome', (c) => {
  const symbol = c && HEX.test(c.symbol) ? c.symbol.toLowerCase() : null, bg = c && HEX.test(c.bg) ? c.bg.toLowerCase() : null;
  if (!symbol || !bg || !win || win.isDestroyed()) return false;
  const was = settings.chrome || {};
  if (was.symbol !== symbol || was.bg !== bg) {
    settings.chrome = { symbol, bg };
    clearTimeout(chromeSave); chromeSave = setTimeout(saveSettings, 800);
  }
  titleButtons();
  tryOn(win, 'setBackgroundColor', bg);
  return true;
});
handle('test-overlay', () => { showOverlay('Lodestar', [{ name: 'Popup test', desc: 'This is how unlocks will show up over your game.', rarity: 3.4 }]); return true; });

/* ---------- Share image + export ---------- */
const IMG_OK = /^https:\/\/([a-z0-9-]+\.)*(steamgriddb\.com|steamstatic\.com|steampowered\.com|akamaihd\.net|retroachievements\.org|gog\.com|gog-statics\.com|xboxlive\.com|s-microsoft\.com|playstation\.net|playstation\.com|epicgames\.com|unrealengine\.com)\//i;
handle('image-data', async (url) => {
  url = String(url || '');
  if (url.startsWith('file:')) {
    let p;
    try { p = fileURLToPath(url); } catch { return null; }   // not a usable path on this PC
    const okEmu = emuRoots().some((r) => isInside(path.resolve(r), p)) || isInside(emuIconDir(), p) || isInside(thumbDir(), p) || originals.has(p);
    if (!(await drives.ok(p))) return null;
    if ((!inDirs(p) && !okEmu && !foundPicture(p)) || !isFile(p) || fs.statSync(p).size > 8e6) return null;
    const ext = path.extname(p).slice(1).toLowerCase().replace('jpg', 'jpeg');
    return `data:image/${ext || 'png'};base64,` + fs.readFileSync(p).toString('base64');
  }
  if (!IMG_OK.test(url) || !pictureOk(url)) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 8e6) return null;
    return `data:${(r.headers.get('content-type') || 'image/png').split(';')[0]};base64,${buf.toString('base64')}`;
  } catch { return null; }
});
/** One of a found game's own pictures: what Steam shows for it, or an icon of its emulator. */
function foundPicture(p) {
  const k = low(p), is = (x) => !!x && low(x) === k;
  return [...foundGames().values()].some((f) => is(f.art.cover) || is(f.art.hero) || is(f.art.logo) || ((f.emu && f.emu.defs) || []).some((d) => is(d.icon) || is(d.icongray)));
}
const saveIn = async (kind, file) => { const dir = app.getPath(kind); return (await drives.ok(dir)) ? path.join(dir, file) : file; };
const safeName = (s) => String(s || 'achievements').replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').trim().slice(0, 80) || 'achievements';
handle('save-png', async (dataUrl, name) => {
  const img = nativeImage.createFromDataURL(String(dataUrl));
  if (img.isEmpty()) throw new Error('Could not make the image.');
  clipboard.writeImage(img);
  const r = await dialog.showSaveDialog(win, { title: 'Save image', defaultPath: await saveIn('pictures', safeName(name) + '.png'), filters: [{ name: 'PNG image', extensions: ['png'] }] });
  if (r.canceled || !r.filePath) return { copied: true, path: null };
  fs.writeFileSync(r.filePath, img.toPNG());
  return { copied: true, path: r.filePath };
});
const SRC = { local: 'Local', emu: 'Emulator', steam: 'Steam', ra: 'RetroAchievements', gog: 'GOG', xbox: 'Xbox', psn: 'PlayStation', epic: 'Epic Games' };
function exportText(format) {
  const games = Object.values(lib()).sort((a, b) => a.source.localeCompare(b.source) || a.name.localeCompare(b.name));
  if (format === 'json') return JSON.stringify({ exported: new Date().toISOString(), games }, null, 2);
  const q = (v) => { const s = v == null ? '' : String(v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const out = [['Source', 'Game', 'App ID', 'Achievement ID', 'Achievement', 'Description', 'Unlocked', 'Unlocked at', 'Players with it %'].join(',')];
  for (const g of games) {
    if (!g.achievements || !g.achievements.length) { out.push([SRC[g.source] || g.source, g.name, g.appId, '', g.achievements ? '(no achievements)' : g.total ? `(${g.earned} of ${g.total} unlocked, details not loaded)` : g.found ? '(installed)' : g.played === false ? '(not played)' : '(details not loaded)', '', '', '', ''].map(q).join(',')); continue; }
    for (const a of g.achievements) out.push([SRC[g.source] || g.source, g.name, g.appId, a.id, a.name, a.desc, a.earned ? 'yes' : 'no', a.earned && a.time ? new Date(a.time * 1000).toISOString() : '', a.rarity ?? ''].map(q).join(','));
  }
  return '﻿' + out.join('\r\n');
}
handle('export', async (format) => {
  format = format === 'json' ? 'json' : 'csv';
  const r = await dialog.showSaveDialog(win, { title: 'Export achievements', defaultPath: await saveIn('documents', 'achievements.' + format), filters: [{ name: format.toUpperCase(), extensions: [format] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, exportText(format));
  return r.filePath;
});

/* ---------- SteamGridDB: optional cover art, banner, release date and official titles ---------- */
const SGDB = 'https://www.steamgriddb.com/api/v2/';
const cacheFile = () => path.join(app.getPath('userData'), 'sgdb-cache.json');
let metaCache = null, cacheTimer = null, lastTell = 0, metaBusy = false;
const metaQ = [], queued = new Set();
const mc = () => { if (!metaCache) { try { metaCache = JSON.parse(fs.readFileSync(cacheFile(), 'utf8')); } catch { metaCache = {}; } } return metaCache; };
const flushCache = () => { clearTimeout(cacheTimer); cacheTimer = setTimeout(() => { try { fs.writeFileSync(cacheFile(), JSON.stringify(mc())); } catch {} }, 1500); };
// Every game, from every source, gets art through one cache. Key = your manual pick, else the Steam App ID
// (exact), else the name (best guess, fixable in the Art manager).
const cleanTerm = (t) => String(t || '').replace(/[™®©]/g, '').replace(/\s*[([](?:PS ?[0-9]|PS ?Vita|PSVITA|PS4|PS5|Xbox[^)\]]*|Windows|PC|Trophies)[)\]]\s*/gi, ' ').replace(/\s+/g, ' ').trim();
function artKeyOf(gk, appId, term) {
  const o = settings.artOverride && settings.artOverride[gk];
  if (o) return 'sgdb:' + o;
  if (appId) return 'steam:' + appId;
  return 'name:' + norm(cleanTerm(term));
}
const artAppId = (source, gid, appId) => (source === 'steam' ? String(gid) : source === 'local' ? appId || null : null);
function artFor(gk, appId, term) {
  const m = mc()[artKeyOf(gk, appId, term)], web = m && !m.miss ? m : null, s = (settings.artOverride || {})[gk] ? {} : originals.of(appId);
  return s.thumb || s.hero ? { ...web, ...(s.thumb ? { cover: s.cover, thumb: s.thumb } : {}), ...(s.hero ? { hero: s.hero } : {}) } : web;
}
/* Steam's own pictures (see disk/steamart.js). They are what a Steam game has everywhere, unless you picked others. */
let steamAt = null;
const steamFolder = async () => { steamAt = steamAt || await findSteam(); return steamAt && await drives.ok(steamAt) ? steamAt : null; };
const originals = steamArtwork({
  file: () => path.join(app.getPath('userData'), 'steam-art.json'), folder: steamFolder, gap: Number(process.env.AM_STEAMART_MS) || 1500,
  may: () => lookups() || !!loadConn('steam'),
  ask: async (ids) => ((await steamGet('IStoreBrowseService/GetItems/v1', { input_json: JSON.stringify({ ids: ids.map((id) => ({ appid: Number(id) })), context: { language: 'english', country_code: 'US' }, data_request: { include_assets: true } }) })).response || {}).store_items || [],
  changed: () => { tellWindow('library'); tellWindow('meta'); },
});
const facts = storeFacts({
  file: () => path.join(app.getPath('userData'), 'steam-facts.json'), gap: Number(process.env.AM_STEAMART_MS) || 1500,
  may: () => lookups() || !!loadConn('steam'), ask: (endpoint, params) => steamGet(endpoint, params), changed: () => tellWindow('library'),
});
// How long games take (see disk/lengths.js)
const lengths = require('./disk/lengths')({
  file: () => path.join(app.getPath('userData'), 'game-lengths.json'), may: () => lookups(),
  get: async (url) => { const { status, text } = await http(url, 'the list of game lengths'); return status === 200 ? parse(text) : null; }, changed: () => tellWindow('library'),
});
handle('game-facts', (key) => { const e = lib()[key]; return e ? facts.more(pictureId(e)) || msStore.more(familyFor(key)) : null; });
// The same for apps from Microsoft's store, which Steam often doesn't have (see disk/msstore.js)
const msStore = require('./disk/msstore')({
  file: () => path.join(app.getPath('userData'), 'ms-store.json'), gap: Number(process.env.AM_MSSTORE_MS) || 700, may: () => lookups(),
  get: async (url) => { const { status, text } = await http(url, "Microsoft's store"); return status === 200 ? parse(text) : null; }, changed: () => { tellWindow('library'); tellWindow('meta'); },
});
const familyFor = (gk) => { const f = String(gk).startsWith('local:') && foundFor(String(gk).slice(6)); return f && f.store ? f.store.split('!')[0] : ''; };
/** The App ID whose pictures a game gets. One from another store has the pictures of the Steam game with exactly its name. */
const NAMED = new Set(['epic', 'gog', 'xbox', 'psn']);
function pictureId(e) {
  const id = artAppId(e.source, e.gid, e.appId);
  if (id || !NAMED.has(e.source)) return id;
  const hit = appIdByName(cleanTerm(e.name).replace(/ Trophies$/i, ''), true);
  return (hit && hit.id) || null;
}
/** What the window gets of a game: the entry, with the cover it should have now, and `pic`: the rest of its pictures. */
function shown(e) {
  const pick = !!(settings.artOverride || {})[e.key], own = steamArt(e.key) || {}, id = pictureId(e), s = pick ? {} : originals.of(id), family = familyFor(e.key), about = facts.of(id) || msStore.of(family), long = lengths.of(id);
  const m = mc()[artKeyOf(e.key, artAppId(e.source, e.gid, e.appId), e.name)], found = m && !m.miss ? m : {};
  const web = pick || m && m.official || !NAMED.has(e.source) || normName(found.name) === normName(cleanTerm(e.name)) ? !pick && msStore.art(family) || found : {};   // the first result of a search can be another game
  const thumb = own.thumb || s.thumb || (/^(epic|gog)$/.test(e.source) && !pick && e.thumb) || web.thumb || e.thumb || null;
  const pic = { cover: own.cover || s.cover || (thumb === web.thumb ? web.cover : null), hero: own.hero || s.hero || web.hero, logo: own.logo || s.logo, icon: own.icon || s.icon, wide: s.wide, release: web.official && web.release };
  for (const k of Object.keys(pic)) if (!pic[k]) delete pic[k];
  return { ...e, thumb, ...(Object.keys(pic).length ? { pic } : {}), ...(about ? { about } : {}), ...(long ? { long } : {}) };
}
// Which Steam games are installed on this PC, and for how long you played each (in minutes). Read again when the window asks, at most once a minute.
let steamHere = { here: [], time: {} }, hereAt = 0;
/* When you last played each Steam game, as this PC knows it: from Steam's own file, and from watching which game runs (see trackSteam). Steam's
   website is only asked twice a day. Whichever is newer counts. */
let steamLast = { who: '', at: new Map() };
const lastHere = (id, last = 0) => Math.max(last || 0, (steamLast.who === (loadConn('steam') || {}).steamId && steamLast.at.get(String(id))) || 0);
function playedHere(who, times) {
  if (!who || who !== (loadConn('steam') || {}).steamId) return;   // you switched accounts in the meantime
  if (steamLast.who !== who) steamLast = { who, at: new Map() };
  let news = false;
  for (const [id, last] of times) {
    if (last > (steamLast.at.get(id) || 0)) steamLast.at.set(id, last);
    const e = lib()['steam:' + id];
    if (e && last > (e.last || 0) && !keptPrivate(id)) news = record('steam', id, {}, { last, played: true }) || news;
  }
  if (news) tellWindow('library');
}
// The hours you played by year (see disk/years.js)
const yearNotes = yearList({ file: () => path.join(app.getPath('userData'), 'years.json'), now: () => Date.now(), totals: () => ({
  steam: steamHere.read ? Object.fromEntries(Object.entries(steamHere.time).map(([id, m]) => [id, m * 60])) : null,
  local: Object.fromEntries(Object.entries(settings.playtime).map(([root, p]) => [root, p.secs])), rom: Object.fromEntries(Object.entries(romNotes().play).map(([id, p]) => [id, p.secs])) }) });
handle('year-hours', (y) => yearNotes.hours(y));
async function lookHere() {
  if (Date.now() - hereAt < (Number(process.env.AM_HERE_MS) || 6e4)) return;
  hereAt = Date.now();
  try {
    const steam = await steamFolder(), c = loadConn('steam');
    if (!steam) return;
    const acc = c && await accountGames(steam, c.steamId), here = [...(acc ? acc.installed : await installedApps(steam))].sort(), time = Object.fromEntries([...(acc ? acc.played : [])].map(([id, p]) => [id, p.mins]));
    if (JSON.stringify(steamHere) !== JSON.stringify({ here, time })) { steamHere = { here, time }; tellWindow('library'); }
    if (acc) playedHere(c.steamId, [...acc.played].map(([id, p]) => [id, p.last]));
    steamHere.read = !!acc; yearNotes.note();
  } catch { /* Steam is writing it: next time */ }
}
const artOut = (m) => (m ? { cover: m.cover, thumb: m.thumb, hero: m.hero, release: m.release, sgdbId: m.id, sgdbName: m.name } : null);
let artProg = null;
// The pictures of a game you added to Steam are there already, made or picked for it. Only your pick in the Art manager counts more, once it's there.
const fileHref = (p) => pathToFileURL(p).href.replace(/'/g, '%27');   // it ends up inside url('…')
/* The lists show covers as wide as a thumb, and a full-size one takes 2 MB of memory once it's drawn. So they get small copies, made
   by Windows and kept in `thumbs`. A copy's name starts with where the cover is and ends with what it looked like. */
const thumbDir = () => path.join(app.getPath('userData'), 'thumbs');
const sha = (s, n) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, n);
let thumbsHere = null, thumbsBusy = false;
const thumbs = new Map(), thumbQ = [];   // cover -> its small copy, or '' without one
function smallOf(file) {
  if (!thumbs.has(file)) {
    if (!thumbsHere) { thumbsHere = new Map(); try { for (const n of fs.readdirSync(thumbDir())) thumbsHere.set(n.slice(0, 16), n); } catch { /* none yet */ } }
    const n = thumbsHere.get(sha(low(file), 16));
    thumbs.set(file, n ? path.join(thumbDir(), n) : ''); thumbQ.push(file); pumpThumbs();
  }
  return thumbs.get(file) || file;
}
async function pumpThumbs() {
  if (thumbsBusy) return;
  thumbsBusy = true;
  let news = false;
  await sleep(0);
  while (thumbQ.length) {
    const file = thumbQ.shift(), had = thumbs.get(file);
    try {
      if (!(await drives.ok(file))) continue;
      const s = await fs.promises.stat(file), to = path.join(thumbDir(), sha(low(file), 16) + sha(`${s.size} ${s.mtimeMs}`, 8) + '.jpg');
      if (had === to) continue;
      const img = await nativeImage.createThumbnailFromPath(file, { width: 400, height: 600 });
      if (img.isEmpty()) continue;
      await fs.promises.mkdir(thumbDir(), { recursive: true });
      await fs.promises.writeFile(to, img.toJPEG(88));
      thumbs.set(file, to); news = true;
      if (had) await fs.promises.unlink(had).catch(() => {});
    } catch { /* then the list shows the big one */ }
    await tick();
  }
  thumbsBusy = false;
  if (news) trackLocal();
}
function steamArt(gk) {
  const pick = mc()['sgdb:' + (settings.artOverride || {})[gk]], f = gk.startsWith('local:') && !(pick && !pick.miss) && foundFor(gk.slice(6)), { cover, hero, logo, icon } = (f && f.art) || {};
  return cover || hero || logo || icon ? { ...(logo ? { logo: fileHref(logo) } : {}), ...(icon ? { icon: fileHref(icon) } : {}), ...(cover ? { cover: fileHref(cover), thumb: fileHref(smallOf(cover)) } : {}), ...(hero ? { hero: fileHref(hero) } : {}) } : null;
}
function queueArt(gk, appId, term, force) {
  const key = artKeyOf(gk, appId, term), hit = mc()[key], own = steamArt(gk);
  if ((own && own.cover && own.hero || msStore.art(familyFor(gk))) && !(settings.artOverride || {})[gk]) return false;
  if (!force && hit && Date.now() - hit.at < (hit.miss ? 7 : 30) * 864e5) return false;
  if (queued.has(key) || !loadConn('sgdb') || key === 'name:') return false;
  queued.add(key);
  metaQ.push({ key, appId, term: cleanTerm(term), sgdbId: key.startsWith('sgdb:') ? key.slice(5) : null });
  if (artProg) artProg.total++;
  pumpMeta();
  return true;
}
// Add cached art to a list of platform games (and ask for the rest in the background).
function withArt(source, list) {
  for (const x of list || []) {
    const gk = source + ':' + x.id, appId = artAppId(source, x.id, null), m = artFor(gk, appId, x.name);
    if (m) x.art = artOut(m); else queueArt(gk, appId, x.name);
  }
  return list;
}
// When art arrives, show it on Home too.
function artToLibrary(key) {
  const m = mc()[key];
  if (!m || m.miss || !m.thumb) return;
  let n = 0;
  for (const e of Object.values(lib())) if (artKeyOf(e.key, artAppId(e.source, e.gid, e.appId), e.name) === key && e.thumb !== m.thumb && !(steamArt(e.key) || {}).thumb) { e.thumb = m.thumb; n++; }
  if (n) flushLib();
}
const metaKey = (g) => artKeyOf('local:' + g.root, g.appId, g.renamed ? g.name : g.folderName);

async function sgdbGet(key, p) {
  const { status, text } = await http(SGDB + p, 'SteamGridDB', { Authorization: 'Bearer ' + key, Accept: 'application/json' });
  if (status === 401 || status === 403) { const e = new Error('SteamGridDB rejected the API key.'); e.auth = true; throw e; }
  if (status === 429) throw new Error('SteamGridDB is rate limiting us, try again later.');
  const j = parse(text);
  return j && j.success !== false ? j : null;
}
// Steam App ID match = exact (we trust its title). Otherwise a name search, used for artwork only.
async function fetchMeta(key, job) {
  let sg = null, official = false;
  if (job.sgdbId) { const r = await sgdbGet(key, 'games/id/' + job.sgdbId); if (r && r.data && r.data.id) { sg = r.data; official = true; } }
  if (!sg && job.appId) { const r = await sgdbGet(key, 'games/steam/' + job.appId); if (r && r.data && r.data.id) { sg = r.data; official = true; } }
  if (!sg && job.term) { const r = await sgdbGet(key, 'search/autocomplete/' + encodeURIComponent(job.term)); sg = r && Array.isArray(r.data) ? r.data[0] : null; }
  if (!sg) return { miss: true, at: Date.now() };
  const [grids, heroes] = await Promise.all([
    sgdbGet(key, `grids/game/${sg.id}?dimensions=600x900&types=static&nsfw=false`),
    sgdbGet(key, `heroes/game/${sg.id}?types=static&nsfw=false`),
  ]);
  const gr = grids && grids.data && grids.data[0], he = heroes && heroes.data && heroes.data[0];
  return { id: sg.id, name: sg.name, official, release: sg.release_date || null, cover: gr ? gr.url : null, thumb: gr ? gr.thumb || gr.url : null, hero: he ? he.url : null, at: Date.now() };
}
function applyMeta(g) {
  const gk = 'local:' + g.root, m = mc()[metaKey(g)], own = steamArt(gk), ms = (settings.artOverride || {})[gk] ? null : msStore.art(familyFor(gk));
  if (m && !m.miss) {
    g.art = { cover: m.cover, thumb: m.thumb, hero: m.hero, release: m.release };
    if (m.official && !g.renamed && !g.named) g.name = m.name;   // `named`: by you in Steam, or by its launcher
  }
  if (ms) g.art = { cover: ms.cover || null, thumb: ms.thumb || null, hero: ms.hero || null, release: ms.release || null };
  const s = (settings.artOverride || {})['local:' + g.root] ? {} : originals.of(g.appId);
  if (s.thumb || s.hero) g.art = { cover: null, thumb: null, hero: null, release: null, ...g.art, ...(s.thumb ? { cover: s.cover, thumb: s.thumb } : {}), ...(s.hero ? { hero: s.hero } : {}) };
  if (own) g.art = { cover: null, thumb: null, hero: null, release: null, ...g.art, ...own };
  return g;
}
function queueMeta(g) { queueArt('local:' + g.root, g.appId, g.renamed ? g.name : g.folderName); }
async function pumpMeta() {
  if (metaBusy) return;
  metaBusy = true;
  let got = false;
  try {
    while (metaQ.length) {
      const job = metaQ.shift(), c = loadConn('sgdb');
      if (!c) break;
      try { mc()[job.key] = await fetchMeta(c.key, job); got = true; artToLibrary(job.key); }
      catch (e) {
        if (e.auth) { try { fs.unlinkSync(connFile('sgdb')); } catch {} metaQ.length = 0; got = true; adder.keyChanged(); tellWindow('sgdb'); break; }
        mc()[job.key] = { miss: true, at: Date.now() - 6 * 864e5 };   // network hiccup: retry in about a day
      }
      flushCache();
      if (artProg) artProg.done++;
      if (Date.now() - lastTell > 2000) { lastTell = Date.now(); tellWindow('meta'); }
      await new Promise((r) => setTimeout(r, Number(process.env.AM_SGDB_GAP) || 400));
    }
  } finally { metaBusy = false; queued.clear(); metaQ.length = 0; artProg = null; tellWindow('meta'); if (got) tellWindow('library'); }
}
handle('sgdb-status', () => ({ connected: !!loadConn('sgdb'), progress: artProg }));
// Everything the Art manager shows: one row per game in your library.
handle('art-list', () => Object.values(lib()).map((e) => {
  const appId = artAppId(e.source, e.gid, e.appId), key = artKeyOf(e.key, appId, e.name), m = mc()[key], own = steamArt(e.key), a = artFor(e.key, appId, e.name), web = artOut(a);
  const override = (settings.artOverride || {})[e.key] || null, done = !override && own && own.cover;
  return { gk: e.key, source: e.source, gid: e.gid, name: e.name, appId, override,
    status: done || a ? 'ok' : m ? 'none' : queued.has(key) ? 'queued' : 'missing', art: own ? { ...web, ...own } : web, exact: !!appId, ...(done || !override && a && !(m && a.thumb === m.thumb) ? { from: 'steam' } : {}) };
}));
handle('art-fetch', ({ gks, force } = {}) => {
  if (!loadConn('sgdb')) throw new Error('Connect SteamGridDB first.');
  const want = gks && gks.length ? new Set(gks) : null;
  if (!artProg) artProg = { done: 0, total: 0 };
  let n = 0;
  for (const e of Object.values(lib())) if (!want || want.has(e.key)) if (queueArt(e.key, artAppId(e.source, e.gid, e.appId), e.name, !!force)) n++;
  if (!n && !metaBusy) artProg = null;
  return { queued: n };
});
handle('art-search', async (term) => {
  const c = loadConn('sgdb');
  if (!c) throw new Error('Connect SteamGridDB first.');
  const r = await sgdbGet(c.key, 'search/autocomplete/' + encodeURIComponent(cleanTerm(term)));
  const hits = (r && Array.isArray(r.data) ? r.data : []).slice(0, 8);
  return Promise.all(hits.map(async (h) => {
    const g = await sgdbGet(c.key, `grids/game/${h.id}?dimensions=600x900&types=static&nsfw=false`).catch(() => null);
    const gr = g && g.data && g.data[0];
    return { id: h.id, name: h.name, year: h.release_date ? new Date(h.release_date * 1000).getFullYear() : null, thumb: gr ? gr.thumb || gr.url : null };
  }));
});
handle('art-set', async (gk, sgdbId) => {
  settings.artOverride = settings.artOverride || {};
  if (sgdbId) settings.artOverride[gk] = String(sgdbId); else delete settings.artOverride[gk];
  saveSettings();
  const e = lib()[gk];
  if (e) queueArt(gk, artAppId(e.source, e.gid, e.appId), e.name, true);
  if (e && e.found) { libSig.delete(gk); trackLocal(); }   // without your pick it has its pictures from Steam again
  return true;
});
// Art for games the window already has (no network): used to refresh covers in place.
handle('art-map', (items) => {
  const out = {};
  for (const it of items || []) {
    const m = artFor(it.gk, it.appId || artAppId(it.gk.split(':')[0], it.gk.split(':').slice(1).join(':'), null), it.name), own = steamArt(it.gk);
    if (m || own) out[it.gk] = { ...artOut(m), ...own };
  }
  return out;
});
handle('sgdb-connect', async (key) => {
  key = String(key || '').trim();
  if (!key) throw new Error('Paste your API key.');
  if (!(await sgdbGet(key, 'search/autocomplete/celeste'))) throw new Error('SteamGridDB did not accept that key.');
  saveConn('sgdb', { key });
  adder.keyChanged();
  return true;
});
handle('sgdb-disconnect', () => {
  try { fs.unlinkSync(connFile('sgdb')); } catch {}
  try { fs.unlinkSync(cacheFile()); } catch {}
  metaCache = {}; metaQ.length = 0;
  adder.keyChanged();
  return true;
});

/* ---------- Steam games adder (adds folders of games to Steam as shortcuts, see adder/) ---------- */
// It shares the SteamGridDB key above: one key, stored encrypted, used by both halves of Lodestar.
const sgdbKey = () => { const c = loadConn('sgdb'); return c && c.key ? String(c.key) : ''; };
// The Series tab (The Vault, vault/).
// It asks for covers Steam and the Library don't have: the game on SteamGridDB with exactly that name, and of that year if there are several.
let seriesLine = Promise.resolve();
async function seriesCover(g) {
  const found = await gridCover(g); if (found || !g.app) return found;
  const m = await msStore.artLater(g.app); return m && { cover: m.cover, thumb: m.thumb, hero: m.hero };
}
function gridCover(g) {
  const k = 'series:' + g.key, word = (s) => low(s).replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, ''), give = () => { const m = mc()[k]; return m && Date.now() - m.at < (m.miss ? 14 : 60) * 864e5 ? (m.miss ? null : { cover: m.cover, thumb: m.thumb, hero: m.hero }) : undefined; };
  const job = async () => {
    const had = give(), c = loadConn('sgdb'); if (had !== undefined) return had; if (!c) return null;
    let id = null;
    try {
      if (g.steam) { const r = await sgdbGet(c.key, 'games/steam/' + g.steam); id = r && r.data && r.data.id; }
      if (!id) {
        const r = await sgdbGet(c.key, 'search/autocomplete/' + encodeURIComponent(g.name)), off = (x) => (x.release_date ? Math.abs(new Date(x.release_date * 1000).getUTCFullYear() - g.year) : 4);
        const best = (r && Array.isArray(r.data) ? r.data : []).filter((x) => word(x.name) === word(g.name)).sort((a, b) => off(a) - off(b))[0]; id = best && !(g.twin && off(best) > 3) && best.id;
      }
      mc()[k] = id ? { ...(await fetchMeta(c.key, { sgdbId: String(id) })), at: Date.now() } : { miss: true, at: Date.now() };
    } catch { return null; }
    flushCache(); await new Promise((r) => setTimeout(r, Number(process.env.AM_SGDB_GAP) || 300));
    return give() || null;
  };
  const now = give(); if (now !== undefined) return now;
  return (seriesLine = seriesLine.then(job, job));
}
const series = require('./vault/host.js')({ app, ipcMain, dialog, shell, getWin: () => win, steamDir: () => require('./adder/steam').findSteam(), start: (p) => { if (!p) throw new Error("Lodestar doesn't know this game any more."); return p.type === 'rom' ? roms.play(p.id) : playGame(p); }, cover: seriesCover, program: programOf });
handle('series-have', (list) => series.take(list));
const adder = registerAdder({
  ipcMain, app, dialog, shell, getWin: () => win, getKey: sgdbKey, isWatched, listing: async (family) => { const e = await msStore.find(family); return e && { name: e.name, ...(await msStore.artLater(family)) }; },
  saveKey: (key) => {
    if (key) saveConn('sgdb', { key }); else { try { fs.unlinkSync(connFile('sgdb')); } catch {} }
    tellWindow('sgdb');
  },
  // An add or undo finished while Lodestar wasn't in front: a Windows notice says how it went.
  onJobDone: (job) => {
    if (foundOn()) onPc.look().catch(() => {});   // Steam has other games now
    if (!win || win.isDestroyed() || isWatched()) return;
    const r = job.result || {}, games = (n) => `${n} game${n === 1 ? '' : 's'}`;
    let title, body;
    if (job.phase !== 'done') {
      title = job.kind === 'undo' ? 'Undo stopped' : 'Adding games stopped';
      body = job.error || 'Open Lodestar to see what happened.';
    } else if (job.kind === 'undo') {
      title = 'Undo finished';
      body = `Removed ${games(r.removed || 0)} from Steam.`;
    } else {
      title = 'Done adding games';
      body = r.added && r.updated ? `Added ${games(r.added)} and updated ${r.updated} in Steam.`
        : r.updated ? `Updated ${games(r.updated)} in Steam.` : `Added ${games(r.added || 0)} to Steam.`;
      const needArt = new Set((r.problems || []).map((p) => p.game)).size;
      if (needArt) body += ` ${needArt === 1 ? '1 is' : needArt + ' are'} missing some artwork.`;
    }
    toast(title, body, () => openView('adder'));
    if (win.isVisible()) tryOn(win, 'flashFrame', true);
  },
});

/** The folder of a game the window asks about, when it's one of yours: found, or in a folder you added. */
const gameRoot = (root) => { const p = path.resolve(String(root || '')), f = foundGames().get(low(p)); return f ? f.root : inDirs(p) ? p : null; };
handle('rename', (root, name) => {
  root = gameRoot(root);
  if (!root) throw new Error('That game is not in one of your added folders.');
  name = String(name || '').trim().slice(0, 100);
  if (name) settings.names[root] = name; else delete settings.names[root];   // empty = back to the automatic name
  saveSettings();
  if (foundGames().has(low(root))) trackLocal();
  return true;
});

/* ---------- play button ---------- */
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const NOISE = /(unins|setup|redist|dxsetup|dotnet|crash|helper|handler|report|updater|oalinst|physx|eac|battleye)/i;
const inDirs = (p) => settings.dirs.some((d) => { const rel = path.relative(path.resolve(d), p); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); });
function exesIn(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && /\.exe$/i.test(e.name) && !NOISE.test(e.name)).map((e) => path.join(dir, e.name)); }
  catch { return []; }
}
function bestExe(root) {
  let d = root, xs = [];
  for (let i = 0; i < 5 && inDirs(d); i++) { xs = exesIn(d); if (xs.length) break; const up = path.dirname(d); if (up === d) break; d = up; }
  if (!xs.length) return null;
  const nm = norm(niceName(root, baseFor(root)));
  const hit = xs.find((x) => { const b = norm(path.basename(x, '.exe')); return b && nm && (b.includes(nm) || nm.includes(b)); });
  return hit || xs.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
}
/** Starts a program. Options are passed on exactly as Steam or a launcher has written them down. */
async function run(exe, args = '', cwd = '') {
  const at = cwd || path.dirname(exe);
  let child = null;
  try {
    child = spawn(exe, args ? [args] : [], { cwd: at, detached: true, stdio: 'ignore', ...(args ? { argv0: `"${exe}"`, windowsVerbatimArguments: true } : {}) });
    await new Promise((res, rej) => { child.once('error', rej); child.once('spawn', res); });
    child.unref(); return child;
  } catch {   // e.g. the game asks for admin rights: let Windows handle that prompt. It takes options and a folder only from a shortcut
    let what = exe;
    if (args || at !== path.dirname(exe)) { what = path.join(app.getPath('userData'), 'play.lnk'); if (!shell.writeShortcutLink(what, 'create', { target: exe, args, cwd: at })) what = exe; }
    const err = await shell.openPath(what);
    if (err) throw new Error(err);
  }
}
// DOS games run inside of DOSBox, so its window says how long you play: folder -> DOSBox
const dos = require('./disk/dos'), inBox = new Map();
async function begin(root, exe, args = '', cwd = '') {
  if (!(await dos.isDos(exe))) return run(exe, args, cwd);
  const box = dos.dosbox([series.emulator('dosbox')]);
  if (!box) throw new Error("This is a DOS game, and Windows can't start those by itself. Install DOSBox Staging (it's free, from dosbox-staging.org), then press Play again.");
  const child = await run(box, `"${exe}" -fullscreen -exit`, path.dirname(exe));
  if (child) { inBox.set(root, child); child.once('exit', () => { if (inBox.get(root) === child) inBox.delete(root); }); }
  return child;
}
const reach = async (p) => { const why = p && await drives.why(p); if (why) throw new Error(`${drives.says(p, why)}. ${drives.advice(p, why)}, then try again.`); };
async function playGame(spec, repick) {
  if (spec && spec.type === 'steam') {
    if (!/^\d+$/.test(String(spec.id))) throw new Error('Bad game id.');
    await shell.openExternal('steam://rungameid/' + spec.id);
    return true;
  }
  if (!spec || spec.type !== 'local') throw new Error('This game cannot be launched from here.');
  const root = gameRoot(spec.root);
  if (!root) throw new Error('That folder is not one of your added folders.');
  let exe = repick ? null : settings.exes[root];
  await reach(root); await reach(exe);
  if (exe && !isFile(exe)) exe = null;
  // A found game starts the way Steam or its launcher starts it. Only a program you picked yourself counts more.
  const f = !exe && !repick && foundFor(root);
  if (f && f.store) {
    if (f.loose && !(await appFolder(f.store))) throw new Error(`${f.name} ${appx.NOT_IN_WINDOWS}`);   // Windows would only open a folder
    const by = appx.starter(f.store); await run(by.exe, by.args); return true;
  }
  // Epic's games don't start by themselves when an update is due. Through its launcher they get that first.
  if (f && f.run) { try { await shell.openExternal(`com.epicgames.launcher://apps/${f.run.split(':').map(encodeURIComponent).join('%3A')}?action=launch&silent=true`); return 'epic'; } catch { /* there's no launcher: maybe it starts all the same */ } }
  if (f && f.exe) { await reach(f.exe); if (isFile(f.exe)) { await begin(root, f.exe, f.args || (isAzimuth(f.exe) ? await argsFor(f.exe, f.name) : ''), f.cwd && await drives.ok(f.cwd) && dirOk(f.cwd) ? f.cwd : ''); return true; } }
  if (!exe && !repick) exe = bestExe(root);
  if (!exe) {
    const r = await dialog.showOpenDialog(win, { title: 'Choose the file that starts the game', defaultPath: root, properties: ['openFile'], filters: [{ name: 'Programs', extensions: ['exe', 'bat', 'cmd', 'com'] }] });
    if (r.canceled || !r.filePaths[0]) throw new Error('No game file chosen.');
    exe = r.filePaths[0];
  }
  settings.exes[root] = exe; saveSettings();
  await begin(root, exe);
  return true;
}
handle('play', playGame);
/** The program that starts a game from a folder by itself, or null when it needs a launcher or something else */
async function programOf(root) {
  const at = gameRoot(root); if (!at) return null; await reach(at);
  const good = (e) => (e && /\.exe$/i.test(e) && !isAzimuth(e) && isFile(e) ? e : null), own = settings.exes[at]; if (own) { await reach(own); if (isFile(own)) return good(own); }
  const f = foundFor(at); if (f && (f.store || f.run || f.args)) return null;
  if (f && f.exe) { await reach(f.exe); if (isFile(f.exe)) return good(f.exe); }
  return good(bestExe(at));
}
// Emulated games, from ES-DE's folder (see disk/roms.js). What you play there and in which emulator is kept in Lodestar's settings.
const romNotes = Object.assign(() => { const s = settings.roms = settings.roms || {}; s.play = s.play || {}; s.emu = s.emu || {}; return s; }, { save: () => saveSettings() });
const roms = romList({ file: () => path.join(app.getPath('userData'), 'esde-games.json'), home: process.env.USERPROFILE || os.homedir(), picked: () => romNotes().dir || '', es: () => settings.prefs.esde !== false, sw: () => settings.prefs.switchGames !== false,
  art: (id, name) => { const gk = 'rom:' + id, a = artOut(artFor(gk, null, name)); if (!a) queueArt(gk, null, name); return a && (a.cover || a.thumb || a.hero) ? { cover: a.cover, thumb: a.thumb, hero: a.hero } : null; },
  reach: (p) => drives.ok(p), shell, changed: () => tellWindow('roms'), notes: romNotes, ended: (exe) => { const id = keeper.emuOf(exe); if (id) keeper.played('emu:' + id); } });
// "Jump back in", the pop-up with your recent games (see disk/jump.js)
const jump = jumpBack({
  file: () => path.join(app.getPath('userData'), 'jump.json'), BrowserWindow, screen, prefs: () => settings.prefs,
  globalShortcut: DATA_OVERRIDE && !process.env.LODESTAR_KEYS ? null : globalShortcut,   // a test run takes no keys from the rest of the PC
  save: (k) => { settings.prefs.jumpKey = k; saveSettings(); if (tray) refreshMenu(); },
  lastOf: (key) => { if (key.startsWith('rom:')) { const t = romNotes().play[key.slice(4)]; return t ? t.last || 0 : null; } const e = lib()[key]; return e ? shown(e).last || 0 : null; },
  playing: (g) => (g.keys || []).some((k) => (k.startsWith('local:') ? playing.has(k.slice(6)) : k.startsWith('rom:') && roms.playing().includes(k.slice(4)))),
  start: (p) => (p.type === 'rom' ? roms.play(p.id) : playGame(p)), show: (key) => openView(key ? { game: key } : 'lib'), ask: () => tellWindow('jump'), failed: (name, why) => toast(`${name} didn't start`, why),
});
handle('jump-list', (d) => jump.take(d)); handle('jump-play', (key) => jump.play(String(key))); handle('jump-see', (key) => jump.see(key)); handle('jump-hide', () => jump.hide()); handle('jump-open', () => jump.open());
handle('jump-key', (k) => jump.setKey(k));
handle('roms', (since) => roms.list(since));
// "Add ROMs" (see disk/addroms.js)
const adding = require('./disk/addroms')({ consoles: () => roms.consoles(), reach: (p) => drives.ok(p), look: () => roms.look(), changed: () => tellWindow('addroms') });
const romPaths = (l) => (Array.isArray(l) ? l : []).filter((p) => typeof p === 'string' && path.isAbsolute(p)).slice(0, 5000);
handle('addroms', async () => ({ consoles: await adding.consoles(), state: adding.state() })); handle('addroms-state', () => adding.state());
handle('addroms-pick', async (folder) => { const r = await dialog.showOpenDialog(win, { title: folder ? 'Choose a folder with games' : 'Choose games', properties: folder ? ['openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'] }); return r.canceled ? [] : r.filePaths; });
handle('addroms-peek', (l) => adding.peek(romPaths(l))); handle('addroms-look', (l, id) => adding.look(romPaths(l), String(id)));
handle('addroms-go', (o) => adding.go({ nr: o.nr, picks: (o.picks || []).map(Number), move: o.move === true })); handle('addroms-stop', () => { adding.stop(); return true; }); handle('addroms-undo', (nr) => adding.undo(nr));
handle('roms-look', async () => { await roms.look(); return true; });
handle('rom-more', (id) => roms.more(id));
handle('rom-play', (id, how) => roms.play(id, how));
handle('rom-open', (id, what) => roms.open(id, what));
handle('switch-pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose Citron', properties: ['openFile'], filters: [{ name: 'Programs', extensions: ['exe'] }] }), f = !r.canceled && r.filePaths[0];
  if (!f) return false;
  if (!roms.isSwitch(f)) throw new Error("That isn't Citron. It's the file called \"citron.exe\" (Eden, yuzu, Suyu and Sudachi work, too).");
  romNotes().sw = f; settings.prefs.switchGames = true; saveSettings();
  await roms.look();
  return true;
});
handle('roms-pick', async () => {
  const r = await dialog.showOpenDialog(win, { title: "Choose ES-DE's folder", properties: ['openDirectory'] }), d = !r.canceled && r.filePaths[0];
  if (!d) return false;
  if (!(await Promise.all([d, path.join(d, 'ES-DE'), path.join(d, '.emulationstation')].map((x) => roms.isEs(x)))).some(Boolean)) throw new Error("That isn't ES-DE's folder. It's the one with \"gamelists\" and \"settings\" in it.");
  romNotes().dir = d; settings.prefs.esde = true; saveSettings();
  await roms.look();
  return true;
});
/* ---------- save backups (see disk/keeper.js) ---------- */
const keeper = saveKeeper({
  drives, settings: () => settings, save: () => saveSettings(), changed: () => tellWindow('saves'), lookups: () => lookups(), version: app.getVersion ? app.getVersion() : '', data: () => app.getPath('userData'),
  home: process.env.USERPROFILE || os.homedir(), documents: () => (process.env.LODESTAR_DATA_DIR ? path.join(process.env.USERPROFILE || os.homedir(), 'Documents') : app.getPath('documents')),
  lib, roms, steamFolder, nameOf: (root) => settings.names[root] || '',
  local: (root) => {
    const f = foundGames().get(low(root)), e = lib()['local:' + root] || {}, dir = e.gone ? '' : f ? foundInfo(f).where : root, own = f ? (f.emu && f.emu.saves) || [] : drives.safe(root) ? saveFolders(root) : [];
    return { dir, found: !!f, own, bases: saveBases(root, true, own) };
  },
  /** The name of what's running, when these saves are in use. */
  isOpen: async (key, exe) => {
    if (key.startsWith('steam:')) return (await steamRunningApp()) === key.slice(6) ? 'This game' : '';
    if (key.startsWith('local:')) { await trackPlaying(); return playing.has(key.slice(6)) ? 'This game' : ''; }
    const n = exe && low(path.basename(exe)), procs = n && await runningProcs([n]); return procs && procs.has(n) ? path.basename(exe, '.exe') : '';
  },
});
handle('saves', (key) => (key ? keeper.info(key) : keeper.status()));
handle('saves-now', (key) => keeper.now(key));
handle('saves-all', async () => { await keeper.all(); return true; });
handle('saves-back', (key, file) => keeper.back(key, String(file)));
handle('saves-keep', (key, file, on) => keeper.keep(key, String(file), on));
handle('saves-on', (on) => keeper.turn(on));
handle('saves-dir', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose where to keep your save backups', properties: ['openDirectory', 'createDirectory'] }), d = !r.canceled && r.filePaths[0];
  if (!d) return null;
  return keeper.settle(/lodestar backups$/i.test(d) ? d : path.join(d, 'Lodestar Backups'));
});
handle('saves-open', async (key) => { const d = await keeper.folder(key || ''); fs.mkdirSync(d, { recursive: true }); const err = await shell.openPath(d); if (err) throw new Error(err); return true; });
// Steam says itself which of its games is running. When one starts or closes, you played it just now, and its saves can be backed up.
/** The account you connected is the one that's signed in to Steam: what runs is yours. */
const steamIsYou = async (who) => { const id = await steamReg('\\ActiveProcess', 'ActiveUser'); return id > 0 && steamId64(String(id)) === who; };
let steamWas = null;
async function trackSteam() {
  const who = (loadConn('steam') || {}).steamId;
  if (!who && !keeper.on()) { steamWas = null; return; }
  const is = await steamRunningApp(), was = steamWas;
  steamWas = is;
  if (was === is) return;
  if (was && keeper.on() && lib()['steam:' + was]) keeper.played('steam:' + was);
  if (who && await steamIsYou(who)) playedHere(who, [was, is].filter(Boolean).map((id) => [id, Math.floor(Date.now() / 1000)]));
}
/* You know better where a game is: you moved it, or Lodestar lost it. Everything it knows about the game moves along. */
handle('game-place', async (gid) => {
  gid = String(gid || '');
  const e = lib()['local:' + gid], f = foundGames().get(low(gid));
  if (!f && !e) throw new Error('That is not one of your games.');
  if (!foundOn()) throw new Error('Turn on "Find installed games" in Settings first.');
  const name = settings.names[gid] || (f && f.name) || e.name, r = await dialog.showOpenDialog(win, { title: `Where is ${name} now?`, buttonLabel: "It's in here", properties: ['openDirectory'] });
  let dir = !r.canceled && r.filePaths[0] && path.resolve(r.filePaths[0]);
  if (!dir) return null;
  // You were just looking at that drive, so it's there. One that was asleep gets some time to wake up.
  for (const till = Date.now() + 12000; Date.now() < till && await drives.why(dir) === 'silent';) await new Promise((r) => setTimeout(r, 300));
  await reach(dir);
  const old = path.basename(gid), look = async (d) => (await drives.outside('inspect', [d, [{ dir: d, exe: '', like: path.basename((f && f.exe) || settings.exes[gid] || ''), skip: [] }]]))[0];
  // The folder around the game will do, too.
  const sub = path.join(dir, old), inSub = low(path.basename(dir)) !== low(old) && (await drives.outside('check', [dir, [], [sub]])).dirs[0];
  if (inSub) dir = sub;
  if (low(dir) === low(gid)) throw new Error(`Lodestar has ${name} in that folder already.`);
  const there = foundGames().get(low(dir));
  if (there && !oneGame(there, { name: (f && f.name) || e.name, appId: (e && e.appId) || null })) throw new Error(`${settings.names[there.root] || there.name} is in that folder.`);
  if (isShelfName(dir) || placeTest([path.parse(dir).root])(dir)) throw new Error('All kinds of things are in that folder. Choose the one that belongs to the game.');
  const got = await look(dir);
  if (!got || got.gone || !got.exe) throw new Error("There's no program in that folder that could start the game. Choose the folder the game itself is in.");
  const had = (settings.placed || []).find((p) => low(p.root) === low(gid)), from = [...new Set([gid, ...((had && had.from) || [])])].filter((x) => low(x) !== low(dir));
  settings.placed = [...(settings.placed || []).filter((p) => p !== had && low(p.root) !== low(dir)), { root: dir, exe: got.exe, name: (f && f.name) || e.name, from, ...(f && f.id && f.on !== 'store' ? { on: f.on, id: f.id } : {}) }];
  if ((settings.foundOff || {})[low(dir)]) { settings.foundOff = { ...settings.foundOff }; delete settings.foundOff[low(dir)]; }
  if (settings.exes[gid]) delete settings.exes[gid];   // it was in the old folder
  saveSettings();
  onPc.look().catch(() => {});
  for (let i = 0; i < 200 && !foundGames().has(low(dir)); i++) await new Promise((done) => setTimeout(done, 50));
  inherit((foundGames().get(low(dir)) || { root: dir }).root, [gid]);
  await trackLocal(); tellWindow('library');
  return { root: (foundGames().get(low(dir)) || { root: dir }).root, exe: got.exe };
});
handle('open-folder', async (root) => {
  root = gameRoot(root);
  if (!root) throw new Error('That folder is not one of your added folders.');
  const f = foundGames().get(low(root)), dir = f ? foundInfo(f).where : root;
  await reach(dir);
  if (/\\windowsapps\\/i.test(dir)) throw new Error("Windows doesn't let anyone look into the folders of its store games.");
  if (!(await drives.outside('check', [dir, [], [dir]])).dirs[0]) throw new Error("That folder isn't there any more. If you moved the game, choose Change location.");
  const err = await shell.openPath(dir);
  if (err) throw new Error(err);
  return true;
});

/* ---------- drives that don't answer ---------- */
const allDirs = () => [...settings.dirs, ...(settings.emuDirs || [])];
// Achievement icons can come straight from a game's folder. The page must not load them from a drive that isn't
// answering: that would hold up this program too, and then it couldn't be closed.
// Pictures from the internet that nobody connected anything for are asked about here, too (see lookups).
const WEB_PICTURES = ['https://*.steamstatic.com/*', 'https://*.akamaihd.net/*', 'https://raw.githubusercontent.com/*'];
let guarded = '';
function guardFiles() {
  const urls = [...drives.filePatterns(), ...WEB_PICTURES], web = session && session.defaultSession && session.defaultSession.webRequest;
  if (urls.join() === guarded) return;
  guarded = urls.join();
  tryOn(web, 'onBeforeRequest', { urls }, (req, answer) => {
    if (/^https:/i.test(req.url)) return answer({ cancel: !pictureOk(req.url) });
    let file = '';
    try { file = fileURLToPath(req.url); } catch {}
    drives.ok(file).then((yes) => answer({ cancel: !yes }), () => answer({}));
  });
}
drives.onChange(async (drive) => {
  const dirs = allDirs().filter((d) => drives.driveOf(d) === drive);
  await checkAway(dirs);
  if (!dirs.length) tellWindow('local');   // a game can have its saves there. Found games on it are seen to by the finder (see tellFound)
  trackLocal(); trackEmu();
});

/* ---------- app lifecycle ---------- */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
  app.on('window-all-closed', () => { if (!settings.closeToTray || quitting) app.quit(); });
  let quitAfterAdder = false;
  app.on('before-quit', (e) => {
    quitting = true;   // from here on a closing window closes, instead of hiding in the tray
    roms.flush(); jump.drop();
    if (!adder.busy() && !keeper.busy()) return;
    e.preventDefault();
    if (quitAfterAdder) return;
    quitAfterAdder = true;
    toast('Finishing up', keeper.busy() ? 'Lodestar closes as soon as your saves are back in place.' : 'Lodestar closes as soon as your Steam library is saved.');
    Promise.all([adder.whenIdle(), keeper.busy() ? keeper.idle() : null]).then(() => app.quit());
  });
  app.whenReady().then(() => {
    app.setAppUserModelId(APP_ID);
    loadSettings();
    guardFiles();
    checkAway(allDirs()).catch(() => {});   // send the helpers ahead, the answers are needed in a moment
    createWindow();
    startUpdateChecks();
    jump.bind();
    createTray();
    ensureStartMenu();
    // Start with Windows points at this copy of Lodestar (settings brought over from the old app included).
    if (app.isPackaged && settings.startup) applyStartup();
    setInterval(() => trackLocal(null, true), Number(process.env.AM_LOCAL_MS) || 10000);
    if (foundOn()) onPc.start();
    setInterval(() => trackOnline(), Number(process.env.AM_ONLINE_MS) || 120000);
    setInterval(() => trackPlaying(), Number(process.env.AM_PLAY_MS) || 15000);
    setInterval(watchPlaying, Number(process.env.AM_WATCH_MS) || 2000);
    setInterval(() => trackEmu(), Number(process.env.AM_EMU_MS) || 15000);
    setInterval(() => { if (emuRunning) trackEmu(); }, Number(process.env.AM_EMU_FAST_MS) || 5000);   // an emulator is open: check often
    setInterval(() => { if (playing.size) trackLocal([...playing.keys()]); }, Number(process.env.AM_FAST_MS) || 3000);   // quick unlock popups mid-game
    setTimeout(() => { trackLocal(); trackOnline(); trackPlaying(); trackEmu(); }, 3000);
    setTimeout(() => steamSync(), Number(process.env.AM_SYNC_DELAY) || 20000);
    setInterval(() => steamSync(), Number(process.env.AM_SYNC_CHECK_MS) || 1800e3);   // it looks whether half a day is over
    setTimeout(() => listSync(), Number(process.env.AM_LIST_DELAY) || 45000);
    setTimeout(() => roms.look(), Number(process.env.AM_ROMS_DELAY) || 6000); setInterval(() => roms.look(), Number(process.env.AM_ROMS_MS) || 900000); setInterval(() => roms.flush(), 60000);
    setInterval(() => trackSteam(), Number(process.env.AM_STEAM_RUN_MS) || 20000);
    setTimeout(() => keeper.round(), Number(process.env.AM_SAVES_ROUND_MS) || 120000); setInterval(() => keeper.round(), Number(process.env.AM_SAVES_ROUND_MS) || 3600e3);
    setTimeout(() => lookHere(), 30000); setInterval(() => lookHere(), 6 * 3600e3);   // for the hours of the year, also when the window stays closed
    { const w = () => wishWatch().catch(() => {}); setTimeout(w, Number(process.env.AM_WISH_FIRST_MS) || 180000); setInterval(w, Number(process.env.AM_WISH_MS) || 6 * 3600e3); }
    setTimeout(() => epicPc(), 1500); setInterval(() => epicPc(), Number(process.env.AM_EPIC_MS) || 600000);
    const artAll = () => { if (loadConn('sgdb')) for (const e of Object.values(lib())) queueArt(e.key, artAppId(e.source, e.gid, e.appId), e.name); };
    setTimeout(artAll, 60000); setInterval(artAll, 24 * 3600e3);
    setInterval(() => listSync(), 6 * 3600e3);
    setTimeout(() => commSync().catch(() => {}), 90000); setInterval(() => commSync().catch(() => {}), 3 * 3600e3);   // community: keep your stats fresh
  });
}
