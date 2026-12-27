'use strict';
/*
  Your screenshots: the ones Steam, the Xbox Game Bar, NVIDIA and AMD made of your games. Only pictures those programs named
  themselves count, so your own photos and videos are never in the list.
*/
const fsp = require('fs/promises'), path = require('path'), textvdf = require('../adder/textvdf');

const PIC = /\.(png|jpe?g|webp)$/i, WHEN = /[\s_]+(?:screenshot\s+)?\d{1,4}[-_.]\d{1,2}[-_.]\d{1,4}(?:\s+-\s+|[\s-]+)\d{1,2}[-_.]\d{2}(?:[-_.]\d{2}){0,2}(?:\s*[ap]m)?(?:\s*\(\d+\))?$/i;
const names = (d) => fsp.readdir(d).catch(() => []), dirs = async (d) => (await fsp.readdir(d, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory()).map((e) => e.name);
/** "Halo 3 2025-05-10 22-37-12.png" -> "Halo 3", or '' when there is no date in it. */
function titleOf(file) {
  const base = path.basename(file).replace(/\.[^.]+$/, ''), m = WHEN.exec(base);
  return m ? base.slice(0, m.index).replace(/[\u00ae\u2122\u00a9]/g, '').trim() : '';
}
async function stamp(file) { try { return Math.floor((await fsp.stat(file)).mtimeMs / 1000); } catch { return 0; } }

async function fromSteam(steam) {
  const out = [];
  for (const user of await dirs(path.join(steam, 'userdata'))) {
    const at = path.join(steam, 'userdata', user, '760'), apps = await dirs(path.join(at, 'remote'));
    if (!apps.length) continue;
    let own = {}; try { const j = textvdf.parse(await fsp.readFile(path.join(at, 'screenshots.vdf'), 'utf8')) || {}; own = textvdf.getCI(textvdf.getCI(j, 'screenshots') || j, 'shortcutnames') || {}; } catch { /* no shortcuts, then */ }
    for (const app of apps) {
      const dir = path.join(at, 'remote', app, 'screenshots'), small = new Set(await names(path.join(dir, 'thumbnails')));
      for (const n of await names(dir)) {
        if (!PIC.test(n)) continue;
        const file = path.join(dir, n), d = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/.exec(n);
        out.push({ file, thumb: small.has(n) ? path.join(dir, 'thumbnails', n) : '', app, name: String(own[app] || ''), at: d ? Math.floor(new Date(+d[1], d[2] - 1, +d[3], +d[4], +d[5], +d[6]) / 1000) : await stamp(file) });
      }
    }
  }
  return out;
}
async function fromVideos(videos) {
  const out = [], look = async (dir) => { for (const n of await names(dir)) { const name = PIC.test(n) && titleOf(n); if (name) out.push({ file: path.join(dir, n), thumb: '', app: '', name, at: await stamp(path.join(dir, n)) }); } };
  for (const d of await dirs(videos)) { await look(path.join(videos, d)); if (/relive/i.test(d)) for (const x of await dirs(path.join(videos, d))) await look(path.join(videos, d, x)); }
  return out;
}
/** -> [{ file, thumb, app: Steam's number or '', name, at }], newest first */
async function find({ steam, videos }) {
  return [...(steam ? await fromSteam(steam) : []), ...(videos ? await fromVideos(videos) : [])].sort((a, b) => b.at - a.at);
}
module.exports = { find, titleOf };
