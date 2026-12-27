/* The Store page: games from Steam, GOG, Epic, Xbox and Game Pass, itch.io, and prices in more shops from CheapShark. Lodestar sells
   nothing and takes no part in it: every button leads to the shop's own page, in the browser.
   Only public lists are asked, without signing in. They learn the country (for prices), what you search for, and genre names. Answers are
   kept for an hour or more, and a shop that doesn't answer keeps what it had. `get(url, 'json' | 'text')` does the asking. */
const fs = require('fs');
const API = 'https://api.steampowered.com/', ART = 'https://shared.steamstatic.com/store_item_assets/', CLIP = 'https://video.akamai.steamstatic.com/store_trailers/', SHARK = 'https://www.cheapshark.com/', MS = 'https://displaycatalog.mp.microsoft.com/v7.0/';
const { mostIn, waysOf } = require('./party');
const HOUR = 3600e3, DAY = 24 * HOUR, PAGE = 48;
const CURRENCY = { US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', PL: 'PLN', CH: 'CHF', NO: 'NOK', SE: 'SEK', DK: 'DKK', BR: 'BRL', CN: 'CNY', ...Object.fromEntries('AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK'.split(' ').map((c) => [c, 'EUR'])) };
const ADULT = /\b(hentai|nsfw|porn\w*|sex|sexy|sexual|erotic\w*|lewd|futanari|milf|boobs|strip poker|adults? only|yandere|ecchi|eroge|nudity|naked)\b|\b18\s?\+|\br18\b/i, ADULT_TAG = /^(nsfw|hentai|erotic|sexual-content|nudity|adult)$/;
const plain = (t) => String(t || '').replace(/<[^>]*>/g, '').replace(/&(amp|lt|gt|quot|#39|apos);/g, (m, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" })[k]).replace(/\s+/g, ' ').trim();
const same = (n) => plain(n).toLowerCase().replace(/[™®©]/g, '').replace(/\s*[-–:]?\s*\b(standard edition|for windows|pc edition|xbox (one|series x\|s)( edition)?|game preview)\s*$/i, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const slug = (n) => same(n).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'game';
const pic = (u) => { const s = String(u || '').replace(/^\/\//, 'https://'); return /^https:\/\//.test(s) ? s : ''; };
const HOSTS = /^(store\.steampowered\.com|www\.gog\.com|store\.epicgames\.com|www\.xbox\.com|www\.cheapshark\.com|[a-z0-9-]+\.itch\.io)$/;
function linkOk(url) { try { const u = new URL(url); return u.protocol === 'https:' && !u.username && !u.port && HOSTS.test(u.hostname) && (u.hostname !== 'www.cheapshark.com' || u.pathname === '/redirect'); } catch { return false; } }

module.exports = ({ file, get, may, country, clock = Date.now }) => {
  let kept = null, saving = null; const running = new Map();
  const box = () => { if (!kept) { try { kept = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { /* none yet */ } if (!kept || kept.v !== 1) kept = { v: 1, of: {} }; } return kept.of; };
  const save = () => { clearTimeout(saving); saving = setTimeout(() => { const now = clock(), o = box(), keys = Object.keys(o).sort((a, b) => o[b].at - o[a].at); for (const [i, k] of keys.entries()) if (i > 60 || now - o[k].at > 7 * DAY) delete o[k]; fs.promises.writeFile(file(), JSON.stringify(kept)).catch(() => {}); }, 300); if (saving.unref) saving.unref(); };
  const cc = () => (/^[A-Z]{2}$/.test(country() || '') ? country() : 'US');
  /** An answer, from the last time when that's fresh enough, or when the shop doesn't answer. */
  async function once(key, keep, fn, store = true) {
    key = cc() + '/' + key; const o = box(), had = o[key];
    if (had && clock() - had.at < keep) return had.data;
    if (!may()) { if (had) return had.data; throw new Error('Turn on "Look things up online" in Settings to see the store.'); }
    if (running.has(key)) return running.get(key);
    const p = (async () => { try { const data = await fn(); o[key] = { at: clock(), data }; if (store) save(); return data; } catch (e) { if (had && clock() - had.at < 3 * DAY) return had.data; throw e; } finally { running.delete(key); } })();
    running.set(key, p); return p;
  }

  /* ---------- Steam ---------- */
  const steam = (path, input) => get(`${API}${path}?input_json=${encodeURIComponent(JSON.stringify(input))}`, 'json');
  const context = () => ({ language: 'english', country_code: cc() }), WANT = { include_assets: true, include_reviews: true, include_basic_info: true, include_release: true, include_tag_count: 8, include_screenshots: true, include_trailers: true };
  const tags = () => once('tags', 30 * DAY, async () => { const l = ((await get(API + 'IStoreService/GetTagList/v1?language=english', 'json')).response || {}).tags || []; if (!l.length) throw new Error('no tags'); return Object.fromEntries(l.map((t) => [t.tagid, String(t.name).slice(0, 40)])); });
  function fromSteam(x, names) {
    if (!x || !x.appid || !x.name || x.success === 2 || (x.type !== undefined && x.type !== 0)) return null;
    if ((x.content_descriptorids || []).some((d) => d === 3 || d === 4) || ADULT.test(x.name)) return null;
    const a = x.assets || {}, art = (f) => (f && a.asset_url_format ? ART + a.asset_url_format.replace('${FILENAME}', f) : ''), r = (x.reviews || {}).summary_filtered || {}, b = x.basic_info || {}, rel = x.release || {}, p = x.best_purchase_option, clip = (((x.trailers || {}).highlights || [])[0] || {}).microtrailer || [];
    const day = rel.steam_release_date || rel.original_release_date || 0, soon = rel.is_coming_soon || x.is_coming_soon;
    return {
      id: 'steam:' + x.appid, app: String(x.appid), name: plain(x.name), at: ['Steam'], url: `https://store.steampowered.com/app/${x.appid}/`, pic: art(a.main_capsule || a.header), cover: art(a.library_capsule), hero: art(a.library_hero), text: plain(b.short_description).slice(0, 500), dev: plain(((b.developers || [])[0] || {}).name),
      tags: (x.tags || []).slice().sort((m, n) => (n.weight || 0) - (m.weight || 0)).map((t) => names[t.tagid]).filter((t) => t && !/^(Sexual Content|Nudity|NSFW|Hentai|Mature)$/.test(t)).slice(0, 6), score: r.review_count >= 10 ? r.percent_positive : 0, votes: r.review_count || 0, label: plain(r.review_score_label), out: soon ? 0 : day,
      soon: soon ? plain(rel.custom_release_date_message) || (day ? new Date(day * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Coming soon') : '',
      shots: [...((x.screenshots || {}).all_ages_screenshots || [])].sort((m, n) => (m.ordinal || 0) - (n.ordinal || 0)).slice(0, 8).map((s) => ART + s.filename), clip: ((c) => (c ? CLIP + c.filename : ''))(clip.find((c) => c.type === 'video/webm') || clip[0]),
      price: x.is_free ? { free: true, now: 'Free', n: 0 } : p && p.formatted_final_price ? { now: p.formatted_final_price, n: Number(p.final_price_in_cents) / 100, ...(p.discount_pct ? { was: p.formatted_original_price, off: p.discount_pct } : {}) } : null,
    };
  }
  const clean = (l) => { const seen = new Set(); return l.filter((x) => x && !seen.has(x.id) && seen.add(x.id)); };
  const SORT = { top: [10, { released_only: true }], new: [20, { released_only: true }], soon: [10, { coming_soon_only: true }], sale: [10, { released_only: true, price_filters: { exclude_free_items: true, min_discount_percent: 20 } }], free: [10, { released_only: true, price_filters: { only_free_items: true } }], played: [30, { released_only: true }], tag: [10, { released_only: true }] };
  const query = (kind, ids = [], page = 0, count = PAGE) => once(`steam/${kind}/${ids.join('+')}/${page}/${count}`, HOUR, async () => {
    const [sort, f] = SORT[kind], names = await tags(), r = (await steam('IStoreQueryService/Query/v1', { query: { start: page * count, count, sort, filters: { type_filters: { include_games: true }, ...f, ...(ids.length ? { tagids_must_match: ids.map((t) => ({ tagids: [String(t)] })) } : {}) } }, context: context(), data_request: WANT })).response || {};
    if (!r.store_items) throw new Error('no answer'); return { items: clean(r.store_items.map((x) => fromSteam(x, names))), more: (page + 1) * count < ((r.metadata || {}).total_matching_records || 0) };
  });
  const byApp = (ids) => once('items/' + ids.join(), HOUR, async () => { const names = await tags(), r = (await steam('IStoreBrowseService/GetItems/v1', { ids: ids.map((id) => ({ appid: Number(id) })), context: context(), data_request: WANT })).response || {}; return clean((r.store_items || []).map((x) => fromSteam(x, names))); });
  /** Today's prices of these Steam games, asked anew. */
  const prices = async (ids) => { const names = await tags(), out = []; for (let i = 0; i < ids.length; i += 100) out.push(...(((await steam('IStoreBrowseService/GetItems/v1', { ids: ids.slice(i, i + 100).map((id) => ({ appid: Number(id) })), context: context(), data_request: WANT })).response || {}).store_items || []).map((x) => fromSteam(x, names))); return clean(out); };
  /* What Steam knows on top of that, for a game's own page. */
  const FEATURES = { 2: 'Single-player', 38: 'Online co-op', 39: 'Co-op on one screen', 48: 'LAN co-op', 36: 'Online PvP', 37: 'PvP on one screen', 47: 'LAN PvP', 20: 'MMO', 27: 'Cross-platform multiplayer', 44: 'Remote Play Together', 28: 'Full controller support', 18: 'Partial controller support', 53: 'VR supported', 54: 'VR only', 22: 'Achievements', 23: 'Cloud saves', 30: 'Steam Workshop', 62: 'Family Sharing', 61: 'HDR' }, ORDER = [2, 38, 39, 48, 36, 37, 47, 20, 27, 44, 28, 18, 53, 54, 22, 23, 30, 62, 61], AGES = { e: 'Everyone', e10: 'Everyone 10+', t: 'Teen', m: 'Mature 17+' };
  /** A description without its marks and pictures, as paragraphs. */
  const paras = (t) => String(t || '').replace(/\[(img|video|previewyoutube|table)\b[^\]]*\][\s\S]*?\[\/\1\]/gi, ' ').replace(/\[\*\]/g, '\n• ').replace(/\[\/?(p|h\d|list|olist|br|quote|hr)\b[^\]]*\]/gi, '\n').replace(/\[\/?[a-z*][^\]]*\]/gi, '').replace(/\{STEAM_[A-Z_]+\}\S*/g, '').split('\n').map(plain).filter((s) => s && s !== '•').join('\n').slice(0, 5000);
  const pageOf = (id) => once('page/' + id, DAY, async () => {
    const x = ((await steam('IStoreBrowseService/GetItems/v1', { ids: [{ appid: Number(id) }], context: context(), data_request: { include_basic_info: true, include_platforms: true, include_supported_languages: true, include_ratings: true, include_full_description: true, include_tag_count: 20 } })).response || {}).store_items || []; const y = x[0]; if (!y || !y.appid) return null;
    const c = y.categories || {}, ids = [...(c.supported_player_categoryids || []), ...(c.feature_categoryids || []), ...(c.controller_categoryids || [])], b = y.basic_info || {}, party = waysOf(ids), a = mostIn(b.short_description), z = mostIn(y.full_description_bbcode), most = Math.max(a.all, a.couch, a.online, z.all, z.couch, z.online), r = y.game_rating || {}, p = y.platforms || {}, first = (l) => plain(((l || [])[0] || {}).name), text = paras(y.full_description_bbcode);
    return { pub: first(b.publishers), series: (((l) => l.find((n) => same(y.name).includes(same(n))) || l.find((n) => !/^EA (Originals|Play)$/i.test(n)))((b.franchises || []).map((f) => plain(f.name)).filter((n) => same(n)))) || '', text: text === plain(b.short_description) ? '' : text, can: Object.keys(FEATURES).filter((k) => ids.includes(Number(k))).sort((m, n) => ORDER.indexOf(Number(m)) - ORDER.indexOf(Number(n))).map((k) => FEATURES[k]), most: party.length && most ? most : 0,
      deck: { 3: 'Verified', 2: 'Playable' }[p.steam_deck_compat_category] || '', langs: (y.supported_languages || []).filter((l) => l.supported).length, age: AGES[r.rating] || (/^\d+$/.test(r.rating) && Number(r.rating) ? r.rating + '+' : '') };
  });
  /** The same game on Steam, which has more to show than most shops. */
  const steamFind = (q) => once('find/' + q.toLowerCase(), HOUR, async () => { const names = await tags(), r = (await steam('IStoreQueryService/SearchSuggestions/v1', { search_term: q, max_results: 24, filters: { type_filters: { include_games: true } }, context: context(), data_request: WANT })).response || {}; return clean((r.store_items || []).map((x) => fromSteam(x, names))); });
  const tagIds = async (names) => { const t = Object.entries(await tags()); return names.map((n) => (t.find(([, x]) => x === n) || [])[0]).filter(Boolean); };

  /* ---------- the others ---------- */
  const fromGog = (x) => {
    if (!x || !x.title || ADULT.test(x.title) || [...(x.tags || []), ...(x.genres || [])].some((t) => ADULT_TAG.test(t.slug || ''))) return null;
    const p = x.price, n = p && p.finalMoney ? Number(p.finalMoney.amount) : 0, off = p && p.discount ? Math.abs(parseInt(p.discount, 10)) : 0;
    return { id: 'gog:' + x.id, name: plain(x.title), at: ['GOG'], url: linkOk(x.storeLink) ? x.storeLink : 'https://www.gog.com/en/game/' + encodeURIComponent(x.slug), pic: pic(x.coverHorizontal), cover: pic(x.coverVertical), hero: pic(x.galaxyBackgroundImage), text: '', dev: plain((x.developers || [])[0]), tags: (x.genres || []).map((g) => plain(g.name)).slice(0, 4), score: x.reviewsRating ? x.reviewsRating * 2 : 0, votes: 0, label: '', out: 0, soon: '',
      shots: (x.screenshots || []).slice(0, 8).map((s) => pic(s).replace('_{formatter}', '')).filter(Boolean), clip: '', price: !p ? null : n === 0 ? { free: true, now: 'Free', n: 0 } : { now: p.final, n, ...(off ? { was: p.base, off } : {}) } };
  };
  const gog = (key, more, count = 24, page = 1) => once(`gog/${key}/${count}/${page}`, HOUR, async () => { const r = await get(`https://catalog.gog.com/v1/catalog?limit=${count}&page=${page}&productType=in:game&countryCode=${cc()}&currencyCode=${CURRENCY[cc()] || 'USD'}&locale=en-US&${more}`, 'json'); if (!Array.isArray(r.products)) throw new Error('no answer'); return { items: clean(r.products.map(fromGog)), more: page * count < (r.productCount || 0) }; });
  const epic = () => once('epic', HOUR, async () => {
    const l = (await get(`https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=${cc()}&allowCountries=${cc()}`, 'json')).data.Catalog.searchStore.elements, img = (x, ...t) => pic((t.map((k) => (x.keyImages || []).find((i) => i.type === k)).find(Boolean) || {}).url);
    return l.map((x) => {
      const find = (k) => ((x.promotions || {})[k] || []).flatMap((p) => p.promotionalOffers || []).filter((o) => (o.discountSetting || {}).discountPercentage === 0).map((o) => [Date.parse(o.startDate) / 1000, Date.parse(o.endDate) / 1000]);
      const page = [...((x.catalogNs || {}).mappings || []), ...(x.offerMappings || [])].map((m) => m.pageSlug).find(Boolean) || (/^[\w-]+(\/home)?$/.test(x.productSlug || '') ? x.productSlug.replace(/\/home$/, '') : ''), was = ((x.price || {}).totalPrice || {});
      return ADULT.test(x.title) ? null : { id: 'epic:' + (page || slug(x.title)), name: plain(x.title), at: ['Epic'], url: page ? 'https://store.epicgames.com/en-US/p/' + encodeURIComponent(page) : 'https://store.epicgames.com/en-US/free-games', pic: img(x, 'OfferImageWide', 'DieselStoreFrontWide', 'featuredMedia'), cover: img(x, 'OfferImageTall', 'DieselStoreFrontTall', 'Thumbnail'), hero: img(x, 'OfferImageWide', 'DieselStoreFrontWide'), text: same(x.description) === same(x.title) ? '' : plain(x.description).slice(0, 500), dev: plain((x.seller || {}).name), tags: [], score: 0, votes: 0, label: '', out: 0, soon: '', shots: [], clip: '',
        price: { free: true, now: 'Free', n: 0, ...(was.originalPrice > 0 && was.fmtPrice ? { was: was.fmtPrice.originalPrice, off: 100 } : {}) }, when: [...find('promotionalOffers'), ...find('upcomingPromotionalOffers')] };
    }).filter((x) => x && x.when.length);
  });
  const money = (n, cur) => { try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).format(n); } catch { return `${n} ${cur}`; } };
  const sigl = (id) => once('sigl/' + id, 6 * HOUR, async () => { const l = (await get(`https://catalog.gamepass.com/sigls/v2?id=${id}&language=en-us&market=${cc()}`, 'json')).map((x) => x.id).filter((x) => /^[A-Z0-9]+$/i.test(x || '')); if (!l.length) throw new Error('no answer'); return l; });
  const NEW_PASS = 'f13cf6b4-57e6-4459-89df-6aec18cf0538', ALL_PASS = 'fdd9e2a7-0fee-49f6-ad69-4354098401ff';
  const products = (ids) => once('ms/' + ids.join(), 6 * HOUR, async () => clean(((await get(`${MS}products?bigIds=${ids.join()}&market=${cc()}&languages=en-us&fieldsTemplate=Browse&actionFilter=Browse`, 'json')).Products || []).map((x) => {
    const l = (x.LocalizedProperties || [])[0] || {}, img = (...t) => pic((t.map((k) => (l.Images || []).find((i) => i.ImagePurpose === k)).find(Boolean) || {}).Uri), pr = (x.DisplaySkuAvailabilities || []).flatMap((s) => s.Availabilities || []).map((a) => (a.OrderManagementData || {}).Price).find((p) => p && p.CurrencyCode && (p.ListPrice > 0 || p.MSRP > 0)), w = (u, q) => (u ? u + q : '');
    if (!l.ProductTitle || ADULT.test(l.ProductTitle) || (x.ProductType && x.ProductType !== 'Game') || /\b(add-?ons?|dlc|season pass|expansion pass)\b/i.test(l.ProductTitle)) return null; const hero = img('SuperHeroArt', 'TitledHeroArt', 'BoxArt');
    return { id: 'xbox:' + x.ProductId, name: plain(l.ProductTitle), at: ['Xbox'], url: `https://www.xbox.com/en-US/games/store/${slug(l.ProductTitle)}/${x.ProductId}`, pic: w(hero, '?q=85&w=616'), cover: w(img('Poster', 'BoxArt'), '?q=85&w=400'), hero: w(hero, '?q=85&w=1600'), text: plain(l.ShortDescription).slice(0, 500), dev: plain(l.DeveloperName), tags: [], score: 0, votes: 0, label: '', out: 0, soon: '', clip: '', shots: (l.Images || []).filter((i) => i.ImagePurpose === 'Screenshot').slice(0, 8).map((i) => pic(i.Uri) + '?q=85&w=1280'),
      price: pr ? { now: money(pr.ListPrice, pr.CurrencyCode), n: pr.ListPrice, ...(pr.MSRP > pr.ListPrice ? { was: money(pr.MSRP, pr.CurrencyCode), off: Math.round((1 - pr.ListPrice / pr.MSRP) * 100) } : {}) } : null };
  })));
  const suggest = (q) => once('suggest/' + q.toLowerCase(), 6 * HOUR, async () => ((await get(`${MS}productFamilies/autosuggest?market=${cc()}&languages=en-us&query=${encodeURIComponent(q)}&productFamilyNames=games`, 'json')).Results || []).flatMap((r) => r.Products || []).map((p) => ({ id: p.ProductId, name: plain(p.Title) })).filter((p) => /^[A-Z0-9]+$/i.test(p.id || '')).slice(0, 10), false);
  const itch = () => once('itch', 3 * HOUR, async () => {
    const x = await get('https://itch.io/feed/featured.xml', 'text'), out = [];
    for (const it of String(x).split('<item>').slice(1)) { const f = (n) => plain(((it.match(new RegExp(`<${n}>([\\s\\S]*?)</${n}>`)) || [])[1] || '').replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '')), url = f('link'), name = f('plainTitle') || f('title').replace(/\s*\[[^\]]*\]/g, ''), text = f('description'), p = f('price'); if (!name || !linkOk(url) || ADULT.test(name + ' ' + text)) continue; const n = Number(p.replace(/[^\d.]/g, '')) || 0;
      out.push({ id: 'itch:' + url.slice(8), name, at: ['itch.io'], url, pic: pic(f('imageurl')), cover: '', hero: '', text: text.slice(0, 500), dev: '', tags: [], score: 0, votes: 0, label: '', out: 0, soon: '', shots: [], clip: '', price: p ? (n ? { now: p, n, ...(cc() !== 'US' && p.startsWith('$') ? { usd: true } : {}) } : { free: true, now: 'Free', n: 0 }) : null }); }
    if (!out.length) throw new Error('no answer'); return out;
  });
  const sharks = () => once('sharks', 7 * DAY, async () => Object.fromEntries((await get(SHARK + 'api/1.0/stores', 'json')).map((s) => [s.storeID, plain(s.storeName).replace('Epic Games Store', 'Epic').replace('Uplay', 'Ubisoft')])));
  const dollars = (d) => ({ now: money(Number(d.salePrice ?? d.price), 'USD'), n: Number(d.salePrice ?? d.price), ...(Number(d.savings) > 0.5 ? { was: money(Number(d.normalPrice ?? d.retailPrice), 'USD'), off: Math.round(Number(d.savings)) } : {}), ...(cc() === 'US' ? {} : { usd: true }) });
  const dealUrl = (id) => SHARK + 'redirect?dealID=' + (/%/.test(id) ? id : encodeURIComponent(id));
  /** Good prices in shops that aren't shown on their own. */
  const deals = () => once('deals', HOUR, async () => {
    const at = await sharks(), l = (await get(SHARK + 'api/1.0/deals?pageSize=60&sortBy=DealRating&onSale=1&steamRating=75', 'json')).filter((d) => /^\d+$/.test(d.steamAppID || '') && !/^(1|7|25)$/.test(d.storeID) && at[d.storeID] && Number(d.salePrice) > 0), ids = [...new Set(l.map((d) => d.steamAppID))].slice(0, 24), info = new Map((ids.length ? await byApp(ids) : []).map((x) => [x.app, x]));
    return ids.map((id) => { const d = l.filter((y) => y.steamAppID === id).sort((a, b) => a.salePrice - b.salePrice)[0], x = info.get(id); return x && { ...x, price: dollars(d), at: [at[d.storeID]], url: dealUrl(d.dealID) }; }).filter(Boolean);
  });

  /* ---------- what the page asks for ---------- */
  /** The front page. `taste`: pairs of genres you like, for example [['RPG', 'Fantasy']]. */
  async function front(taste = []) {
    const missing = new Set(), now = clock() / 1000, t = taste.filter((x) => Array.isArray(x) && x.length && x.length < 4 && x.every((y) => typeof y === 'string')).slice(0, 3);
    let why = null; const soft = (shop, p) => p.catch((e) => { why = why || e; missing.add(shop); return null; });
    const [top, fresh, soon, sale, played, ep, passIds, good, gems, best, small, ...yours] = await Promise.all([
      ...['top', 'new', 'soon', 'sale', 'played'].map((k) => soft('Steam', query(k))), soft('Epic', epic().then((l) => Promise.all(l.map(async (x) => { if (!x.when.some(([a, b]) => a <= now && now < b)) return x; const s = (await steamFind(x.name).catch(() => [])).find((y) => same(y.name) === same(x.name)); return s ? { ...x, shots: s.shots, clip: s.clip, tags: s.tags, score: s.score, votes: s.votes, label: s.label, text: x.text || s.text, price: x.price.was || !s.price || s.price.free ? x.price : { ...x.price, was: s.price.was || s.price.now, off: 100 } } : x; })))), soft('Xbox', sigl(NEW_PASS).then((l) => products(l.slice(0, 20)))), soft('GOG', gog('sale', 'order=desc:trending&discounted=eq:true')), soft('GOG', gog('hits', 'order=desc:trending')), soft('CheapShark', deals()), soft('itch.io', itch()),
      ...t.map((x) => soft('Steam', tagIds(x).then((ids) => (ids.length === x.length ? query('tag', ids) : null))))]);
    const rows = [], put = (id, title, l, list) => { const items = l && l.filter((x) => x.pic); if (items && items.length) rows.push({ id, title, items, ...(list ? { list } : {}) }); }, of = (x) => (x ? x.items : null);
    const live = ep && ep.map((x) => ({ x, w: x.when.find(([a, b]) => a <= now && now < b) })).filter((y) => y.w).map(({ x, w }) => ({ ...x, until: w[1] })), next = ep && ep.map((x) => ({ x, w: x.when.find(([a]) => a > now) })).filter((y) => y.w).sort((a, b) => a.w[0] - b.w[0])[0];
    put('top', 'Top sellers', of(top), 'top'); put('free', 'Free right now', live); put('sale', 'Special offers', of(sale), 'sale'); yours.forEach((y, i) => put('you:' + i, 'Because you like ' + t[i].join(' and '), of(y), 'tag:' + t[i].join('+')));
    put('new', 'New and popular', of(fresh), 'new'); put('pass', 'New on PC Game Pass', passIds); put('deals2', 'Lowest prices in other shops', best); put('gog', 'On GOG, without copy protection', [...(of(good) || []), ...(of(gems) || [])].filter((x, i, l) => l.findIndex((y) => y.id === x.id) === i).slice(0, 36), 'gog'); put('soon', 'Coming soon', of(soon), 'soon'); put('itch', 'Small games on itch.io', small); put('played', 'What everybody is playing', of(played), 'played');
    if (!rows.length) throw /Look things up/.test((why || {}).message) ? why : new Error("The shops don't answer. Check your internet connection and try again.");
    return { rows, missing: [...missing], next: next ? { name: next.x.name, from: next.w[0], url: next.x.url } : null };
  }
  /** One list, a page at a time. kind: top, new, soon, sale, free, played, gog, or tag with its name (or two, with a +). */
  async function list(kind, tag = '', page = 0) {
    page = Math.max(0, Math.min(200, Math.floor(Number(page) || 0)));
    if (kind === 'gog') return gog('hits', 'order=desc:trending', PAGE, page + 1);
    if (kind === 'ids') { const ids = [...new Set(String(tag).split(',').filter((x) => /^\d{1,10}$/.test(x)))].slice(0, 100); return { items: ids.length ? await byApp(ids) : [], more: false }; }
    if (kind !== 'tag') { if (!SORT[kind]) throw new Error('There is no such list.'); return query(kind, [], page); }
    const names = String(tag).split('+').slice(0, 3), ids = await tagIds(names); if (ids.length !== names.length) throw new Error(`Steam has no genre called ${names.join(' and ')}.`);
    return query('tag', ids, page).then((r) => ({ ...r, page }));
  }
  /** The same game in several shops becomes one, with all of them in `at`. */
  function join(lists) {
    const by = new Map();
    for (const x of lists.flat()) { const k = same(x.name), had = by.get(k); if (!had) by.set(k, { ...x, at: [...x.at] }); else { for (const a of x.at) if (!had.at.includes(a)) had.at.push(a); if (x.price && !x.price.usd && (!had.price || x.price.n < had.price.n)) had.price = x.price; for (const f of ['pic', 'cover', 'hero', 'text']) if (!had[f]) had[f] = x[f]; } }
    return [...by.values()];
  }
  async function search(text) {
    const q = plain(text).slice(0, 60); if (q.length < 2) return { items: [] };
    let bad = 0, why = null; const soft = (p) => p.catch((e) => { bad++; why = e; return []; });
    const [a, b, c] = await Promise.all([
      soft(steamFind(q)),
      soft(gog('q:' + q.toLowerCase(), 'order=desc:score&query=like:' + encodeURIComponent(q), 24).then((r) => r.items)), soft(suggest(q).then((l) => (l.length ? products(l.map((p) => p.id)) : [])))]);
    if (bad === 3) throw /Look things up/.test(why.message) ? why : new Error("The shops don't answer. Check your internet connection and try again.");
    const want = same(q), rank = (x) => { const n = same(x.name); return n === want ? 0 : n.startsWith(want) ? 1 : n.includes(want) ? 2 : 3; };
    return { items: join([a, b, c]).map((x, i) => [x, rank(x), i]).sort((x, y) => x[1] - y[1] || x[2] - y[2]).map((x) => x[0]) };
  }
  /** Everything about one game, and where it's sold. `known`: what the page already has, for games that aren't on Steam. */
  async function game(id, known) {
    let item = null;
    if (/^steam:\d+$/.test(id)) item = (await byApp([id.slice(6)]))[0] || null;
    if (!item && known && known.id === id && typeof known.name === 'string' && linkOk(known.url)) item = known;
    if (!item) throw new Error("That game's page didn't load. Try again in a moment.");
    const name = item.name.replace(/[™®©]/g, ''), key = same(name), soft = (p) => p.catch(() => null);
    const [twin, g, x, pass] = await Promise.all([item.app ? null : soft(search(name).then((r) => r.items.find((y) => y.app && same(y.name) === key))), soft(gog('q:' + name.toLowerCase(), 'order=desc:score&query=like:' + encodeURIComponent(name), 8)), soft(suggest(name).then((l) => { const p = l.find((y) => same(y.name) === key); return p ? products([p.id]) : []; })), soft(sigl(ALL_PASS))]);
    if (twin && !item.app) item = { ...twin, ...Object.fromEntries(Object.entries(item).filter(([k, v]) => k === 'until' || (k === 'price' && v))), id: twin.id, app: twin.app, at: twin.at };
    const offers = [], add = (shop, y, more = {}) => { if (y && !offers.some((o) => o.shop === shop)) offers.push({ shop, url: y.url, price: y.price || null, ...more }); };
    const about = item.app ? soft(pageOf(item.app)) : null, own = item.app ? (await soft(byApp([item.app])) || [])[0] : null; if (own) { add('Steam', own); if (!item.shots.length) item = { ...own, ...item, shots: own.shots, clip: own.clip }; }
    if (known && known.until && linkOk(known.url)) add('Epic', known, { until: known.until });
    add('GOG', g && g.items.find((y) => same(y.name) === key)); const ms = x && x[0]; if (ms) add('Xbox', ms, { pass: !!pass && pass.includes(ms.id.slice(5)) });
    let low = null;
    if (item.app) {
      const at = await soft(sharks()), s = at && await soft(once('shark/' + item.app, HOUR, async () => { const f = (await get(`${SHARK}api/1.0/games?steamAppID=${item.app}`, 'json'))[0]; return f ? get(`${SHARK}api/1.0/games?id=${encodeURIComponent(f.gameID)}`, 'json') : {}; }, false));
      for (const d of (s && s.deals) || []) if (at[d.storeID] && !/^(1|7)$/.test(d.storeID)) add(at[d.storeID], { url: dealUrl(d.dealID), price: Number(d.price) ? dollars(d) : { free: true, now: 'Free', n: 0 } });
      const c = s && s.cheapestPriceEver; if (c && Number(c.price) > 0) low = { now: money(Number(c.price), 'USD'), at: c.date, ...(cc() === 'US' ? {} : { usd: true }) };
    }
    const more = item.app ? await about : null;
    if (!offers.length) add(item.at[0], item);
    const cost = (o) => (!o.price ? 1e9 : o.price.usd ? 1e6 + o.price.n : o.price.n); offers.sort((a, b) => cost(a) - cost(b));
    if (offers.length > 1 && cost(offers[0]) < 1e6 && cost(offers[1]) > cost(offers[0])) offers[0].best = true;
    return { item, offers: offers.filter((o) => linkOk(o.url)), low, ...(more ? { more } : {}) };
  }
  return { front, list, search, game, prices };
};
module.exports.linkOk = linkOk;
