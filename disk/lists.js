'use strict';
/*
  What this PC says is installed: the games you added to Steam yourself, and the lists that GOG, Ubisoft Connect, the EA app,
  Epic, the Xbox app, Amazon Games, Riot, Battle.net and Azimuth keep. These lists are often out of date (a game that was deleted by
  hand stays in them), so what they say is only where to look. disk/found.js checks what is really there.

  Everything here only reads. LODESTAR_PC_LISTS=<file> makes it a pretend PC (tests), and with a pretend Steam alone
  (LODESTAR_STEAM_DIR) it finds nothing: the real PC is none of a test's business.
*/
const { execFile } = require('child_process');
const fs = require('fs/promises');
const path = require('path').win32;
const drives = require('./drives');
const { azimuth } = require('./azimuth');
const steam = require('../adder/steam');

const pretend = async () => {
  const file = process.env.LODESTAR_PC_LISTS;
  if (file) return JSON.parse(await fs.readFile(file, 'utf8'));
  return process.env.LODESTAR_STEAM_DIR || process.platform !== 'win32' ? { registry: '', drives: [], none: true } : null;
};
const json = async (file) => { try { return JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '')); } catch { return null; } };
const text = (x) => (typeof x === 'string' ? x.trim() : '');
/** A folder or program as Windows writes it, whichever way a launcher does. */
const tidy = (p) => {
  const s = text(p).replace(/^"|"$/g, '').replace(/^\\\\\?\\(?!UNC)/i, '');
  return s && path.isAbsolute(s) ? path.normalize(s).replace(/(?<=[^\\:])\\+$/, '') : '';
};

// ------------------------------------------------------------------ the registry

// Only fixed names go on this command line, never something that was read. It's asked from a UTF-8 console, or "HITMAN™"
// would come back as "HITMANT".
const regText = (query) => new Promise((done) => execFile(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"chcp 65001>nul & reg query ${query}"`],
  { windowsHide: true, windowsVerbatimArguments: true, timeout: 15000, maxBuffer: 64 << 20 }, (_e, out) => done(String(out || ''))));

const HIVES = { HKLM: 'HKEY_LOCAL_MACHINE', HKCU: 'HKEY_CURRENT_USER' };
/** Every key below `key` that has values: [{ key (what comes after it), name of the value in lower case: its value }] */
async function below(pc, key, only = '') {
  const printed = pc ? pc.registry : await regText(`"${key}" /s${only ? ` /v "${only}"` : ''}`);
  const start = key.replace(/^\w+/, (h) => HIVES[h]).toLowerCase() + '\\', out = [];
  let cur = null;
  for (const line of printed.split(/\r?\n/)) {
    if (/^HKEY_/.test(line)) { cur = line.toLowerCase().startsWith(start) ? { key: line.slice(start.length), is: Object.create(null) } : null; continue; }
    const m = cur && /^\s+(\S(?:.*?\S)?)\s{4}(REG_\w+)\s{4}(.*)$/.exec(line);
    if (!m || (only && m[1].toLowerCase() !== only.toLowerCase())) continue;
    if (!out.includes(cur)) out.push(cur);
    cur.is[m[1].toLowerCase()] = m[2] === 'REG_DWORD' ? Number.parseInt(m[3], 16) : m[3].trim();
  }
  return out;
}

const WOW = 'HKLM\\SOFTWARE\\WOW6432Node', UNINSTALL = 'Microsoft\\Windows\\CurrentVersion\\Uninstall';
const PACKAGES = 'HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages';
const GAMING = 'HKLM\\SOFTWARE\\Microsoft\\GamingServices';

// ------------------------------------------------------------------ Steam: the games you added yourself

/** A program and its options, the way Steam has them: in quotes, without, or with options behind it. */
function command(exe) {
  const s = text(exe), quoted = /^"([^"]*)"?\s*(.*)$/.exec(s);
  if (quoted) return [tidy(quoted[1]), quoted[2]];
  const plain = /^(.*?\.(?:exe|bat|cmd|com|lnk|url))(?:\s+(.*))?$/i.exec(s);
  return plain ? [tidy(plain[1]), plain[2] || ''] : [tidy(s), ''];
}
// "FOO=1 %command% -x": Steam puts the program in the middle, and what comes after it are its options.
const options = (s) => { const at = /%command%/i.exec(text(s)); return text(at ? s.slice(at.index + at[0].length) : s); };

/** A game from the Microsoft Store is started by a little helper (UWPHook) or by Windows: "family!app", or ''. */
function storeLink(exe, args) {
  const name = path.basename(exe).toLowerCase();
  const m = name === 'uwphook.exe' ? /^\s*"?([\w.-]+_[a-z0-9]{13}![^\s"]+)/i.exec(args) : name === 'explorer.exe' ? /shell:AppsFolder\\([\w.-]+_[a-z0-9]{13}![^\s"]+)/i.exec(args) : null;
  return m ? m[1] : '';
}

/** The ids of the games an account hid. Steam used to mark the game itself, now it keeps a list. */
async function hiddenIds(config) {
  const kept = await json(path.join(config, 'cloudstorage', 'cloud-storage-namespace-1.json')), out = new Set();
  for (const row of Array.isArray(kept) ? kept : []) {
    if (!Array.isArray(row) || row[0] !== 'user-collections.hidden' || !row[1] || row[1].is_deleted) continue;
    let list = null;
    try { list = JSON.parse(row[1].value); } catch { /* not one */ }
    for (const id of (list && Array.isArray(list.added) && list.added) || []) out.add(Number(id) > 0xffffffff ? Math.floor(Number(id) / 2 ** 32) : Number(id) >>> 0);
  }
  return out;
}

/** The pictures Steam has for its games: id -> { cover, hero, logo, icon } */
async function pictures(grid) {
  const names = await fs.readdir(grid).catch(() => []), out = new Map();
  for (const ext of [...steam.ART_EXTS].reverse()) for (const n of names) {
    const m = /^(\d+)(p|_hero|_logo|_icon)(\.\w+)$/i.exec(n);
    if (m && m[3].toLowerCase() === ext && (ext !== '.ico' || /icon/i.test(m[2]))) out.set(m[1], { ...out.get(m[1]), [m[2].toLowerCase() === 'p' ? 'cover' : m[2].slice(1).toLowerCase()]: path.join(grid, n) });
  }
  return out;
}

/** Your non-Steam games, the account that's in use first. `packages` tells where a Store game is. */
async function shortcuts(packages) {
  const dir = await steam.findSteam(), games = [], files = [];
  if (!dir || !(await drives.ok(dir))) return { games, files };
  for (const account of await steam.listAccounts(dir)) {
    const at = new steam.AccountPaths(dir, account.id);
    files.push(at.shortcuts);
    let sf;
    try { sf = await steam.ShortcutFile.load(at.shortcuts); } catch { continue; }   // a file I don't understand: nobody's loss
    const entries = [...sf.each()];
    if (!entries.length) continue;
    const art = await pictures(at.grid), hidden = await hiddenIds(at.config);
    for (const e of entries) {
      const get = (k) => steam.ShortcutFile.text(e, k), id = sf.entryAppid(e), name = text(get('AppName')), [exe, own] = command(get('Exe'));
      if (!exe) continue;
      const args = [own, options(get('LaunchOptions'))].filter(Boolean).join(' '), store = storeLink(exe, args), seen = art.get(String(id)) || {};
      const game = { how: 'steam', name, ...(store ? { on: 'store', store, dir: await packages(store.split('!')[0]) } : { exe, args, cwd: tidy(get('StartDir')) }),
        last: Number(steam.ShortcutFile.raw(e, 'LastPlayTime')) || 0, art: { cover: seen.cover, hero: seen.hero, ...(seen.logo ? { logo: seen.logo } : {}), ...(seen.icon ? { icon: seen.icon } : {}) } };
      if (steam.ShortcutFile.raw(e, 'IsHidden') || hidden.has(id)) game.hidden = true;
      games.push(game);
    }
  }
  return { games, files };
}

// ------------------------------------------------------------------ the launchers

const familyOf = (full) => { const p = text(full).split('_'); return p.length > 2 ? `${p[0]}_${p[p.length - 1]}`.toLowerCase() : ''; };

async function gog(pc) {
  return (await below(pc, `${WOW}\\GOG.com\\Games`)).filter(({ is }) => tidy(is.path) && !text(is.dependson))
    .map(({ key, is }) => ({ how: 'gog', on: 'gog', id: text(is.gameid) || key, name: text(is.gamename), dir: tidy(is.path), exe: tidy(is.exe), args: text(is.launchparam), cwd: tidy(is.workingdir) }));
}

async function listed(pc) {   // the launchers that only say it in Windows' list of programs, plus the names of Ubisoft's games
  const lists = await Promise.all([`${WOW}\\${UNINSTALL}`, `HKLM\\SOFTWARE\\${UNINSTALL}`, `HKCU\\Software\\${UNINSTALL}`].map(async (key) => {
    const all = new Map();
    for (const value of ['DisplayName', 'InstallLocation', 'UninstallString']) for (const e of await below(pc, key, value)) all.set(e.key, { ...all.get(e.key), ...e.is });
    return [...all];
  }));
  const games = [], ubisoft = new Map();
  for (const [key, is] of lists.flat()) {
    const name = text(is.displayname), uplay = /^Uplay Install (\d+)$/i.exec(key);
    if (uplay) { ubisoft.set(uplay[1], name); continue; }
    const on = /^AmazonGames\//i.test(key) ? 'amazon' : /^Riot Game /i.test(key) ? 'riot' : /Blizzard Uninstaller\.exe/i.test(text(is.uninstallstring)) ? 'battlenet' : '';
    if (on && tidy(is.installlocation) && !/^(riot client|battle\.net)$/i.test(name)) games.push({ how: on, on, name, dir: tidy(is.installlocation) });
  }
  return { games, ubisoft };
}

async function ubisoft(pc, names) {
  return (await below(pc, `${WOW}\\Ubisoft\\Launcher\\Installs`)).filter(({ is }) => tidy(is.installdir))
    .map(({ key, is }) => ({ how: 'ubisoft', on: 'ubisoft', name: names.get(key) || '', dir: tidy(is.installdir) }));
}

async function ea(pc) {
  const found = new Map();
  for (const key of [`${WOW}\\EA Games`, `${WOW}\\Electronic Arts`, 'HKLM\\SOFTWARE\\EA Games']) {
    for (const { key: k, is } of await below(pc, key)) {
      const dir = tidy(is['install dir']);
      if (dir && !found.has(dir.toLowerCase())) found.set(dir.toLowerCase(), { how: 'ea', on: 'ea', name: text(is.displayname) || k.split('\\').pop(), dir });
    }
  }
  return [...found.values()];
}

async function epic(pc) {
  if (pc && pc.none) return [];
  const dir = path.join(process.env.PROGRAMDATA || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests'), { games, apps } = await epicNew();
  for (const n of (await fs.readdir(dir).catch(() => [])).filter((x) => /\.item$/i.test(x)).sort()) {
    const m = await json(path.join(dir, n)), home = m && tidy(m.InstallLocation);
    const kinds = (m && Array.isArray(m.AppCategories) && m.AppCategories) || ['games'];
    if (!home || m.bIsIncompleteInstall || !kinds.includes('games') || kinds.includes('addons') || (m.MainGameAppName && m.MainGameAppName !== m.AppName) || apps.has(text(m.AppName))) continue;
    games.push({ how: 'epic', on: 'epic', id: text(m.CatalogNamespace), name: text(m.DisplayName), dir: home, exe: text(m.LaunchExecutable) ? path.join(home, text(m.LaunchExecutable)) : '', args: text(m.LaunchCommand), cwd: '', ...epicRun(m.CatalogNamespace, m.CatalogItemId, m.AppName) });
  }
  return games;
}
/** What Epic's launcher starts a game by, the way its own desktop shortcuts do. It updates the game first when that's due. */
const epicRun = (...ids) => (ids.every((x) => /^[\w.-]+$/.test(text(x))) ? { run: ids.map(text).join(':') } : {});
/** The new launcher writes a line for whatever happens to a game: installed, updated, moved, taken off. The last one counts. */
const epicBase = () => path.join(process.env.LOCALAPPDATA || '', 'com.epicgames.eglv2'), epicJournal = () => path.join(epicBase(), 'installations.jsonl');
async function epicNew() {
  const now = new Map(), games = [], apps = new Set();
  for (const l of (await fs.readFile(epicJournal(), 'utf8').catch(() => '')).split('\n')) {
    let x; try { x = JSON.parse(l); } catch { continue; }   // empty, or just being written
    if (!x || !x.installationId) continue;
    if (x.deleted) now.delete(x.installationId); else now.set(x.installationId, x);
  }
  if (!now.size) return { games, apps };
  const titles = ((await json(path.join(epicBase(), 'cache', 'prod', 'catalog-cache.json'))) || {}).items || {};
  for (const x of now.values()) {
    apps.add(text(x.artifactId));
    const home = tidy(x.dir), exe = text(x.launchExecutable), it = (titles[x.itemId] || {}).item, kinds = it ? (it.categories || []).map((k) => String(k && k.path)) : ['games'];
    if (!home || !exe || x.parentInstallationId || !kinds.includes('games') || kinds.includes('addons') || (!x.complete && x.pendingVersion === x.version)) continue;   // the last: its first download isn't done
    games.push({ how: 'epic', on: 'epic', id: text(x.namespace), name: text(it && it.title), dir: home, exe: path.join(home, exe), args: text(x.launchCommand), cwd: '', ...epicRun(x.namespace, x.itemId, x.artifactId) });
  }
  return { games, apps };
}

async function xbox(pc) {
  const roots = (await below(pc, `${GAMING}\\PackageRepository\\Root`)).filter(({ is }) => tidy(is.root) && familyOf(is.package));
  if (!roots.length) return [];
  const about = new Map();   // full name -> what its game config says
  for (const { key, is } of await below(pc, `${GAMING}\\GameConfig`)) {
    const [full, part] = key.split('\\'), g = about.get(full.toLowerCase()) || {};
    if (!part) g.title = is.titleid;
    else if (/^Executable$/i.test(part) && !g.app) g.app = text(is.id);
    else if (/^ShellVisuals$/i.test(part)) g.name = text(is.defaultdisplayname);
    about.set(full.toLowerCase(), g);
  }
  const games = new Map();
  for (const { is } of roots) {
    const g = about.get(text(is.package).toLowerCase()), family = text(is.package).replace(/_.*_/, '_');
    if (g && !games.has(family.toLowerCase())) games.set(family.toLowerCase(), { how: 'xbox', on: 'xbox', id: g.title ? String(g.title) : '', name: /^ms-resource:/i.test(g.name || '') ? '' : g.name || '', dir: tidy(is.root), store: `${family}!${g.app || 'Game'}` });
  }
  return [...games.values()];
}

/** Where the games of the Microsoft Store are: family -> folder. Windows is only asked once there's one to look up. */
function storeFolders(pc) {
  let asked = null;
  return async (family) => {
    asked = asked || below(pc, PACKAGES, 'PackageRootFolder').then((list) => {
      const at = new Map();
      for (const { key, is } of list) if (!/_split\./i.test(key) && !at.has(familyOf(key))) at.set(familyOf(key), tidy(is.packagerootfolder));
      return at;
    });
    return (await asked).get(family.toLowerCase()) || '';
  };
}

/** The drives in this PC, without those that are really a folder on another one. */
async function localDrives(pc) {
  if (pc) return pc.drives || [];
  const [now, mounted] = await Promise.all([drives.letters(), regText('"HKLM\\SYSTEM\\MountedDevices"')]);
  const own = new Set([...mounted.matchAll(/\\DosDevices\\([A-Z]:)/gi)].map((m) => m[1].toUpperCase()));
  return now.filter((d) => !own.size || own.has(d)).map((d) => d + '\\');
}

/**
 * What this PC says is installed:
 *   games  [{ how (where that's from), on (the platform), id (its number there), name, dir and/or exe, args, cwd, … }]
 *   files  the shortcuts files, to notice when you add something to Steam
 *   roots  the drives there are
 */
async function pcGames() {
  const pc = await pretend();
  if (pc && pc.none) return { games: [], files: [], roots: [] };
  const quietly = (p, none) => p.catch(() => none);
  const [mine, list, ...rest] = await Promise.all([quietly(shortcuts(storeFolders(pc)), { games: [], files: [] }), quietly(listed(pc), { games: [], ubisoft: new Map() }),
    quietly(gog(pc), []), quietly(ea(pc), []), quietly(epic(pc), []), quietly(xbox(pc), [])]);
  return { games: [...mine.games, ...rest.flat(), ...await quietly(ubisoft(pc, list.ubisoft), []), ...list.games, ...await quietly(azimuth(mine.games, process.env.USERPROFILE), [])], files: [...mine.files, ...(!(pc && pc.none) && await fs.access(epicJournal()).then(() => true, () => false) ? [epicJournal()] : [])], roots: await quietly(localDrives(pc), []) };
}

module.exports = { pcGames };
