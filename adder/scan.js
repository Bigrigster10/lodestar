'use strict';
// Finding games (and their main .exe) inside a folder.
const fsp = require('fs/promises');
const path = require('path');
const drives = require('../disk/drives');
const appx = require('../disk/appx');
const { cleanName, norm } = require('./names');

// Programs that are never the game itself.
const SKIP_EXE = new RegExp('^(?:' + [
  'unins\\d*', 'uninstall(?:er)?', '.*setup.*', '.*installer.*', '.*redist.*', 'vc_?redist.*',
  'dos4gw', 'dos32a', 'cwsdpmi', 'univbe', 'svtest\\d*', 'vbetest', 'dxwebsetup', 'dxsetup', 'dotnet.*', 'ndp\\d+.*', 'oalinst', 'physx.*',
  '.*crash(?:report(?:er|client)?|handler(?:32|64)?|pad(?:_handler)?|sender|uploader|dump(?:er)?).*',
  '.*bug(?:report|splat).*', '.*prereq.*', 'easyanticheat.*', 'eac(?:launcher)?', 'battleye.*',
  'be(?:launcher|service).*', '.*cefsharp.*', '.*webhelper.*', '.*helper', '.*updater', 'update',
  'quicksfv', '7z.*', '.*touchup.*', 'cleanup', 'dxdiag', '.*overlay.*', 'notification_helper',
  'elevate', '.*subprocess.*', 'pythonw?', 'python\\d+w?', 'node', 'javaw?', 'jabswitch', 'keytool',
  'unitycrashhandler(?:32|64)?', 'zfgamebrowser', 'steamerrorreporter(?:64)?', 'sdkencryptedappticket.*',
].join('|') + ')\\.exe$', 'i');
// Folders that never contain the game's main program.
const SKIP_DIR = new RegExp('^(?:' + [
  '_?commonredist', 'redist(?:ributables?)?', '_redist', 'directx', 'dotnet(?:fx)?', 'vcredist', 'physx',
  'support', 'prereq(?:uisite)?s?', '__installer', '_?installer', 'engine', 'monobleedingedge',
  'crashpad', 'crashreport.*', 'easyanticheat', 'battleye', '\\.git', 'node_modules', '__pycache__',
  'locales', 'swiftshader', 'logs?', 'saves?', 'screenshots', 'shadercache', 'cache', '.*_data',
  'jre', 'java', 'python\\d*', 'soundtrack', 'ost', 'manual', 'artbook', 'wallpapers?', 'extras?', 'bonus',
].join('|') + ')$', 'i');
// Windows' own folders at the top of a drive (normally hidden), e.g. the Recycle Bin, which can hold deleted
// .exe files. Node can't read the "hidden" attribute, so these are skipped by name.
const SYSTEM_DIR = /^(?:\$.*|system volume information|recovery|config\.msi|msocache|perflogs|windows\.old)$/i;
// Sub-folder names that mean "part of one game", not "a separate game".
const GENERIC_DIRS = new Set([
  'game files', 'gamefiles', 'bin', 'bin32', 'bin64', 'binaries', 'x64', 'x86', 'win64', 'win32', 'game', 'data', 'engine',
  'tools', 'utils', 'utilities', 'support', 'redist', 'launcher', 'system', 'program', 'app',
  'release', 'build', 'retail', 'patch', 'crack', 'update', 'dlc', 'mods', 'plugins', 'bonus',
  'extras', 'soundtrack', 'ost', 'manual', 'docs', 'content', 'common', 'windows', 'win',
  'binaries64', 'executable', 'exe', 'client', 'shipping',
]);
const MARKER_FILES = new Set(['unityplayer.dll', 'steam_api.dll', 'steam_api64.dll', 'data.win', 'package.nw',
  'nw.dll', 'game.rgssad', 'game.rgss3a', 'game.rgss2a', 'gameassembly.dll', 'steamclient.dll', 'steamclient64.dll']);
const PENALTY_WORDS = /config|settings|setup|benchmark|server|editor|tool|modmanager|mod_manager|patch|trainer|cheat|dedicated|sdk|uninst|register|activation|readme|manual|sound$/i;
const MAX_DEPTH = 4;
const MAX_ENTRIES = 40000;

class ScanError extends Error {}

const hidden = (name) => name.startsWith('.') || SYSTEM_DIR.test(name);
const isGameExe = (name) => name.toLowerCase().endsWith('.exe') && !SKIP_EXE.test(name);
// A game may only have a .bat to start it. Those that set something up, or switch something, aren't that.
const isStarter = (name) => /\.(bat|cmd)$/i.test(name) && !/install|setup|uninst|helper|cra?c?k|vesa|config|redist|patch|fix|update|regist|server|editor|readme|dx ?1[12]|opengl|vulkan|_vr|msg|remove|clean|sound|restrict|mode|backup|build|test/i.test(name);
const stemOf = (p) => path.basename(p, path.extname(p));
const sameFile = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
// Folder entries with dir/file resolved. Links (symlinks and junctions, e.g. a game moved to another drive)
// are followed, like Windows Explorer does; the depth limit and entry budget keep loops harmless.
async function readDir(dir) {
  const list = await fsp.readdir(dir, { withFileTypes: true });
  return Promise.all(list.map(async (e) => {
    let isDir = e.isDirectory(), isFile = e.isFile();
    if (e.isSymbolicLink()) {
      const full = path.join(dir, e.name);   // one that leads to a drive that isn't answering is left out
      try { if (await drives.ok(full)) { const st = await fsp.stat(full); isDir = st.isDirectory(); isFile = st.isFile(); } } catch { /* broken link */ }
    }
    return { name: e.name, isDir, isFile };
  }));
}

/** Candidate programs below a folder: { file, depth, size, unity } (unity = has a "<name>_Data" twin). */
async function collect(folder, maxDepth = MAX_DEPTH) {
  const found = [], stack = [[folder, 0]];
  let budget = MAX_ENTRIES;
  while (stack.length && budget > 0) {
    const [current, depth] = stack.pop();
    let entries;
    try { entries = await readDir(current); } catch { continue; }
    budget -= entries.length;
    const dirs = new Set(entries.filter((e) => e.isDir).map((e) => e.name.toLowerCase()));
    for (const e of entries) {
      try {
        if (e.isDir) {
          if (depth < maxDepth && !SKIP_DIR.test(e.name) && !hidden(e.name)) stack.push([path.join(current, e.name), depth + 1]);
        } else if (isGameExe(e.name)) {
          const file = path.join(current, e.name);
          const { size } = await fsp.stat(file);
          if (size >= 4096) found.push({ file, depth, size, unity: dirs.has(`${e.name.slice(0, -4).toLowerCase()}_data`) });
        }
      } catch { /* unreadable entry: skip it */ }
    }
  }
  return found;
}

const initials = (name) => cleanName(name).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((x) => x[0]).join('');
function score(f, home, allStems) {
  const stem = stemOf(f.file), sNorm = norm(stem), homeName = path.basename(home);
  const homeNorm = norm(homeName), nameNorm = norm(cleanName(homeName));
  let s = 0;
  if (f.unity) s += 50;
  if (sNorm && (sNorm === homeNorm || sNorm === nameNorm)) s += 40;
  else if (sNorm && sNorm.length >= 3 && (homeNorm.includes(sNorm) || nameNorm.includes(sNorm) || (nameNorm && sNorm.includes(nameNorm)))) s += 30;
  else if (sNorm.length >= 3 && initials(homeName).startsWith(sNorm)) s += 30;   // TNFS.EXE
  const low = stem.toLowerCase();
  if (low.includes('shipping')) s += 8;
  if (low.includes('launcher')) s -= 12;
  if (PENALTY_WORDS.test(low)) s -= 25;
  if (/(?:x86|32)$/.test(low)) {
    const base = low.replace(/(?:x86|32)$/, '');
    if (allStems.has(base + 'x64') || allStems.has(base + '64')) s -= 10;
  }
  s -= 6 * f.depth;
  s += Math.min(10, Math.log2(Math.max(f.size, 1024) / 1024) / 2);
  return s;
}

/** Best guesses for the game's main program, best first. */
function rankExes(home, found, limit = 12) {
  const stems = new Set(found.map((f) => stemOf(f.file).toLowerCase()));
  return found.map((f, i) => [score(f, home, stems), i, f.file]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, limit).map((x) => x[2]);
}

async function hasMarkers(folder) {
  try {
    for (const e of await readDir(folder)) {
      const low = e.name.toLowerCase();
      if (MARKER_FILES.has(low) || low.endsWith('.pak') || (e.isDir && low.endsWith('_data'))) return true;
    }
  } catch { /* unreadable: no markers */ }
  return false;
}

async function isDir(p) { try { return (await fsp.stat(p)).isDirectory(); } catch { return false; } }

/** Run fn over items with at most `limit` at a time, in order of completion. */
async function pool(items, limit, fn) {
  let next = 0;
  const worker = async () => { while (next < items.length) { const i = next++; await fn(items[i], i); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/** A game that's an app from Microsoft's store goes by the name and the program its manifest says. `app`: how Windows starts it. */
async function asApp(g) {
  const a = g.loose ? null : await appx.read(g.folder) || await appx.read(path.dirname(g.exes[0]));
  if (!a) return g;
  const exe = a.exe || g.exes[0];
  return { ...g, name: a.name || g.name, exes: [exe, ...g.exes.filter((p) => !sameFile(p, exe))].slice(0, 12), app: { store: a.store, exe } };
}

/**
 * Each sub-folder is one game, unless the chosen folder is itself a game.
 * Returns [{ name, folder, exes: [...], loose, app }]; exes[0] is the best guess.
 */
const scanFolder = async (root, progress) => Promise.all((await gamesIn(root, progress)).map(asApp));
async function gamesIn(root, progress) {
  root = path.normalize(String(root));
  if (!(await isDir(root))) throw new ScanError("That folder doesn't exist (or I'm not allowed to open it).");
  let entries;
  try { entries = (await readDir(root)).filter((e) => !hidden(e.name)); }
  catch (e) { throw new ScanError(`Windows won't let me open that folder (${e.code === 'EPERM' || e.code === 'EACCES' ? 'access denied' : e.code || e.message}).`); }

  const direct = entries.filter((e) => e.isFile && isGameExe(e.name)).map((e) => path.join(root, e.name));
  const subdirs = entries.filter((e) => e.isDir && !SKIP_DIR.test(e.name)).map((e) => path.join(root, e.name));
  const rootBase = path.basename(root);
  const rootName = rootBase ? norm(cleanName(rootBase)) : '';
  const directNamed = !!rootName && direct.some((p) => {
    const s = norm(stemOf(p));
    return s.length >= 3 && (norm(rootBase).includes(s) || s.includes(rootName));
  });

  const single = async () => {
    const found = await collect(root);
    return found.length ? [{ name: cleanName(rootBase), folder: root, exes: rankExes(root, found), loose: false }] : [];
  };
  if ((await hasMarkers(root)) || directNamed || (direct.length && await appx.read(root))) return single();

  const results = new Map();
  let done = 0;
  await pool(subdirs, 8, async (d) => {
    const found = await collect(d, MAX_DEPTH - 1);
    done++;
    if (found.length) results.set(d, found);
    if (progress) progress(done, subdirs.length);
  });

  const real = [...results].filter(([d]) => !GENERIC_DIRS.has(path.basename(d).toLowerCase()));
  if (!real.length) return results.size || direct.length ? single() : [];

  const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const games = real.sort((a, b) => byName(path.basename(a[0]).toLowerCase(), path.basename(b[0]).toLowerCase()))
    .map(([d, found]) => ({ name: cleanName(path.basename(d)), folder: d, exes: rankExes(d, found), loose: false }));
  for (const exe of direct.sort((a, b) => byName(path.basename(a).toLowerCase(), path.basename(b).toLowerCase()))) {
    games.push({ name: cleanName(stemOf(exe)), folder: root, exes: [exe], loose: true });
  }
  return games;
}

/** One program the user picked by hand: named after the game's top folder, not "Binaries" or "Win64". */
async function gameFromExe(exe) {
  exe = path.normalize(String(exe));
  let ok = false;
  try { ok = (await fsp.stat(exe)).isFile(); } catch { /* missing */ }
  if (!ok || path.extname(exe).toLowerCase() !== '.exe') throw new ScanError('Please pick a program (.exe file).');
  let named = path.dirname(exe);
  while (GENERIC_DIRS.has(path.basename(named).toLowerCase()) && path.dirname(named) !== named) named = path.dirname(named);
  const atDriveRoot = path.parse(named).root.toLowerCase() === named.toLowerCase();
  const found = atDriveRoot ? [] : await collect(named);
  const others = found.length ? rankExes(named, found).filter((p) => !sameFile(p, exe)) : [];
  const plain = { name: cleanName(path.basename(named)), folder: named, exes: [exe, ...others.slice(0, 11)], loose: false }, app = await asApp(plain);
  return app.app && sameFile(app.exes[0], exe) ? app : plain;   // you picked another program of it
}

module.exports = { scanFolder, gameFromExe, collect, rankExes, readDir, ScanError, GENERIC_DIRS, SKIP_DIR, MARKER_FILES, isGameExe, isStarter, initials, hidden };
