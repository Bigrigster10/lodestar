/* Your plan: the games you're playing, what's up next in your own order, what you finished and what isn't for you. And a note per game.
   Kept in the settings: plan = { key: { s: state, at: seconds, o: place in the order } }, gameNotes = { key: text }. */
(() => {
  const STATES = { now: 'Playing now', next: 'Up next', done: 'Finished', stop: 'Not for me' };
  const HOW = { now: "You're in the middle of it", next: 'On your list, in your own order', done: 'You saw what you wanted to see', stop: "Lodestar won't recommend it" };
  const all = () => S.prefs.plan || {}, texts = () => S.prefs.gameNotes || {}, keysOf = (g) => [...new Set([...(g.keys || [g.key]), ...(g.copies || []).flatMap((c) => c.keys)])];
  const first = (o, g) => { for (const k of keysOf(g)) if (o[k]) return o[k]; return null; };
  const of = (g) => first(all(), g), note = (g) => first(texts(), g) || '';
  const without = (o, g) => { const n = { ...o }; for (const k of keysOf(g)) delete n[k]; return n; };
  const drawn = () => { renderLib(); if (window.Big) Big.changed(); if (window.Badges) Badges.changed(); };
  /** The games in a state, in order: your own for what's next, the latest first otherwise. */
  function list(s) { if (!Object.keys(all()).length) return []; const l = lEvery().map((g) => [g, of(g)]).filter((x) => x[1] && x[1].s === s); return l.sort((a, b) => (s === 'next' ? (a[1].o || 0) - (b[1].o || 0) : b[1].at - a[1].at)).map((x) => x[0]); }
  function set(g, s) {
    const plan = without(all(), g);
    if (s) plan[g.key] = { s, at: Math.floor(Date.now() / 1000), ...(s === 'next' ? { o: Math.max(0, ...Object.values(plan).map((x) => x.o || 0)) + 1 } : {}) };
    setPref({ plan }); drawn();
  }
  function write(g, text) { const t = String(text).replace(/\s+$/, '').slice(0, 4000), n = without(texts(), g); if (t === note(g)) return; if (t) n[g.key] = t; setPref({ gameNotes: n }); drawn(); }
  /** Puts one of what's next in another place, or a game from elsewhere at that place. */
  function move(g, to) {
    const had = of(g), l = list('next').filter((x) => x.key !== g.key), plan = without(all(), g); l.splice(Math.max(0, Math.min(l.length, to)), 0, g);
    plan[g.key] = had && had.s === 'next' ? { ...had } : { s: 'next', at: Math.floor(Date.now() / 1000) };
    l.forEach((x, n) => { const k = keysOf(x).find((y) => plan[y]); plan[k] = { ...plan[k], o: n + 1 }; }); setPref({ plan }); drawn();
  }
  /** Games that shouldn't be recommended: they're done, or not for you. */
  const off = () => new Set(Object.entries(all()).filter(([, x]) => x.s === 'stop' || x.s === 'done').map(([k]) => k));

  function ask(g) {
    const m = lModal('plask', `Your plan for ${g.name}`, `${lX}<h2>${esc(g.name)}</h2><div class="plpick" role="group" aria-label="Your plan">${Object.entries(STATES).map(([k, n]) => `<button data-s="${k}"><b>${n}</b><small>${HOW[k]}</small></button>`).join('')}</div>
      <label for="pltext">Notes</label><textarea id="pltext" rows="5" maxlength="4000" placeholder="Where you stopped, what to do next, a code you found">${esc(note(g))}</textarea><div class="row"><button class="pick inline" id="plok">Done</button></div>`), t = m.querySelector('textarea');
    const show = () => { const s = (of(g) || {}).s; m.querySelectorAll('[data-s]').forEach((b) => { b.classList.toggle('on', b.dataset.s === s); b.setAttribute('aria-pressed', b.dataset.s === s); }); };
    m.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { set(g, (of(g) || {}).s === b.dataset.s ? '' : b.dataset.s); show(); });
    m.onclosed = () => { write(g, t.value); const b = $('lplan'); if (b && L.sel) b.focus({ preventScroll: true }); }; m.querySelector('#plok').onclick = () => m.close(); show(); m.querySelector('[data-s]').focus();
  }

  /* ---------- the page in the Library ---------- */
  const says = (g) => [lPlaying(g) ? 'Playing right now' : g.last ? `Played ${agoLow(g.last)}` : lNew(g) ? 'Not played yet' : '', lTime(g) >= 60 ? dur(lTime(g)) : '', g.total ? `${g.earned} of ${g.total} achievements` : '', !g.last && lScore(g) ? `${lScore(g)}% liked it` : ''].filter(Boolean).join(', ');
  const NONE = { now: 'Nothing yet. Drag a game here, or search for one above.', next: 'Nothing up next. Drag games here, or right-click any game.', done: 'Drag a game here when you finished it.', stop: "Drag games here that you don't want recommended." };
  const row = (g, s, i, n) => { const t = note(g), go1 = (to, name, ic) => `<button class="lact small" data-to="${to}">${icon(ic)}<span>${name}</span></button>`; return `<li class="plrow" data-k="${esc(g.key)}">${s === 'next' ? `<span class="plnum">${i + 1}</span>` : ''}<button class="plcov" data-open aria-label="See ${esc(g.name)}">${lCover(g)}</button>
      <div class="pltxt"><button class="plname" data-open>${esc(g.name)}</button><small>${esc(says(g))}</small>${t ? `<p>${esc(t)}</p>` : ''}</div>
      <div class="plgo">${s === 'find' ? `<span class="plput" role="group" aria-label="Where to put ${esc(g.name)}">${Object.entries(STATES).map(([k, name]) => `<button data-put="${k}" data-f="put:${k}:${esc(g.key)}" aria-pressed="${(of(g) || {}).s === k}">${name}</button>`).join('')}</span>` : s === 'next' ? `<button class="plstep" data-up aria-label="Move ${esc(g.name)} up"${i ? '' : ' disabled'}>${icon('chev-left')}</button><button class="plstep dn" data-down aria-label="Move ${esc(g.name)} down"${i < n - 1 ? '' : ' disabled'}>${icon('chev-left')}</button>${go1('now', 'Start it', 'play')}` : `${lPlay(g) ? `<button class="lact small main" data-play="${esc(g.key)}">${icon('play')}<span>${lVerb(g)}</span></button>` : ''}${go1('done', 'Finished', 'check')}`}<button class="lround" data-ask aria-label="Notes and plan for ${esc(g.name)}" title="Notes and plan">${icon('pencil')}</button></div></li>`; };
  const give = (g, to, why) => `<div class="plgive">${lCard(g, why)}<button class="lact small" data-give="${to}" data-k="${esc(g.key)}">${icon('plus')}<span>${STATES[to]}</span></button></div>`;
  let q = '', more = false;
  const hits = () => (q.trim() ? lSeek(q, lEvery().filter((g) => !lHid(g))) : []), count = () => { const n = hits().length; return !q.trim() ? '' : n ? plural(n, 'game') : `No game called "${q.trim()}"`; };
  function page(out) {
    const now = list('now'), next = list('next'), done = list('done'), stop = list('stop'), sec = Date.now() / 1000, head = (t, more = '') => `<div class="lshead"><h2>${t}</h2>${more}</div>`;
    if (!document.querySelector('#plq')) { q = ''; more = false; }   // you were on another page
    const found = hits(), few = more ? found.slice(0, 200) : found.slice(0, 8);
    out.push(['plfind', `<div class="plfind"><input id="plq" type="search" placeholder="Search all your games" aria-label="Search all your games to put them in your plan"><span class="plcount" role="status"></span></div>`]);
    if (found.length) out.push(['plfound', `<div class="lshelf plfound"><ul class="pllist">${few.map((g) => row(g, 'find')).join('')}</ul>${found.length > few.length && !more ? `<button class="llink" data-more>Show all ${found.length}</button>` : ''}</div>`]);
    out.push(['plnow', `<div class="lshelf plnow" data-drop="now">${head('Playing now')}${now.length ? `<ul class="pllist">${now.map((g) => row(g, 'now')).join('')}</ul>` : `<p class="lnone">${NONE.now}</p>`}</div>`]);
    out.push(['plnext', `<div class="lshelf plnext" data-drop="next">${head('Up next')}${next.length ? `<ol class="pllist">${next.map((g, i) => row(g, 'next', i, next.length)).join('')}</ol>` : `<p class="lnone">${NONE.next}</p>`}</div>`]);
    const late = lAll().filter((g) => g.last && sec - g.last < 45 * 86400 && !of(g) && !lDone(g)).sort((a, b) => b.last - a.last).slice(0, 8), might = lTaste().picks.map((x) => x.g).filter((g) => !of(g)).slice(0, 8);
    if (late.length) out.push(['pllate', `<div class="lshelf">${head('Played lately')}<div class="plgives">${late.map((g) => give(g, 'now', ago(g.last))).join('')}</div></div>`]);
    if (might.length) out.push(['plmight', `<div class="lshelf">${head('Might be next')}<div class="plgives">${might.map((g) => give(g, 'next', lScore(g) ? lScore(g) + '% liked it' : 'Not played yet')).join('')}</div></div>`]);
    const full = lAll().filter((g) => lDone(g) && !of(g)).length;
    out.push(['pldone', `<div class="lshelf pldone" data-drop="done">${head(`Finished${done.length ? ` <small>(${done.length})</small>` : ''}`)}${full ? `<p class="plfull">You have every achievement in ${plural(full, 'game')} that ${full === 1 ? "isn't" : "aren't"} in here. <button class="llink" data-full>Add ${full === 1 ? 'it' : 'them'}</button></p>` : ''}${done.length ? '' : `<p class="lnone">${NONE.done}</p>`}<div class="lgrid">${done.map((g) => lCard(g, new Date(of(g).at * 1000).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }))).join('')}</div></div>`]);
    out.push(['plstop', `<div class="lshelf plstop" data-drop="stop">${head(`Not for me${stop.length ? ` <small>(${stop.length})</small>` : ''}`)}${stop.length ? '' : `<p class="lnone">${NONE.stop}</p>`}<div class="lgrid">${stop.map((g) => lCard(g)).join('')}</div></div>`]);
  }
  function wire(el) {
    const g = (x) => lFind1((x.closest('[data-k]') || x).dataset.k), again = (key, q) => { const r = [...document.querySelectorAll('.plnext .plrow')].find((x) => x.dataset.k === key), b = r && (r.querySelector(q + ':not(:disabled)') || r.querySelector('.plstep:not(:disabled)')); if (b) b.focus({ preventScroll: true }); };
    const on = (q, fn) => el.querySelectorAll(q).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); fn(g(b), b); }; });
    on('[data-to]', (x, b) => set(x, b.dataset.to)); on('[data-give]', (x, b) => set(x, b.dataset.give)); on('[data-ask]', ask); on('.plrow [data-open]', (x) => lOpen(x.key));
    on('[data-up]', (x) => { move(x, list('next').indexOf(x) - 1); again(x.key, '[data-up]'); }); on('[data-down]', (x) => { move(x, list('next').indexOf(x) + 1); again(x.key, '[data-down]'); });
    const f = el.querySelector('[data-full]'); if (f) f.onclick = () => { const plan = { ...all() }; for (const x of lAll()) if (lDone(x) && !of(x)) plan[x.key] = { s: 'done', at: Math.floor(x.last || Date.now() / 1000) }; setPref({ plan }); drawn(); };
    on('[data-put]', (x, b) => set(x, (of(x) || {}).s === b.dataset.put ? '' : b.dataset.put));
    const i = el.querySelector('#plq'), say = () => { document.querySelector('.plcount').textContent = count(); }, m = el.querySelector('[data-more]');
    if (i) { i.value = q; say(); i.oninput = () => { q = i.value; more = false; renderLib(); say(); }; }
    if (m) m.onclick = () => { more = true; renderLib(); const r = document.querySelectorAll('.plfound .plname')[8]; if (r) r.focus({ preventScroll: true }); };
  }

  /* ---------- dragging: any game on the page, or in the list beside it, to any section ---------- */
  let held = null, dock = null, bar = 0;
  const here = () => V.cur === 'lib' && L.page === 'plan' && !L.sel && lCalm(), dark = () => document.querySelectorAll('.pldock .over,#libv .over').forEach((x) => x.classList.remove('over', 'below'));
  /** All sections in a bar at the top: on a long page the one you want can be far away. */
  function showDock() {
    const g = held && lFind1(held); if (!g) return; const s = (of(g) || {}).s || '', r = $('lmain').getBoundingClientRect();
    dock = document.createElement('div'); dock.className = 'pldock'; dock.setAttribute('aria-hidden', 'true'); dock.style.left = r.left + 14 + 'px'; dock.style.width = r.width - 28 + 'px'; dock.style.top = r.top + 8 + 'px';
    dock.innerHTML = [...Object.entries(STATES), ...(s ? [['', 'Off your plan']] : [])].map(([k, n]) => `<div data-drop="${k}"${k === s ? ' class="is"' : ''}>${n}</div>`).join(''); document.body.append(dock);
  }
  function end() { clearTimeout(bar); if (dock) dock.remove(); dock = null; if (held === null) return; held = null; dark(); document.querySelectorAll('#libv .held').forEach((x) => x.classList.remove('held')); }
  /** What's under the pointer: a section, and in Up next the place in it. */
  function target(e) {
    const t = e.target.closest && e.target.closest('[data-drop]'); if (!t) return null;
    const r = t.matches('.plnext') && e.target.closest('.plrow'); if (!r || r.dataset.k === held) return { el: t, s: t.dataset.drop };
    const b = r.getBoundingClientRect(), below = e.clientY > b.top + b.height / 2, l = list('next').filter((x) => x.key !== held);
    return { el: r, s: 'next', below, to: l.findIndex((x) => x.key === r.dataset.k) + (below ? 1 : 0) };
  }
  // Only this page's games can be picked up, so they get it when they're pressed.
  document.addEventListener('pointerdown', (e) => { end(); const x = e.target.closest && e.target.closest('#libv .lcard,#libv .lrow,#libv .plrow'); if (x) x.draggable = here(); }, true);
  document.addEventListener('dragstart', (e) => {
    const x = e.target.closest && e.target.closest('#libv [data-k][draggable=true]'); if (!x || !here()) return;
    held = x.dataset.k; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); x.classList.add('held'); bar = setTimeout(showDock);   // a moment later: changing the page right now would end the drag
  });
  document.addEventListener('dragover', (e) => { if (held === null) return; const t = target(e); dark(); if (!t) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; t.el.classList.add('over'); t.el.classList.toggle('below', !!t.below); });
  document.addEventListener('drop', (e) => {
    if (held === null) return; e.preventDefault(); const t = target(e), g = lFind1(held), far = !!(t && dock && dock.contains(t.el)); end(); if (!t || !g) return;
    const was = (of(g) || {}).s || ''; if (t.to !== undefined) move(g, t.to); else if (was !== t.s) set(g, t.s); else return;
    if (far) toastMsg(t.s ? `${g.name} is now in ${STATES[t.s]}` : `${g.name} is off your plan`);
  });
  document.addEventListener('dragend', end);
  window.Plan = { STATES, of, note, list, set, write, move, off, ask, page, wire };
})();
