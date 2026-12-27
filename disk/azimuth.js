'use strict';
/*
  Azimuth runs Forza games that were made for the Xbox One. Such a game's folder has no program Windows knows, so nothing in it
  says that it can be played here. What does is Azimuth's own list, data\azimuth.ini next to its program, and its log says which
  of them is running right now. Lodestar only reads both.
*/
const fs = require('fs'), path = require('path').win32;
const drives = require('./drives');
const { norm } = require('../adder/names');

// What Azimuth calls its games on its command line. It isn't written down anywhere but in the program.
const SHORT = { '1a96545b': 'fh2', '5a9771a4': 'fh2-ff', '7b35d917': 'fm5', '64f9397e': 'fm6' };
const BY_NAME = { forzahorizon2: 'fh2', forzahorizon2presentsfastfurious: 'fh2-ff', forzahorizon3: 'fh3', forzamotorsport5: 'fm5', forzamotorsport6: 'fm6' };
const isAzimuth = (exe) => /(^|[\\/])azimuth\.exe$/i.test(String(exe || ''));

/** What was added to the Azimuth at `exe`: [{ name, folder, args }]. Without a short name, `args` is empty and its own menu opens. */
async function titles(exe) {
  const raw = await fs.promises.readFile(path.join(path.dirname(exe), 'data', 'azimuth.ini')).catch(() => null), out = [];
  if (!raw || raw.length > 4 << 20) return out;
  let cur = null;
  for (const line of raw.toString(raw[0] === 0xff && raw[1] === 0xfe ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const head = /^\s*\[(.*)\]\s*$/.exec(line), title = head && /^title-([0-9a-f]+)$/i.exec(head[1]), m = !head && cur && /^\s*(folder|name)\s*=\s*(.*?)\s*$/i.exec(line);
    if (head) { cur = title ? { id: title[1].toLowerCase(), name: '', folder: '' } : null; if (cur) out.push(cur); } else if (m) cur[m[1].toLowerCase()] = m[2];
  }
  return out.filter((t) => t.name && path.isAbsolute(t.folder)).map((t) => { const short = SHORT[t.id] || BY_NAME[norm(t.name)]; return { name: t.name, folder: path.normalize(t.folder).replace(/(?<=[^\\:])\\+$/, ''), args: short ? `--skip-launcher --game=${short}` : '' }; });
}

/** The games of every Azimuth there is, the way lists.js tells of games. `mine`: the ones you added to Steam. `home`: your user folder. */
async function azimuth(mine, home) {
  const at = new Map(), games = [];
  for (const g of mine) if (isAzimuth(g.exe)) at.set(g.exe.toLowerCase(), g.exe);
  // It has no setup, so it's wherever its zip was unpacked
  if (home && await drives.ok(home)) for (const d of ['Downloads', 'Desktop', 'Documents', 'Games', '']) {
    for (const n of await fs.promises.readdir(path.join(home, d)).catch(() => [])) if (/^azimuth/i.test(n)) { const exe = path.join(home, d, n, 'azimuth.exe'); if (await fs.promises.access(exe).then(() => true, () => false)) at.set(exe.toLowerCase(), exe); }
  }
  for (const exe of at.values()) {
    if (!(await drives.ok(exe))) continue;
    // Shortcuts to one program count as one game (homes.js). So the first stays what it is, and the others come from Azimuth's list
    const yours = mine.filter((g) => isAzimuth(g.exe) && g.exe.toLowerCase() === exe.toLowerCase() && norm(g.name) !== 'azimuth');
    for (const t of await titles(exe)) {
      const own = yours.filter((g) => norm(g.name) === norm(t.name)), first = own[0];
      if (own.includes(yours[0]) || own.some((g) => g.hidden) || games.some((g) => g.dir.toLowerCase() === t.folder.toLowerCase())) continue;
      games.push({ how: 'azimuth', on: '', id: '', name: t.name, dir: t.folder, exe, args: t.args, cwd: path.dirname(exe), ...(first ? { last: Math.max(...own.map((g) => g.last || 0)), art: first.art } : {}) });
    }
  }
  return games;
}

const logs = new Map();   // a log -> how far it was read, and what it said last
/** The folder of the game that runs in the Azimuth at `exe` right now, by its log. '' while it only shows its menu. */
function running(exe) {
  const file = path.join(path.dirname(exe), 'data', 'logs', 'azimuth.log');
  if (!drives.safe(file)) return '';
  let was = logs.get(file), fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    if (!was || size < was.at) was = { at: Math.max(0, size - (1 << 20)), rest: '', folder: '' };
    if (size > was.at) {
      const b = Buffer.alloc(Math.min(size - was.at, 1 << 20)), n = fs.readSync(fd, b, 0, b.length, size - b.length), lines = (was.rest + b.toString('latin1', 0, n)).split(/\r?\n/);
      was = { at: size, rest: lines.pop(), folder: was.folder };
      for (const l of lines) {
        const m = /; game folder (.+?)(?:, from .*)?$/.exec(l);
        if (/ session \S+ began\b| session ended\b/.test(l)) was.folder = ''; else if (m) was.folder = path.normalize(Buffer.from(m[1], 'latin1').toString('utf8')).replace(/\\+$/, '');
      }
    }
    logs.set(file, was);
    return was.folder;
  } catch { return ''; } finally { if (fd !== undefined) fs.closeSync(fd); }
}
/** Which of these games runs? games: [{ root, dir, exe, name }], all in Azimuth. Returns its root, or ''. */
async function playing(games) {
  const low = (s) => s.toLowerCase().replace(/\\+$/, '');
  for (const exe of new Set(games.map((g) => g.exe))) {
    const folder = low(running(exe)), its = games.filter((g) => g.exe === exe), by = folder && its.find((g) => (folder + '\\').startsWith(low(g.dir) + '\\'));
    if (by) return by.root;
    if (!folder) continue;
    // One you added to Steam is known by Azimuth's own folder, so there its name has to tell
    const all = await titles(exe), now = all.find((t) => low(t.folder) === folder), own = its.filter((g) => low(g.dir) === low(path.dirname(exe)));
    const hit = own.find((g) => now && norm(g.name) === norm(now.name)) || (own.length === 1 && !all.some((t) => norm(t.name) === norm(own[0].name)) && own[0]);
    if (hit) return hit.root;
  }
  return '';
}
/** The options that start the game with this name, or '' */
const argsFor = async (exe, name) => ((await titles(exe)).find((t) => norm(t.name) === norm(name)) || { args: '' }).args;
module.exports = { azimuth, argsFor, playing, isAzimuth };
