/* The pictures Steam itself shows in its library: cover, banner, logo and icon. Steam keeps those of your games on this PC, so they
   are there at once and without the internet. The store is asked for the others, a hundred at a time, and what it says is remembered. */
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const CDN = 'https://shared.steamstatic.com/', DAY = 864e5, HASH = '[0-9a-f]{40}';
const href = (p) => pathToFileURL(p).href.replace(/'/g, '%27');   // it ends up inside url('…')
const FILES = { 'library_600x900.jpg': 'thumb', 'library_capsule.jpg': 'thumb', 'library_hero.jpg': 'hero', 'logo.png': 'logo', 'header.jpg': 'wide', 'library_header.jpg': 'wide' };
const PART = new RegExp(`^(?:[0-9a-z]+/)?[a-z0-9_]+\\.(?:jpg|png)$`, 'i'), ICON = new RegExp(`^${HASH}$`);

/**
 * folder()   Steam's folder, or null when it can't be read now
 * ask(ids)   what the store has for these App IDs: [{ appid, assets }]
 * may()      whether it may be asked
 * changed()  there are new pictures
 */
module.exports = ({ file, folder, ask, may, changed, gap = 1500 }) => {
  let here = new Map(), looked = 0, looking = null, home = '', store = null, busy = false;
  const queue = new Set();
  const known = () => { if (!store) { try { store = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { store = {}; } } return store; };
  const pause = () => new Promise((r) => setTimeout(r, gap));

  async function picturesIn(dir) {
    const got = {}, list = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const f of list) if (f.isFile()) { if (FILES[f.name]) got[FILES[f.name]] = path.join(dir, f.name); else if (new RegExp(`^${HASH}\\.jpg$`).test(f.name)) got.icon = path.join(dir, f.name); }
    for (const d of list) if (d.isDirectory()) for (const f of await fs.promises.readdir(path.join(dir, d.name)).catch(() => [])) if (FILES[f]) got[FILES[f]] = path.join(dir, d.name, f);   // the newer place counts more
    return got;
  }
  /** Looks through Steam's pictures again, a quarter of an hour after the last time at the earliest. */
  function look() {
    if (looking || (looked && Date.now() - looked < 9e5)) return looking;
    return looking = (async () => {
      const steam = await folder(), next = new Map();
      if (steam) {
        home = path.join(steam, 'appcache', 'librarycache');
        const ids = (await fs.promises.readdir(home).catch(() => [])).filter((n) => /^\d+$/.test(n));
        for (let i = 0; i < ids.length; i += 40) await Promise.all(ids.slice(i, i + 40).map(async (id) => { const g = await picturesIn(path.join(home, id)); if (Object.keys(g).length) next.set(id, g); }));
      }
      const say = (m) => JSON.stringify([...m]), news = say(next) !== say(here);
      here = next; const first = !looked; looked = Date.now();
      if (news || first) changed();
    })().catch(() => { looked = Date.now(); }).finally(() => { looking = null; });
  }

  function online(id) {
    const a = known()[id];
    if ((!a || Date.now() - a.at > (a.none ? 7 : 30) * DAY) && looked && !queue.has(id)) { queue.add(id); pump(); }
    if (!a || a.none) return {};
    const at = (f) => (f ? `${CDN}store_item_assets/steam/apps/${id}/${f}?t=${a.t}` : null);
    return { thumb: at(a.cover), cover: at(a.big || a.cover), hero: at(a.hero), wide: at(a.wide), icon: a.icon ? `${CDN}community_assets/images/apps/${id}/${a.icon}.jpg` : null,
      logo: a.hero ? `${CDN}store_item_assets/steam/apps/${id}/logo.png` : null };   // the store doesn't mention the logo, but it's there for nearly all
  }
  async function pump() {
    if (busy) return;
    busy = true;
    await pause();   // the whole library asks at once
    try {
      while (queue.size && may()) {
        const ids = [...queue].slice(0, 100);
        const said = new Map((await ask(ids)).map((x) => [String(x.appid), x.assets || {}]));
        for (const id of ids) {
          const a = said.get(id) || {}, ok = (f) => (PART.test(String(f || '')) ? f : undefined);
          const e = { at: Date.now(), t: Number((/[?&]t=(\d+)/.exec(a.asset_url_format || '') || [])[1]) || 0, cover: ok(a.library_capsule), big: ok(a.library_capsule_2x), hero: ok(a.library_hero), wide: ok(a.header), icon: ICON.test(a.community_icon || '') ? a.community_icon : undefined };
          known()[id] = String(a.asset_url_format || '').startsWith(`steam/apps/${id}/`) && (e.cover || e.hero || e.wide) ? e : { at: Date.now(), none: true };
          queue.delete(id);
        }
        await fs.promises.writeFile(file(), JSON.stringify(known())).catch(() => {});
        changed();
        if (queue.size) await pause();
      }
    } catch { /* no internet: asked again with the next look */ } finally { queue.clear(); busy = false; }
  }

  return {
    look,
    /** What there is for an App ID: { thumb, cover, hero, logo, icon, wide }, each an address or missing. Never waits. */
    of(id) {
      id = String(id || '');
      if (!/^\d+$/.test(id)) return {};
      const mine = here.get(id) || {}, out = Object.fromEntries(Object.entries(mine).map(([k, p]) => [k, href(p)]));
      if (out.thumb) out.cover = out.thumb;
      const more = mine.thumb && mine.hero ? {} : online(id);
      for (const [k, v] of Object.entries(more)) if (v && !out[k]) out[k] = v;
      return out;
    },
    /** Is this file one of Steam's pictures? */
    has: (p) => !!home && path.resolve(p).toLowerCase().startsWith(home.toLowerCase() + path.sep) && /\.(jpg|png)$/i.test(p),
    again() { looked = 0; look(); },
    forget() { store = {}; },
  };
};
