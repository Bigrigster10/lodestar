/* The Store tab: games from Steam, GOG, Epic, Xbox, itch.io and more, with links to the shops. Lodestar sells nothing.
 * The lists come from the main process (disk/shops.js). Big picture mode (big.js) shows the same data through Shop.
 *
 *   Shop.show()          the tab was opened
 *   Shop.open(id)        a game's page         Shop.find(text)   a search
 *   Shop.changed()       your library or your wishlist changed
 */
window.Shop = (() => {
  'use strict';
  const GENRES = ['Action', 'RPG', 'Adventure', 'Strategy', 'Shooter', 'Racing', 'Simulation', 'Horror', 'Open World', 'Survival', 'Sports', 'Puzzle', 'Platformer', 'Roguelike', 'Souls-like', 'Metroidvania', 'City Builder', 'Cozy', 'Story Rich', 'Co-op', 'Local Multiplayer', 'Indie', 'Anime', 'Retro'];
  const LISTS = { top: 'Top sellers', new: 'New and popular', soon: 'Coming soon', sale: 'Special offers', free: 'Free to play', played: 'What everybody is playing', gog: 'On GOG, without copy protection' };
  const TABS = [['new', 'New and popular'], ['top', 'Top sellers'], ['soon', 'Coming soon'], ['sale', 'Special offers']];
  const keep = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} return null; };
  const known = new Map(), lists = new Map(), games = new Map();
  let front = null, frontAt = 0, busy = null, stack = [{ v: 'front' }], tab = 'new', spot = 0, turn = 0, clipSoon = 0, asked = 0;
  const el = () => $('storev'), top = () => stack[stack.length - 1];

  /* ---------- the data, also for big picture mode ---------- */
  const note = (items) => { for (const x of items) if (!known.has(x.id)) known.set(x.id, x); return items; };
  /** Two pairs of genres you play a lot. Only these words are sent, and nothing about your games. */
  function taste() {
    const n = new Map(); for (const [g, w] of lTaste().loved.slice(0, 40)) { const t = lTags(g).filter((x) => LGENRES.has(x)).slice(0, 4); for (let a = 0; a < t.length; a++) for (let b = a + 1; b < t.length; b++) { const k = [t[a], t[b]].sort().join('+'); n.set(k, (n.get(k) || 0) + w); } }
    const out = []; for (const [k] of [...n].sort((a, b) => b[1] - a[1])) { const p = k.split('+'); if (out.length < 2 && !out.some((x) => x.some((y) => p.includes(y)))) out.push(p); } return out;
  }
  async function load(again) {
    if (front && !again && Date.now() - frontAt < 3600e3) return front;
    if (busy) return busy;
    busy = (async () => { try { front = await call(window.api.shopFront(taste())); frontAt = Date.now(); for (const r of front.rows) note(r.items); return front; } finally { busy = null; } })(); return busy;
  }
  async function list(kind, tag = '', page = 0) { const k = `${kind}/${tag}/${page}`, had = lists.get(k); if (had && Date.now() - had.at < 3600e3) return had.r; const r = kind === 'find' ? await call(window.api.shopFind(tag)) : await call(window.api.shopList(kind, tag, page)); note(r.items); lists.set(k, { r, at: Date.now() }); return r; }
  async function game(id) { const had = games.get(id); if (had && Date.now() - had.at < 3600e3) return had.r; const r = await call(window.api.shopGame(id, known.get(id) || wishes().find((w) => w.id === id) || null)); games.set(id, { r, at: Date.now() }); known.set(id, { ...(known.get(id) || {}), ...r.item, id }); return r; }
  let ownOf = null, own = null;
  /** The game in your library, or null. */
  function mine(x) {
    const l = lEvery(); if (ownOf !== l) { ownOf = l; own = new Map(); for (const g of l) if (!g.sys) { const n = sameName(g.name); if (n && !own.has(n)) own.set(n, g); const id = lSteamId(g); if (id) own.set('app:' + id, g); } }
    return (x.app && own.get('app:' + x.app)) || own.get(sameName(x.name)) || null;
  }
  const wishes = () => S.prefs.wishes || [], wished = (id) => wishes().some((w) => w.id === id);
  const slim = (x) => ({ id: x.id, app: x.app, name: x.name, at: x.at, url: x.url, pic: x.pic, cover: x.cover, hero: x.hero, tags: x.tags, shots: [], price: x.price });
  function wish(id) {
    const is = wished(id), x = known.get(id); if (!is && !x) return is;
    setPref({ wishes: is ? wishes().filter((w) => w.id !== id) : [{ ...slim(x), added: Math.floor(Date.now() / 1000) }, ...wishes()].slice(0, 300) }); return !is;
  }
  /** The wishlist with today's prices, as far as Steam has them. */
  async function wishlist() { const l = wishes(), apps = l.filter((w) => w.app).map((w) => w.app).slice(0, 100), now = apps.length ? await list('ids', apps.join()).catch(() => null) : null, by = new Map((now ? now.items : []).map((x) => [x.id, x])); return note(l.map((w) => ({ ...w, ...(by.get(w.id) || {}) }))); }
  /** For the Library: what you want and don't have, what's on sale first. Asks for today's prices once an hour, and says so when they're there. */
  let sale = null, saleOf = '', saleAt = 0;
  function onSale() {
    const l = wishes(), k = l.map((w) => w.id).join(); if (!l.length || S.prefs.lookups === false) return [];
    if (saleOf !== k || Date.now() - saleAt > 3600e3) { saleOf = k; saleAt = Date.now(); wishlist().then((r) => { sale = r; if (V.cur === 'lib') renderLib(); }).catch(() => {}); }
    const has = new Set(l.map((w) => w.id)), now = sale ? [...sale.filter((x) => has.has(x.id)), ...l.filter((w) => !sale.some((x) => x.id === w.id))] : l;
    return now.filter((x) => !mine(x)).sort((a, b) => ((b.price && b.price.off) || 0) - ((a.price && a.price.off) || 0));
  }
  function goWish() { stack = [{ v: 'front' }, { v: 'wish' }]; if (V.cur !== 'store') go('store'); else render(); }
  /** Puts what's on your Steam wishlist on this one. What you took off here before comes back; that's what the button is for. */
  async function fromSteam() {
    const l = await call(window.api.steamWishes()), have = new Set(wishes().map((w) => w.id)), add = l.filter((x) => !have.has(x.id)); note(l);
    if (add.length) setPref({ wishes: [...wishes(), ...add.map((x) => ({ ...slim(x), added: Math.floor(Date.now() / 1000) }))].slice(0, 300) });
    return [add.length, l.length];
  }
  const when = (t) => new Date(t * 1000).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  /** The big ones: a mix of what's free, made for your taste, cheaper than usual and new. */
  function spots(f = front) {
    const row = (id) => ((f.rows.find((r) => r.id === id) || {}).items || []), out = [], add = (l, n, why) => { for (const x of l) { if (n <= 0) return; if (!x.pic || mine(x) || out.some((o) => o.x.id === x.id || sameName(o.x.name) === sameName(x.name))) continue; out.push({ x, why: why(x) }); n--; } };
    add(row('free'), 2, (x) => `Free on ${x.at[0]} until ${when(x.until)}`); for (const r of f.rows) if (r.id.startsWith('you:')) add(r.items, 2, () => r.title);
    add(row('sale').filter((x) => x.score >= 80), 3, (x) => `${x.price.off}% off right now`); add(row('new').filter((x) => x.score >= 75 || !x.score), 2, () => 'New and popular'); add(row('top'), 1, () => 'A top seller'); add(row('pass'), 1, () => 'New on PC Game Pass'); add(row('soon'), 1, (x) => `Coming ${/^\w+ \d+, \d+$/.test(x.soon) ? 'on ' + x.soon : 'soon'}`);
    const free = out.filter((o) => o.x.until), rest = out.filter((o) => !o.x.until), mix = []; for (let i = 0; rest.length; i++) mix.push(rest.splice((i * 3) % rest.length, 1)[0]); return [...free, ...mix];
  }

  /* ---------- pieces ---------- */
  const hide = () => keep('shopHide') === 'on';
  const price = (p) => (!p ? '' : p.free && !p.was ? '<span class="spr"><b>Free</b></span>' : `<span class="spr${p.off ? ' off' : ''}">${p.off ? `<em>-${p.off}%</em>` : ''}<span>${p.was ? `<s>${esc(p.was)}</s>` : ''}<b>${esc(p.now)}${p.usd ? ' <small>US</small>' : ''}</b></span></span>`);
  const pics = (x) => [x.pic, x.hero, x.shots && x.shots[0], x.cover].filter(Boolean);
  const pic = (x, cls = '') => `<span class="spic ${cls}" style="--h:${hue(x.name)}">${pics(x)[0] ? `<img src="${esc(pics(x)[0])}" alt="" loading="lazy" decoding="async">` : ''}<i>${esc(x.name)}</i></span>`;
  const wishBtn = (x) => { const is = wished(x.id); return `<button type="button" class="swish${is ? ' on' : ''}" data-wish="${esc(x.id)}" aria-pressed="${is}" aria-label="${is ? 'Take off' : 'Put on'} your wishlist: ${esc(x.name)}" title="${is ? 'On your wishlist' : 'Put on your wishlist'}">${icon('star')}</button>`; };
  const card = (x) => { const g = mine(x); return `<div class="scard${g ? ' have' : ''}" data-g="${esc(x.id)}"><button type="button" class="sopen" data-open="${esc(x.id)}">${pic(x)}<b class="sname">${esc(x.name)}</b>${x.tags.length || x.score ? `<span class="skind"><span>${esc(x.tags.slice(0, 2).join(', '))}</span>${x.score ? `<em class="${tone(x.score)}" title="${esc(x.label)}">${x.score}%</em>` : ''}</span>` : ''}<span class="sline"><span class="sfrom">${g ? `${icon('check')}In your library` : esc(x.soon || (x.until ? 'Until ' + when(x.until) : x.at.join(', ')))}</span>${x.soon && !x.price ? '' : price(x.price)}</span></button>${wishBtn(x)}</div>`; };
  const nextCard = (x) => `<div class="scard snextc"><span>${icon('star')}<small>Free next on Epic</small><b class="snext">${esc(x.name)}</b><small>From ${esc(when(x.from))}</small></span></div>`;
  const shown = (l) => (hide() ? l.filter((x) => !mine(x)) : l);
  function shelf(r) {
    const l = r.id.startsWith('you:') ? r.items.filter((x) => !mine(x)) : shown(r.items); if (!l.length) return '';
    return `<section class="sshelf" data-row="${esc(r.id)}"><header><h2>${esc(r.title)}</h2>${r.list ? `<button type="button" class="smore" data-list="${esc(r.list)}">See all</button>` : ''}<span class="sarrows"${l.length < (r.id === 'free' ? 3 : 5) ? ' hidden' : ''}><button type="button" data-page="-1" aria-label="Back: ${esc(r.title)}">${icon('chev-left')}</button><button type="button" data-page="1" aria-label="Further: ${esc(r.title)}">${icon('chev-left')}</button></span></header><div class="slane">${l.slice(0, 30).map(card).join('')}${r.id === 'free' && front.next ? nextCard(front.next) : ''}</div></section>`;
  }
  const spotHtml = (s) => { const { x, why } = s, shots = (x.shots || []).slice(0, 4); return `<button type="button" class="sspot" data-open="${esc(x.id)}" aria-label="${esc(x.name)}"><span class="sbig">${pic(x)}${shots.map((u) => `<img class="sover" data-src="${esc(u)}" alt="">`).join('')}</span><span class="sside"><b>${esc(x.name)}</b>${shots.length ? `<span class="sthumbs">${shots.map((u, i) => `<img src="${esc(u.replace(/(\/ss_[^/]*)\.jpg/, (m, a) => (/\.\d+x\d+$/.test(a) ? m : a + '.600x338.jpg')))}" data-shot="${i}" alt="" loading="lazy" decoding="async">`).join('')}</span>` : `<span class="stext">${esc(x.text || '')}</span>`}<strong>${esc(why)}</strong><span class="stags">${(x.tags || []).slice(0, 4).map((t) => `<i>${esc(t)}</i>`).join('')}</span>${price(x.price)}</span></button>`; };
  const nav = () => { const t = top(), on = (k) => (k === (t.v === 'list' ? t.kind + (t.tag ? '' : '') : t.v) ? ' class="on" aria-current="page"' : ''); return `<nav class="snav" aria-label="Store"><button type="button" data-nav="front"${on('front')}>Store front</button>${['sale', 'new', 'soon', 'free'].map((k) => `<button type="button" data-list="${k}"${on(k)}>${LISTS[k]}</button>`).join('')}<button type="button" data-nav="wish"${on('wish')}>Wishlist${wishes().length ? ` <small>${wishes().length}</small>` : ''}</button><form class="sfind" role="search"><input type="search" id="sfind" placeholder="Search every store" aria-label="Search every store" autocomplete="off" value="${esc(t.v === 'find' ? t.q : '')}">${icon('search')}</form></nav>`; };
  const foot = () => `<p class="sfoot">Lodestar sells nothing and earns nothing here. The buttons open the shop's own page in your browser. Prices in smaller shops come from CheapShark, in US dollars.</p>`;
  const skeleton = `<div class="sload" role="status" aria-label="Asking the stores"><div class="sskspot"></div><div class="sskrow">${'<i></i>'.repeat(5)}</div><div class="sskrow">${'<i></i>'.repeat(5)}</div></div>`;
  const wrong = (e) => `<div class="sbad"><h2>The store didn't load</h2><p>${esc(String(e && e.message || e))}</p><button type="button" class="btn" data-again>Try again</button>${/Look things up/.test(e && e.message) ? '<button type="button" class="btn ghost" data-set>Open settings</button>' : ''}</div>`;
  function genres() {
    const all = front.rows.flatMap((r) => r.items), used = new Set();
    return `<section class="sshelf"><header><h2>Browse by genre</h2></header><div class="sgenres">${GENRES.map((t) => { const fit = (y) => y.pic && y.tags.includes(t) && !used.has(y.id), x = all.find((y) => fit(y) && y.score >= 80) || all.find(fit); if (x) used.add(x.id); return `<button type="button" data-tag="${esc(t)}" style="--h:${hue(t)}">${x ? `<img src="${esc(x.pic)}" alt="" loading="lazy" decoding="async">` : ''}<b>${esc(t)}</b></button>`; }).join('')}</div></section>`;
  }
  const rowHtml = (x) => `<button type="button" class="srow1" data-open="${esc(x.id)}">${pic(x)}<span><b>${esc(x.name)}</b><small>${esc((x.tags || []).slice(0, 4).join(', '))}</small></span>${mine(x) ? `<em class="shave">${icon('check')}In your library</em>` : ''}${x.soon ? `<small class="sdate">${esc(x.soon)}</small>` : price(x.price)}</button>`;
  const tabHtml = () => { const r = front.rows.find((y) => y.id === tab), l = shown(r ? r.items : []).slice(0, 12); return `<div class="stabl">${l.map(rowHtml).join('')}<button type="button" class="smore" data-list="${tab}">See all</button></div><div class="sprev" aria-hidden="true">${l[0] ? prev(l[0]) : ''}</div>`; };
  const prev = (x) => `<b>${esc(x.name)}</b>${x.score ? `<p class="${tone(x.score)}">${esc(x.label)}<small>${x.votes.toLocaleString()} reviews</small></p>` : ''}<span class="stags">${x.tags.slice(0, 5).map((t) => `<i>${esc(t)}</i>`).join('')}</span>${(x.shots || []).slice(0, 4).map((u) => `<img src="${esc(u)}" alt="" decoding="async">`).join('')}`;
  const tone = (s) => (s >= 70 ? 'good' : s >= 40 ? 'mixed' : 'bad');

  /* ---------- the pages ---------- */
  function frontHtml() {
    const s = spots(), row = (id) => front.rows.find((r) => r.id === id), sh = (id) => { const r = row(id); return r ? shelf(r) : ''; }; spot = Math.min(spot, Math.max(0, s.length - 1));
    const tabs = TABS.filter(([k]) => row(k)); if (!tabs.some((t) => t[0] === tab) && tabs[0]) tab = tabs[0][0];
    return `${s.length ? `<section class="sspots" aria-label="Highlights"><button type="button" class="sarrow" data-spot="-1" aria-label="The one before">${icon('chev-left')}</button><div id="sspot">${spotHtml(s[spot])}</div><button type="button" class="sarrow next" data-spot="1" aria-label="The next one">${icon('chev-left')}</button><div class="sdots">${s.map((x, i) => `<button type="button" data-dot="${i}" class="${i === spot ? 'on' : ''}" aria-label="${esc(x.x.name)}"></button>`).join('')}</div></section>` : ''}
      ${sh('free')}${sh('sale')}${front.rows.filter((r) => r.id.startsWith('you:')).map(shelf).join('')}${sh('pass')}${sh('deals2')}${genres()}
      ${tabs.length ? `<section class="stabs"><div role="tablist" aria-label="Lists">${tabs.map(([k, n]) => `<button type="button" role="tab" data-stab="${k}" aria-selected="${k === tab}">${n}</button>`).join('')}</div><div class="stab" id="stab">${tabHtml()}</div></section>` : ''}
      ${sh('gog')}${sh('itch')}${sh('played')}${front.missing.length ? `<p class="smiss">${esc(front.missing.join(' and '))} didn't answer just now.</p>` : ''}`;
  }
  const hideBox = () => `<label class="shide"><input type="checkbox" id="shide"${hide() ? ' checked' : ''}> Hide games I have</label>`;
  const backBtn = () => (stack.length > 1 ? `<button type="button" class="sback" data-back>${icon('chev-left')}Back</button>` : '');
  function gridHtml(t) {
    const l = shown(t.items), title = t.v === 'find' ? `Results for "${t.q}"` : t.kind === 'tag' ? t.tag.split('+').join(' and ') : LISTS[t.kind];
    return `<header class="shead">${backBtn()}<h1>${esc(title)}</h1>${hideBox()}</header>${l.length ? `<div class="sgrid">${l.map(card).join('')}</div>` : `<p class="snone">${t.v === 'find' ? 'No store has a game called that.' : 'Nothing here right now.'}</p>`}${t.more ? '<button type="button" class="btn smorebtn" data-more>Show more</button>' : ''}`;
  }
  function wishHtml(t) { return `<header class="shead">${backBtn()}<h1>Your wishlist</h1></header><div class="swhead"><button type="button" class="btn ghost" data-steamwish>Add my Steam wishlist</button><span role="status">${esc(t.say || (t.items.length ? saleSays(t.items) : ''))}</span>${t.items.length > 1 ? `<select id="swsort" aria-label="Sort by">${[['new', 'Added last'], ['off', 'Biggest discount'], ['price', 'Lowest price'], ['name', 'Name']].map(([v, n]) => `<option value="${v}"${(keep('wishSort') || 'new') === v ? ' selected' : ''}>${n}</option>`).join('')}</select>` : ''}</div>${t.items.length ? `<div class="sgrid">${wishSorted(t.items).map(card).join('')}</div>` : '<p class="snone">Nothing yet. Point at a game and choose the star to keep it here.</p>'}`; }
  const saleSays = (l) => { const k = l.filter((x) => x.price && x.price.off).length; return k ? `${k} of ${l.length} on sale` : 'Nothing on sale right now'; };
  const wishSorted = (l) => { const by = keep('wishSort') || 'new', off = (x) => (x.price && x.price.off) || 0, cost = (x) => (x.price && x.price.n !== undefined ? x.price.n : 1e9); return by === 'new' ? l : [...l].sort((a, b) => (by === 'name' ? a.name.localeCompare(b.name) : by === 'off' ? off(b) - off(a) : cost(a) - cost(b))); };
  function gameHtml(t) {
    const { item: x, offers, low, more: m = {} } = t.r, o1 = offers[0], g = mine(x), shots = x.shots.length ? x.shots : pics(x).slice(0, 1), n = Math.min(t.shot || 0, shots.length - 1);
    const made = [x.dev && `By ${x.dev}`, x.soon ? (x.soon === 'Coming soon' ? 'Coming soon' : `Comes out ${x.soon}`) : x.out ? new Date(x.out * 1000).getFullYear() : ''].filter(Boolean).join(', ');
    return `<header class="shead">${backBtn()}</header>
      <div class="stop">${x.hero || pics(x)[0] ? `<img src="${esc(x.hero || pics(x)[0])}" alt="">` : ''}${x.cover ? pic({ name: x.name, pic: x.cover }) : ''}<div class="stopt"><h1>${esc(x.name)}</h1>${made ? `<p>${esc(made)}</p>` : ''}${x.score ? `<p class="${tone(x.score)}"><b>${esc(x.label || 'Liked')}</b>, ${x.score}% of ${x.votes ? x.votes.toLocaleString() + ' ' : ''}reviews</p>` : ''}<span class="stags">${x.tags.map((y) => `<button type="button" data-tag="${esc(y)}">${esc(y)}</button>`).join('')}</span></div>
        <div class="stopb">${o1 && o1.price ? price(o1.price) : ''}${o1 ? `<button type="button" class="btn" data-buy="${esc(o1.url)}">${o1.until ? 'Get it free on' : 'Open on'} ${esc(o1.shop)}</button>` : ''}</div></div>
      <div class="sgame"><div class="smedia"><div class="sstage">${t.clip && x.clip ? `<video src="${esc(x.clip)}" autoplay muted loop playsinline></video>` : shots[n] ? `<img src="${esc(shots[n])}" alt="Picture ${n + 1} of ${esc(x.name)}">` : pic(x)}</div>
      ${shots.length > 1 || x.clip ? `<div class="sstrip">${x.clip ? `<button type="button" data-clip aria-label="Play the clip" class="${t.clip ? 'on' : ''}">${pic(x)}<em>${icon('play')}</em></button>` : ''}${shots.map((u, i) => `<button type="button" data-n="${i}" class="${!t.clip && i === n ? 'on' : ''}" aria-label="Picture ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div>` : ''}</div>
      <div class="sinfo"><p>${esc(x.text)}</p><dl>${x.soon || x.out ? `<dt>${x.soon ? 'Comes out' : 'Released'}</dt><dd>${esc(x.soon || new Date(x.out * 1000).toLocaleDateString(undefined, { dateStyle: 'medium' }))}</dd>` : ''}${[['Made by', x.dev], ['Published by', m.pub], ['Series', m.series], ['Players', m.most ? (m.most >= 99 ? 'Very many' : `Up to ${m.most}`) : ''], ['Languages', m.langs || ''], ['Steam Deck', m.deck], ['Age rating', m.age]].map(([k, y]) => (y ? `<dt>${k}</dt><dd>${esc(String(y))}</dd>` : '')).join('')}</dl></div></div>
      ${g ? `<div class="smine">${icon('check')}<span><b>You have this game</b><small>${esc([...new Set((g.copies || [g]).map(srcOf))].join(', '))}</small></span><button type="button" class="btn" data-lib="${esc(g.key)}">See it in your library</button></div>` : ''}
      <section class="soffers"><header><h2>Where to get it</h2><button type="button" class="btn ghost${wished(t.id) ? ' on' : ''}" data-wish="${esc(t.id)}" aria-pressed="${wished(t.id)}">${icon('star')}<span>${wished(t.id) ? 'On your wishlist' : 'Put on your wishlist'}</span></button></header>
      ${offers.map((o) => `<button type="button" class="soffer${o.best ? ' best' : ''}" data-buy="${esc(o.url)}"><b>${esc(o.shop)}</b><span>${[o.best ? 'Lowest price' : '', o.pass ? 'Included with Game Pass' : '', o.until ? 'Free until ' + when(o.until) : ''].filter(Boolean).map((y) => `<i>${esc(y)}</i>`).join('')}</span>${o.price ? price(o.price) : `<small>${x.soon ? 'Not out yet' : 'See the price there'}</small>`}<em>Open store page</em></button>`).join('')}
      ${low ? `<p class="slow">Lowest price ever: <b>${esc(low.now)}</b>${low.usd ? ' US' : ''}${low.at ? `, ${new Date(low.at * 1000).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}` : ''}</p>` : ''}</section>
      ${m.text || (m.can || []).length ? `<section class="sabout"><div>${m.text ? `<h2>About this game</h2><div class="slong${m.text.length > 700 && !t.all ? ' short' : ''}">${m.text.split('\n').map((y) => `<p>${esc(y)}</p>`).join('')}</div>${m.text.length > 700 ? `<button type="button" class="smore" data-all>${t.all ? 'Show less' : 'Read more'}</button>` : ''}` : ''}</div>${(m.can || []).length ? `<div><h2>What it has</h2><ul class="scan">${m.can.map((y) => `<li>${esc(y)}</li>`).join('')}</ul></div>` : ''}</section>` : ''}
      ${t.alike && t.alike.length ? shelf({ id: 'alike', title: 'More like this', items: t.alike }) : ''}`;
  }

  /* ---------- showing them ---------- */
  function draw(body, focus) {
    const pane = el(), t = top(), typing = pane.contains(document.activeElement) && document.activeElement.id === 'sfind' && $('sfind');
    const at = typing ? [typing.value, typing.selectionStart] : null; hold();
    pane.innerHTML = `<div class="store" data-v="${t.v}">${nav()}<div id="sbody">${body}</div>${foot()}</div>`;
    if (at) { const i = $('sfind'); i.value = at[0]; i.focus({ preventScroll: true }); i.setSelectionRange(at[1], at[1]); } else if (focus) { const f = pane.querySelector(focus); if (f) f.focus({ preventScroll: true }); }
    pane.scrollTop = t.y || 0; wait();
  }
  const html = (t) => (t.err ? wrong(t.err) : t.v === 'front' ? front && frontHtml() : t.v === 'game' ? t.r && gameHtml(t) : t.items && (t.v === 'wish' ? wishHtml(t) : gridHtml(t))) || skeleton;
  async function render(focus) {
    const t = top(), n = ++asked; draw(html(t), focus); const had = t.v === 'front' ? front && Date.now() - frontAt < 3600e3 : t.v === 'game' ? t.r : t.items; if (had) return;
    try {
      if (t.v === 'front') await load(); else if (t.v === 'game') t.r = await game(t.id); else if (t.v === 'wish') t.items = await wishlist(); else { const r = await list(t.v === 'find' ? 'find' : t.kind, t.v === 'find' ? t.q : t.tag); t.items = r.items; t.more = r.more; t.page = 0; }
      t.err = null;
    } catch (e) { t.err = e; }
    if (n !== asked || top() !== t || V.cur !== 'store') return;
    draw(html(t), document.activeElement === document.body ? focus : ''); if (t.v === 'game' && t.r) alike(t);
  }
  async function alike(t) { const tags = t.r.item.tags.filter((y) => LGENRES.has(y)).slice(0, 2); if (!tags.length || t.alike) return; t.alike = []; const r = await list('tag', tags.join('+')).catch(() => null); if (!r) return; t.alike = r.items.filter((x) => x.id !== t.r.item.id && !mine(x)).slice(0, 16); if (top() === t && V.cur === 'store') { t.y = el().scrollTop; draw(html(t), keepFocus()); } }
  const keepFocus = () => { const a = document.activeElement; if (!el().contains(a)) return ''; for (const k of ['open', 'wish', 'buy', 'n', 'list', 'nav']) if (a.dataset[k]) return `[data-${k}="${CSS.escape(a.dataset[k])}"]`; return a.matches('[data-back]') ? '[data-back]' : ''; };
  function push(t) { const old = top(); old.y = el().scrollTop; old.focus = keepFocus(); stack.push(t); if (stack.length > 30) stack.splice(1, 1); render('[data-back]'); }
  function back() { if (stack.length < 2) return false; stack.pop(); const t = top(); if (t.v === 'wish') t.items = null; render(t.focus); return true; }
  function open(id) { if (V.cur !== 'store') { stack = [{ v: 'front' }]; stack.push({ v: 'game', id }); go('store'); } else push({ v: 'game', id }); }
  function find(q) { q = q.trim(); if (q.length < 2) return; const t = { v: 'find', q }; if (V.cur !== 'store') { stack = [{ v: 'front' }, t]; go('store'); } else if (top().v === 'find') { stack[stack.length - 1] = t; render(); } else push(t); }

  /* ---------- things that move ---------- */
  const hold = () => { clearTimeout(turn); clearTimeout(clipSoon); };
  const awake = () => V.cur === 'store' && !document.hidden && document.hasFocus() && !document.body.classList.contains('bigpic');
  function wait() { clearTimeout(turn); if (!RM && top().v === 'front' && front) turn = setTimeout(() => { const s = el().querySelector('.sspots'); if (!s || V.cur !== 'store') return; if (awake() && !s.matches(':hover') && !s.contains(document.activeElement)) show(spot + 1); else wait(); }, 7000); }
  function show(n) { const s = spots(); if (!s.length) return; spot = (n + s.length) % s.length; const box = $('sspot'); if (!box) return; box.innerHTML = spotHtml(s[spot]); box.firstChild.classList.add('in'); el().querySelectorAll('[data-dot]').forEach((b, i) => b.classList.toggle('on', i === spot)); wait(); }
  function shot(n) { el().querySelectorAll('.sover').forEach((i, k) => { if (k === n && !i.src) i.src = i.dataset.src; i.classList.toggle('on', k === n); }); el().querySelectorAll('.sthumbs img').forEach((i, k) => i.classList.toggle('on', k === n)); }
  function clip(c) { clearTimeout(clipSoon); el().querySelectorAll('.scard video').forEach((v) => v.remove()); if (!c || RM) return; clipSoon = setTimeout(() => { const x = known.get(c.dataset.g); if (!x || !x.clip || !awake() || !c.matches(':hover')) return; const v = document.createElement('video'); Object.assign(v, { src: x.clip, muted: true, loop: true, autoplay: true, playsInline: true }); v.onerror = () => v.remove(); v.onplaying = () => v.classList.add('in'); c.querySelector('.spic').append(v); }, 700); }

  function bind() {
    const pane = el();
    pane.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset, t = top();
      if (d.wish) { const is = wish(d.wish); toastMsg(is ? 'On your wishlist' : 'Off your wishlist'); if (t.v === 'wish') t.items = t.items.filter((x) => x.id !== d.wish || is); t.y = pane.scrollTop; draw(html(t), `[data-wish="${CSS.escape(d.wish)}"]`); }
      else if ('steamwish' in d) { b.disabled = true; try { const [n, of] = await fromSteam(); t.say = n ? `Added ${n} game${n === 1 ? '' : 's'} from Steam` : `All ${of} from Steam are here already`; t.items = await wishlist(); } catch (x) { t.say = x.message; } if (top() === t) draw(html(t), '[data-steamwish]'); }
      else if (d.open) open(d.open); else if (d.buy) window.api.openExternal(d.buy); else if (d.tag) push({ v: 'list', kind: 'tag', tag: d.tag }); else if (d.lib) { go('lib'); lOpen(d.lib); }
      else if (d.list) { const [kind, tag = ''] = d.list.split(':'), n = { v: 'list', kind, tag }; if (b.closest('.snav')) { stack = [{ v: 'front' }, n]; render(`[data-list="${kind}"]`); } else push(n); }
      else if (d.nav) { stack = d.nav === 'front' ? [{ v: 'front' }] : [{ v: 'front' }, { v: d.nav }]; render(`[data-nav="${d.nav}"]`); }
      else if ('back' in d) back(); else if ('again' in d) { t.err = null; render(); } else if ('set' in d) go('settings');
      else if (d.spot) show(spot + Number(d.spot)); else if (d.dot) show(Number(d.dot));
      else if (d.page) { const l = b.closest('.sshelf').querySelector('.slane'); l.scrollBy({ left: Number(d.page) * l.clientWidth * 0.9, behavior: RM ? 'instant' : 'smooth' }); }
      else if (d.stab) { tab = d.stab; pane.querySelectorAll('[data-stab]').forEach((x) => x.setAttribute('aria-selected', x === b)); $('stab').innerHTML = tabHtml(); }
      else if (d.n || 'clip' in d) { t.clip = 'clip' in d; if (d.n) t.shot = Number(d.n); t.y = pane.scrollTop; const strip = pane.querySelector('.sstrip'), x = strip.scrollLeft; draw(html(t), d.n ? `.sstrip [data-n="${d.n}"]` : '[data-clip]'); pane.querySelector('.sstrip').scrollLeft = x; }
      else if ('all' in d) { t.all = !t.all; t.y = pane.scrollTop; draw(html(t), '[data-all]'); }
      else if ('more' in d) { b.disabled = true; try { const r = await list(t.kind, t.tag, t.page + 1), had = new Set(t.items.map((x) => x.id)); t.page++; t.more = r.more; t.items = [...t.items, ...r.items.filter((x) => !had.has(x.id))]; } catch (x) { toastMsg(x.message); } if (top() === t) { t.y = pane.scrollTop; draw(html(t), '[data-more]'); } }
    });
    pane.addEventListener('submit', (e) => { e.preventDefault(); find($('sfind').value); });
    pane.addEventListener('change', (e) => { if (e.target.id === 'swsort') { keep('wishSort', e.target.value); draw(html(top()), '#swsort'); } if (e.target.id === 'shide') { keep('shopHide', e.target.checked ? 'on' : 'off'); top().y = pane.scrollTop; draw(html(top()), '#shide'); } });
    pane.addEventListener('pointerover', (e) => {
      const s = e.target.closest('[data-shot]'), c = e.target.closest('.scard'), r = e.target.closest('.srow1'); shot(s ? Number(s.dataset.shot) : -1); if (c !== pane._card) { pane._card = c; clip(c); }
      if (r && r !== pane._row) { pane._row = r; const x = known.get(r.dataset.open), p = pane.querySelector('.sprev'); if (x && p) p.innerHTML = prev(x); }
    });
    pane.addEventListener('pointerleave', () => { shot(-1); pane._card = null; clip(null); });
    pane.addEventListener('error', (e) => { if (e.target.tagName !== 'IMG') return; const i = e.target, box = i.closest('.spic'), x = box && known.get((i.closest('[data-open],[data-g]') || { dataset: {} }).dataset.open || (i.closest('[data-g]') || { dataset: {} }).dataset.g), l = x ? pics(x) : [], n = l.indexOf(i.getAttribute('src')) + 1; if (box && n > 0 && l[n]) i.src = l[n]; else i.remove(); }, true);
    addEventListener('keydown', (e) => { if (V.cur !== 'store' || e.defaultPrevented || document.body.classList.contains('bigpic') || document.querySelector('.modal')) return; if (e.key === 'Escape' || (e.altKey && e.key === 'ArrowLeft')) { if (back()) e.preventDefault(); } else if (e.key === '/' && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); $('sfind').focus(); } });
    addEventListener('mouseup', (e) => { if (e.button === 3 && V.cur === 'store') back(); });
  }
  let bound = false;
  function renderPane() { if (!bound) { bound = true; bind(); } render(); }
  function changed() { if (V.cur !== 'store' || !bound) return; const t = top(); if (html(t) === skeleton) return; t.y = el().scrollTop; const lane = [...el().querySelectorAll('.slane')].map((l) => l.scrollLeft); draw(html(t), keepFocus()); el().querySelectorAll('.slane').forEach((l, i) => { l.scrollLeft = lane[i] || 0; }); }
  return { onSale, goWish, show: renderPane, hide: () => { top().y = el().scrollTop; hold(); clip(null); }, open, find, changed, load, list, game, spots, mine, wish, wished, wishes, wishlist, price, when, GENRES, LISTS, get: (id) => known.get(id), data: () => front };
})();
