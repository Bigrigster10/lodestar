/* What Steam's store says about games: genres, how they're played, reviews, a description and screenshots. Asked for a hundred games
   at a time, and remembered for a month. `ask(endpoint, params)` answers what Steam's web API does. */
const fs = require('fs');
const { mostIn, waysOf } = require('./party');
const CDN = 'https://shared.steamstatic.com/store_item_assets/', DAY = 864e5;
const CAN = { 2: 'single', 1: 'multi', 49: 'multi', 36: 'multi', 20: 'multi', 9: 'coop', 38: 'coop', 48: 'coop', 39: 'couch', 37: 'couch', 24: 'couch', 28: 'pad', 53: 'vr', 54: 'vr', 31: 'vr' };
const ORDER = ['single', 'multi', 'coop', 'couch', 'pad', 'vr'];
const plain = (t) => String(t || '').replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (m, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[k]).trim().slice(0, 600);
const first = (l) => plain(Array.isArray(l) && l[0] && l[0].name).slice(0, 100) || undefined;

module.exports = ({ file, ask, may, changed, gap = 1500 }) => {
  let store = null, busy = false;
  const queue = new Set();
  const known = () => {
    if (!store) { try { store = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { /* none yet */ } store = { tags: {}, tagsAt: 0, games: {}, ...store }; }
    return store;
  };
  function keep(x) {
    const cats = x.categories || {}, r = (x.reviews || {}).summary_filtered || {}, b = x.basic_info || {}, s = x.screenshots || {}, can = new Set();
    for (const l of [cats.supported_player_categoryids, cats.controller_categoryids, cats.feature_categoryids]) for (const c of l || []) if (CAN[c]) can.add(CAN[c]);
    const adult = (x.content_descriptorids || []).some((d) => [1, 3, 4].includes(d)), own = new RegExp(`^steam/apps/${x.appid}/(?:[0-9a-f]+/)?ss_[0-9a-f]+\\.jpg(?:\\?t=\\d+)?$`);
    const p = waysOf([...(cats.supported_player_categoryids || []), ...(cats.feature_categoryids || [])], (x.tags || []).map((t) => t.tagid)), a = p.length ? mostIn(b.short_description) : {}, z = p.length ? mostIn(x.full_description_bbcode) : {}, m = ['all', 'couch', 'online'].map((k) => Math.max(a[k] || 0, z[k] || 0));
    if (!m[0] && !m[1] && p.includes('couch') && (x.tags || []).some((t) => t.tagid === 4840)) m[1] = 4;   // players tagged it "4 Player Local"
    return {
      v: 2, p, m: m.some(Boolean) ? m : undefined, at: Date.now(), t: (x.tags || []).slice().sort((a, c) => (c.weight || 0) - (a.weight || 0)).slice(0, 15).map((t) => t.tagid), c: ORDER.filter((k) => can.has(k)),
      n: r.review_count || 0, r: r.review_count ? r.percent_positive : undefined, l: plain(r.review_score_label).slice(0, 40) || undefined, d: (x.release || {}).original_release_date || (x.release || {}).steam_release_date || undefined,
      f: first(b.franchises), dev: first(b.developers), pub: first(b.publishers), text: plain(b.short_description) || undefined,
      s: [...(s.all_ages_screenshots || []), ...(adult ? [] : s.mature_content_screenshots || [])].filter((y) => own.test(y.filename)).sort((a, c) => (a.ordinal || 0) - (c.ordinal || 0)).slice(0, 8).map((y) => y.filename),
    };
  }
  async function pump() {
    if (busy) return;
    busy = true;
    const pause = () => new Promise((r) => setTimeout(r, gap));
    await pause();   // the whole library asks at once
    try {
      while (queue.size && may()) {
        const k = known();
        if (Date.now() - k.tagsAt > 30 * DAY) {
          const tags = ((await ask('IStoreService/GetTagList/v1', { language: 'english' })).response || {}).tags || [];
          if (tags.length) { k.tags = Object.fromEntries(tags.map((t) => [t.tagid, String(t.name).slice(0, 40)])); k.tagsAt = Date.now(); }
        }
        const ids = [...queue].slice(0, 100);
        const got = ((await ask('IStoreBrowseService/GetItems/v1', { input_json: JSON.stringify({ ids: ids.map((id) => ({ appid: Number(id) })), context: { language: 'english', country_code: 'US' },
          data_request: { include_tag_count: 20, include_reviews: true, include_basic_info: true, include_release: true, include_screenshots: true, include_full_description: true } }) })).response || {}).store_items || [];
        const by = new Map(got.map((x) => [String(x.appid), x]));
        for (const id of ids) { const x = by.get(id); k.games[id] = x && ((x.tags || []).length || x.basic_info) ? keep(x) : { at: Date.now(), none: true }; queue.delete(id); }
        await fs.promises.writeFile(file(), JSON.stringify(k)).catch(() => {});
        changed();
        if (queue.size) await pause();
      }
    } catch { /* no internet: asked again with the next look */ } finally { queue.clear(); busy = false; }
  }
  function get(id) {
    id = String(id || '');
    if (!/^\d+$/.test(id)) return null;
    const g = known().games[id];
    if ((!g || (!g.none && g.v !== 2) || Date.now() - g.at > (g.none ? 7 : 30) * DAY) && !queue.has(id)) { queue.add(id); pump(); }
    return g && !g.none ? g : null;
  }
  return {
    /** For the lists: { tags, can, score, votes, released, series, party: ways to play together, most: [players, on one screen, online] }, or null. Never waits. */
    of(id) {
      const g = get(id);
      return g && { tags: g.t.map((t) => known().tags[t]).filter(Boolean), can: g.c, score: g.r, votes: g.n, released: g.d, series: g.f, dev: g.dev, pub: g.pub, ...((g.p || []).length ? { party: g.p } : {}), ...(g.m ? { most: g.m } : {}) };
    },
    /** For a game's page: the rest. */
    more(id) {
      const g = get(id);
      const at = (f, size) => CDN + f.replace('.jpg', `.${size}.jpg`);
      return g && { text: g.text, dev: g.dev, pub: g.pub, label: g.l, shots: g.s.map((f) => ({ small: at(f, '600x338'), big: at(f, '1920x1080') })) };
    },
  };
};
