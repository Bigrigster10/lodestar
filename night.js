/* Game night: which of your games work for the people you have. How it's played comes from Steam or ES-DE, for how many from the words on
   its Steam page (disk/party.js) or from you. When nobody says, the game is listed apart: it might fit. */
(() => {
  const COUNTS = [2, 3, 4, 5, 6, 7, 8].map((n) => [n, n === 8 ? '8 or more' : String(n)]), WHERE = {
    couch: { name: 'Same couch', note: 'Everyone plays on this PC or TV.' }, online: { name: 'Online', note: 'Everyone plays on their own PC, and usually needs their own copy.' },
    share: { name: 'Online, one copy', note: "Only you need the game. Friends join your couch games over the internet with Steam's Remote Play Together." } };
  const HOW = { any: 'Any way', coop: 'Together', vs: 'Against each other' };
  let kept = null;
  /** What was chosen last, with a change. */
  function now(patch) {
    if (!kept) { try { kept = JSON.parse(localStorage.getItem('night')); } catch { /* the usual, then */ } kept = { n: 4, where: 'couch', how: 'any', pc: false, roms: true, ...kept }; if (!COUNTS.some((c) => c[0] === kept.n)) kept.n = 4; if (!WHERE[kept.where]) kept.where = 'couch'; if (!HOW[kept.how]) kept.how = 'any'; }
    if (patch) { kept = { ...kept, ...patch }; try { localStorage.setItem('night', JSON.stringify(kept)); } catch { /* not remembered */ } }
    return { ...kept };
  }
  const yours = (g) => { const p = S.prefs.party || {}; for (const k of g.keys || [g.key]) if (p[k]) return p[k]; return 0; };
  /** The most who can play it there: a number, or 0 when nobody says. A number that isn't said to be for one screen counts up to four when it can be played online, too. */
  function most(g, where) {
    const mine = yours(g), a = lAbout(g) || {}, [all, here, away] = a.most || [0, 0, 0]; if (mine) return mine;
    const lone = !(a.party || []).includes('online'); return where === 'online' ? Math.max(away, all) || ((a.party || []).includes('mmo') ? 99 : 0) : here || (lone ? all : Math.min(all, 4));
  }
  /** Is it only for an emulator? */
  const emulated = (g) => (g.copies || [g]).every((c) => c.sys || c.source === 'ra');
  /** 2: it fits. 1: it might. 0: it doesn't. */
  function fits(g, o) {
    const a = lAbout(g) || {}, ways = a.party || [], mine = yours(g); if (g.gone || mine === 1 || (!ways.length && !mine)) return 0;
    if (o.pc && !lPc(g)) return 0;
    if (o.roms === false && emulated(g)) return 0;
    if (ways.length ? !ways.includes(o.where) : o.where === 'share') return 0;
    if (o.where === 'share' && !(g.copies || [g]).some((c) => c.source === 'steam')) return 0;
    if (o.how !== 'any' && !ways.includes(o.how)) return 0;
    const m = most(g, o.where), [all, here] = a.most || [0, 0]; if (m) return m >= o.n ? 2 : o.where !== 'online' && !mine && !here && all >= o.n ? 1 : 0;
    if (o.n === 2) return 2;
    const other = Math.max(...(a.most || [0])); return o.where !== 'online' && other && other < o.n ? 0 : 1;   // no more on one screen than online
  }
  const better = (a, b) => lScore(b) - lScore(a) || (b.last || 0) - (a.last || 0) || lName(a, b);
  function list(o, games) { const sure = [], maybe = []; for (const g of games) { const f = fits(g, o); if (f) (f === 2 ? sure : maybe).push(g); } return { sure: sure.sort(better), maybe: maybe.sort(better) }; }
  /** What fits for sure comes first, otherwise as it was. */
  const order = (l, o) => [...l.filter((g) => fits(g, o) === 2), ...l.filter((g) => fits(g, o) === 1)];
  const upTo = (g, o) => { const m = most(g, o.where), all = (lAbout(g).most || [0])[0]; return m && m < o.n ? `Up to ${all}, maybe only online` : !m ? (o.n === 2 ? 'Two or more' : 'Not known for how many') : m >= 99 ? 'As many as you like' : `Up to ${m} players`; }, count = (o) => COUNTS.find((c) => c[0] === o.n)[1];
  const say = (o) => `${count(o)}, ${WHERE[o.where].name.toLowerCase()}`, title = (o) => `Game night for ${count(o)}`;

  const PAGE = 60; let more = { sure: PAGE, maybe: PAGE };
  function open() {
    more = { sure: PAGE, maybe: PAGE };
    const seg = (name, label, l) => `<div class="nrow"><span id="n-${name}">${label}</span><div class="seg" role="group" aria-labelledby="n-${name}">${l.map(([v, t]) => `<button data-${name}="${v}">${t}</button>`).join('')}</div></div>`;
    const m = lModal('lnight', 'Game night', `${lX}<h2>Game night</h2>${seg('count', 'How many of you?', COUNTS)}${seg('where', 'Where?', Object.entries(WHERE).map(([k, w]) => [k, w.name]))}<p class="nnote"></p>${seg('how', 'How?', Object.entries(HOW))}<div class="nrow nlast"><div class="nchecks"><label class="ncheck"><input type="checkbox" data-only="pc"> Only games on this PC</label>${lAll().some(emulated) ? '<label class="ncheck"><input type="checkbox" data-only="roms"> No emulated games</label>' : ''}</div><button class="pick inline" data-pick>${icon('dice')} Pick one for us</button></div><div class="nlist"></div>`);
    let l = null;
    const draw = () => {
      const o = now(); l = list(o, lAll());
      for (const [k, v] of [['count', o.n], ['where', o.where], ['how', o.how]]) m.querySelectorAll(`[data-${k}]`).forEach((b) => { const on = b.dataset[k] === String(v); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      m.querySelector('.nnote').textContent = WHERE[o.where].note; m.querySelectorAll('[data-only]').forEach((i) => { i.checked = i.dataset.only === 'pc' ? o.pc : o.roms === false; }); m.querySelector('[data-pick]').disabled = !(l.sure.length || l.maybe.length);
      const part = (k, head, note) => (l[k].length ? `<h3>${head} <small>${l[k].length}</small></h3>${note ? `<p class="nnote">${note}</p>` : ''}<div class="lgrid">${l[k].slice(0, more[k]).map((g) => `<div class="ncard">${lCard(g, upTo(g, o))}<button class="nset" data-set="${esc(g.key)}" aria-label="How many can play ${esc(g.name)}?" title="How many can play it?">${icon('users')}</button></div>`).join('')}</div>${l[k].length > more[k] ? `<button class="llink" data-more="${k}">Show ${Math.min(PAGE, l[k].length - more[k])} more</button>` : ''}` : '');
      m.querySelector('.nlist').innerHTML = part('sure', 'These work') + part('maybe', 'These might', `They can be played with others${o.where === 'online' ? ' online' : ' on one screen'}, but their Steam page doesn't say with how many. If you know, point at a game and press the people button.`)
        || `<p class="nnone" role="status">${o.pc || o.roms === false || o.how !== 'any' ? 'Nothing fits. Try fewer limits, like games that aren\'t installed.' : o.where === 'share' ? 'None of your Steam games fit. Online shows games everyone has their own copy of.' : 'None of your games fit. Try fewer players, or another place.'}</p>`;
    };
    m.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset, again = (patch) => { now(patch); more = { sure: PAGE, maybe: PAGE }; draw(); };
      if (d.count) again({ n: Number(d.count) }); else if (d.where) again({ where: d.where }); else if (d.how) again({ how: d.how }); else if (d.more) { more[d.more] += PAGE; draw(); } else if (d.set) { const g = l.sure.concat(l.maybe).find((x) => x.key === d.set); m.close(); await ask(g); open(); }
      else if ('pick' in d) { const from = l.sure.length ? l.sure : l.maybe; m.close(); lSpin(from); } else if (d.k) { m.close(); go('lib'); lOpen(d.k); }
    };
    m.querySelectorAll('[data-only]').forEach((i) => i.onchange = () => { now(i.dataset.only === 'pc' ? { pc: i.checked } : { roms: !i.checked }); more = { sure: PAGE, maybe: PAGE }; draw(); });
    draw(); m.querySelector('[data-count].on').focus();
  }
  /** You know better: how many can play it. */
  function ask(g) {
    return new Promise((done) => {
      const mine = yours(g), l = [[1, 'Only one'], ...[2, 3, 4, 5, 6, 8, 10, 16].map((n) => [n, String(n)]), [99, 'No limit']];
      const m = lModal('lnask', `How many can play ${g.name}?`, `<h2>How many can play ${esc(g.name)}?</h2><p class="nnote">${mine ? 'This is what you chose. ' : ''}Game night uses it.</p><div class="nnums">${l.map(([n, t]) => `<button class="lchip${mine === n ? ' on' : ''}" data-n="${n}" aria-pressed="${mine === n}">${t}</button>`).join('')}</div><div class="row"><button class="pick alt inline" data-close>Cancel</button>${mine ? '<button class="llink" data-n="0">Use what Steam says</button>' : ''}</div>`);
      m.onclosed = done;
      m.querySelectorAll('[data-n]').forEach((b) => b.onclick = () => { const n = Number(b.dataset.n), party = { ...(S.prefs.party || {}) }; for (const k of g.keys || [g.key]) delete party[k]; if (n) party[g.key] = n; setPref({ party }); m.close(); if (window.Big) Big.changed(); });
      (m.querySelector('.lchip.on') || m.querySelector('.lchip')).focus();
    });
  }
  window.Night = { open, ask, now, fits, emulated, list, order, most, say, title, COUNTS, WHERE };
})();
