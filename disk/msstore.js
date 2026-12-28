'use strict';
/* What Microsoft's store says about its apps: pictures, a description, screenshots, who made it. It also still knows those that
   aren't sold any more. Asked for one app at a time, by its family, and remembered for a month. */
const fs = require('fs');
const API = 'https://displaycatalog.mp.microsoft.com/v7.0/products/lookup?', DAY = 864e5, FAMILY = /^[A-Za-z0-9.-]{3,50}_[a-z0-9]{13}$/;
const plain = (t, n = 600) => String(t || '').replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (m, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[k]).trim().slice(0, n);
const TAGS = [[/racing/i, 'Racing'], [/action/i, 'Action'], [/adventure/i, 'Adventure'], [/shooter/i, 'Shooter'], [/sports/i, 'Sports'], [/strategy/i, 'Strategy'], [/simulation/i, 'Simulation'], [/role.?playing/i, 'RPG'], [/puzzle/i, 'Puzzle'], [/platformer/i, 'Platformer'], [/fighting/i, 'Fighting'], [/family/i, 'Family Friendly'], [/card|board/i, 'Board Game']];
const CAN = [['single', /^SinglePlayer$/i], ['multi', /Multi-?Player$/i], ['coop', /Coop$/i], ['couch', /Local(Coop|Multi-?Player)$/i]];

/** get(url) -> what's there, read. may() -> may anybody be asked? changed() there's something new */
module.exports = ({ file, get, may, changed = () => {}, gap = 700 }) => {
  let store = null, line = Promise.resolve();
  const asking = new Map();
  const known = () => { if (!store) { try { store = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { /* none yet */ } if (!store || typeof store !== 'object') store = {}; } return store; };
  const fresh = (e) => e && Date.now() - e.at < (e.none ? 7 : 30) * DAY;

  function keep(p) {
    const l = ((p || {}).LocalizedProperties || [])[0] || {}, pr = (p || {}).Properties || {};
    if (!l.ProductTitle || (p.ProductType && p.ProductType !== 'Game')) return { at: Date.now(), none: true };
    const all = (kind) => (l.Images || []).filter((i) => i.ImagePurpose === kind && /^\/\/store-images\.s-microsoft\.com\/image\/[\w.-]+$/.test(i.Uri || '')).map((i) => 'https:' + i.Uri), one = (...kinds) => kinds.map((k) => all(k)[0]).find(Boolean);
    const out = Date.parse(((p.MarketProperties || [])[0] || {}).OriginalReleaseDate || ''), has = (pr.Attributes || []).map((a) => String(a.Name)), kind = [pr.Category, ...(pr.Categories || [])].join(' ');
    return { at: Date.now(), name: plain(l.ProductTitle, 120), cover: one('Poster', 'BrandedKeyArt'), hero: one('SuperHeroArt', 'TitledHeroArt'), wide: one('TitledHeroArt', 'SuperHeroArt'),
      text: plain(l.ShortDescription) || plain(l.ProductDescription) || undefined, dev: plain(l.DeveloperName, 100) || undefined, pub: plain(l.PublisherName, 100) || undefined, d: out > 0 ? Math.floor(out / 1000) : undefined,
      t: TAGS.filter(([re]) => re.test(kind)).map((x) => x[1]), c: CAN.filter(([, re]) => has.some((n) => re.test(n))).map((x) => x[0]), s: all('Screenshot').slice(0, 8) };
  }
  /** What's known about an app, asked for when it isn't known yet. null when there's nothing. */
  function find(family) {
    family = String(family || '');
    const had = FAMILY.test(family) ? known()[family] : { at: Date.now(), none: true };
    if (fresh(had) || !may()) return Promise.resolve(had && !had.none ? had : null);
    if (!asking.has(family)) {
      const job = line.then(async () => {
        if (!may()) return null;   // switched off while it was waiting for its turn
        const said = await get(`${API}alternateId=PackageFamilyName&value=${encodeURIComponent(family)}&market=US&languages=en-us&fieldsTemplate=Details`);
        if (!said || !Array.isArray(said.Products)) return null;
        const e = known()[family] = keep(said.Products[0]);
        await fs.promises.writeFile(file(), JSON.stringify(known())).catch(() => {});
        changed();
        return e.none ? null : e;
      }).catch(() => (had && !had.none ? had : null)).finally(() => asking.delete(family));   // no internet: asked again with the next look
      asking.set(family, job);
      line = job.then(() => new Promise((r) => setTimeout(r, gap)));
    }
    return asking.get(family);
  }
  const at = (u, w) => (u ? `${u}?q=90&w=${w}` : undefined);
  const now = (family) => { if (!FAMILY.test(String(family || ''))) return null; const e = known()[family]; if (!fresh(e)) find(family); return e && !e.none ? e : null; };
  const pictures = (e) => (e && (e.cover || e.hero) ? { cover: at(e.cover, 720), thumb: at(e.cover, 400), hero: at(e.hero, 1920), wide: at(e.wide, 920), release: e.d } : null);
  return {
    find,
    /** Its pictures: { cover, thumb, hero, wide, release }, or null. Never waits. */
    art: (family) => pictures(now(family)),
    artLater: async (family) => pictures(await find(family)),
    /** For the lists, like storefacts.js says it of a Steam game. Never waits. */
    of: (family) => { const e = now(family); return e && { tags: e.t, can: e.c, votes: 0, released: e.d, dev: e.dev, pub: e.pub }; },
    /** For a game's page: the rest. */
    more: (family) => { const e = now(family); return e && { text: e.text, dev: e.dev, pub: e.pub, shots: e.s.map((u) => ({ small: at(u, 600), big: at(u, 1920) })) }; },
  };
};
