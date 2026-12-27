/* Badges. Every game has a mastery: five steps, by how long you've played it or how many of its achievements you have, whichever says more.
   And there are badges for your whole library, with the same five steps. All of it is worked out from what the Library knows, so nothing
   is kept but which ones you've seen (the setting `badges`), to be able to say when there's a new one. */
(() => {
  const TIERS = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'], HOURS = [1, 5, 20, 50, 100], PART = [10, 30, 60, 90, 100], FEW = 5;   // a game with fewer achievements than that goes by hours only
  const n = (x) => Math.floor(x).toLocaleString(), step = (v, at) => at.filter((x) => v >= x).length;
  const part = (g) => Math.max(0, ...(g.copies || [g]).map((c) => (c.total >= FEW ? (c.earned / c.total) * 100 : 0)));
  /** A game's mastery: { tier: 0 to 5, name, next } */
  function of(g) {
    const h = lTime(g) / 3600, p = part(g), tier = Math.max(step(h, HOURS), step(p, PART)), has = (g.copies || [g]).some((c) => c.total >= FEW);
    const hours = `${HOURS[tier]} hour${HOURS[tier] === 1 ? '' : 's'}`;
    return { tier, name: tier ? TIERS[tier - 1] : '', next: tier === 5 ? '' : `${TIERS[tier]} at ${hours}${has ? ` or ${PART[tier] === 100 ? 'every achievement' : `${PART[tier]}% of the achievements`}` : ''}` };
  }
  const KINDS = [
    ['master', 'Game master', 'medal', [1, 5, 15, 40, 100], (v) => `${v} game${v === 1 ? '' : 's'} at Gold mastery or better`],
    ['done', 'Completionist', 'trophy', [1, 5, 15, 40, 100], (v) => `every achievement in ${v} game${v === 1 ? '' : 's'}`],
    ['got', 'Achievement hunter', 'star', [25, 100, 500, 1500, 5000], (v) => `${n(v)} achievements unlocked`],
    ['rare', 'Rare finds', 'gem', [1, 10, 50, 150, 500], (v) => `${n(v)} achievement${v === 1 ? '' : 's'} that fewer than 5% of players have`],
    ['hours', 'Time well spent', 'clock', [10, 100, 500, 1500, 4000], (v) => `${n(v)} hours played in all games together`],
    ['one', 'Devoted', 'heart', [10, 50, 100, 300, 1000], (v) => `${n(v)} hours in one game`],
    ['games', 'Collector', 'stack', [10, 50, 200, 500, 1000], (v) => `${n(v)} games in your library`],
    ['tried', 'Curious', 'compass', [5, 25, 75, 200, 500], (v) => `${n(v)} different games played`],
    ['genres', 'All-rounder', 'dice', [3, 6, 9, 12, 15], (v) => `games of ${v} genres played`],
    ['row', 'On a roll', 'flame', [3, 7, 14, 30, 60], (v) => `an achievement on ${v} days in a row`],
    ['night', 'Night owl', 'moon', [5, 25, 100, 250, 500], (v) => `${n(v)} achievements unlocked between midnight and 5 in the morning`],
    ['from', 'Everywhere', 'globe', [2, 3, 4, 5, 6], (v) => `games from ${v} places, like Steam, Epic and consoles`],
  ];
  const ART = { medal: '<circle cx="12" cy="14.5" r="5"/><path d="M8.5 10.5 6 3h4l2 5 2-5h4l-2.5 7.5"/>', trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 5H5v1.5A3 3 0 0 0 8 9.500M16 5h3v1.500a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4v3h-4z"/>', star: '<path d="m12 3.5 2.6 5.4 5.9.800-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.900L3.5 9.700l5.9-.800z"/>', gem: '<path d="M7 4.500h10l4 5-9 10.5-9-10.500zM3 9.500h18M9 9.500l3 10.5 3-10.5-3-5z"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>', heart: '<path d="M12 20S3.5 15 3.5 9A4.5 4.5 0 0 1 12 6.7 4.5 4.5 0 0 1 20.5 9c0 6-8.5 11-8.5 11z"/>',
    stack: '<path d="m12 3.5 8.5 4.500L12 12.5 3.5 8zM3.5 12l8.5 4.5 8.5-4.500M3.5 16l8.5 4.5 8.5-4.5"/>', compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>', dice: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8.5 8.500h.01M15.5 8.500h.01M12 12h.01M8.5 15.500h.01M15.5 15.500h.01" stroke-width="2.6"/>', flame: '<path d="M12 3c1 4 5.5 5.5 5.5 11a5.5 5.5 0 0 1-11 0c0-2.5 1.5-3.5 2-5.5 1.5.500 2 1.5 2 2.500C12 9 12.5 6 12 3z"/>', moon: '<path d="M19.5 14.500A8 8 0 0 1 9.5 4.500a8 8 0 1 0 10 10z"/>', globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.500c2.5 2.5 3.5 5.5 3.5 8.500s-1 6-3.5 8.500c-2.5-2.5-3.5-5.5-3.5-8.500s1-6 3.5-8.500z"/>' };
  const art = (what, tier, cls = '') => `<span class="gbdg t${tier} ${cls}" aria-hidden="true"><svg viewBox="0 0 24 24">${ART[what] || ART.medal}</svg></span>`;

  /** What the badges count: { done: 12, … } */
  function count() {
    const all = lEvery().filter((g) => !lHid(g)), out = Object.fromEntries(KINDS.map(([id]) => [id, 0])), genres = new Set(), days = new Set(), from = new Set();
    for (const g of all) {
      const secs = lTime(g), copies = g.copies || [g], played = !!(g.last || g.earned || g.played || secs >= 60), seen = new Set();
      out.games++; out.hours += secs / 3600; out.one = Math.max(out.one, secs / 3600); if (of(g).tier >= 3) out.master++; if (copies.some((c) => c.total > 0 && c.earned >= c.total)) out.done++;
      if (played) { out.tried++; for (const t of lTags(g).slice(0, 5)) if (LGENRES.has(t)) genres.add(t); }
      from.add(g.sys ? 'rom' : g.source); for (const x of g.also || []) from.add(x);
      for (const c of copies) {
        const list = Array.isArray(c.achievements) ? c.achievements : [];
        if (!list.length) out.got += c.earned || 0;
        for (const a of list) {
          if (!a.earned) continue; const k = plainName(a.name) + '|' + (a.time || a.id); if (seen.has(k)) continue; seen.add(k);
          out.got++; if (a.rarity > 0 && a.rarity < 5) out.rare++;
          if (a.time > 0) { const d = new Date(a.time * 1000); days.add(Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5)); if (d.getHours() < 5) out.night++; }
        }
      }
    }
    let run = 0, prev = -9; for (const d of [...days].sort((a, b) => a - b)) { run = d === prev + 1 ? run + 1 : 1; prev = d; out.row = Math.max(out.row, run); }
    out.genres = genres.size; out.from = from.size; return out;
  }
  const list = () => { const c = count(); return KINDS.map(([id, name, what, at, say]) => { const v = c[id], tier = step(v, at); return { id, name, what, v, tier, at, now: say(tier === 0 ? Math.floor(v) : Math.floor(v)), next: tier < 5 ? at[tier] : 0, want: tier < 5 ? say(at[tier]) : '', part: tier < 5 ? Math.min(1, v / at[tier]) : 1 }; }); };

  function open() {
    const l = list(), have = l.filter((b) => b.tier), up = (s) => s[0].toUpperCase() + s.slice(1), games = lEvery().filter((g) => !lHid(g)).map((g) => [g, of(g)]).filter((x) => x[1].tier).sort((a, b) => b[1].tier - a[1].tier || lTime(b[0]) - lTime(a[0]) || b[0].earned - a[0].earned);
    const by = TIERS.map((t, i) => [t, games.filter((x) => x[1].tier === i + 1).length]).reverse().filter((x) => x[1]);
    const m = lModal('gbwin', 'Your badges', `<button class="lx" data-close aria-label="Close">×</button><h2>Your badges</h2><p class="meta">${have.length} of ${l.length} earned. Each one has five steps, from Bronze to Diamond.</p>
      <ul class="gbs">${l.map((b) => `<li class="${b.tier ? '' : 'gb0'}">${art(b.what, b.tier, 'big')}<div><b>${esc(b.name)}${b.tier ? ` <small>${TIERS[b.tier - 1]}</small>` : ''}</b><span>${b.v >= 1 ? esc(up(b.now)) : 'Not started yet'}</span>${b.tier < 5 ? `<i class="lprog"><i style="width:${Math.round(b.part * 100)}%"></i></i><small>${TIERS[b.tier]}: ${esc(b.want)}</small>` : '<small>The highest step</small>'}</div></li>`).join('')}</ul>
      <h3>Game mastery</h3><p class="meta">Every game has its own, by hours or by achievements, whichever is further.${by.length ? ' You have ' + by.map(([t, k]) => `${k} ${t}`).join(', ') + '.' : ''}</p>
      <div class="gbg">${games.slice(0, 24).map(([g, x]) => `<button type="button" data-open="${esc(g.key)}">${art('medal', x.tier)}<span><b>${esc(g.name)}</b><small>${x.name}</small></span></button>`).join('') || '<p class="meta">Play a game for an hour to get your first one.</p>'}</div>${games.length > 24 ? `<p class="meta">And ${n(games.length - 24)} more. A game's page shows its mastery.</p>` : ''}`);
    m.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => { m.close(); go('lib'); lOpen(b.dataset.open); });
    m.querySelector('.lx').focus();
  }

  let soon = 0;
  /** After the library changed: is there a new one? The first time, what you have is only written down. */
  function changed() {
    clearTimeout(soon);
    soon = setTimeout(() => {
      if (!S.lib.games.length || document.hidden) return;
      const l = list(), was = S.prefs.badges, now = { ...(was || {}) }, news = l.filter((b) => b.tier > (now[b.id] || 0));
      if (!news.length) return;
      for (const b of news) now[b.id] = b.tier;
      setPref({ badges: now });
      if (was) toastMsg(news.length === 1 ? `New badge: ${news[0].name}, ${TIERS[news[0].tier - 1]}` : `${news.length} new badges: ${news.slice(0, 3).map((b) => b.name).join(', ')}${news.length > 3 ? ' and more' : ''}`);
    }, 1500);
  }
  window.Badges = { of, art, open, changed, list, TIERS };
})();
