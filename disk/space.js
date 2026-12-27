'use strict';
/* How much room games take. Steam has its own written down; the others are added up, file by file, when you ask for it. */
const fsp = require('fs/promises'), path = require('path'), textvdf = require('../adder/textvdf');

/** Everything in a folder, in bytes. Links to other folders aren't followed. null when the folder isn't there. */
async function bytesOf(dir) {
  let list; try { list = await fsp.readdir(dir, { withFileTypes: true }); } catch { return null; }
  let sum = 0;
  for (const e of list) { const p = path.join(dir, e.name); if (e.isDirectory()) sum += (await bytesOf(p)) || 0; else if (e.isFile()) { try { sum += (await fsp.stat(p)).size; } catch { /* gone in between */ } } }
  return sum;
}
/** Where Steam keeps games. */
async function libraries(steam) {
  try { const j = textvdf.getCI(textvdf.parse(await fsp.readFile(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8')), 'libraryfolders') || {}; return Object.values(j).map((l) => l && textvdf.getCI(l, 'path')).filter(Boolean).map((p) => path.normalize(p)); } catch { return []; }
}
/** The games Steam installed: [{ app, name, dir, bytes }]. ok(folder) says whether its drive answers. */
async function installed(steam, ok = async () => true) {
  const out = [], seen = new Set();
  for (const lib of await libraries(steam)) {
    if (!(await ok(lib))) continue;
    const at = path.join(lib, 'steamapps');
    for (const n of await fsp.readdir(at).catch(() => [])) {
      const id = /^appmanifest_(\d+)\.acf$/i.exec(n); if (!id || seen.has(id[1])) continue;
      try { const j = textvdf.getCI(textvdf.parse(await fsp.readFile(path.join(at, n), 'utf8')), 'AppState') || {}, bytes = Number(textvdf.getCI(j, 'SizeOnDisk')) || 0; if (bytes) { seen.add(id[1]); out.push({ app: id[1], name: String(textvdf.getCI(j, 'name') || ''), dir: path.join(at, 'common', String(textvdf.getCI(j, 'installdir') || '')), bytes }); } } catch { /* being written */ }
    }
  }
  return out;
}
module.exports = { bytesOf, installed };
