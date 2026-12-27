/* How long you played in one year. Steam and Lodestar only count totals, so the totals are written down once a day, and the last ones of a
   year stay (years.json). A year's hours are what came on top of the year before. Nothing is made up: without last year's totals there are none. */
const fs = require('fs'), DAY = 864e5;
const clean = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => Number.isFinite(v) && v > 0).map(([k, v]) => [k, Math.round(v)]));
/* o: file(), now(), totals() = { steam: { app: seconds } or null when Steam can't be read, local: { folder: seconds }, rom: { id: seconds } } */
module.exports = (o) => {
  let kept = null;
  const have = () => { if (!kept) { try { kept = JSON.parse(fs.readFileSync(o.file(), 'utf8')); } catch { kept = {}; } if (!kept || typeof kept !== 'object' || Array.isArray(kept)) kept = {}; } return kept; };
  const totals = () => { const t = o.totals(), out = { at: o.now() }; for (const k of ['steam', 'local', 'rom']) if (t[k]) out[k] = clean(t[k]); return out; };
  /** Once a day, or as soon as Steam's totals are there. */
  function note() {
    const y = new Date(o.now()).getFullYear(), all = have(), was = all[y], t = totals();
    if (was && o.now() - was.at < DAY && (was.steam || !t.steam)) return false;
    if (was && was.steam && !t.steam) t.steam = was.steam;   // Steam couldn't be read this time
    all[y] = t;
    try { const f = o.file(); fs.writeFileSync(f + '.new', JSON.stringify(all)); fs.renameSync(f + '.new', f); } catch { /* tomorrow, then */ }
    return true;
  }
  /** { 'steam:10': seconds, ... } for one year, or null when nobody wrote down where it started. */
  function hours(y) {
    y = Number(y); const all = have(), from = all[y - 1], to = y === new Date(o.now()).getFullYear() ? totals() : all[y];
    if (!from || !to || from.at < new Date(y, 0, 1).getTime() - 21 * DAY) return null;
    const out = {};
    for (const k of ['steam', 'local', 'rom']) if (from[k] && to[k]) for (const [id, v] of Object.entries(to[k])) { const d = v - (from[k][id] || 0); if (d >= 60) out[`${k}:${id}`] = d; }
    return out;
  }
  return { note, hours };
};
