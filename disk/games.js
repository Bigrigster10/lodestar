'use strict';
/*
  What is in a game's folder. Lodestar runs these searches in the helper process (walk.js), because the games it finds by
  itself can be on a drive that hangs. They only read.
*/
const fsp = require('fs/promises');
const path = require('path');
const { isRoot, EMU_INIS, SKIP_DIRS, ROOT_DEPTH } = require('./roots');
const { readDir, rankExes, isGameExe, isStarter, initials, hidden, GENERIC_DIRS, SKIP_DIR, MARKER_FILES } = require('../adder/scan');
const { cleanName, norm } = require('../adder/names');
const { isShelfName } = require('./homes');
const appx = require('./appx');
const files = require('./gamefiles')();

const GONE = /^(ENOENT|ENOTDIR)$/;
const low = (p) => String(p).toLowerCase();
const below = (dir, p) => low(p).startsWith(low(dir) + path.sep);
/** Runs fn over a list, some at a time, and keeps the order of the answers. */
async function each(list, fn, onProgress, atOnce = 8) {
  const out = new Array(list.length);
  let i = 0, done = 0;
  await Promise.all(Array.from({ length: Math.min(atOnce, list.length) }, async () => {
    while (i < list.length) { const n = i++; out[n] = await fn(list[n]); if (onProgress) onProgress(++done, list.length); }
  }));
  return out;
}
/** The file's details, null when it isn't there, undefined when Windows won't say. */
const stat = (p) => fsp.stat(p).catch((e) => (GONE.test(e.code) ? null : undefined));

// ------------------------------------------------------------------ is it still there?

/**
 * Programs -> { size, at (when it changed), around (when something next to it changed), engine } each, or null when it's
 * gone. Folders -> when they changed, or false. What can't be told counts as there.
 */
async function check(programs, folders, onProgress) {
  const total = programs.length + folders.length;
  return {
    files: await each(programs, async (p) => {
      const s = await stat(p);
      if (s === undefined) return { size: 0, at: 0, around: 0 };
      if (!s || !s.isFile()) return null;
      const next = await stat(path.dirname(p)), out = { size: s.size, at: Math.floor(s.mtimeMs), around: next ? Math.floor(next.mtimeMs) : 0 };
      // "Game\Project\Binaries\Win64\x.exe" with "Game\Engine" next to it is how Unreal packs a game: the whole of it is "Game".
      const project = /^(.*)\\[^\\]+\\Binaries\\[^\\]+\\[^\\]+$/i.exec(p);
      if (project && await stat(path.join(project[1], 'Engine')).then((e) => !!e && e.isDirectory())) out.engine = true;
      return out;
    }, onProgress && ((n) => onProgress(n, total))),
    dirs: await each(folders, async (p) => { const s = await stat(p); return s === undefined ? 1 : s && s.isDirectory() ? Math.floor(s.mtimeMs) : false; }, onProgress && ((n) => onProgress(programs.length + n, total))),
  };
}

/** What a game looks like from outside: its program and the folder that's in, and its emulator's settings. Without a program, its folder. */
const looks = (file, dir) => (file ? [file.size, file.at, file.around, dir || 0] : [dir || 0]);

// ------------------------------------------------------------------ one game

// What a game's folder has and other programs' folders don't.
const MARK = /^(eossdk-win64-shipping\.dll|.*-win(64|32|gdk)-shipping\.exe|goggame-\d+\.info|fuel\.json|microsoftgame\.config|appxmanifest\.xml)$/;
const ALIEN_PAK = /^(resources|chrome_\d+_percent|[a-z]{2,3}(-[a-z0-9]{2,4})?)\.pak$/;   // every program with a web page in it has these
const isMark = (n) => MARKER_FILES.has(n) || /^(dos4gw|dos32a)\.exe$/.test(n) || MARK.test(n) || EMU_INIS.includes(n) || (n.endsWith('.pak') && !ALIEN_PAK.test(n));
const PLATFORM = /^(goggame-\d+\.info|fuel\.json|microsoftgame\.config|appxmanifest\.xml)$/;
const PROGRAM_DEPTH = 5, MOST = 60000;

/** Reads through a folder once: its programs, the folders with emulator or Steam files, and whose game it is. `skip`: not in there. */
async function walk(dir, skip = []) {
  const got = { programs: [], starters: [], emus: [], told: [], marks: false, top: null };
  let level = [[dir, 0, true]], budget = MOST;
  while (level.length) {
    const next = [];
    await each(level, async ([d, depth, programs]) => {
      let entries;
      if (budget < 0) return;
      try { entries = await readDir(d); } catch (e) { if (!depth) got.top = GONE.test(e.code) ? 'gone' : 'unread'; return; }
      budget -= entries.length;
      const names = new Set(entries.map((e) => low(e.name))), epic = names.has('.egstore');
      if (isRoot(names) && !got.told.some((t) => t.epic)) got.emus.push(d);
      if (epic && depth < 2) got.told.push({ d, epic: true });
      if (epic) got.marks = true;
      for (const e of entries) {
        const n = low(e.name);
        if (e.isFile) {
          if (isMark(n)) got.marks = true;
          if (PLATFORM.test(n) && depth < 2) got.told.push({ d, file: e.name });
          if (programs && depth < 2 && isStarter(e.name)) got.starters.push({ file: path.join(d, e.name), depth, unity: false });
          if (programs && isGameExe(e.name)) { const unity = names.has(n.slice(0, -4) + '_data'); if (unity) got.marks = true; got.programs.push({ file: path.join(d, e.name), depth, unity }); }
        } else if (e.isDir && !hidden(e.name) && !(skip.length && skip.includes(low(path.join(d, e.name))))) {
          const more = programs && depth < PROGRAM_DEPTH && !SKIP_DIR.test(e.name);
          // What Epic installed has no emulator in it, so only its programs are looked for.
          if (more || (depth < ROOT_DEPTH && !SKIP_DIRS.test(e.name) && !got.told.some((t) => t.epic))) next.push([path.join(d, e.name), depth + 1, more]);
        }
      }
    });
    level = next;
  }
  got.programs.sort((a, b) => a.depth - b.depth || (a.file < b.file ? -1 : 1));
  got.programs = (await each(got.programs.slice(0, 200), async (p) => ({ ...p, size: ((await stat(p.file)) || {}).size || 0 }))).filter((p) => p.size >= 4096);
  if (!got.programs.length) got.programs = got.starters.sort((a, b) => a.depth - b.depth || (a.file < b.file ? -1 : 1)).map((p) => ({ ...p, size: 1, bat: true }));
  return got;
}

const json = async (p) => { try { return JSON.parse((await fsp.readFile(p, 'utf8')).replace(/^\uFEFF/, '')); } catch { return null; } };
const unescaped = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** What a launcher left in the folder of a game: { on, id, name, exe, args, cwd, store ("family!app", when Windows only starts it as an app) } */
async function platform(dir, told) {
  const inDir = (d, p) => (typeof p === 'string' && p ? path.resolve(d, p) : ''), there = async (p) => (p && below(dir, p) && ((await stat(p)) || { isFile: () => false }).isFile() ? p : '');
  for (const { d } of told.filter((t) => t.epic)) {
    for (const n of (await fsp.readdir(path.join(d, '.egstore')).catch(() => [])).filter((x) => /\.mancpn$/i.test(x)).sort()) {
      const m = await json(path.join(d, '.egstore', n));
      if (m && typeof m.CatalogNamespace === 'string') return { on: 'epic', id: m.CatalogNamespace };
    }
    return { on: 'epic' };
  }
  const gog = [];
  for (const { d, file } of told.filter((t) => /^goggame-/i.test(t.file || ''))) { const j = await json(path.join(d, file)); if (j && j.gameId) gog.push([d, j]); }
  if (gog.length) {
    const [d, j] = gog.find(([, x]) => !x.rootGameId || x.rootGameId === x.gameId) || gog[0];   // its extras have files like this, too
    const task = (Array.isArray(j.playTasks) ? j.playTasks : []).find((t) => t && t.isPrimary && t.path) || {}, exe = await there(inDir(d, task.path));
    return { on: 'gog', id: String(j.rootGameId || j.gameId), name: typeof j.name === 'string' ? j.name : '', ...(exe ? { exe, args: task.arguments || '', cwd: inDir(d, task.workingDir) } : {}) };
  }
  for (const { d, file } of told) {
    if (/^fuel\.json$/i.test(file || '')) {
      const j = await json(path.join(d, file)), main = (j && j.Main) || {}, exe = await there(inDir(d, main.Command));
      if (j) return { on: 'amazon', ...(exe ? { exe, args: Array.isArray(main.Args) ? main.Args.join(' ') : '', cwd: inDir(d, main.WorkingSubdirOverride) } : {}) };
    }
    if (/^microsoftgame\.config$/i.test(file || '')) {
      const t = await fsp.readFile(path.join(d, file), 'utf8').catch(() => ''), title = /<TitleId>\s*([0-9a-f]{1,8})\s*</i.exec(t), name = /DefaultDisplayName="([^"]*)"/i.exec(t);
      if (t) return { on: 'xbox', id: title ? String(parseInt(title[1], 16)) : '', name: name && !/^ms-resource:/i.test(name[1]) ? unescaped(name[1]) : '' };
    }
  }
  for (const { d, file } of told.filter((t) => appx.FILE.test(t.file || ''))) { const a = await appx.read(d, file); if (a) return { on: 'store', name: a.name, exe: a.exe, store: a.store }; }
  return {};
}

/** Everything the emulator's folders in a game say, the one next to its program first. */
async function emulator(dir, folders, program) {
  const from = program ? path.dirname(program) : dir;
  const steps = (d) => path.relative(from, d).split(path.sep).filter(Boolean).length;
  const list = folders.map((d) => [steps(d), d]).sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1)).map((x) => x[1]);
  const real = list.filter((d) => files.dirOk(path.join(d, 'steam_settings')) || EMU_INIS.some((f) => files.isFile(path.join(d, f))));
  let id = null;
  for (const start of list) {   // it can be in a folder further up, because the emulator often sits in bin\x64
    for (let d = start, i = 0; !id && i < 4 && (d === dir || below(dir, d)); i++, d = path.dirname(d)) id = files.appIdIn(d);
    if (id) break;
  }
  const at = real.find((d) => files.definitions(d));
  let defs = at ? files.definitions(at) : null;
  if (defs) {   // only pictures that are there, looked up a whole folder at a time
    const home = path.join(at, 'steam_settings'), held = new Map();
    const picture = async (rel) => {
      if (!rel || /^https?:\/\//i.test(rel)) return rel;
      const p = path.resolve(home, rel), d = path.dirname(p);
      if (!held.has(d)) held.set(d, fsp.readdir(d).then((l) => new Set(l.map(low)), () => new Set()));
      return (await held.get(d)).has(low(path.basename(p))) ? p : null;
    };
    for (const x of defs) { x.icon = await picture(x.icon); x.icongray = await picture(x.icongray); }
  }
  if (!id && !real.length) return undefined;
  return { dir: at || real[0] || null, appId: id && id.appId, from: id && id.from, defs, saves: [...new Set(real.flatMap((d) => files.saveFolders(d)))] };
}

/**
 * [{ dir (its folder), exe (the program that's known, if any), only (don't look around, it has no folder of its own),
 *    like (what its program was called before), skip (folders in there that are games of their own) }] ->
 * [{ exe, exes (the names of its programs, the likeliest first), marks (it has what games have), found (the one it was
 *    called like before), emu, on, id, name, args, cwd, looks (see below) }]
 */
async function inspect(games, onProgress) {
  return each(games, async ({ dir, exe = '', only, like, skip }) => {
    if (only) return { exe, exes: [low(path.basename(exe))], marks: false };
    const got = await walk(dir, skip);
    if (got.top === 'gone') return { gone: true, exes: [], marks: false, looks: [0] };
    const told = await platform(dir, got.told), ranked = rankExes(dir, got.programs, 30), same = like ? ranked.find((p) => low(path.basename(p)) === low(like)) : '', main = exe || same || told.exe || ranked[0] || '';
    const start = exe ? {} : { args: told.args, cwd: told.cwd };
    const out = { exe: main, ...(same ? { found: true } : {}), exes: [...new Set([main, ...ranked].filter(Boolean).map((p) => low(path.basename(p))))], marks: got.marks, on: told.on, id: told.id, name: told.name, ...(told.store ? { store: told.store } : {}), ...start };
    if (told.on !== 'epic') out.emu = await emulator(dir, got.emus, main);
    const now = await check(main ? [main] : [], main ? (out.emu && out.emu.dir ? [path.join(out.emu.dir, 'steam_settings')] : []) : [dir]);
    out.looks = looks(now.files[0], now.dirs[0]);
    return out;
  }, onProgress, 2);
}

// ------------------------------------------------------------------ a folder full of games

// Folders with games in them, that launchers make in places where nobody would look for one.
const MADE_BY = ['Amazon Games\\Library', 'Program Files\\Epic Games', 'Program Files\\EA Games', 'Program Files (x86)\\Origin Games', 'Program Files (x86)\\GOG Galaxy\\Games', 'Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher\\games'];
/** The games in several such folders (`dirs`), and in those on whole drives (`roots`) whose name says what's in them. */
async function shelves({ roots = [], dirs = [] }, known, others, onProgress) {
  const all = new Map(dirs.map((d) => [low(d), d])), out = { games: [], others: {} };
  for (const r of roots) {
    const here = await fsp.readdir(r, { withFileTypes: true }).catch(() => []);   // links are left out: what they lead to has a place of its own
    const named = here.filter((e) => e.isDirectory() && isShelfName(path.join(r, e.name))).map((e) => path.join(r, e.name));
    for (const d of named) all.set(low(d), d);   // spelled like on the drive
    for (const d of MADE_BY.map((m) => path.join(r, m))) if (!all.has(low(d)) && ((await stat(d)) || { isDirectory: () => false }).isDirectory()) all.set(low(d), d);
  }
  for (const dir of all.values()) {
    const got = await shelf(dir, known, others, onProgress);
    out.games.push(...got.games.map((g) => ({ ...g, from: dir })));
    Object.assign(out.others, got.others);
  }
  return out;
}

const NOT_A_GAME = /^(UE_\d.*|unreal engine.*|directxredist|epic online services|launcher|riot client|battle\.net|galaxyclient|steamlibrary|steamapps|windowsapps|modifiablewindowsapps|windows kits|common files)$/i;
/**
 * The games in a folder that nobody told of. `known` are the folders of those that are known already, in lower case.
 * `others` are folders that turned out not to be games, with the time they last changed: they're left alone until something
 * changes in there, or for a day when they're fresh (a game may be on its way into them). Answers { games: [{ dir, name }], others }.
 */
async function shelf(dir, known = [], others = {}, onProgress) {
  let entries;
  try { entries = await readDir(dir); } catch (e) { return { games: [], others: {}, gone: GONE.test(e.code) }; }
  const games = [], not = {}, taken = (d) => known.some((k) => k === low(d) || below(d, k) || below(k, d));
  const todo = entries.filter((e) => e.isDir && !hidden(e.name) && !NOT_A_GAME.test(e.name) && !SKIP_DIR.test(e.name) && !GENERIC_DIRS.has(low(e.name))).map((e) => path.join(dir, e.name)).filter((d) => !taken(d)).sort();
  await each(todo, async (d) => {
    const s = await stat(d), at = s ? Math.floor(s.mtimeMs) : 0;
    if (s && others[low(d)] === at && Date.now() - at > 864e5) { not[low(d)] = at; return; }
    games.push(...await gamesIn(d));
    if (!games.some((g) => g.dir === d || below(d, g.dir))) not[low(d)] = at;
  }, onProgress, 2);
  return { games: games.sort((a, b) => (a.dir < b.dir ? -1 : 1)), others: not };
}

/** One folder: a game, several of them in folders of their own, or nothing of the kind. */
async function gamesIn(d) {
  const got = await walk(d);
  if (!got.programs.length) return [];
  const whole = { dir: d }, parts = new Map();
  for (const p of got.programs) { const [first, more] = path.relative(d, p.file).split(path.sep); const k = more === undefined ? '' : first; parts.set(k, [...(parts.get(k) || []), p]); }
  const own = [...parts.keys()].filter((k) => k && !GENERIC_DIRS.has(low(k)));
  if (!parts.has('') && own.length === parts.size && !got.told.some((t) => t.d === d)) {
    if (own.length === 1 && got.marks) return [{ ...whole, name: cleanName(own[0]) }];   // "Game-SomeSite.com\Game": it's called like the inner one
    if (own.length > 1) {   // a game each, when every one of them looks like one
      const each = await Promise.all(own.map((k) => walk(path.join(d, k))));
      if (each.every((x) => x.marks)) return own.map((k) => ({ dir: path.join(d, k) }));
    }
  }
  // Old games are often called by their initials (TNFS.EXE), and a .bat says what it's for ("Run Me!.bat")
  const name = norm(cleanName(path.basename(d))), first = initials(path.basename(d)), named = got.programs.some((p) => { const s = norm(path.basename(p.file, path.extname(p.file))); return s.length >= 3 && name.length >= 3 && (s === name || s === norm(path.basename(d)) || (first.length >= 3 && first === s)) || (p.bat && /^(run|start|play|launch)/i.test(path.basename(p.file))); });
  return got.marks || named ? [whole] : [];
}

module.exports = { check, inspect, shelf, shelves, looks };
