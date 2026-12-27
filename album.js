/* Your screenshots: what Steam, the Xbox Game Bar, NVIDIA and AMD saved of your games, in one place (found by disk/shots.js). */
(() => {
  let all = null, busy = null, only = '', eye = null; const small = new Map(), wait = []; let running = 0;
  const key = (n) => plainName(n || '').replace(/[^\p{L}\p{N}]+/gu, '');
  /** Asks what there is. The window is drawn again when something changed. */
  function look() {
    return busy = busy || call(window.api.shots()).then((l) => { const was = JSON.stringify(all); all = l; if (JSON.stringify(l) !== was && V.cur === 'lib') renderLib(); }).catch(() => { all = all || []; }).finally(() => { busy = null; });
  }
  /** Which game each picture is of: [{ ...picture, g }] */
  let memo = null;
  function sorted() {
    const games = lEvery(); if (memo && memo.all === all && memo.lib === S.lib && memo.n === games.length) return memo.out;
    const by = new Map(); for (const g of games) if (!g.sys) { by.set(key(g.name), g); for (const k of g.keys) by.set(k, g); }
    memo = { all, lib: S.lib, n: games.length, out: (all || []).map((x) => ({ ...x, g: (x.app && by.get('steam:' + x.app)) || (x.name && by.get(key(x.name))) || null })) }; return memo.out;
  }
  const mine = (x) => !!x.g || !!x.app, title = (x) => (x.g ? x.g.name : x.name || 'A game on Steam');
  const of = (g) => (all ? sorted().filter((x) => x.g && (x.g === g || x.g.key === g.key)) : []);
  const tile = (x, name) => `<button class="alpic" data-shot-id="${esc(x.id)}" aria-label="${esc(title(x))}, ${esc(fmt(x.at))}"><img ${x.small || small.get(x.id) ? `src="${esc(x.small || small.get(x.id))}"` : 'data-want'} alt="" loading="lazy" decoding="async">${name ? `<span>${esc(title(x))}</span>` : ''}</button>`;

  /* Small copies are made for what comes into view, a few at a time. */
  function pump() {
    while (running < 3 && wait.length) {
      const img = wait.shift(), id = img.closest('[data-shot-id]').dataset.shotId; if (!img.isConnected) continue;
      running++; (small.has(id) ? Promise.resolve(small.get(id)) : call(window.api.shotSmall(id))).then((u) => { small.set(id, u); img.src = u; }).catch(() => { const x = (all || []).find((s) => s.id === id); if (x) img.src = x.big; }).finally(() => { running--; pump(); });
    }
  }
  function watch(el) { eye = eye || new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { eye.unobserve(e.target); wait.push(e.target); } pump(); }, { rootMargin: '300px' }); el.querySelectorAll('img[data-want]').forEach((i) => { i.removeAttribute('data-want'); eye.observe(i); }); }

  function page(out) {
    if (!all) { look(); out.push(['shots', loading('Looking for your screenshots…')]); return; }
    const l = sorted(), games = new Map(); for (const x of l) if (mine(x)) { const k = x.g ? x.g.key : 'app:' + x.app, had = games.get(k); games.set(k, { name: title(x), n: had ? had.n + 1 : 1 }); }
    const other = l.filter((x) => !mine(x)); if (only && only !== 'other' && !games.has(only)) only = ''; if (only === 'other' && !other.length) only = '';
    if (!l.length) { out.push(['shots', emptyState('No screenshots yet', "Take one with F12 in a Steam game, or with Windows+Alt+Print Screen in any game. They show up here.")]); return; }
    const show = now(); let html = '', month = ''; for (const x of show) { const m = new Date(x.at * 1000).toLocaleDateString([], { month: 'long', year: 'numeric' }); if (m !== month) { html += `${month ? '</div>' : ''}<h3>${esc(m)}</h3><div class="algrid">`; month = m; } html += tile(x, !only || only === 'other'); }
    out.push(['shots', `<div class="lshelf"><div class="lshead alhead"><h2>Screenshots <small>(${show.length})</small></h2><label class="lsort">Show <select id="algame"><option value="">All games</option>${[...games].sort((a, b) => b[1].n - a[1].n).map(([k, x]) => `<option value="${esc(k)}">${esc(x.name)} (${x.n})</option>`).join('')}${other.length ? `<option value="other">Other windows (${other.length})</option>` : ''}</select></label></div>${html}${month ? '</div>' : '<p class="lnone">None of these are of your games. Choose "Other windows" to see them.</p>'}</div>`]);
  }
  const now = () => sorted().filter((x) => (only === 'other' ? !mine(x) : only ? (x.g ? x.g.key : 'app:' + x.app) === only : mine(x)));
  function view(list, n) {
    const m = lModal('lshot alview', 'Your screenshots', `${lX}<img alt=""><button class="lprev" aria-label="Previous">${icon('chev-left')}</button><button class="lnext" aria-label="Next">${icon('chev-left')}</button><div class="albar"><p></p><button class="lact small" data-a="copy">Copy picture</button><button class="lact small" data-a="show">Show the file</button></div>`), img = m.querySelector('img');
    const show = (x) => { n = (x + list.length) % list.length; const s = list[n]; img.src = s.big; img.alt = title(s); m.querySelector('p').innerHTML = `<b>${esc(title(s))}</b><small>${esc(fmt(s.at))}, ${n + 1} of ${list.length}</small>`; };
    m.querySelector('.lprev').onclick = () => show(n - 1); m.querySelector('.lnext').onclick = () => show(n + 1); m.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') show(n - 1); if (e.key === 'ArrowRight') show(n + 1); });
    m.querySelector('[data-a=copy]').onclick = () => call(window.api.shotCopy(list[n].id)).then(() => toastMsg('Copied. Paste it anywhere')).catch((e) => toastMsg(e.message)); m.querySelector('[data-a=show]').onclick = () => call(window.api.shotShow(list[n].id)).catch((e) => toastMsg(e.message));
    show(n); m.querySelector('.lnext').focus();
  }
  function wire(el, list) { watch(el); const l = list || now(); el.querySelectorAll('[data-shot-id]').forEach((b) => b.onclick = () => view(l, l.findIndex((x) => x.id === b.dataset.shotId))); const s = el.querySelector('#algame'); if (s) { s.value = only; s.onchange = () => { only = s.value; renderLib(); const again = $('algame'); if (again) again.focus(); }; } }
  /** The part of a game's page. */
  function strip(g) { if (!all) { look(); return ''; } const l = of(g); return l.length ? `<section class="lbox albox"><div class="lboxhead"><h2>Your screenshots</h2>${l.length > 6 ? `<button class="llink" id="alall">See all ${l.length}</button>` : ''}</div><div class="alstrip">${l.slice(0, 6).map((x) => tile(x)).join('')}</div></section>` : ''; }
  function wireStrip(el, g) { const b = el.querySelector('.albox'); if (!b) return; wire(b, of(g)); if ($('alall')) $('alall').onclick = () => { only = g.key; L.page = 'shots'; lBrowse(); }; }
  window.Album = { look, page, wire, strip, wireStrip };
})();
