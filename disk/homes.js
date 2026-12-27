'use strict';
/*
  Judging what lists.js read: which folder is a game, what is it called, and what isn't a game at all. This only looks at
  paths and names. Whether something is really there has been found out before (see found.js).

  A game's folder is what it's known by in your library ("root"), so it shouldn't change without need: not when you pick
  another program of the game in Steam, and not when a Store game gets a new folder with every version.
*/
const path = require('path').win32;
const { cleanName, norm, core } = require('../adder/names');
const { GENERIC_DIRS } = require('../adder/scan');

const low = (p) => String(p || '').toLowerCase();
const inside = (dir, p) => low(p).startsWith(low(dir).replace(/\\+$/, '') + '\\');
const parts = (dir, p) => path.relative(dir, p).split('\\');
const stem = (p) => path.basename(p, path.extname(p));

// ------------------------------------------------------------------ folders

// Folders that only say which part of a game something is, or which version.
const PART = /^(?:x86|x64|amd64|win(?:32|64|gdk|-?x64|dows(?:noeditor|client|64)?)?|bin(?:32|64|aries)?|thirdparty|managed|.+_data|versions|current|latest|live)(?:[-_ ]?(?:x?86|x?64|dx\d+|shipping|release|retail|win(?:32|64)|(?:32|64)bit))*$/i;
const VERSION = /^(?:app-\d[\w.]*|version[-_ ]?\w*\d[\w.]*|v?\d+(?:[._]\d+)+|v\d+)$/i;   // "app-1.2", "version-1a2b", "1.0.3". But a game can be called "2048"
const generic = (name) => GENERIC_DIRS.has(low(name)) || PART.test(name) || VERSION.test(name);

// Folders where Windows or you keep all kinds of things. None of them is a game.
const IN_PROFILE = /^(?:(?:onedrive[^\\]*\\)?(?:desktop|documents|downloads|pictures|videos|music|saved games|3d objects)|onedrive[^\\]*|appdata(?:\\(?:local(?:\\(?:programs|temp|packages|microsoft(?:\\windowsapps)?))?|locallow|roaming))?)$/;
const PLACE = /^[a-z]:\\(?:users(?:\\[^\\]+)?|program files(?: \(x86\))?|programdata|windows(?:\\.*)?|perflogs|amazon games|(?:program files\\)?(?:modifiable)?windowsapps)$/;
function placeTest(roots) {
  const tops = new Set(roots.map((r) => low(r).replace(/\\+$/, ''))), me = low(process.env.USERPROFILE).replace(/\\+$/, '');
  return (dir) => {
    const d = low(dir).replace(/\\+$/, ''), at = /^([a-z]:\\users\\[^\\]+)\\(.+)$/.exec(d);
    return !d || tops.has(d) || d === low(path.parse(dir).root).replace(/\\+$/, '') || PLACE.test(d) || (at && IN_PROFILE.test(at[2])) || (!!me && (d === me || (inside(me, d) && IN_PROFILE.test(d.slice(me.length + 1)))));
  };
}

// A folder full of games: some names say so. Three games side by side do as well (see findShelves).
const SHELF = /^(?:(?:pc|my|video|installed|epic|gog|ea|origin|xbox|ubisoft|riot|rockstar|itch|non-?steam|other) ?)?games$|^game library$|^(?:spiele|jeux|juegos|giochi|jogos|gry|игры|oyunlar|spellen|spel|spil|pelit|hry)$/i;
const isShelfName = (dir) => SHELF.test(path.basename(dir)) || /\\amazon games\\library$/i.test(dir);

/** The folders full of games that `spots` (programs and game folders that are there) tell of. */
function findShelves(spots, isPlace) {
  const seen = new Map();   // folder -> { dir, kids (the folders right below it that a game is in), own (a program lies right in it) }
  for (const { p, folder } of spots) {
    let kid = folder ? p : '';
    for (let d = path.dirname(p); d && d !== path.dirname(d); kid = d, d = path.dirname(d)) {
      if (!seen.has(low(d))) seen.set(low(d), { dir: d, kids: new Set(), own: false });
      if (kid) seen.get(low(d)).kids.add(low(kid)); else seen.get(low(d)).own = true;
    }
  }
  const able = [...seen.values()].filter((s) => s.kids.size && !isPlace(s.dir) && !generic(path.basename(s.dir)) && !/\\(windowsapps|steamapps)(\\|$)/i.test(s.dir));
  const many = able.filter((s) => s.kids.size >= 3 && !s.own), named = able.filter((s) => isShelfName(s.dir) && !many.includes(s));
  const outer = (s) => [...many, ...named].some((o) => o !== s && inside(o.dir, s.dir));
  return able.filter((s) => many.includes(s) || (named.includes(s) && (s.kids.size > 1 || !outer(s)))).map((s) => s.dir);
}

// ------------------------------------------------------------------ what isn't a game

const list = (...names) => new RegExp(`^(?:${names.join('|')})\\.exe$`);
const TOOLS = list(
  'steam', 'epicgameslauncher', 'galaxyclient', 'gog ?galaxy.*', 'ubisoftconnect', 'upc', 'uplay', 'ubisoftgamelauncher(?:64)?', 'eadesktop', 'ealauncher', 'origin', 'battle\\.net(?: launcher)?',
  'riotclient\\w*', 'amazon games.*', 'bethesda\\.net_launcher', 'itch', 'heroic', 'playnite.*', 'launchbox', 'bigbox', 'xboxpcapp', 'gamebar.*', 'lodestar.*', 'achievementmanager', 'laurel',
  'chrome(?:_proxy)?', 'msedge(?:_proxy)?', 'firefox', 'opera(?:gx)?', 'brave(?:_proxy)?', 'vivaldi(?:_proxy)?', 'iexplore',
  'discord(?:ptb|canary)?', 'spotify', 'vlc', 'kodi', 'plex.*', 'stremio', 'obs(?:32|64)?', 'mpv', 'mpc-(?:hc|be)(?:64)?',
  'geforcenow', 'moonlight', 'parsecd?', 'sunshine', 'chiaki(?:-ng)?', 'steamlink', 'anydesk', 'teamviewer', 'virtualdesktop.*',
  'uwphook', 'vortex', 'modorganizer', 'curseforge', 'r2modman', 'cheat ?engine.*', 'wemod', 'msiafterburner', 'rtss', 'losslessscaling', 'steam-rom-manager.*', 'glosc.*',
  'notepad(?:\\+\\+)?', 'code', 'devenv', 'cmd', 'powershell', 'pwsh', 'pythonw?', 'javaw?', 'node', 'wscript', 'cscript', 'explorer', 'msiexec', 'autohotkey.*', 'wallpaper(?:32|64)');
const EMULATORS = list('dolphin(?:qt2|wx|-?emu.*)?', 'rpcs3', 'shadps4.*', 'xenia.*', 'pcsx2.*', 'pcsxr.*', 'epsxe.*', 'duckstation.*', 'ppsspp.*', 'retroarch.*', 'ryujinx.*', 'yuzu.*', 'suyu.*', 'sudachi.*', 'citra.*', 'azahar.*', 'cemu.*',
  'melonds.*', 'desmume.*', 'mgba.*', 'visualboyadvance.*', 'vba-m', 'project64.*', 'simple64.*', 'mupen64.*', 'snes9x.*', 'zsnes.*', 'bsnes.*', 'nestopia.*', 'fceux.*', 'mesen.*', 'mednafen.*', 'emuhawk', 'mame(?:ui)?\\d*', 'flycast.*', 'redream.*', 'demul.*', 'xemu.*', 'cxbx.*', 'vita3k.*', 'teknoparrotui');
const LAUNCHER_NAMES = /^(?:ea (?:desktop|app|core)|origin|ubisoft connect|epic games launcher|gog galaxy|battle\.net|riot client|amazon games)$/i;
function whyNot(c) {
  if (LAUNCHER_NAMES.test(c.name) && c.how !== 'steam') return 'tool';
  if (c.store || c.how !== 'steam') return '';
  const exe = low(c.exe), name = path.basename(exe);
  if (/\\steamapps\\(?:common|sourcemods|music)\\/.test(exe)) return 'steam';
  if (/^[a-z]:\\windows\\/.test(exe)) return 'windows';
  if (!/\.(?:exe|bat|cmd|com)$/.test(name)) return 'file';
  if (name === 'azimuth.exe' && norm(c.name) === 'azimuth') return 'emulator';   // its games are listed one by one
  return TOOLS.test(name) || /\\rockstar games\\launcher\\/.test(exe) ? 'tool' : EMULATORS.test(name) ? 'emulator' : '';
}

/** Are these two names of one game? "Alpha" and "Alpha DX12" are. */
function related(a, b) {
  const x = core(a) || norm(a), y = core(b) || norm(b), short = Math.min(x.length, y.length);
  let same = 0;
  while (same < short && x[same] === y[same]) same++;
  return same >= Math.max(Math.min(4, short), Math.ceil(short * 0.6));
}
/** One program that several entries start with different options: is it a launcher for different games? Then those aren't it. */
function sharedWith(c, all) {
  if (c.how !== 'steam' || c.store || !c.args) return false;
  const others = all.filter((o) => o !== c && o.how === 'steam' && !o.store && low(o.exe) === low(c.exe) && o.args !== c.args);
  return others.length > 0 && !others.some((o) => related(o.name, c.name));
}

// ------------------------------------------------------------------ names

// What Steam calls a program you add by hand: its file's name. That says nothing when it's "launcher" or "X-Win64-Shipping".
const EMPTY_NAME = /-win(?:64|32|gdk)(?:-shipping)?$|^(?:launcher|game|start|play|main|app|client|run|bootstrap(?:per)?|win(?:32|64)|x64|x86)$/i;
const saysNothing = (c) => !String(c.name || '').trim() || (!!c.exe && norm(c.name) === norm(stem(c.exe)) && EMPTY_NAME.test(c.name.trim()));
const named = (claims) => claims.find((x) => !saysNothing(x));
function nameFor(claims, root, only) {
  const c = named(claims);
  if (c) return c.name.trim();
  const base = only ? stem(root) : path.basename(root), family = /^(?:.*\.)?([^._]+)_[a-z0-9]{13}$/i.exec(base);
  return cleanName(family ? family[1] : base);
}

// ------------------------------------------------------------------ the decision

/**
 * claims   what lists.js says is installed
 * roots    the drives
 * there    path -> null when it isn't there, else { engine: it's an Unreal game whose folder is one further up }
 * had      the games known from before: [{ root, exe }]
 * off      the games you took out: { root in lower case: … }
 *
 * games    [{ root, name, how, on, id, exe, args, cwd, store, dir, only, last, art, guess }]
 *            root: its folder, or its program when that lies around somewhere ("only")
 *            dir: where its files are, when that isn't `root`
 *            guess: nobody said what it's called, so it's named after its folder
 * out      [{ name, where, why }]: gone, steam, windows, file, tool, emulator, shared, hidden, place or removed
 * lost     shortcuts whose program is gone, with the folder the game would have
 * shelves  folders full of games
 */
function decide(claims, { roots = [], there = () => ({}), had = [], off = {} } = {}) {
  const isPlace = placeTest(roots), out = [], groups = new Map(), lost = [];
  const leave = (c, why) => out.push({ name: c.name || path.basename(c.dir || c.exe || ''), where: c.exe || c.dir || c.store || '', why });
  const left = claims.filter((c) => { const why = whyNot(c) || (sharedWith(c, claims) ? 'shared' : ''); if (why) leave(c, why); return !why; });
  const info = new Map(left.map((c) => [c, c.store ? (c.dir ? there(c.dir) : null) : c.how === 'steam' ? there(c.exe) : there(c.dir)]));

  const here = left.filter((c) => info.get(c));
  const shelves = findShelves(here.filter((c) => !c.store || !/\\windowsapps\\/i.test(c.dir)).map((c) => (c.how === 'steam' && !c.store ? { p: c.exe } : { p: c.dir, folder: true })), isPlace);
  const stop = (dir) => isPlace(dir) || isShelfName(dir) || shelves.some((s) => low(s) === low(dir));
  const climb = (dir) => { let d = dir; while (generic(path.basename(d)) && path.dirname(d) !== d && !stop(path.dirname(d))) d = path.dirname(d); return d; };
  const put = (root, c) => { const k = low(root); if (!groups.has(k)) groups.set(k, { root, claims: [] }); groups.get(k).claims.push(c); };

  // The launchers know the folders of their games. A Store game goes by its family, which stays the same with every version.
  const told = [], family = (c) => low(c.store.split('!')[0]), packages = new Map();
  for (const c of here.filter((x) => x.store)) { const had = packages.get(family(c)); if (!had || (/\\windowsapps\\/i.test(had) && !/\\windowsapps\\/i.test(c.dir))) packages.set(family(c), c.dir); }
  const storeRoot = (c) => { const dir = packages.get(family(c)); return /\\windowsapps\\[^\\]+$/i.test(dir) ? path.join(path.dirname(dir), c.store.split('!')[0]) : climb(dir); };
  const known = new Map(had.filter((h) => h.exe).map((h) => [low(h.exe), h.root]));
  const homeOf = (exe, engine) => {
    const by = told.filter((d) => inside(d, exe)).sort((a, b) => b.length - a.length)[0];
    if (by) return by;
    const before = known.get(low(exe));
    if (before && (low(before) === low(exe) || (inside(before, exe) && !stop(before)))) return before;
    const shelf = shelves.filter((s) => inside(s, exe)).sort((a, b) => b.length - a.length)[0];
    if (shelf) { const [first, more] = parts(shelf, exe); return more === undefined ? exe : path.join(shelf, first); }
    if (stop(path.dirname(exe))) return exe;
    const around = engine ? path.resolve(exe, '..', '..', '..', '..') : '';   // Game\Project\Binaries\Win64\x.exe
    return climb(around && !stop(around) ? around : path.dirname(exe));
  };
  const listed = (c) => c.how !== 'steam' && !c.store;
  for (const c of here.filter(listed)) if (!stop(c.dir)) told.push(climb(c.dir));
  for (const c of left) {
    if (!info.get(c)) {
      leave(c, 'gone');
      const root = c.how === 'steam' && !c.store ? homeOf(c.exe) : '';
      if (root && low(root) !== low(c.exe)) lost.push({ name: nameFor([c], root), exe: c.exe, root, how: c.how, last: c.last, art: c.art });
    } else if (c.store) put(storeRoot(c), { ...c, dir: packages.get(family(c)) });
    else if (listed(c)) { if (stop(c.dir)) leave(c, 'place'); else put(climb(c.dir), c); }
    else put(homeOf(c.exe, info.get(c).engine), c);
  }

  const games = [];
  const add = (root, all, only = false) => {
    const start = all.find((c) => c.exe) || {}, store = all.find((c) => c.store), from = all.find((c) => c.on && c.on !== 'store') || {}, seen = all.find((c) => c.art && (c.art.cover || c.art.hero));
    const by = all.find((c) => c.run), own = start.how === 'steam' && by && (start.args || low(start.exe) !== low(by.exe));   // your own way to start it counts more than its launcher's
    games.push({ root, name: nameFor(all, root, only), how: all[0].how, on: from.on || (store ? 'store' : ''), id: from.id || '', exe: start.exe || '', args: start.args || '', cwd: start.cwd || '',
      store: store ? store.store : '', dir: store && low(store.dir) !== low(root) ? store.dir : '', only, last: Math.max(0, ...all.map((c) => c.last || 0)), art: seen ? seen.art : {}, ...(by && !own ? { run: by.run } : {}), ...((all.find((c) => c.was) || {}).was ? { was: all.find((c) => c.was).was } : {}), ...(named(all) ? {} : { guess: true }), at: claims.indexOf(all[0]) });
  };
  for (const { root, claims: all } of groups.values()) {
    const first = all.find((c) => c.how === 'steam') || all[0], rest = all.filter((c) => !c.hidden);
    if (first.hidden) { leave(first, 'hidden'); continue; }
    // Programs with names of their own are games of their own. One name with two programs is one game, and so is one program with two names.
    const programs = new Map(), names = new Map(), mine = rest.filter((c) => c.how === 'steam' && !c.store);
    for (const c of mine) if (!programs.has(low(c.exe))) programs.set(low(c.exe), c);
    for (const c of programs.values()) { const n = norm(nameFor([c], root)); if (!names.has(n)) names.set(n, c); }
    const several = [...names.values()], others = rest.filter((c) => !mine.includes(c));
    if (several.length < 2) { add(root, [...several, ...rest.filter((c) => !several.includes(c))], low(root) === low(first.exe)); continue; }
    const under = (c) => { const [a, b] = parts(root, c.exe); return b === undefined || generic(a) ? '' : path.join(root, a); };
    const folders = several.map(under), each = folders.every(Boolean) && new Set(folders.map(low)).size === folders.length;
    const called = norm(cleanName(path.basename(root)));
    const keeper = each ? null : several.find((c) => low(known.get(low(c.exe)) || '') === low(root)) || several.find((c) => norm(c.name) === called) || several.find((c) => norm(stem(c.exe)) === called) || several[0];
    several.forEach((c, i) => {
      const own = folders[i] && folders.filter((f) => low(f) === low(folders[i])).length === 1 && !(keeper && inside(folders[i], keeper.exe)) ? folders[i] : '';
      if (c === keeper || (each && i === 0 && others.length)) add(c === keeper ? root : own, [c, ...others]); else add(own || c.exe, [c], !own);
    });
  }
  games.sort((a, b) => a.at - b.at);
  for (const g of games) delete g.at;
  const kept = games.filter((g) => !(low(g.root) in off) || (out.push({ name: g.name, where: g.root, why: 'removed' }), false));
  const have = new Set(kept.map((g) => low(g.root)));
  return { games: kept, out, lost: lost.filter((l) => !have.has(low(l.root)) && !(low(l.root) in off)), shelves };
}

module.exports = { decide, placeTest, isShelfName, related, generic, inside, low };
