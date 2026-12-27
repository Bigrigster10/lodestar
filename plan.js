/* Your plan: the games you're playing, what's up next in your own order, what you finished and what isn't for you. And a note per game.
   Kept in the settings: plan = { key: { s: state, at: seconds, o: place in the order } }, gameNotes = { key: text }. */
(() => {
  const STATES = { now: 'Playing now', next: 'Up next', done: 'Finished', stop: 'Not for me' };
  const HOW = { now: "You're in the middle of it", next: 'On your list, in your own order', done: 'You saw what you wanted to see', stop: "Lodestar won't recommend it" };
  const all = () => S.prefs.plan || {}, texts = () => S.prefs.gameNotes || {}, keysOf = (g) => [...new Set([...(g.keys || [g.key]), ...(g.copies || []).flatMap((c) => c.keys)])];
  const first = (o, g) => { for (const k of keysOf(g)) if (o[k]) return o[k]; return null; };
  const of = (g) => first(all(), g), note = (g) => first(texts(), g) || '';
  const without = (o, g) => { const n = { ...o }; for (const k of keysOf(g)) delete n[k]; return n; };
  const drawn = () => { renderLib(); if (window.Big) Big.changed(); };
  /** The games in a state, in order: your own for what's next, the latest first otherwise. */
  function list(s) { if (!Object.keys(all()).length) return []; const l = lEvery().map((g) => [g, of(g)]).filter((x) => x[1] && x[1].s === s); return l.sort((a, b) => (s === 'next' ? (a[1].o || 0) - (b[1].o || 0) : b[1].at - a[1].at)).map((x) => x[0]); }
  function set(g, s) {
    const plan = without(all(), g);
    if (s) plan[g.key] = { s, at: Math.floor(Date.now() / 1000), ...(s === 'next' ? { o: Math.max(0, ...Object.values(plan).map((x) => x.o || 0)) + 1 } : {}) };
    setPref({ plan }); drawn();
  }
  function write(g, text) { const t = String(text).replace(/\s+$/, '').slice(0, 4000), n = without(texts(), g); if (t === note(g)) return; if (t) n[g.key] = t; setPref({ gameNotes: n }); drawn(); }
  /** Puts one of what's next in another place. */
  function move(g, to) { const l = list('next'), i = l.indexOf(g); if (i < 0) return; l.splice(i, 1); l.splice(Math.max(0, Math.min(l.length, to)), 0, g); const plan = { ...all() }; l.forEach((x, n) => { const k = keysOf(x).find((y) => plan[y]); plan[k] = { ...plan[k], o: n + 1 }; }); setPref({ plan }); drawn(); }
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
  const row = (g, s, i, n) => { const t = note(g), go1 = (to, name, ic) => `<button class="lact small" data-to="${to}">${icon(ic)}<span>${name}</span></button>`; return `<li class="plrow" data-k="${esc(g.key)}"${s === 'next' ? ' draggable="true"' : ''}>${s === 'next' ? `<span class="plnum">${i + 1}</span>` : ''}<button class="plcov" data-open aria-label="See ${esc(g.name)}">${lCover(g)}</button>
      <div class="pltxt"><button class="plname" data-open>${esc(g.name)}</button><small>${esc(says(g))}</small>${t ? `<p>${esc(t)}</p>` : ''}</div>
      <div class="plgo">${s === 'next' ? `<button class="plstep" data-up aria-label="Move ${esc(g.name)} up"${i ? '' : ' disabled'}>${icon('chev-left')}</button><button class="plstep dn" data-down aria-label="Move ${esc(g.name)} down"${i < n - 1 ? '' : ' disabled'}>${icon('chev-left')}</button>${go1('now', 'Start it', 'play')}` : `${lPlay(g) ? `<button class="lact small main" data-play="${esc(g.key)}">${icon('play')}<span>${lVerb(g)}</span></button>` : ''}${go1('done', 'Finished', 'check')}`}<button class="lround" data-ask aria-label="Notes and plan for ${esc(g.name)}" title="Notes and plan">${icon('pencil')}</button></div></li>`; };
  const give = (g, to, why) => `<div class="plgive">${lCard(g, why)}<button class="lact small" data-give="${to}" data-k="${esc(g.key)}">${icon('plus')}<span>${STATES[to]}</span></button></div>`;
  function page(out) {
    const now = list('now'), next = list('next'), done = list('done'), stop = list('stop'), sec = Date.now() / 1000, head = (t, more = '') => `<div class="lshead"><h2>${t}</h2>${more}</div>`;
    out.push(['plnow', `<div class="lshelf plnow">${head('Playing now')}${now.length ? `<ul class="pllist">${now.map((g) => row(g, 'now')).join('')}</ul>` : '<p class="lnone">Nothing yet. Start one of the games below, or choose "Add to your plan" on a game\'s page.</p>'}</div>`]);
    out.push(['plnext', `<div class="lshelf plnext">${head('Up next')}${next.length ? `<ol class="pllist">${next.map((g, i) => row(g, 'next', i, next.length)).join('')}</ol>` : '<p class="lnone">Nothing up next. Add some of the games below, or right-click any game.</p>'}</div>`]);
    const late = lAll().filter((g) => g.last && sec - g.last < 45 * 86400 && !of(g) && !lDone(g)).sort((a, b) => b.last - a.last).slice(0, 8), might = lTaste().picks.map((x) => x.g).filter((g) => !of(g)).slice(0, 8);
    if (late.length) out.push(['pllate', `<div class="lshelf">${head('Played lately')}<div class="plgives">${late.map((g) => give(g, 'now', ago(g.last))).join('')}</div></div>`]);
    if (might.length) out.push(['plmight', `<div class="lshelf">${head('Might be next')}<div class="plgives">${might.map((g) => give(g, 'next', lScore(g) ? lScore(g) + '% liked it' : 'Not played yet')).join('')}</div></div>`]);
    const full = lAll().filter((g) => lDone(g) && !of(g)).length;
    if (done.length || full) out.push(['pldone', `<div class="lshelf pldone">${head(`Finished${done.length ? ` <small>(${done.length})</small>` : ''}`)}${full ? `<p class="plfull">You have every achievement in ${plural(full, 'game')} that ${full === 1 ? "isn't" : "aren't"} in here. <button class="llink" data-full>Add ${full === 1 ? 'it' : 'them'}</button></p>` : ''}<div class="lgrid">${done.map((g) => lCard(g, new Date(of(g).at * 1000).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }))).join('')}</div></div>`]);
    if (stop.length) out.push(['plstop', `<div class="lshelf">${head(`Not for me <small>(${stop.length})</small>`)}<div class="lgrid">${stop.map((g) => lCard(g)).join('')}</div></div>`]);
  }
  let held = null;
  function wire(el) {
    const g = (x) => lFind1((x.closest('[data-k]') || x).dataset.k), again = (key, q) => { const r = [...document.querySelectorAll('.plnext .plrow')].find((x) => x.dataset.k === key), b = r && (r.querySelector(q + ':not(:disabled)') || r.querySelector('.plstep:not(:disabled)')); if (b) b.focus({ preventScroll: true }); };
    const on = (q, fn) => el.querySelectorAll(q).forEach((b) => { b.onclick = (e) => { e.stopPropagation(); fn(g(b), b); }; });
    on('[data-to]', (x, b) => set(x, b.dataset.to)); on('[data-give]', (x, b) => set(x, b.dataset.give)); on('[data-ask]', ask); on('.plrow [data-open]', (x) => lOpen(x.key));
    on('[data-up]', (x) => { move(x, list('next').indexOf(x) - 1); again(x.key, '[data-up]'); }); on('[data-down]', (x) => { move(x, list('next').indexOf(x) + 1); again(x.key, '[data-down]'); });
    const f = el.querySelector('[data-full]'); if (f) f.onclick = () => { const plan = { ...all() }; for (const x of lAll()) if (lDone(x) && !of(x)) plan[x.key] = { s: 'done', at: Math.floor(x.last || Date.now() / 1000) }; setPref({ plan }); drawn(); };
    el.querySelectorAll('.plrow[draggable]').forEach((r) => {
      r.ondragstart = (e) => { held = r.dataset.k; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); r.classList.add('held'); };
      r.ondragend = () => { held = null; r.classList.remove('held'); el.querySelectorAll('.over').forEach((x) => x.classList.remove('over')); };
      r.ondragover = (e) => { if (!held) return; e.preventDefault(); e.stopPropagation(); if (r.dataset.k !== held) r.classList.add('over'); }; r.ondragleave = () => r.classList.remove('over');
      r.ondrop = (e) => { if (!held) return; e.preventDefault(); e.stopPropagation(); const x = lFind1(held), l = list('next'), to = l.findIndex((y) => y.key === r.dataset.k); held = null; if (x && to >= 0) move(x, to); };
    });
  }
  window.Plan = { STATES, of, note, list, set, write, move, off, ask, page, wire };
})();
