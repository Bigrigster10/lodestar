/* Big picture mode: the whole Library in full screen, made for a controller and a couch (arrow keys and the mouse work, too).
 * It draws from the same games as the Library tab (index.html: S, L and the l... functions), so both always agree.
 *
 *   Big.open()      goes full screen
 *   Big.close()     back to the normal window
 *   Big.changed()   the games, or what you said about them, changed
 *
 * How moving around works: everything that can be chosen is a button with the class "bf", in a lane (data-lane). Left and
 * right move within a lane, up and down between lanes. A lane remembers where you were in it. Long lists are a Grid, which
 * only has the rows near the screen in the page. All sizes are in rem: 1rem is a hundredth of the width of a 16:9 screen.
 */
(() => {
  'use strict';
  const TABS = [['home', 'Home'], ['you', 'For you'], ['lib', 'Library'], ['browse', 'Browse'], ['sys', 'Consoles'], ['store', 'Store'], ['find', 'Search']];
  const SORTS = [['recent', 'Recent activity'], ['name', 'Name'], ['time', 'Play time'], ['done', 'Achievements'], ['score', 'Reviews'], ['new', 'Release date'], ['long', 'Length']];
  const SHOWS = [['all', 'All games', () => true], ['pc', 'Installed', (g) => lPc(g)], ['favs', 'Favorites', (g) => lIsFav(g)], ['new', 'Never played', (g) => lNew(g)], ['on', 'In progress', (g) => !lNew(g) && !lDone(g)], ['close', 'Almost finished', (g) => lClose(g)], ['done', 'All achievements', (g) => lDone(g)]];
  let root = null, on = false, ready = false, tab = 'home', stack = [], overs = [], cur = null, was = null, by = 'keys', padKind = 'xbox', clock = 0;
  const q = (s, el = root) => el.querySelector(s), qa = (s, el = root) => [...el.querySelectorAll(s)];
  const top = () => stack[stack.length - 1], over = () => overs[overs.length - 1];
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} return null; };
  const every = () => lEvery().filter((g) => !lHid(g));
  const find = (key) => lFind1(key);
  const count = (n, w = 'game') => plural(n, w);

  /* ---------- sound: three short, quiet tones, made here ---------- */
  let ac = null, quietAt = 0;
  const sounds = (k) => S.prefs[k] ?? store('bigSound') !== 'off';   // sndBig: the tones, sndVid: videos. 'bigSound' was one switch for both
  function tone(kind) {
    if (!sounds('sndBig') || !awake()) return;
    try {
      ac = ac || new AudioContext(); if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime + 0.005;
      for (const [f, at, len, vol] of { move: [[880, 0, 0.035, 0.018]], ok: [[660, 0, 0.06, 0.03], [990, 0.045, 0.1, 0.03]], back: [[590, 0, 0.06, 0.026], [440, 0.045, 0.09, 0.026]], no: [[180, 0, 0.09, 0.03]] }[kind]) {
        const o = ac.createOscillator(), v = ac.createGain();
        o.type = 'sine'; o.frequency.value = f; v.gain.setValueAtTime(0, t + at); v.gain.linearRampToValueAtTime(vol, t + at + 0.006); v.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
        o.connect(v).connect(ac.destination); o.start(t + at); o.stop(t + at + len + 0.02);
      }
      clearTimeout(quietAt); quietAt = setTimeout(() => ac && ac.suspend(), 3000);   // an open sound device keeps some PCs awake
    } catch {}
  }

  /* ---------- gliding: scrolls that can be sent somewhere else on the way ---------- */
  const glides = new Map(); let gliding = 0, glided = 0;
  function glide(el, prop, to) {
    to = Math.max(0, Math.min(to, prop === 'scrollTop' ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth));
    if (RM || document.hidden) { glides.delete(el); el[prop] = to; return; }
    const g = glides.get(el); if (g) { g.to = to; return; }
    if (Math.abs(el[prop] - to) < 1) return;
    glides.set(el, { prop, to, v: el[prop] });
    if (!gliding) { glided = performance.now(); gliding = requestAnimationFrame(step); }
  }
  function step(now) {
    const k = 1 - Math.exp(-Math.min(50, now - glided) / 75); glided = now;
    for (const [el, g] of glides) { g.v += (g.to - g.v) * k; if (Math.abs(g.to - g.v) < 0.6) { g.v = g.to; glides.delete(el); } el[g.prop] = g.v; }
    gliding = glides.size ? requestAnimationFrame(step) : 0;
  }

  /* ---------- the picture behind everything ---------- */
  let heroNow = '', heroSoon = 0;
  function heroOf(g) {
    if (!g) return ['', '']; if (g.shop) return g.shop.hero || g.shop.shots && g.shop.shots[0] ? [g.shop.hero || g.shop.shots[0], ''] : [g.shop.pic || g.shop.cover || '', 'blur'];
    const a = lArt(g), shot = g.sys && g.media.shots[0];
    return a.hero ? [a.hero, ''] : shot ? [shot, 'soft'] : a.wide || a.thumb ? [a.wide || a.thumb, 'blur'] : ['', ''];
  }
  function hero(g, wait = 170) {
    clearTimeout(heroSoon);
    heroSoon = setTimeout(() => {
      const [url, how] = heroOf(g); if (url === heroNow || !root) return;
      heroNow = url;
      const show = (img) => { if (heroNow !== url || !root) return; const box = q('.bhero'); for (const x of [...box.children]) { x.classList.remove('in'); setTimeout(() => x.remove(), 700); } if (img) { box.append(img); void img.offsetWidth; img.classList.add('in'); } };
      if (!url) return show(null);
      const img = new Image(); img.alt = ''; img.className = how; img.src = url;
      img.decode().then(() => show(img), () => show(null));
    }, wait);
  }

  /* ---------- pieces ---------- */
  const card = (g, id, note = '', i = '') => `<button class="bf bcard${lPc(g) || g.source !== 'local' ? '' : ' away'}" tabindex="-1" data-act="game" data-id="${esc(id + '/' + g.key)}" data-k="${esc(g.key)}" ${i === '' ? '' : `data-i="${i}"`} ${note ? `data-note="${esc(note)}"` : ''} aria-label="${esc(g.name)}"><span class="bpic">${lCover(g)}${lDone(g) ? `<em class="lperf">${icon('trophy')}</em>` : ''}${lPlaying(g) ? '<em class="bnow">Playing</em>' : ''}</span></button>`;
  /** A cover with its name under it, for screens without the big letters. */
  const named = (g, id, note) => card(g, id, note).replace('class="bf bcard', 'class="bf bcard named').replace('</button>', `<b>${esc(g.name)}</b><small>${esc(note)}</small></button>`);
  const tile = (act, id, name, note, ic, more = '') => `<button class="bf btile" tabindex="-1" data-act="${act}" data-id="${esc(id)}" data-name="${esc(name)}" data-note="${esc(note)}" ${more}>${ic ? icon(ic) : ''}<b>${esc(name)}</b><small>${esc(note)}</small></button>`;
  const shelf = (id, title, html) => `<section class="bsec"><h2>${esc(title)}</h2><div class="blane" data-lane="${esc(id)}">${html}</div></section>`;
  function sysCard(s, id) {
    const all = romGames().filter((g) => g.sys === s.id && g.thumb && !lHid(g)), best = [...all].sort((a, b) => (b.last || 0) - (a.last || 0) || hue(b.key) - hue(a.key)).slice(0, 3);
    return `<button class="bf bsys${TALL.has(s.id) ? '' : ' wide'}" tabindex="-1" data-act="sys" data-sys="${esc(s.id)}" data-id="${esc(id + '/' + s.id)}" data-name="${esc(sysName(s.id))}" data-note="${count(s.n)}" ${best[0] ? `data-hero="${esc(best[0].key)}"` : ''} style="--h:${hue(s.id)}"><span class="lsysfan">${best.map((g) => `<img src="${esc(g.thumb)}" alt="" loading="lazy" decoding="async">`).join('')}</span><b>${esc(sysName(s.id))}</b><small>${count(s.n)}</small></button>`;
  }
  /** A game in the store. */
  const shopCard = (x, id) => { const g = Shop.mine(x); return `<button class="bf bshop${g ? ' have' : ''}" tabindex="-1" data-act="shop" data-g="${esc(x.id)}" data-id="${esc(id + '/' + x.id)}" aria-label="${esc(x.name)}"><span class="bsp" style="--h:${hue(x.name)}">${x.pic || x.cover ? `<img src="${esc(x.pic || x.cover)}" alt="" loading="lazy" decoding="async">` : ''}${Shop.wished(x.id) ? `<em>${icon('star')}</em>` : ''}</span><b>${esc(x.name)}</b><span class="bsl"><small>${esc(g ? 'In your library' : x.soon || x.at.join(', '))}</small>${x.soon && !x.price ? '' : Shop.price(x.price)}</span></button>`; };
  /** One line about a game: only what there is to say. */
  function meta(g) {
    const t = lTime(g), s = lScore(g);
    return [lPlaying(g) ? 'Playing now' : g.last ? `Played ${agoLow(g.last)}` : lNew(g) ? 'Not played yet' : '', t >= 60 ? `${dur(t)} in total` : '', Badges.of(g).tier ? `${Badges.of(g).name} mastery` : '', g.total ? `${g.earned} of ${g.total} achievements` : '', g.sys ? [sysName(g.sys), g.year].filter(Boolean).join(', ') : lPc(g) ? '' : lPlay(g) ? 'Not installed' : srcOf(g), s ? `${s}% liked it` : ''].filter(Boolean);
  }
  const metaHtml = (list) => list.map((x) => `<span>${esc(x)}</span>`).join('');

  /** What's chosen, in big letters. `box` keeps its size, so nothing below it moves. */
  function say(box) {
    if (!box || !cur) return;
    const g = cur.dataset.k && find(cur.dataset.k), a = g && lArt(g), logo = box.classList.contains('logo') && a && a.logo;
    const html = g ? `<div class="bname${logo ? ' haslogo' : ''}">${logo ? `<img class="llogo" src="${esc(a.logo)}" alt="">` : ''}<span>${esc(g.name)}</span></div><p>${metaHtml(meta(g))}</p>${cur.dataset.note ? `<p class="bnote">${esc(cur.dataset.note)}</p>` : ''}` : cur.dataset.name ? `<div class="bname"><span>${esc(cur.dataset.name)}</span></div><p><span>${esc(cur.dataset.note || '')}</span></p>` : '';
    if (html && box._html !== html) { box._html = html; box.innerHTML = html; }
  }

  /* ---------- long lists ---------- */
  class Grid {
    constructor(scr, host, list, { cols = 8, tall = true, id = 'g' } = {}) { Object.assign(this, { scr, host, list, cols, tall, id, rows: new Map(), sc: host.closest('.bscroll') }); this.size(); this.sc.addEventListener('scroll', () => this.draw(), { passive: true }); }
    size() {
      const w = this.host.clientWidth, rem = remPx(), gap = 1.5 * rem;
      this.rowH = ((w - gap * (this.cols - 1)) / this.cols) * (this.tall ? 1.5 : 1) + gap;
      this.host.classList.toggle('sq', !this.tall); this.host.style.setProperty('--bw', (w - gap * (this.cols - 1)) / this.cols + 'px');
      this.host.style.height = Math.ceil(this.list.length / this.cols) * this.rowH + 'px'; for (const el of this.rows.values()) el.remove(); this.rows.clear(); this.draw();
    }
    /** Puts the rows near the screen into the page, and the ones around row `at`. */
    draw(at = -1) {
      const y = this.sc.scrollTop - this.host.offsetTop, from = Math.floor(y / this.rowH) - 2, to = Math.ceil((y + this.sc.clientHeight) / this.rowH) + 2, last = Math.ceil(this.list.length / this.cols) - 1, keep = cur && this.host.contains(cur) ? Number(cur.parentNode.dataset.row) : -1;
      const want = (r) => (r >= from && r <= to) || (at >= 0 && Math.abs(r - at) < 3) || r === keep;
      for (const [r, el] of this.rows) if (!want(r)) { el.remove(); this.rows.delete(r); }
      for (const r of new Set([...span(from, to), ...(at >= 0 ? span(at - 2, at + 2) : [])])) {
        if (r < 0 || r > last || this.rows.has(r)) continue;
        const el = document.createElement('div'); el.className = 'bgrow'; el.dataset.row = r; el.style.transform = `translateY(${r * this.rowH}px)`;
        el.innerHTML = this.list.slice(r * this.cols, (r + 1) * this.cols).map((g, i) => card(g, this.id, '', r * this.cols + i)).join('');
        this.rows.set(r, el); this.host.append(el);
      }
    }
    at(i) { i = Math.max(0, Math.min(this.list.length - 1, i)); this.draw(Math.floor(i / this.cols)); return q(`[data-i="${i}"]`, this.host); }
    /** Where a step leads, or null when it leads out of the list. */
    next(el, dir) {
      const i = Number(el.dataset.i), n = this.list.length, c = this.cols;
      if (dir === 'left') return i % c ? this.at(i - 1) : null;
      if (dir === 'right') return i % c < c - 1 && i < n - 1 ? this.at(i + 1) : null;
      if (dir === 'up') return i >= c ? this.at(i - c) : null;
      return Math.floor(i / c) < Math.floor((n - 1) / c) ? this.at(i + c) : el;
    }
    show(el) { const r = Math.floor(Number(el.dataset.i) / this.cols); glide(this.sc, 'scrollTop', r ? this.host.offsetTop + r * this.rowH - (this.sc.clientHeight - this.rowH) / 2 : 0); }
  }
  const span = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

  const keysHtml = () => `<div class="bkb">${['abcdef', 'ghijkl', 'mnopqr', 'stuvwx', 'yz0123', '456789'].map((r, i) => `<div data-lane="k${i}" data-col="1">${[...r].map((c) => `<button class="bf bkey" tabindex="-1" data-act="type" data-c="${c}" data-id="k/${c}">${c.toUpperCase()}</button>`).join('')}</div>`).join('')}<div data-lane="k9" data-col="1" class="bkwide"><button class="bf bkey" tabindex="-1" data-act="type" data-c=" " data-id="k/space">Space</button><button class="bf bkey" tabindex="-1" data-act="rub" data-id="k/del">Delete</button><button class="bf bkey" tabindex="-1" data-act="wipe" data-id="k/clear">Clear</button></div></div>`;

  /* ---------- the screens ---------- */
  const SCREENS = {
    home: {
      html() {
        const all = every(), pc = all.filter((g) => !g.sys), t = lTaste(), rows = [];
        const recent = all.filter((g) => g.last).sort((a, b) => b.last - a.last).slice(0, 20), favs = all.filter(lIsFav).sort(lName), near = pc.filter(lClose).sort((a, b) => (a.total - a.earned) - (b.total - b.earned) || lName(a, b)).slice(0, 20);
        const put = (id, title, list, note = () => '') => { if (list.length) rows.push(shelf(id, title, list.map((g) => card(g, id, note(g))).join(''))); };
        put('recent', 'Jump back in', recent); put('now', 'Playing now', Plan.list('now').filter((g) => !lHid(g))); put('upnext', 'Up next', Plan.list('next').filter((g) => !lHid(g)).slice(0, 30)); put('favs', 'Favorites', favs.slice(0, 40));
        put('picked', 'Picked for you', t.picks.map((p) => p.g), (g) => { const p = t.picks.find((x) => x.g === g); return p.from ? `Picked because you played ${p.from.name}` : ''; });
        if (S.roms.systems.length) rows.push(shelf('sys', 'Consoles', lSys().map((s) => sysCard(s, 'sys')).join('')));
        put('near', 'Almost finished', near, (g) => `Only ${count(g.total - g.earned, 'achievement')} to go`);
        for (const c of lCols()) { const l = all.filter(lIn(c)).sort(lName); if (l.length) rows.push(shelf('col:' + c.id, c.name, l.slice(0, 20).map((g) => card(g, 'col:' + c.id)).join('') + (l.length > 20 ? tile('list', 'all:' + c.id, `All ${l.length}`, c.name, '', `data-col="${esc(c.id)}"`) : ''))); }
        const can = (k) => pc.filter((g) => ((lAbout(g) || {}).can || []).includes(k)).length, ways = [['new', 'Never played', pc.filter(lNew).length, 'star', 'data-show="new"'], ['couch', 'Same couch', can('couch'), 'play', 'data-can="couch"'], ['coop', 'Co-op', can('coop'), 'play', 'data-can="coop"'], ['pad', 'Made for a controller', can('pad'), 'target', 'data-can="pad"']].filter((w) => w[2]);
        rows.push(shelf('ways', 'Find something', tile('spin', 'ways/spin', 'What should I play?', 'Let Lodestar choose', 'dice') + tile('night', 'ways/night', 'Game night', 'For two or more players', 'users') + tile('stats', 'ways/stats', 'Your stats', 'Your library in numbers', 'chart') + tile('year', 'ways/year', `Your ${Year.usual()} in games`, 'Look back on the year', 'trophy') + ways.map(([k, n, c, ic, more]) => tile('list', 'ways/' + k, n, count(c), ic, more)).join('')));
        return !all.length ? empty() : `<div class="binfo logo"></div><div class="bscroll bshelves">${rows.join('')}</div>`;
      },
    },
    you: {
      html() {
        const spots = lSpots(lTaste(), every().filter((g) => !g.sys)), l = lForYou();
        if (!spots.length && !l.length) return '<div class="bempty"><h2>Nothing to suggest yet</h2><p>Play a few games, or make some your favorites. Lodestar looks at their genres and finds others you have.</p></div>';
        return `<div class="bscroll byou">${spots.length ? `<section class="bsec"><div class="blane" data-lane="spot">${spots.map(({ g, why }) => { const a = lArt(g); return `<button class="bf bspot" tabindex="-1" data-act="game" data-id="spot/${esc(g.key)}" data-k="${esc(g.key)}" aria-label="${esc(g.name)}"><img src="${esc(a.hero)}" alt="" decoding="async"><span class="bspott">${a.logo ? `<img class="llogo" src="${esc(a.logo)}" alt="">` : `<b>${esc(g.name)}</b>`}<small>${esc(why)}</small></span></button>`; }).join('')}</div></section>` : ''}${l.map((s) => shelf(s.id, s.title, s.games.map((g) => named(g, s.id, s.say(g))).join(''))).join('')}</div>`;
      },
    },
    browse: {
      html() {
        const fan = (act, id, name, l, n, more) => `<button class="bf bsys" tabindex="-1" data-act="${act}" data-id="${esc(id)}" data-name="${esc(name)}" data-note="${count(n)}" ${more} style="--h:${hue(name)}">${lFan(l)}<b>${esc(name)}</b><small>${count(n)}</small></button>`;
        const grid = (id, title, l) => { if (!l.length) return ''; let h = ''; for (let i = 0; i < l.length; i += 5) h += `<div class="blane bfive" data-lane="${id}${i}" data-col="1">${l.slice(i, i + 5).join('')}</div>`; return `<section class="bsec"><h2>${title}</h2>${h}</section>`; };
        const all = every(), kinds = (set) => lKinds(set).map((k) => fan('tag', 't/' + k.tag, k.tag, k.best, k.n, `data-tag="${esc(k.tag)}"`));
        const html = grid('cols', 'Your collections', lCols().map((c) => { const l = all.filter(lIn(c)); return fan('list', 'c/' + c.id, c.name, l.filter((g) => lArt(g).thumb).slice(0, 3), l.length, `data-col="${esc(c.id)}"`); })) + grid('gen', 'Genres', kinds(LGENRES)) + grid('mood', 'Moods', kinds(LMOODS));
        return html ? `<div class="bscroll byou bpad">${html}</div>` : '<div class="bempty"><h2>Nothing to browse yet</h2><p>Genres show up here once Lodestar has looked up your games.</p></div>';
      },
    },
    /* The Store: what store.js knows, for the couch. Buying happens in the browser. */
    store: {
      html() {
        const f = Shop.data(), err = top() && top().err; if (!f) return err ? `<div class="bempty"><h2>The store didn't load</h2><p>${esc(err)}</p><div data-lane="e"><button class="bf bbtn main" tabindex="-1" data-act="shopagain" data-id="e/r">Try again</button></div></div>` : '<div class="bempty"><div class="loader"></div></div>';
        const spots = Shop.spots(f), go1 = (id, name, more) => `<button class="bf bchip" tabindex="-1" data-act="${more ? 'shoplist' : id}" data-id="go/${id}" ${more || ''}><b>${name}</b></button>`, row = (r) => shelf(r.id, r.title, r.items.filter((x) => !r.id.startsWith('you:') || !Shop.mine(x)).slice(0, 24).map((x) => shopCard(x, r.id)).join(''));
        const kinds = Shop.GENRES.slice(0, 20), all = f.rows.flatMap((r) => r.items), used = new Set(); let g = '';
        for (let i = 0; i < kinds.length; i += 5) g += `<div class="blane bfive" data-lane="kind${i}" data-col="1">${kinds.slice(i, i + 5).map((t) => { const fit = (y) => y.pic && y.tags.includes(t) && !used.has(y.id), x = all.find((y) => fit(y) && y.score >= 80) || all.find(fit); if (x) used.add(x.id); return `<button class="bf bsys bkind" tabindex="-1" data-act="shoplist" data-kind="tag" data-tag="${esc(t)}" data-id="kind/${esc(t)}" style="--h:${hue(t)}">${x ? `<img src="${esc(x.pic)}" alt="" loading="lazy" decoding="async">` : ''}<b>${esc(t)}</b></button>`; }).join('')}</div>`;
        const early = f.rows.filter((r) => /^(free|sale|you:)/.test(r.id)).sort((a, b) => a.id.startsWith('you:') - b.id.startsWith('you:')), late = f.rows.filter((r) => !early.includes(r));
        return `<div class="bscroll byou"><section class="bsec bfirst0"><div class="blane" data-lane="spot">${spots.map(({ x, why }) => `<button class="bf bspot" tabindex="-1" data-act="shop" data-g="${esc(x.id)}" data-id="spot/${esc(x.id)}" aria-label="${esc(x.name)}"><img src="${esc(x.pic)}" alt="" decoding="async"><span class="bspott"><b>${esc(x.name)}</b><small>${esc(why)}</small></span>${Shop.price(x.price)}</button>`).join('')}</div></section>
          <section class="bsec"><div class="blane bgos" data-lane="go">${go1('shopfind', 'Search the store')}${go1('shopwishes', `Wishlist${Shop.wishes().length ? ` (${Shop.wishes().length})` : ''}`)}${['sale', 'top', 'new', 'soon', 'free'].map((k) => go1(k, Shop.LISTS[k], `data-kind="${k}"`)).join('')}</div></section>
          ${early.map(row).join('')}<section class="bsec bpad"><h2>Genres</h2>${g}</section>${late.map(row).join('')}</div>`;
      },
      after(scr) { if (!Shop.data() && !scr.err) Shop.load().then(() => {}, (e) => { scr.err = e.message; }).then(() => { if (on && stack.includes(scr)) redraw(scr); }); },
    },
    shopl: {
      html(a) {
        const l = a.items, title = a.q ? `Results for "${a.q}"` : a.wish ? 'Your wishlist' : a.kind === 'tag' ? a.tag : Shop.LISTS[a.kind]; let h = '';
        for (let i = 0; l && i < l.length; i += 5) h += `<section class="bsec"><div class="blane bfive" data-lane="l${i}" data-col="1">${l.slice(i, i + 5).map((x) => shopCard(x, 'l')).join('')}</div></section>`;
        return `<div class="bscroll byou bpad"><h1>${esc(title)}</h1>${!l ? (a.err ? `<p class="bnone">${esc(a.err)}</p>` : '<div class="loader"></div>') : h || `<p class="bnone">${a.wish ? 'Nothing yet. Press Y on a game in the store to keep it here.' : 'No games found.'}</p>`}${a.more ? '<section class="bsec"><div class="blane" data-lane="more"><button class="bf bbtn" tabindex="-1" data-act="shopmore" data-id="more">Show more</button></div></section>' : ''}</div>`;
      },
      async after(scr) { const a = scr.args; if (a.items || a.err) return; try { const r = a.wish ? { items: await Shop.wishlist() } : await Shop.list(a.q ? 'find' : a.kind, a.q || a.tag || ''); a.items = r.items; a.more = r.more; a.page = 0; } catch (e) { a.err = e.message; } if (on && stack.includes(scr)) redraw(scr); },
    },
    shopg: {
      html(a) {
        const r = a.r, x = r ? r.item : Shop.get(a.id); if (!x) return a.err ? `<div class="bempty"><h2>That didn't load</h2><p>${esc(a.err)}</p></div>` : '<div class="bempty"><div class="loader"></div></div>';
        const g = Shop.mine(x), facts = [x.score ? `${x.score}% liked it` : '', x.soon ? `Coming ${/^\w+ \d+, /.test(x.soon) ? 'on ' : ''}${x.soon === 'Coming soon' ? 'soon' : x.soon}` : x.out ? `Released ${new Date(x.out * 1000).getFullYear()}` : '', x.dev, x.tags.slice(0, 4).join(', ')].filter(Boolean), m = (r && r.more) || {}, has = [m.most > 1 ? (m.most >= 99 ? 'Very many players' : `Up to ${m.most} players`) : '', ...(m.can || [])].filter(Boolean);
        return `<div class="bscroll bpage"><div class="bfirst"><div class="binfo2"><div class="bname"><span>${esc(x.name)}</span></div><p>${metaHtml(facts)}</p></div>${x.text ? `<p class="bsays">${esc(x.text)}</p>` : ''}
          <div class="bacts" data-lane="acts">${r && r.offers[0] ? `<button class="bf bbtn main" tabindex="-1" data-act="shopbuy" data-u="${esc(r.offers[0].url)}" data-id="b/first">${r.offers[0].until ? `Get it free on ${esc(r.offers[0].shop)}` : `Open on ${esc(r.offers[0].shop)}`}</button>` : ''}${g ? `<button class="bf bbtn" tabindex="-1" data-act="game" data-k="${esc(g.key)}" data-id="b/mine">${icon('check')}In your library</button>` : ''}<button class="bf bbtn" tabindex="-1" data-act="shopwish" data-g="${esc(a.id)}" data-id="b/wish">${icon('star')}${Shop.wished(a.id) ? 'On your wishlist' : 'Put on your wishlist'}</button></div></div>
          ${r ? `<section class="bsec"><h2>Where to get it${r.low ? `<small class="blowp">Lowest price ever: ${esc(r.low.now)}${r.low.usd ? ' US' : ''}</small>` : ''}</h2><div class="blane" data-lane="offers">${r.offers.map((o, i) => `<button class="bf btile boffer" tabindex="-1" data-act="shopbuy" data-u="${esc(o.url)}" data-id="o/${i}"><b>${esc(o.shop)}</b><small>${esc(o.best ? 'Lowest price' : o.pass ? 'Included with Game Pass' : o.until ? 'Free until ' + Shop.when(o.until) : 'Opens in your browser')}</small>${o.price ? Shop.price(o.price) : ''}</button>`).join('')}</div></section>` : a.err ? `<p class="bnone">${esc(a.err)}</p>` : '<div class="loader"></div>'}
          ${x.shots && x.shots.length ? `<section class="bsec"><h2>Pictures</h2><div class="blane" data-lane="shots">${x.shots.map((u, i) => `<button class="bf bshot" tabindex="-1" data-act="shopshot" data-n="${i}" data-id="s/${i}" aria-label="Picture ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div></section>` : ''}${m.text || has.length ? `<section class="bsec"><h2>About this game</h2>${has.length ? `<p class="bfacts">${metaHtml(has)}</p>` : ''}${m.text ? `<div data-lane="text"><button class="bf btext" tabindex="-1" data-act="shoptext" data-id="t/t"><span>${esc(m.text.slice(0, 700))}</span></button></div>` : ''}</section>` : ''}</div>`;
      },
      async after(scr) { const a = scr.args; hero({ shop: a.r ? a.r.item : Shop.get(a.id) || {} }, 0); if (a.r || a.err) return; try { a.r = await Shop.game(a.id); } catch (e) { a.err = e.message; } if (on && stack.includes(scr)) { const first = scr.focus; redraw(scr); if (scr === top() && !over() && first === 'b/wish' && a.r && !scr.moved) foc(byId(scr, 'b/first'), true); } },
    },
    stats: {
      html() {
        const s = lStatsOf(), n = (x) => x.toLocaleString(), hrs = (v) => `${n(Math.round(v / 3600))} hours`, t = (v, w) => `<div><b>${v}</b><span>${w}</span></div>`, bar = (id, name, v, max, say, more) => `<button class="bf bbar1" tabindex="-1" data-id="${esc(id)}" ${more}><span>${esc(name)}</span><i style="width:${Math.max(2, (v / max) * 100)}%"></i><small>${say}</small></button>`;
        const col = (id, title, l) => (l.length ? `<section class="bsec bstatc" data-zone="${id}"><h2>${title}</h2>${l.map((x, i) => `<div data-lane="${id}${i}">${x}</div>`).join('')}</section>` : '');
        return `<div class="bscroll byou bpad"><h1>Your library in numbers</h1><div class="btiles">${t(n(s.games), 'games')}${s.secs >= 3600 ? t(n(Math.round(s.secs / 3600)), 'hours played') : ''}${t(n(s.got), 'achievements')}${t(n(s.done), 'games with every achievement')}${t(n(s.fresh), 'never played yet')}</div>
          ${s.top.length ? shelf('most', 'Most played', s.top.slice(0, 20).map(([g, v]) => named(g, 'most', hrs(v))).join('')) : ''}${col('gen', 'Genres you spend time in', s.genres.slice(0, 8).map(([g, v]) => bar('t/' + g, g, v, s.genres[0][1], hrs(v), `data-act="tag" data-tag="${esc(g)}"`)))}</div>`;
      },
    },
    lib: { html: (a) => listHtml(a), after: listAfter },
    sys: {
      html() { const s = lSys(), rows = []; for (let i = 0; i < s.length; i += 5) rows.push(`<section class="bsec"><div class="blane bfive" data-lane="s${i}" data-col="1">${s.slice(i, i + 5).map((x) => sysCard(x, 'c')).join('')}</div></section>`); return `<div class="binfo side"></div><div class="bscroll bunder">${rows.join('')}</div>`; },
    },
    find: {
      html(a) {
        return `<div class="bfindl" data-zone="kb"><div class="bq${a.q ? '' : ' none'}" role="status">${icon('search')}<span>${esc(a.q || 'Search your games')}</span><i></i></div>
          ${keysHtml()}</div>
          <div class="bfindr" data-zone="hits"><p class="bcount"></p><div class="bscroll"><div class="bgrid" data-lane="grid"></div></div></div>`;
      },
      after(scr) { hits(scr); },
    },
    game: { html: gameHtml, after: gameAfter },
  };
  const empty = () => `<div class="bempty">${ready ? `<h2>Your library is empty</h2><p>Add a folder with games or connect Steam in the normal window. They all show up here.</p><div data-lane="e"><button class="bf bbtn main" tabindex="-1" data-act="exit" data-id="e/x">Close big picture mode</button></div>` : '<div class="loader"></div>'}</div>`;

  /* A list: the whole library, a console, a collection, or a way to play. a = { show, sort, sys, col, can: [], tags: [] } */
  function listOf(a) {
    const col = a.col && lCol(a.col), test = (SHOWS.find((s) => s[0] === a.show) || SHOWS[0])[2], inn = col && lIn(col);
    const l = (a.sys ? romGames().filter((g) => g.sys === a.sys && !lHid(g)) : inn ? every().filter(inn) : every().filter((g) => a.night || !g.sys));
    return l.filter((g) => test(g) && a.tags.every((t) => lTags(g).includes(t)) && a.can.every((c) => ((lAbout(g) || {}).can || []).includes(c)) && lFits(g, a.f, '', true) && (!a.score || lScore(g) >= a.score) && (!a.from.length || a.from.some((f) => lOpt('from', f)[2](g))) && (!a.night || Night.fits(g, a.night)));
  }
  function sorted(l, how) {
    if (how === 'name') return l.sort(lName);
    const f = { done: (g) => (g.total ? g.earned / g.total : -1), time: lTime, score: lScore, new: (g) => (lAbout(g) || {}).released || 0, long: (g) => lStory(g) ? 1 / lStory(g) : 0 }[how] || ((g) => g.last || 0), m = new Map(l.map((g) => [g, f(g)]));
    return l.sort((x, y) => m.get(y) - m.get(x) || lName(x, y));
  }
  const listName = (a) => (a.sys ? sysName(a.sys) : a.col ? (lCol(a.col) || {}).name || '' : a.night ? Night.title(a.night) : '');
  function listHtml(a) {
    const chip = (act, name, val, lit) => `<button class="bf bchip${lit ? ' lit' : ''}" tabindex="-1" data-act="${act}" data-id="c/${act}">${name ? `<small>${name}</small>` : ''}<b>${esc(val)}</b></button>`, n = a.tags.length + a.can.length + a.from.length + !!a.score + deep(a).length, quick = SHOWS.filter(([k]) => !a.sys || /^(all|favs|new)$/.test(k));
    return `<div class="binfo side"></div><div class="bchips"><h2>${esc(listName(a))}<span class="bcount"></span></h2><div data-lane="chips">${a.night ? chip('night', 'Players', Night.say(a.night), true) + (every().some(Night.emulated) ? chip('roms', 'Emulated games', a.night.roms === false ? 'Left out' : 'Shown', a.night.roms === false) : '') : ''}${chip('sort', 'Sort', SORTS.find((s) => s[0] === a.sort)[1])}${chip('filter', 'Filter', n ? [...a.can.map((c) => LCAN[c]), ...a.tags, ...(a.score ? [`${a.score}% and up`] : []), ...a.from.map((f) => lOpt('from', f)[1]), ...deep(a)].join(', ') : 'None', n)}</div></div>
      <div class="bquick" data-lane="quick">${quick.map(([k, name]) => `<button class="bf bchip${a.show === k ? ' lit' : ''}" tabindex="-1" data-act="quick" data-show="${k}" data-id="q/${k}" aria-pressed="${a.show === k}"><b>${name}</b></button>`).join('')}</div>
      <div class="bscroll bunder blow"><div class="bgrid" data-lane="grid"></div></div>`;
  }
  function listAfter(scr) {
    const a = scr.args, l = a.night ? Night.order(sorted(listOf(a), a.sort), a.night) : sorted(listOf(a), a.sort), host = q('.bgrid', scr.el);
    const might = a.night ? l.filter((g) => Night.fits(g, a.night) === 1).length : 0;
    q('.bcount', scr.el).textContent = might ? `${count(l.length - might)}, then ${might} that might fit` : count(l.length);
    if (!l.length) { host.removeAttribute('data-lane'); host.innerHTML = '<p class="bnone">No games fit. Try another filter.</p>'; return; }
    scr.grid = new Grid(scr, host, l, { cols: cols(8), tall: !a.sys || TALL.has(a.sys) });
  }
  const cols = (n) => Math.max(4, Math.round(n * (innerWidth / remPx()) / 100));   // more next to each other on a very wide screen
  const newList = (a = {}) => ({ show: 'all', sort: SORTS.some((s) => s[0] === store('bigSort')) ? store('bigSort') : 'recent', can: [], tags: [], from: [], score: 0, f: {}, ...a });
  const DEEP = ['time', 'long', 'last', 'ach', 'year', 'size', 'mine'], deep = (a) => Object.entries(a.f || {}).flatMap(([g, l]) => l.map((v) => lOpt(g, v)[1]));   // the ones the normal Library has beside its games

  /* Search: what starts with it comes first */
  function hits(scr) {
    const t = scr.args.q.trim().toLowerCase(), host = q('.bgrid', scr.el), box = q('.bq', scr.el);
    box.classList.toggle('none', !scr.args.q); q('span', box).textContent = scr.args.q || 'Search your games';
    const all = every(), l = t ? all.map((g) => { const n = g.name.toLowerCase(), i = n.indexOf(t); return [g, i < 0 ? 9 : i === 0 ? 0 : /[^\p{L}\p{N}]/u.test(n[i - 1]) ? 1 : 2]; }).filter((x) => x[1] < 9).sort((a, b) => a[1] - b[1] || !!a[0].sys - !!b[0].sys || (b[0].last || 0) - (a[0].last || 0) || lName(a[0], b[0])).map((x) => x[0]) : all.filter((g) => g.last).sort((a, b) => b.last - a.last).slice(0, 12);
    q('.bcount', scr.el).textContent = t ? (l.length ? count(l.length) : `Nothing called "${scr.args.q.trim()}"`) : l.length ? 'Played lately' : '';
    host.replaceChildren(); q('.bfindr .bscroll', scr.el).scrollTop = 0; scr.gi = 0;
    scr.grid = l.length ? new Grid(scr, host, l.slice(0, 300), { cols: cols(5) }) : null;
  }
  function type(c) { if (over() && over().typed) return over().typed(c); const scr = top(); if (scr.id !== 'find') return; const a = scr.args; a.q = c === null ? '' : c === '' ? a.q.slice(0, -1) : (a.q + c).replace(/^\s+/, '').slice(0, 40); hits(scr); if (!cur || !cur.isConnected) foc(q('.bkey', scr.el), true); }

  /* A game's page */
  function gameHtml({ key }) {
    const g = find(key); if (!g) return '';
    const a = lArt(g), more = L.more.get(g.key) || {}, ab = lAbout(g) || {}, shots = g.sys ? g.media.shots.map((u) => ({ small: u, big: u })) : more.shots || [], vid = g.sys && g.media.video, play = lPlay(g), like = lAlike(g, 16).filter((x) => !lHid(x));
    const long = lLong(g), list = Array.isArray(g.achievements) ? g.achievements : [], got = list.filter((x) => x.earned).sort((x, y) => (y.time || 0) - (x.time || 0)), next = list.filter((x) => !x.earned && !x.hidden).sort((x, y) => (y.rarity || 0) - (x.rarity || 0));
    const ach = (x, i) => `<button class="bf bach${x.earned ? '' : ' todo'}" tabindex="-1" data-act="ach" data-id="a/${i}">${x.icon ? `<img src="${esc(x.icon)}" alt="" loading="lazy">` : `<span class="lunico">${icon(x.earned ? 'trophy' : 'lock')}</span>`}<span><b>${esc(x.name)}</b><small>${esc(aDesc(lSteamId(g), x))}</small><em>${x.earned ? (x.time ? esc(ago(x.time)) : 'Unlocked') : x.rarity ? `${Number(x.rarity).toFixed(x.rarity < 10 ? 1 : 0)}% of players have it` : 'Locked'}</em></span></button>`;
    needTexts(lSteamId(g), list, changed);
    const btn = (act, name, ic, main) => `<button class="bf bbtn${main ? ' main' : ''}" tabindex="-1" data-act="${act}" data-id="b/${act}" data-k="${esc(g.key)}">${ic ? icon(ic) : ''}<span>${esc(name)}</span></button>`;
    return `<div class="bscroll bpage"><section class="bsec bfirst"><div class="binfo2"><div class="bname${a.logo ? ' haslogo' : ''}">${a.logo ? `<img class="llogo" src="${esc(a.logo)}" alt="">` : ''}<span>${esc(g.name)}</span></div><p>${metaHtml(meta(g))}</p>
        ${g.total ? `<i class="bprog"><i style="width:${Math.round((g.earned / g.total) * 100)}%"></i></i>` : ''}</div>
        <div data-lane="acts" class="bacts">${play ? btn('play', lVerb(g), 'play', true) : ''}${btn('fav', lIsFav(g) ? 'Favorite' : 'Add to favorites', lIsFav(g) ? 'star-fill' : 'star')}${btn('opts', 'Options', 'dots')}</div>
        ${play ? '' : `<p class="bnote">Lodestar can't start this one from here. It's on ${esc(srcOf(g))}.</p>`}
        ${more.text ? `<div data-lane="text"><button class="bf btext" tabindex="-1" data-act="text" data-id="t/t"><span>${esc(more.text)}</span></button></div>` : ''}<p class="bfacts">${metaHtml([lTags(g).slice(0, 4).join(', '), more.dev ? 'By ' + more.dev : '', more.players ? `${more.players} players` : '', (ab.can || []).filter((c) => /^(coop|couch|pad)$/.test(c) && !g.sys).map((c) => LCAN[c]).join(', ')].filter(Boolean))}</p>${long ? `<p class="bfacts">${metaHtml(['Story', 'Story and extras', 'Everything'].map((n, i) => (long[i] ? `${n}: ${lSpan(long[i])}` : '')).filter(Boolean).concat('Data from IGDB.com'))}</p>` : ''}</section>
      ${vid || shots.length ? shelf('shots', 'Pictures', (vid ? `<button class="bf bshot" tabindex="-1" data-act="shot" data-n="0" data-id="p/v" aria-label="Video"><video src="${esc(vid)}" muted loop playsinline preload="metadata"></video><em>${icon('play')}</em></button>` : '') + shots.slice(0, 16).map((s, i) => `<button class="bf bshot" tabindex="-1" data-act="shot" data-n="${i + (vid ? 1 : 0)}" data-id="p/${i}" aria-label="Picture ${i + 1}"><img src="${esc(s.small)}" alt="" loading="lazy" decoding="async"></button>`).join('')) : ''}
      ${list.length ? shelf('achs', `Achievements, ${g.earned} of ${g.total}`, [...got.slice(0, 12), ...next.slice(0, 24)].map(ach).join('')) : ''}
      ${g.copies ? shelf('copies', 'Your copies', g.copies.map((c, i) => tile('copy', 'copy/' + i, srcOf(c), [gameSays(c), lPc(c) ? 'on this PC' : ''].filter(Boolean).join(', '), '', `data-n="${i}"`)).join('')) : ''}
      ${like.length > 2 ? shelf('like', 'More like this', like.map((x) => card(x, 'like')).join('')) : ''}</div>`;
  }
  async function gameAfter(scr) {
    const g = find(scr.args.key); if (!g) { if (top() === scr) setTimeout(back); return; }
    hero(g, 0);
    if (!L.more.get(g.key)) { await lMore(g); if (on && L.more.get(g.key) && stack.includes(scr)) redraw(scr); }
  }

  /* ---------- going places ---------- */
  function draw(scr) { const s = SCREENS[scr.id]; scr.grid = null; scr.html = s.html(scr.args); scr.el.innerHTML = scr.html; if (s.after) s.after(scr); }
  function push(id, args = {}, start = '') {
    const old = top(); if (old) old.el.hidden = true;
    const el = document.createElement('div'), scr = { id, args, el, mem: {}, gi: 0, focus: start }; el.className = 'bscr b-' + id;
    q('.bscreens').append(el); stack.push(scr); frame(); draw(scr); land(scr);
  }
  /** The bar on top shows on the four main screens. */
  function frame() { root.classList.toggle('deep', stack.length > 1); qa('.btab').forEach((b) => { const is = b.dataset.tab === tab; b.classList.toggle('now', is); if (is) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); q('[data-tab=sys]').hidden = !S.roms.systems.length; }
  function land(scr) {
    const el = scr.focus && (byId(scr, scr.focus) || (/^g\//.test(scr.focus) && scr.grid && scr.grid.at(scr.gi)));
    foc(el || (scr.id === 'lib' && scr.grid ? scr.grid.at(0) : q('.bf', scr.el)) || q('.btab.now'), true);
  }
  const byId = (scr, id) => {
    if (scr.grid && id.startsWith(scr.grid.id + '/')) { const i = scr.grid.list.findIndex((g) => scr.grid.id + '/' + g.key === id); return i < 0 ? null : scr.grid.at(i); }
    return q(`[data-id="${CSS.escape(id)}"]`, scr.el);
  };
  function goTab(t) {
    if (t === tab && stack.length === 1) return;
    tab = t; for (const s of stack) s.el.remove(); stack = []; unlight();
    push(t, t === 'lib' ? newList() : t === 'find' ? { q: '' } : {});
  }
  function sideTab(n) { const l = TABS.map((t) => t[0]).filter((t) => t !== 'sys' || S.roms.systems.length), i = l.indexOf(tab) + n; if (stack.length > 1 || over()) return; if (l[i]) { tone('ok'); goTab(l[i]); } else tone('no'); }
  function back() {
    if (over()) { tone('back'); return over().close(); }
    if (stack.length > 1) { tone('back'); const s = stack.pop(); s.el.remove(); unlight(); const t = top(); t.el.hidden = false; frame(); if (t.dirty) redraw(t); else { if (t.grid && t.grid.host.isConnected) t.grid.draw(); land(t); } return; }
    if (tab !== 'home') { tone('back'); return goTab('home'); }
    menu();
  }
  /** Draws a screen again without losing your place. */
  function redraw(scr) {
    scr.dirty = false;
    const fresh = SCREENS[scr.id].html(scr.args);
    if (fresh === scr.html && scr.id !== 'lib' && scr.id !== 'find') return;
    const sc = q('.bscroll', scr.el), y = sc ? sc.scrollTop : 0, xs = {}, here = cur && scr.el.contains(cur) && cur.dataset.id, held = over() || (cur && !here), gi = scr.gi;
    qa('.blane', scr.el).forEach((l) => { xs[l.dataset.lane] = l.scrollLeft; });
    if (here) scr.focus = here;
    draw(scr); scr.gi = gi;
    const now = q('.bscroll', scr.el); if (now) now.scrollTop = y; if (scr.grid) scr.grid.draw();
    qa('.blane', scr.el).forEach((l) => { if (xs[l.dataset.lane]) l.scrollLeft = xs[l.dataset.lane]; });
    if (!held && scr === top()) land(scr); else if (over() && was && !was.isConnected) was = byId(scr, scr.focus);
  }
  let newsSoon = 0;
  function changed() { if (!on) return; clearTimeout(newsSoon); newsSoon = setTimeout(() => { if (!on) return; frame(); for (const s of stack) s.dirty = true; redraw(top()); hints(); }, 60); }

  /* ---------- choosing ---------- */
  function unlight() { if (cur) cur.classList.remove('on'); cur = null; }
  /** How far down a section this row is: Browse has many rows under one title, and the screen follows the row. */
  const rowIn = (sec, lane) => (lane && sec.contains(lane) ? lane.offsetTop - q('[data-lane]', sec).offsetTop : 0);
  function foc(el, quiet) {
    if (!el) return;
    if (cur && cur !== el) { cur.classList.remove('on'); const v = q('video', cur); if (v && cur.matches('.bshot')) v.pause(); }
    const moved = cur !== el; cur = el; el.classList.add('on'); el.focus({ preventScroll: true });
    const scr = top(), lane = el.closest('[data-lane]'), inScr = scr && scr.el.contains(el);
    if (inScr) { scr.focus = el.dataset.id; if (lane && !lane.classList.contains('bgrid')) scr.mem[lane.dataset.lane] = el.dataset.id; if (el.dataset.i) scr.gi = Number(el.dataset.i); }
    if (lane && lane.scrollWidth > lane.clientWidth + 2) { const pad = 4 * remPx(), l = el.offsetLeft, r = l + el.offsetWidth, to = glides.has(lane) ? glides.get(lane).to : lane.scrollLeft, ahead = Math.min(el.offsetWidth * 0.8, lane.clientWidth * 0.2); if (l - pad - ahead < to) glide(lane, 'scrollLeft', l - pad - ahead); else if (r + pad + ahead > to + lane.clientWidth) glide(lane, 'scrollLeft', r + pad + ahead - lane.clientWidth); }
    if (lane && lane.dataset.v) glide(lane, 'scrollTop', el.offsetTop - (lane.clientHeight - el.offsetHeight) / 2);
    if (inScr) {
      if (scr.grid && scr.grid.host.contains(el)) scr.grid.show(el); else {
        const sc = el.closest('.bscroll'), sec = el.closest('.bsec');
        if (sc && sec) glide(sc, 'scrollTop', scr.id === 'home' ? sec.offsetTop : sec.classList.contains('bfirst') ? 0 : scr.id === 'sys' ? sec.offsetTop - (sc.clientHeight - sec.offsetHeight) / 2 : sec.offsetTop + rowIn(sec, lane) - sc.clientHeight * 0.3); else if (scr.id === 'lib') glide(q('.bscroll', scr.el), 'scrollTop', 0);
      }
      say(q('.binfo', scr.el)); if (moved && !quiet) scr.moved = true; root.classList.toggle('low', /^(game|shopg)$/.test(scr.id) && !el.closest('.bfirst'));
      if (el.dataset.g) { const x = Shop.get(el.dataset.g); if (x) hero({ shop: x }); } else if (scr.id === 'shopg') { if (el.matches('.bshot')) hero({ shop: { hero: q('img', el).src } }); } else if (scr.id !== 'game') { const g = find(el.dataset.k || el.dataset.hero || ''); if (g) hero(g); }
    }
    const v = el.matches('.bshot') && q('video', el); if (v && !RM && awake()) v.play().catch(() => {});
    if (moved && !quiet) tone('move');
    hints();
  }
  const seen = (el) => el.offsetParent !== null;
  function lanes() {
    if (over()) return qa('[data-lane]', over().el).filter((l) => seen(l) && q('.bf', l));
    return [...(stack.length === 1 ? qa('.btabs') : []), ...qa('[data-lane]', top().el)].filter((l) => seen(l) && q('.bf', l));
  }
  /** Into a lane: where you were in it, or below what you came from. */
  function enter(lane, from) {
    const scr = top();
    if (lane.classList.contains('bgrid') && scr.grid) return scr.grid.at(scr.gi);
    if (lane.classList.contains('btabs')) return q('.btab.now', lane);
    const l = qa('.bf', lane);
    if (lane.dataset.col && from && from.closest('[data-col]')) return l[Math.min(l.length - 1, qa('.bf', from.closest('[data-lane]')).indexOf(from))];
    return l.find((x) => x.dataset.id === scr.mem[lane.dataset.lane]) || l[0];
  }
  function move(dir) {
    if (over() && over().key && over().key(dir)) return;
    if (!cur || !cur.isConnected || (over() && !over().el.contains(cur))) return foc(q('.bf', over() ? over().el : top().el) || q('.btab.now'));
    const scr = top(), lane = cur.closest('[data-lane]'), side = dir === 'left' || dir === 'right', fwd = dir === 'right' || dir === 'down', zone = cur.closest('[data-zone]');
    let to = null;
    if (lane.classList.contains('bgrid') && scr.grid) { to = scr.grid.next(cur, dir); if (to === cur) return tone('no'); } else if (side && !lane.dataset.v) { const l = qa('.bf', lane).filter(seen); to = l[l.indexOf(cur) + (fwd ? 1 : -1)]; } else if (!side && lane.dataset.v) { const l = qa('.bf', lane); to = l[(l.indexOf(cur) + (fwd ? 1 : -1) + l.length) % l.length]; }
    if (!to && side && zone) { const z = qa('[data-zone]', scr.el).find((x) => x !== zone), l = z && fwd === (z.dataset.zone === 'hits') && qa('[data-lane]', z).filter((x) => q('.bf', x)); if (l && l.length) to = z.dataset.zone === 'kb' ? byId(scr, scr.kb || 'k/a') : enter(l[0]); }
    if (!to && !side && !lane.dataset.v) { const l = lanes().filter((x) => x.classList.contains('btabs') || !zone || zone.contains(x)), n = l[l.indexOf(lane) + (fwd ? 1 : -1)]; to = n && enter(n, cur); }
    if (!to) return tone('no');
    if (to.matches('.bkey')) scr.kb = to.dataset.id;
    foc(to);
  }
  function page(n) {   // a screenful, or from letter to letter when the list is sorted by name
    const scr = top(), g = scr.grid; if (over() || !g) return;
    const i = cur && g.host.contains(cur) ? Number(cur.dataset.i) : scr.gi; let to = i + n * g.cols * 3;
    if (scr.id === 'lib' && scr.args.sort === 'name') {
      const ch = (x) => { const c = plainName(g.list[x].name)[0] || '#'; return /\p{L}/u.test(c) ? c.toUpperCase() : '#'; }; let k = i;
      if (n > 0) { while (k < g.list.length - 1 && ch(k) === ch(i)) k++; } else { if (k > 0) k--; const c = ch(k); while (k > 0 && ch(k - 1) === c) k--; }
      to = k; const box = q('.bletter'); box.textContent = ch(k); box.classList.remove('go'); void box.offsetWidth; box.classList.add('go');
    }
    foc(g.at(to));
  }
  const ACTS = {
    tab: (el) => goTab(el.dataset.tab), game: (el) => push('game', { key: el.dataset.k }), sys: (el) => push('lib', newList({ sys: el.dataset.sys })), exit: () => close(), menu: () => menu(),
    list: (el) => { const d = el.dataset; push('lib', newList({ ...(d.col ? { col: d.col } : {}), ...(d.show ? { show: d.show } : {}), ...(d.can ? { can: [d.can] } : {}) })); },
    type: (el) => type(el.dataset.c), rub: () => type(''), wipe: () => type(null), spin: () => spin(),
    play: (el) => launch(find(el.dataset.k)), fav: (el) => fav(find(el.dataset.k)), opts: (el) => options(find(el.dataset.k)),
    text: () => { const g = find(top().args.key); reading(g.name, L.more.get(g.key).text); }, ach: (el) => reading(q('b', el).textContent, [q('small', el).textContent, q('em', el).textContent].filter(Boolean).join('\n\n')),
    shot: (el) => viewer(find(top().args.key), Number(el.dataset.n)),
    quick: (el) => set({ show: el.dataset.show }), tag: (el) => push('lib', newList({ tags: [el.dataset.tag] })), stats: () => push('stats'), year: () => Year.open(), night: () => night(), roms: () => { const x = top().args.night, roms = x.roms === false; Night.now({ roms }); set({ night: { ...x, roms } }); }, copy: (el) => { const g = find(top().args.key), c = g.copies[el.dataset.n]; if (lPc(c) && lPlay(c)) launch(c); else note(`The copy on ${srcOf(c)} isn't installed`); },
    typed: () => over().done(),
    shop: (el) => push('shopg', { id: el.dataset.g }), shopwish: () => fav(null), shopagain: () => { top().err = null; top().html = ''; draw(top()); land(top()); }, shopwishes: () => push('shopl', { wish: true }), shoplist: (el) => push('shopl', { kind: el.dataset.kind, tag: el.dataset.tag || '' }),
    shoptext: () => { const r = top().args.r; reading(r.item.name, r.more.text); },
    shopfind: () => ask('Search the store', 'Search', (t) => (t.length < 2 ? tone('no') : push('shopl', { q: t }))),
    shopbuy: (el) => { window.api.openExternal(el.dataset.u); note('Opened in your browser'); },
    async shopmore() { const scr = top(), a = scr.args; if (a.busy) return; a.busy = true; try { const r = await Shop.list(a.kind, a.tag, a.page + 1), had = new Set(a.items.map((x) => x.id)), next = r.items.find((x) => !had.has(x.id)); a.page++; a.more = r.more; a.items = [...a.items, ...r.items.filter((x) => !had.has(x.id))]; if (next && scr === top() && !over()) { unlight(); redraw(scr); foc(byId(scr, 'l/' + next.id), true); } } catch (e) { note(e.message); } a.busy = false; },
    shopshot: (el) => { const l = top().args.r ? top().args.r.item.shots : Shop.get(top().args.id).shots; let n = Number(el.dataset.n); const show = () => { o.el.innerHTML = `<img src="${esc(l[n])}" alt=""><p>${n + 1} of ${l.length}</p>`; }, o = layer('view', 'Pictures', '', { key(d) { const to = n + (d === 'right' ? 1 : d === 'left' ? -1 : 0); if (to === n) return true; if (!l[to]) tone('no'); else { tone('move'); n = to; show(); const b = byId(top(), 's/' + n); if (b) was = b; } return true; } }); show(); },
    sort: () => { const a = top().args; sheet('Sort by', () => SORTS.filter(([k]) => (!a.sys || !/^(done|score)$/.test(k)) && (k !== 'long' || a.sort === k || listOf(a).some(lStory))).map(([k, n]) => ({ name: n, on: a.sort === k, fn: () => { store('bigSort', k); set({ sort: k }); } }))); },
    filter: () => filters(), item: (el) => over().pick(Number(el.dataset.n)), close: () => over().close(),
  };
  function press(el = cur) { if (!el || !ACTS[el.dataset.act]) return; if (!/^(type|rub|wipe)$/.test(el.dataset.act)) tone('ok'); else tone('move'); ACTS[el.dataset.act](el); hints(); }
  function set(patch) { const scr = top(); Object.assign(scr.args, patch); scr.gi = 0; if (cur && scr.el.contains(cur)) scr.focus = cur.dataset.id; const said = q('.binfo', scr.el).innerHTML; draw(scr); q('.binfo', scr.el).innerHTML = said; if (!over()) land(scr); else was = byId(scr, scr.focus); }
  const chosen = () => { const k = cur && (cur.dataset.k || (top().id === 'game' && !over() && top().args.key)); return k && !over() ? find(k) : null; };
  function fav(g) { if (!g && cur && cur.dataset.g && !over()) { const x = Shop.get(cur.dataset.g), is = Shop.wish(cur.dataset.g); if (x) note(is ? `${x.name} is on your wishlist` : `Took ${x.name} off your wishlist`); return changed(); } if (!g) return; const is = !lIsFav(g); lFlip('favs', g, is); note(is ? `${g.name} is a favorite now` : `Took ${g.name} out of your favorites`); changed(); }

  /* ---------- on top: lists to choose from, text, pictures, starting a game ---------- */
  function layer(cls, label, html, more = {}) {
    if (!overs.length) was = cur;
    const el = document.createElement('div'), from = overs.length ? cur : null; el.className = 'bover ' + cls; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', label); el.innerHTML = html; root.append(el);
    const o = { el, ...more, close() { const i = overs.indexOf(o); if (i < 0) return; overs.splice(i, 1); el.classList.add('out'); setTimeout(() => el.remove(), RM ? 0 : 200); if (o.gone) o.gone(); if (!on) return; if (over()) foc(from && from.isConnected ? from : q('.bf', over().el), true); else { const t = top(); if (t.dirty) redraw(t); if (was && was.isConnected) foc(was, true); else land(t); } hints(); } };
    overs.push(o); const f = q('.bf.want', el) || q('.bf', el); if (f) foc(f, true); else unlight(); hints(); return o;
  }
  /** items(): [{ name, note, on, head, fn, stay }]. With `stay` it remains open, for choosing several. */
  function sheet(title, items) {
    let l = items();
    const html = () => `<div class="bsheet"><h2>${esc(title)}</h2><div class="bitems" data-lane="v" data-v="1">${l.map((x, n) => (x.head ? `<h3>${esc(x.name)}</h3>` : `<button class="bf bitem${x.on ? ' set' : ''}" tabindex="-1" data-act="item" data-n="${n}" data-id="i/${esc(x.name)}" ${x.on === undefined ? '' : `aria-pressed="${!!x.on}"`}><span>${esc(x.name)}</span>${x.note ? `<small>${esc(x.note)}</small>` : ''}${x.on ? icon('check') : ''}</button>`)).join('')}</div></div>`;
    const o = layer('side', title, html(), { pick(n) { const x = l[n]; if (!x.stay) { o.close(); x.fn(); return; } x.fn(); l = items(); const y = q('.bitems', o.el).scrollTop, id = cur.dataset.id; o.el.innerHTML = html(); q('.bitems', o.el).scrollTop = y; foc(q(`[data-id="${CSS.escape(id)}"]`, o.el) || q('.bf', o.el), true); } });
    const at = q('.bitem.set', o.el); if (at && !l.some((x) => x.stay)) foc(at, true);
    return o;
  }
  /** Game night: how many, then where. */
  function night() {
    const a = top().args, had = a && a.night;
    const plain = (x) => ({ ...Night.now(x), how: 'any', pc: false });   // there are filters for those here
    sheet('How many of you?', () => Night.COUNTS.map(([n, name]) => ({ name: name + ' players', note: String(Night.list({ ...plain(), n }, every()).sure.length), on: (had || Night.now()).n === n, fn: () => sheet('Where?', () => Object.entries(Night.WHERE).map(([k, w]) => ({ name: w.name, note: String(Night.list({ ...plain(), n, where: k }, every()).sure.length), on: (had || Night.now()).where === k, fn: () => { const x = plain({ n, where: k }); if (had) set({ night: x }); else push('lib', newList({ night: x })); } }))) })));
  }
  function filters() {
    Space.want();
    sheet('Filter', () => {
      const a = top().args, l = listOf(a), n = new Map(); for (const g of listOf(a)) for (const t of lTags(g)) n.set(t, (n.get(t) || 0) + 1);
      const flip = (k, v) => () => set({ [k]: a[k].includes(v) ? a[k].filter((x) => x !== v) : [...a[k], v] });
      const can = Object.entries(LCAN).map(([k, name]) => [k, name, l.filter((g) => ((lAbout(g) || {}).can || []).includes(k)).length]).filter((x) => x[2] || a.can.includes(x[0]));
      const from = a.sys ? [] : LGROUPS.find((x) => x.id === 'from').opts.filter((o) => o[0] !== 'rom').map((o) => [o[0], o[1], l.filter(o[2]).length]).filter((x) => x[2] || a.from.includes(x[0]));
      const moods = [...n].filter(([t]) => LMOODS.has(t) && !a.tags.includes(t)).sort((x, y) => y[1] - x[1]).slice(0, 16);
      const tags = [...n].filter(([t]) => LGENRES.has(t) || a.tags.includes(t)).sort((x, y) => a.tags.includes(y[0]) - a.tags.includes(x[0]) || y[1] - x[1]).slice(0, 24); for (const t of a.tags) if (!tags.some((x) => x[0] === t)) tags.unshift([t, 0]);
      return [...(a.tags.length + a.can.length + a.from.length + a.score + deep(a).length ? [{ name: 'Clear all', fn: () => set({ tags: [], can: [], from: [], score: 0, f: {} }) }, ...(a.sys || a.col ? [] : [{ name: 'Save as a collection', fn: () => ask('Name this collection', 'Save', (name) => { lSaveCols([...lCols(), { id: 'c' + Date.now().toString(36), name, f: { ...(a.tags.length ? { tag: a.tags } : {}), ...(a.can.length ? { play: a.can } : {}), ...(a.score ? { score: [String(a.score)] } : {}), ...(a.from.length ? { from: a.from } : {}), ...a.f } }]); note(`${name} is under Browse now`); changed(); }) }])] : []), ...[[90, 'Loved, 90% and up'], [80, 'Liked, 80% and up']].filter((x) => a.score === x[0] || l.some((g) => lScore(g) >= x[0])).flatMap(([v, name], i) => [...(i ? [] : [{ head: true, name: 'Reviews' }]), { name, note: String(l.filter((g) => lScore(g) >= v).length), on: a.score === v, stay: true, fn: () => set({ score: a.score === v ? 0 : v }) }]),
        ...(from.length ? [{ head: true, name: 'Where it is' }] : []), ...from.map(([k, name, c]) => ({ name, note: String(c), on: a.from.includes(k), stay: true, fn: flip('from', k) })), ...(can.length ? [{ head: true, name: 'How to play' }] : []), ...can.map(([k, name, c]) => ({ name, note: String(c), on: a.can.includes(k), stay: true, fn: flip('can', k) })), ...(tags.length ? [{ head: true, name: 'Genre' }] : []), ...tags.map(([t, c]) => ({ name: t, note: String(c), on: a.tags.includes(t), stay: true, fn: flip('tags', t) })), ...(moods.length ? [{ head: true, name: 'Mood' }] : []), ...moods.map(([t, c]) => ({ name: t, note: String(c), on: false, stay: true, fn: flip('tags', t) })),
        ...LGROUPS.filter((x) => DEEP.includes(x.id)).flatMap((x) => { const mine = a.f[x.id] || [], base = mine.length ? listOf({ ...a, f: { ...a.f, [x.id]: [] } }) : l, o = x.opts.map(([v, name, t]) => [v, name, base.filter(t).length]).filter((y) => y[2] || mine.includes(y[0])); return o.length ? [{ head: true, name: x.name }, ...o.map(([v, name, c]) => ({ name, note: String(c), on: mine.includes(v), stay: true, fn: () => { const now = mine.includes(v) ? mine.filter((y) => y !== v) : [...mine, v], f = { ...a.f, [x.id]: now }; if (!now.length) delete f[x.id]; set({ f }); } }))] : []; }),
        ...(can.length + tags.length ? [] : [{ name: 'Nothing to filter by here', fn() {} }])];
    });
  }
  /** Asks for a name. The letters are there for a controller; a keyboard just types. */
  function ask(title, verb, then) {
    let t = '';
    const o = layer('mid', title, `<div class="bread bask"><h2>${esc(title)}</h2><div class="bq none"><span></span><i></i></div>${keysHtml()}<div data-lane="ok" class="bacts"><button class="bf bbtn main" tabindex="-1" data-act="typed" data-id="ask/ok">${esc(verb)}</button><button class="bf bbtn" tabindex="-1" data-act="close" data-id="ask/no">Cancel</button></div></div>`, {
      typed(c, kb) { o.kb = !!kb; t = c === null ? '' : c === '' ? t.slice(0, -1) : (t + c).replace(/^\s+/, '').slice(0, 40); q('.bq span', o.el).textContent = t; q('.bq', o.el).classList.toggle('none', !t); }, done() { const n = t.trim(); if (!n) return tone('no'); o.close(); then(n); } });
  }
  async function options(g) {
    if (!g) return;
    if (g.sys && !L.more.get(g.key)) await lMore(g);
    if (!on || over()) return;
    const more = L.more.get(g.key) || {}, run = (L.with || {})[g.gid] || more.runs;
    sheet(g.name, () => [
      ...(lPlay(g) ? [{ name: lVerb(g), fn: () => launch(g) }] : []), ...(top().id === 'game' && top().args.key === g.key ? [] : [{ name: 'See the game', fn: () => push('game', { key: g.key }) }]),
      { name: lIsFav(g) ? 'Remove from favorites' : 'Add to favorites', fn: () => fav(g) },
      { name: 'Your plan', note: Plan.of(g) ? Plan.STATES[Plan.of(g).s] : '', fn: () => sheet('Your plan', () => [...Object.entries(Plan.STATES).map(([k, n]) => ({ name: n, on: (Plan.of(g) || {}).s === k, fn: () => { Plan.set(g, k); note(`${g.name}: ${n}`); } })), ...(Plan.of(g) ? [{ name: 'Take it off your plan', fn: () => { Plan.set(g, ''); note(`${g.name} is off your plan`); } }] : [])]) },
      ...([{ name: 'Collections', fn: () => sheet('Collections', () => [{ name: 'New collection', fn: () => ask('Name the new collection', 'Create', (name) => { lSaveCols([...lCols(), { id: 'c' + Date.now().toString(36), name, keys: [g.key] }]); note(`Added ${g.name} to ${name}`); changed(); }) }, ...lCols().filter((c) => !c.f).map((c) => { const inn = lIn(c)(g); return { name: c.name, on: inn, stay: true, fn: () => { lSaveCols(lCols().map((y) => (y.id !== c.id ? y : { ...y, keys: inn ? y.keys.filter((k) => !g.keys.includes(k)) : [...y.keys, g.key] }))); changed(); } }; })]) }]),
      ...(g.copies ? [{ name: 'Show copies separately', fn: () => { lApart(g); if (top().id === 'game') back(); } }] : []),
      ...(lNew(g) && !g.sys && !(S.prefs.libSkip || []).includes(g.key) ? [{ name: "Don't recommend this", fn: () => { lFlip('libSkip', g, true); note(`Lodestar won't recommend ${g.name} any more`); changed(); } }] : []),
      ...(g.sys && (more.with || []).length > 1 ? [{ name: 'Runs with', note: run, fn: () => sheet('Runs with', () => more.with.map((x) => ({ name: x, on: x === run, fn: () => { L.with = { ...L.with, [g.gid]: x }; note(`The next time it starts in ${x}`); } }))) }] : []),
      ...(svKey(g) ? [{ name: 'Save backups', fn: () => saves(g) }] : []),
      { name: 'Hide from library', fn: () => { lFlip('hiddenGames', g, true); note(`${g.name} is hidden. The filters in the normal Library have it`); if (top().id === 'game') back(); changed(); } },
    ]);
  }
  /** Backups of a game's saves: make one, or go back to one. */
  async function saves(g) {
    const key = svKey(g); let d; try { d = await call(window.api.saves(key)); } catch (e) { return reading("That didn't work", e.message); }
    if (!on || over()) return; if (!d.can) return note("Lodestar doesn't know where the saves of this game are");
    const go = async (what, fn) => { note(what); try { note(await fn()); } catch (e) { if (on) reading("That didn't work", e.message); } };
    sheet('Save backups', () => [
      { name: 'Back up now', fn: () => go('Backing up', async () => SVDID[await call(window.api.savesNow(key))]) }, ...(d.versions.length ? [{ head: true, name: 'Go back to' }] : []),
      ...d.versions.map((v) => ({ name: svWhen(v.at), note: SVWHY[v.why] || '', fn: () => sheet(`Go back to ${svWhen(v.at)}?`, () => [{ head: true, name: d.emu && !d.alone ? `This is for all games in ${d.emu}. What you have now is backed up first.` : 'What you have now is backed up first.' }, { name: 'Go back', fn: () => go('Going back', async () => { await call(window.api.savesBack(key, v.file)); return `Your saves are back to ${svWhen(v.at)}`; }) }, { name: 'Cancel', fn: () => {} }]) })),
    ]);
  }
  function menu() {
    sheet('Big picture mode', () => [
      { name: 'Close big picture mode', fn: () => close() }, { name: 'What should I play?', fn: () => spin() }, { name: 'Game night', fn: () => night() }, { name: 'Your stats', fn: () => push('stats') }, { name: `Your ${Year.usual()} in games`, fn: () => Year.open() }, { name: 'Search', fn: () => goTab('find') },
      { name: 'Theme', note: THEMES[document.documentElement.dataset.theme].name, fn: () => sheet('Theme', () => Object.entries(THEMES).map(([k, t]) => ({ name: t.name, on: document.documentElement.dataset.theme === k, stay: true, fn: () => { setPref({ theme: k }); } }))) },
      ...[['sndBig', 'Button sounds'], ['sndVid', 'Video sound']].map(([k, name]) => ({ name, note: sounds(k) ? 'On' : 'Off', stay: true, fn: () => { setPref({ [k]: !sounds(k) }); } })),
    ]);
  }
  /** Something to read, as long as it takes. */
  function reading(title, text) { const o = layer('mid', title, `<div class="bread"><h2>${esc(title)}</h2><div class="btxt">${esc(text)}</div><div data-lane="r"><button class="bf bbtn" tabindex="-1" data-act="close" data-id="r/x">Close</button></div></div>`, { key(d) { const t = q('.btxt', o.el); if (d === 'up' || d === 'down') { const g = glides.get(t); glide(t, 'scrollTop', (g ? g.to : t.scrollTop) + (d === 'down' ? 1 : -1) * t.clientHeight * 0.4); } return true; } }); return o; }
  function viewer(g, n) {
    const more = L.more.get(g.key) || {}, l = [...(g.sys && g.media.video ? [{ v: g.media.video }] : []), ...(g.sys ? g.media.shots.map((u) => ({ big: u, small: u })) : (more.shots || []).slice(0, 16))];
    const show = (i) => { n = Math.max(0, Math.min(l.length - 1, i)); const x = l[n]; o.el.innerHTML = `${x.v ? `<video src="${esc(x.v)}" autoplay loop playsinline ${sounds('sndVid') ? '' : 'muted'}></video>` : `<img src="${esc(x.big)}" alt="" style="background-image:url('${esc(x.small)}')"${g.sys ? ' class="old"' : ''}>`}<p>${n + 1} of ${l.length}</p>`; };
    const o = layer('view', 'Pictures of ' + g.name, '', { key(d) { const to = n + (d === 'right' ? 1 : d === 'left' ? -1 : 0); if (to === n) return true; if (!l[to]) tone('no'); else { tone('move'); show(to); if (cur !== was && was && was.isConnected) { const b = byId(top(), l[to].v ? 'p/v' : `p/${to - (l[0].v ? 1 : 0)}`); if (b) was = b; } } return true; } }); show(n);
  }
  let leftAt = 0;
  async function launch(g) {
    if (!g) return; const p = lPlay(g);
    if (!p) return note(`Lodestar can't start ${g.name} from here`);
    if (lPlaying(g)) return note(`${g.name} is already running. Alt+Tab takes you to it`);
    if (lVerb(g) === 'Install') { try { await lStart(p); note(`Asking Steam to install ${g.name}`); } catch (e) { reading("That didn't work", e.message); } return; }
    const a = lArt(g), o = layer('start', 'Starting ' + g.name, `<div class="bname${a.logo ? ' haslogo' : ''}">${a.logo ? `<img class="llogo" src="${esc(a.logo)}" alt="">` : ''}<span>${esc(g.name)}</span></div><p>Starting</p><i class="bload"></i>`, { key: () => true, starting: true, gone: () => clearTimeout(o.t) });
    o.t = setTimeout(() => o.close(), 15000); hero(g, 0); leftAt = 0;
    try { if (g.sys) await call(window.api.romPlay(g.gid, (L.with || {})[g.gid])); else if (await lStart(p) === 'epic') q('p', o.el).textContent = 'Epic is starting it. An update comes first if it needs one'; } catch (e) { o.close(); if (on) reading("That didn't work", e.message); }
  }
  /* What should I play? The covers run by and stop on one. */
  function spin() {
    const pool = every().filter((g) => !g.sys && lPlay(g) && !g.gone), here = pool.filter(lPc), kinds = [...(top().id === 'lib' && top().grid ? [['This list', top().grid.list]] : []), ['Installed', here], ['Anything', pool], ['Never played', pool.filter(lNew)], ['Started', pool.filter((g) => !lNew(g) && !lDone(g))], ['Emulated', every().filter((g) => g.sys)]].filter((k) => k[1].length);
    let kind = kinds.find((k) => k[0] === 'This list') || (here.length > 4 ? kinds.find((k) => k[0] === 'Installed') : null) || kinds.find((k) => k[0] === 'Anything') || kinds[0] || ['', every()], from = kind[1], won = null, run = 0;
    if (!from.length) return note('There are no games to choose from');
    const o = layer('spin', 'What should I play?', `<h2>What should I play?</h2><div class="breel"><div></div></div><div class="bwon" role="status"></div><div data-lane="w" class="bacts"></div>`, { gone: () => { run = -1; }, pick() {} });
    const go = () => {
      const me = ++run, any = () => from[Math.floor(Math.random() * from.length)], strip = q('.breel>div', o.el), N = 26, last = won; do won = any(); while (from.length > 1 && won === last);
      const l = []; for (let i = 0; i < N + 6; i++) { let g = i === N ? won : any(); for (let k = 0; k < 5 && i !== N && g === l[i - 1]; k++) g = any(); l.push(g); }
      strip.innerHTML = l.map((g, i) => `<span class="bpic${i === N ? ' win' : ''}">${lCover(g).replace(/loading="lazy" /g, '')}</span>`).join(''); strip.classList.remove('done'); q('.bwon', o.el).innerHTML = ''; q('.bacts', o.el).innerHTML = '';
      const x = (i) => o.el.clientWidth / 2 - strip.children[i].offsetLeft - strip.children[i].offsetWidth / 2;
      const end = () => { if (me !== run) return; strip.classList.add('done'); hero(won, 0); q('.bwon', o.el).innerHTML = `<b>${esc(won.name)}</b><p>${metaHtml(meta(won))}</p>`; q('.bacts', o.el).innerHTML = `${lPlay(won) ? `<button class="bf bbtn main" tabindex="-1" data-id="w/p">${icon('play')}<span>${lVerb(won)}</span></button>` : ''}<button class="bf bbtn" tabindex="-1" data-id="w/s">See the game</button><button class="bf bbtn" tabindex="-1" data-id="w/a">${icon('dice')}<span>Again</span></button>${kinds.length > 1 ? `<button class="bf bbtn" tabindex="-1" data-id="w/k"><span>From: ${esc(kind[0])}</span></button>` : ''}`; foc(q('.bf', o.el), true); tone('ok'); };
      strip.style.transform = `translateX(${x(N)}px)`; if (RM) return end();
      strip.animate([{ transform: `translateX(${x(0)}px)` }, { transform: `translateX(${x(N)}px)` }], { duration: 2800, easing: 'cubic-bezier(.1,.75,.12,1)' }).finished.then(end, () => {});
    };
    o.does = (id) => { if (id === 'w/a') { cur = null; go(); } else if (id === 'w/k') sheet('Choose from', () => kinds.map((k) => ({ name: k[0], note: String(k[1].length), on: k === kind, fn: () => { kind = k; from = k[1]; cur = null; go(); } }))); else { o.close(); if (id === 'w/p') launch(won); else push('game', { key: won.key }); } };
    go();
  }
  let noteSoon = 0;
  function note(text) { const n = q('.bnotes'); n.textContent = text; n.classList.add('in'); clearTimeout(noteSoon); noteSoon = setTimeout(() => n.classList.remove('in'), 3600); }

  /* ---------- what the buttons do right now ---------- */
  const GLYPHS = { xbox: { a: 'A', b: 'B', x: 'X', y: 'Y', menu: '☰', l: 'LB', r: 'RB', lt: 'LT', rt: 'RT' }, ps: { a: '✕', b: '○', x: '□', y: '△', menu: 'Options', l: 'L1', r: 'R1', lt: 'L2', rt: 'R2' }, keys: { a: 'Enter', b: 'Esc', x: 'O', y: 'F', menu: 'M', l: '', r: '', lt: 'PgUp', rt: 'PgDn' } };
  const glyph = (k) => { const t = GLYPHS[by === 'pad' ? padKind : 'keys'][k]; return t ? `<kbd class="g-${k}${t.length > 1 ? ' long' : ''}">${t}</kbd>` : ''; };
  let hintsNow = '';
  function hints() {
    if (!root) return;
    const o = over(), g = chosen(), scr = top(), typing = scr && scr.id === 'find' && !o, l = [];
    if (o && o.starting) l.push(['b', 'Back']); else if (o && o.el.classList.contains('view')) l.push(['b', 'Close']); else {
      l.push(['a', 'Select'], ['b', o ? 'Close' : typing && by !== 'pad' ? 'Back' : 'Back']);
      if (typing && by === 'pad' && cur && cur.matches('.bkey')) l.push(['x', 'Delete'], ['y', 'Space']); else if (g && !(typing && by !== 'pad')) l.push(['x', 'Options'], ['y', lIsFav(g) ? 'Remove favorite' : 'Favorite']); else if (!o && cur && cur.dataset.g) l.push(['y', Shop.wished(cur.dataset.g) ? 'Off the wishlist' : 'Wishlist']);
      if (!o && scr && scr.grid && scr.id === 'lib') l.push(['lt', ''], ['rt', scr.args.sort === 'name' ? 'Next letter' : 'Skip ahead']);
      if (!o && !(typing && by !== 'pad')) l.push(['menu', 'Menu']);
    }
    const html = l.map(([k, t]) => `<span>${glyph(k)}${t}</span>`).join('') + `<i>${glyph('l')}|${glyph('r')}</i>`;
    if (html === hintsNow) return; hintsNow = html;
    q('.bhints').innerHTML = l.map(([k, t]) => `<span>${glyph(k)}${t ? `<b>${t}</b>` : ''}</span>`).join('');
    qa('.bside').forEach((x) => { x.innerHTML = glyph(x.dataset.g); });
  }
  function using(how) { if (by === how) return; by = how; root.dataset.by = how === 'mouse' ? 'mouse' : 'pad'; hints(); }

  /* ---------- keys and mouse ---------- */
  function key(e) {
    if (!on || (window.Year && Year.on)) return;
    e.stopImmediatePropagation();
    const k = e.key, scr = top(), typing = scr && scr.id === 'find' && !over();
    if (e.altKey || e.metaKey) return;
    e.preventDefault();
    if (e.type === 'keyup') return;
    using('keys');
    if (e.ctrlKey) { if (k === 'Tab') sideTab(e.shiftKey ? -1 : 1); return; }
    const dir = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[k];
    if (dir) { if (over()) over().kb = false; return move(dir); }
    if (k === 'PageDown' || k === 'PageUp') return page(k === 'PageDown' ? 1 : -1);
    if (e.repeat && k !== 'Backspace') return;
    if (typing && (k.length === 1 || (k === 'Backspace' && scr.args.q))) return type(k === 'Backspace' ? '' : k);
    if (over() && over().typed && (k.length === 1 || k === 'Backspace')) return over().typed(k === 'Backspace' ? '' : k, true);
    if (over() && over().kb && k === 'Enter') return over().done();   // somebody typing on a keyboard, not choosing letters
    if (k === 'Enter' || k === ' ') return push1();
    if (k === 'Escape' || k === 'Backspace') return back();
    if (k === 'F11') return close();
    if (k === 'Tab') return sideTab(e.shiftKey ? -1 : 1);
    const c = k.toLowerCase();
    if (over()) return;
    if (c === 'm') menu(); else if (c === '/') goTab('find'); else if (c === 'f') fav(chosen()); else if (c === 'o') options(chosen()); else if (c === 'p' && chosen()) launch(chosen());
  }
  /** Chooses what's lit. */
  function push1() { const o = over(); if (o && o.starting) return; if (o && o.does && cur && o.el.contains(cur)) return o.does(cur.dataset.id); if (o && !q('.bf', o.el)) return; press(); }
  function click(e) {
    const b = e.target.closest('.bf'), o = over();
    if (o && !o.el.contains(e.target)) return o.close();
    if (o && (e.target === o.el || o.el.classList.contains('view')) && !o.starting) return o.close();
    if (b) { foc(b, true); push1(); }
  }
  let mouse = 0;
  function moved(e) { if (Math.abs(e.movementX) + Math.abs(e.movementY) < 3) return; using('mouse'); clearTimeout(mouse); mouse = setTimeout(() => { if (root) root.dataset.by = 'pad'; }, 3000); }

  /* ---------- the controller ---------- */
  const BTN = { 0: 'a', 1: 'b', 2: 'x', 3: 'y', 4: 'l', 5: 'r', 6: 'lt', 7: 'rt', 8: 'view', 9: 'menu', 12: 'up', 13: 'down', 14: 'left', 15: 'right' }, DIRS = ['up', 'down', 'left', 'right'];
  const held = new Map(); let letGo = true, looking = 0;
  /** Only in front: a game gets the same button presses, and they aren't meant for Lodestar then. */
  const awake = () => document.hasFocus() && !document.hidden;
  const padsNow = () => { try { return [...navigator.getGamepads()].filter((p) => p && p.connected); } catch { return []; } };
  function down(p) {
    const s = new Set(); p.buttons.forEach((b, i) => { if (BTN[i] && (b.pressed || b.value > 0.6)) s.add(BTN[i]); });
    const x = p.axes[0] || 0, y = p.axes[1] || 0, lim = (d) => (held.has(d) ? 0.4 : 0.6);   // a bit of slack, so it doesn't flutter
    if (Math.abs(x) > Math.abs(y)) { if (x > lim('right')) s.add('right'); else if (x < -lim('left')) s.add('left'); } else if (y > lim('down')) s.add('down'); else if (y < -lim('up')) s.add('up');
    return s;
  }
  function pads(now) {
    looking = 0; if (!on) return;
    if (!awake()) { letGo = true; held.clear(); looking = setTimeout(() => pads(performance.now()), 250); return; }
    looking = requestAnimationFrame(pads);
    const all = padsNow(), s = new Set(); let kind = null;
    for (const p of all) { const d = down(p); if (d.size) kind = /054c|playstation|dualsense|dualshock|wireless controller/i.test(p.id) ? 'ps' : 'xbox'; for (const x of d) s.add(x); }
    if (letGo) { if (s.size) return; letGo = false; }   // what was held down when Lodestar came back doesn't count
    for (const k of [...held.keys()]) if (!s.has(k)) held.delete(k);
    if (!s.size) return;
    if (padKind !== kind) { padKind = kind; hintsNow = ''; } using('pad'); hints();
    for (const k of s) {
      const h = held.get(k), again = DIRS.includes(k) || k === 'lt' || k === 'rt';
      if (!h) { held.set(k, { next: now + 380, n: 0 }); act(k); } else if (again && now >= h.next) { h.n++; h.next = now + (h.n > 12 ? 55 : h.n > 4 ? 85 : 120); act(k); }
      if (!on || letGo) return;
    }
  }
  function act(k) {
    if (window.Year && Year.on) return Year.pad(k);
    const scr = top(), typing = scr.id === 'find' && !over() && cur && cur.matches('.bkey');
    if (DIRS.includes(k)) move(k); else if (k === 'a') push1(); else if (k === 'b') back(); else if (k === 'l' || k === 'r') sideTab(k === 'l' ? -1 : 1); else if (k === 'lt' || k === 'rt') page(k === 'lt' ? -1 : 1);
    else if (over()) { if (k === 'menu') back(); } else if (k === 'menu') menu(); else if (k === 'view') goTab('find'); else if (typing) { tone('move'); type(k === 'x' ? '' : ' '); } else if (k === 'y') fav(chosen()); else if (k === 'x') options(chosen());
  }
  // In the normal window, the menu button of a controller opens big picture mode. Looks only while a controller is connected and Lodestar is in front.
  let wait = 0, startWas = true;
  function watch() { clearInterval(wait); wait = 0; if (padsNow().length) wait = setInterval(() => { if (on || !awake()) { startWas = true; return; } const is = padsNow().some((p) => p.buttons[9] && p.buttons[9].pressed); if (is && !startWas) open(); startWas = is; }, 120); }
  addEventListener('gamepadconnected', watch); addEventListener('gamepaddisconnected', watch);

  /* ---------- in and out ---------- */
  function size() { document.documentElement.style.fontSize = Math.min(innerWidth / 100, innerHeight / 56.25) + 'px'; }
  function resized() { if (!on) return; size(); for (const s of stack) { if (s.grid && s === top()) { s.grid.cols = cols(s.id === 'find' ? 5 : 8); s.grid.size(); land(s); } else s.dirty = true; } }
  function away() { if (!on) return; leftAt = Date.now(); root.classList.add('away'); qa('video').forEach((v) => v.pause()); if (window.Galaxy) Galaxy.setMotion(false); }
  function here() {
    if (!on) return; root.classList.remove('away'); letGo = true; if (window.Galaxy) Galaxy.setMotion(!RM);
    const o = over(); if (o && o.starting && leftAt && Date.now() - leftAt > 1500) o.close();   // back from the game
    if (cur && cur.isConnected) foc(cur, true);
  }
  const tick = () => { if (root) q('.bclock').textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
  function open() {
    if (on) return; on = true; const f = document.activeElement;
    document.querySelectorAll('.modal.lmod').forEach((m) => m.close && m.close()); const m = document.querySelector('.lmenu'); if (m) m.close();
    size(); document.body.classList.add('bigpic'); for (const id of ['views', 'appbar']) $(id).inert = true;
    root = document.createElement('div'); root.id = 'big'; root.dataset.by = 'pad'; root.setAttribute('role', 'application'); root.setAttribute('aria-label', 'Big picture mode'); root.from = f;
    root.innerHTML = `<div class="bhero" aria-hidden="true"></div><div class="bshade" aria-hidden="true"></div><div class="bscreens"></div><header class="bbar"><i class="bside" data-g="l"></i><nav class="btabs" data-lane="tabs">${TABS.map(([k, n]) => `<button class="bf btab" tabindex="-1" data-act="tab" data-tab="${k}" data-id="tab/${k}">${n}</button>`).join('')}</nav><i class="bside" data-g="r"></i><span class="bclock"></span></header><div class="bletter" aria-hidden="true"></div><footer class="bhints"></footer><div class="bnotes" role="status"></div>`;
    document.body.append(root); root.addEventListener('click', click); root.addEventListener('pointermove', moved, { passive: true }); root.addEventListener('contextmenu', (e) => { e.preventDefault(); const b = e.target.closest('.bf'); if (b && !over()) { foc(b, true); options(chosen()); } }); root.addEventListener('wheel', (e) => { const s = e.target.closest('.bscroll,.blane,.bitems,.btxt'); if (s) glides.delete(s); }, { passive: true });
    tab = 'home'; stack = []; overs = []; cur = was = null; heroNow = hintsNow = ''; letGo = true; held.clear();
    tick(); clock = setInterval(tick, 5000); push('home');
    if (window.api.winBig) Promise.resolve(window.api.winBig(true)).catch(() => {});
    clearTimeout(looking); cancelAnimationFrame(looking); pads(performance.now());
  }
  function close() {
    if (!on) return; on = false;
    clearInterval(clock); clearTimeout(newsSoon); clearTimeout(heroSoon); clearTimeout(noteSoon); clearTimeout(mouse); clearTimeout(looking); cancelAnimationFrame(looking); glides.clear();
    for (const o of [...overs]) if (o.gone) o.gone();
    const f = root.from; root.remove(); root = null; stack = []; overs = []; cur = null; startWas = true; if (ac) { ac.close().catch(() => {}); ac = null; }
    document.body.classList.remove('bigpic'); document.documentElement.style.fontSize = ''; for (const id of ['views', 'appbar']) $(id).inert = false; if (window.Galaxy) Galaxy.setMotion(!RM);
    if (window.api.winBig) Promise.resolve(window.api.winBig(false)).catch(() => {});
    if (V.cur === 'lib') renderLib(); if (f && f.isConnected && f !== document.body) f.focus({ preventScroll: true }); watch();
  }
  addEventListener('keydown', key, true); addEventListener('keyup', key, true); addEventListener('resize', resized); addEventListener('blur', away); addEventListener('focus', here);
  window.Big = { open, close, sounds, changed: () => { ready = true; changed(); }, get on() { return on; } };
})();
