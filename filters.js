/* The Library's filters. A filter is { group: [choices] }: within a group one match is enough (genres and moods all have to match; `any` and `all` turn that around),
   "!choice" leaves games out, and "r:from:to" is a range you typed. Collections that fill themselves keep one in the settings, so what's here has to stay readable. */
const LGENRES = new Set(['Action', 'Adventure', 'RPG', 'Strategy', 'Simulation', 'Racing', 'Sports', 'Shooter', 'FPS', 'Horror', 'Platformer', 'Puzzle', 'Fighting', 'Survival', 'Roguelike', 'Roguelite', 'Metroidvania', 'Souls-like', 'Stealth', 'Hack and Slash', 'Tower Defense', 'City Builder', 'Management', 'Turn-Based Strategy', 'Card Game', 'Visual Novel', 'Battle Royale', 'MMORPG', 'Rhythm', 'Party Game', 'Walking Simulator', 'Driving']);
const LMOODS = new Set(['Indie', 'Casual', 'Open World', 'Story Rich', 'Sandbox', 'Building', 'Anime', 'Sci-fi', 'Fantasy', 'Zombies', 'Retro', 'Pixel Graphics', 'Relaxing', 'Funny', 'Difficult', 'Atmospheric', 'Cyberpunk', 'Space', 'Medieval', 'Post-apocalyptic', 'Exploration', 'Psychological Horror', 'Family Friendly', 'Classic', 'Free to Play']);
const LCAN = { single: 'Single-player', multi: 'Multiplayer', coop: 'Co-op', couch: 'Same couch', pad: 'Controller support', vr: 'VR' };
const lSize = (g) => { const b = Space.bytes(g); return b ? b / 2 ** 30 : null; };
const lYear = (g) => { const at = (lAbout(g) || {}).released; return g.year || (at > 0 ? new Date(at * 1000).getUTCFullYear() : null); };
/** How long a game takes: [story, story and extras, everything] in minutes, 0 for what isn't known. */
const lLong = (g) => g.long || g.keys.map((k) => (libEntry(k) || {}).long).find(Boolean) || null;
const lStory = (g) => { const [a, b] = lLong(g) || []; return (a || b) / 60 || null; };
const lSpan = (m) => (m < 60 ? `${m} min` : `${m < 585 ? Math.round(m / 30) / 2 : Math.round(m / 60)} h`);
const lVotes = (g) => (lAbout(g) || {}).votes || 0;
/** What can be counted, for a range and for the choices made from one. null: not known, so it's in no range. */
const LNUM = { time: { of: (g) => lTime(g) / 3600, unit: 'hours' }, ach: { of: (g) => (g.total ? (g.earned / g.total) * 100 : null), unit: '%', max: 100 }, score: { of: (g) => lScore(g) || null, unit: '%', max: 100 }, year: { of: lYear, unit: '', max: 2100 }, size: { of: lSize, unit: 'GB' }, long: { of: (g) => lStory(g), unit: 'hours' } };
const lWithin = (group, from, to) => (g) => { const n = LNUM[group].of(g); return n !== null && n >= from && n < to; };
const lAgo = (days) => (g) => g.last > 0 && Date.now() / 1000 - g.last <= days * 86400;
const LGROUPS = [
  { id: 'state', name: 'Progress', opts: [['new', 'Never played', (g) => lNew(g)], ['on', 'In progress', (g) => !lNew(g) && !lDone(g)], ['close', 'Almost finished', (g) => lClose(g)], ['done', 'All achievements', (g) => lDone(g)]] },
  { id: 'here', name: 'On this PC', opts: [['yes', 'Installed', (g) => lPc(g)], ['no', 'Not installed', (g) => !lPc(g)]] },
  { id: 'time', name: 'Play time', opts: [['h2', 'Under 2 hours', (g) => lTime(g) >= 60 && lTime(g) < 7200], ['h10', '2 to 10 hours', lWithin('time', 2, 10)], ['h50', '10 to 50 hours', lWithin('time', 10, 50)], ['h100', '50 to 100 hours', lWithin('time', 50, 100)], ['more', '100 hours and up', lWithin('time', 100, Infinity)]] },
  { id: 'long', name: 'Length', opts: [['s', 'Short, under 5 hours', lWithin('long', 0, 5)], ['m', 'Medium, 5 to 15 hours', lWithin('long', 5, 15)], ['l', 'Long, 15 to 40 hours', lWithin('long', 15, 40)], ['xl', 'Huge, 40 hours and up', lWithin('long', 40, Infinity)]] },
  { id: 'last', name: 'Last played', opts: [['week', 'This past week', lAgo(7)], ['month', 'This past month', lAgo(30)], ['half', 'This past half year', lAgo(182)], ['year', 'This past year', lAgo(365)], ['old', 'Over a year ago', (g) => g.last > 0 && !lAgo(365)(g)]] },
  { id: 'play', name: 'How to play', opts: Object.entries(LCAN).map(([k, n]) => [k, n, (g) => ((lAbout(g) || {}).can || []).includes(k)]) },
  { id: 'tag', name: 'Genre', set: (t) => LGENRES.has(t) }, { id: 'tag', key: 'mood', name: 'Mood and theme', set: (t) => LMOODS.has(t) }, { id: 'tag', key: 'more', name: 'More tags', set: (t) => !LGENRES.has(t) && !LMOODS.has(t) },
  { id: 'score', name: 'Reviews', opts: [['90', 'Loved, 90% and up', (g) => lScore(g) >= 90], ['80', 'Liked, 80% and up', (g) => lScore(g) >= 80], ['mixed', 'Mixed, 50% to 80%', lWithin('score', 50, 80)], ['low', 'Under 50%', lWithin('score', 1, 50)], ['gem', 'Hidden gems', (g) => lScore(g) >= 88 && lVotes(g) < 5000], ['hit', 'Big hits', (g) => lScore(g) >= 80 && lVotes(g) >= 1e5]] },
  { id: 'ach', name: 'Achievements', opts: [['zero', 'None unlocked yet', (g) => g.total > 0 && !g.earned], ['some', 'Under half', (g) => g.earned > 0 && g.earned / g.total < 0.5], ['half', 'Half and up', (g) => g.total > 0 && g.earned / g.total >= 0.5], ['none', 'Has no achievements', (g) => !g.total]] },
  { id: 'year', name: 'Released', opts: [['new', 'This year', (g) => lYear(g) === new Date().getFullYear()], ['20', '2020s', lWithin('year', 2020, 2030)], ['10', '2010s', lWithin('year', 2010, 2020)], ['00', '2000s', lWithin('year', 2000, 2010)], ['90', '1990s', lWithin('year', 1990, 2000)], ['80', 'Before 1990', lWithin('year', 1950, 1990)]] },
  { id: 'size', name: 'Size on disk', opts: [['s', 'Under 5 GB', lWithin('size', 0, 5)], ['m', '5 to 25 GB', lWithin('size', 5, 25)], ['l', '25 to 75 GB', lWithin('size', 25, 75)], ['xl', '75 GB and up', lWithin('size', 75, Infinity)]] },
  { id: 'plan', name: 'Your plan', opts: Object.entries(Plan.STATES).map(([k, n]) => [k, n, (g) => { const x = Plan.of(g); return !!x && x.s === k; }]) },
  { id: 'mine', name: 'Yours', opts: [['fav', 'Favorites', (g) => lIsFav(g)], ['note', 'With a note', (g) => !!Plan.note(g)], ['col', 'In a collection', (g) => lInOne(g)], ['nocol', 'In no collection', (g) => !lInOne(g)], ['twice', 'On more than one platform', (g) => (g.copies || []).length > 1 || (g.also || []).some((s) => s !== 'local' && s !== g.source)]] },
  { id: 'from', name: 'Where it is', get opts() { return ['steam', 'family', 'epic', 'gog', 'xbox', 'psn', 'ra', 'local', 'emu', 'rom'].map((s) => [s, s === 'family' ? 'Steam family' : SRC[s] || s, (g) => (s === 'family' ? !!g.family : (g.source === s && !(s === 'steam' && g.family)) || (g.also || []).includes(s))]); } },
  { id: 'sys', name: 'Console', get opts() { return S.roms.systems.map((s) => [s.id, sysName(s.id), (g) => g.sys === s.id]).sort((a, b) => a[1].localeCompare(b[1])); } },
  { id: 'dev', name: 'Made by' }, { id: 'series', name: 'Series' },
];
const LFREE = { tag: (g) => lTags(g), dev: (g) => { const a = lAbout(g) || {}; return [...new Set([a.dev, a.pub].filter(Boolean))]; }, series: (g) => { const s = (lAbout(g) || {}).series; return s ? [s] : []; } };   // choices that come from the games themselves
const lInOne = (g) => lCols().some((c) => !c.f && lIn(c)(g));
const lScore = (g) => { const a = lAbout(g); return a && a.votes >= 50 ? a.score || 0 : 0; };
const lNot = (v) => v[0] === '!', lBare = (v) => (lNot(v) ? v.slice(1) : v);
function lRange(group, v) {
  const m = /^r:([\d.]*):([\d.]*)$/.exec(v), n = LNUM[group]; if (!m || !n) return null;
  const from = m[1] === '' ? null : Number(m[1]), to = m[2] === '' ? null : Number(m[2]), u = n.unit === '%' ? '%' : n.unit ? ' ' + n.unit : '';
  const name = from !== null && to !== null ? (from === to ? `${from}${u}` : `${from} to ${to}${u}`) : from !== null ? `${from}${u} and up` : `Up to ${to}${u}`;
  return [v, group === 'ach' ? name + ' unlocked' : group === 'score' ? name + ' liked it' : group === 'year' ? 'Released ' + name.toLowerCase() : group === 'long' ? name + ' to finish' : name, (g) => { const x = n.of(g); return x !== null && (from === null || x >= from) && (to === null || (group === 'year' ? x <= to : x <= to + 1e-9)); }];
}
/** A choice as [id, name, test], or null when there's no such thing (any more). */
function lOpt(group, v) {
  if (LFREE[group]) return [v, v, (g) => LFREE[group](g).includes(v)];
  return lRange(group, v) || ((LGROUPS.find((x) => x.id === group) || {}).opts || []).find((x) => x[0] === v) || null;
}
/** Do all choices of a group have to match, or is one enough? */
const lEach = (f, group) => (group === 'tag' ? !((f || {}).any || []).includes('tag') : ((f || {}).all || []).includes(group));
const LEXTRA = new Set(['hid', 'any', 'all']);
const lWantsRoms = (f, skip) => !!f && (skip === 'sys' || skip === 'from' || (f.sys || []).some((v) => !lNot(v)) || (f.from || []).includes('rom'));
function lFits(g, f, skip, roms) {
  if (g.sys && !roms && !lWantsRoms(f, skip)) return false;   // there can be thousands of them, so they only join in when you ask for them
  for (const [group, vals] of Object.entries(f || {})) {
    if (!vals.length || LEXTRA.has(group)) continue;
    const hit = (v) => { const o = lOpt(group, v); return !!o && o[2](g); }, yes = vals.filter((v) => !lNot(v));
    if (vals.some((v) => lNot(v) && hit(v.slice(1)))) return false;
    if (group !== skip && yes.length && !(lEach(f, group) ? yes.every(hit) : yes.some(hit))) return false;
  }
  return true;
}
const lPicked = () => Object.entries(L.f).filter(([group]) => group !== 'any' && group !== 'all').flatMap(([group, vals]) => vals.map((v) => ({ group, v, name: group === 'hid' ? 'Hidden games' : (lNot(v) ? 'Not: ' : '') + ((lOpt(group, lBare(v)) || [])[1] || lBare(v)) })));

const Filters = (() => {
  const OPEN = ['state', 'here', 'time', 'play', 'tag'], IDEAS = [
    ['Loved, never played', { state: ['new'], score: ['90'] }], ['Ready to start', { state: ['new'], here: ['yes'] }], ['Hidden gems', { score: ['gem'] }], ['Forgotten', { last: ['old'], state: ['!done'] }],
    ['Barely tried', { time: ['h2'], score: ['80'] }], ['Short and loved', { long: ['s'], score: ['80'], state: ['new'] }], ['Short on space', { size: ['l', 'xl'], last: ['!month'] }], ['Play together', { play: ['coop', 'couch'] }], ['So close', { state: ['close'] }]];
  let open = null, q = '', all = new Set(), games = [];
  const id = (x) => x.key || x.id, opened = () => { if (!open) { try { open = new Set(JSON.parse(localStorage.getItem('libOpen'))); } catch { open = null; } if (!open || !open.size) open = new Set(OPEN); } return open; };
  const kept = () => localStorage.setItem('libOpen', JSON.stringify([...opened(), '-']));   // "-": all of them closed is a choice, too
  const has = (group, v) => (L.f[group] || []).includes(v);
  const chip = (group, v, name, n) => {
    const on = has(group, v), not = has(group, '!' + v), k = esc(group + ':' + v);
    return `<span class="fchip${on ? ' on' : not ? ' not' : ''}"><button class="lchip" data-f="${k}" aria-pressed="${on}"${not ? ` aria-label="${esc(name)}, left out"` : ''}>${esc(name)} <small>${not ? 'left out' : n}</small></button><button class="fno" data-no="${k}" aria-pressed="${not}" aria-label="Leave out ${esc(name)}" title="${not ? "Don't leave out" : 'Leave out'}">${not ? '+' : '−'}</button></span>`;
  };
  /** The choices of a group, with how many games each would leave. */
  function choices(x, base) {
    if (!LFREE[x.id]) { const l = base.filter((g) => lFits(g, L.f, lEach(L.f, x.id) ? '' : x.id)); return x.opts.map(([v, n, t]) => [v, n, l.filter(t).length]); }
    const l = base.filter((g) => lFits(g, L.f, lEach(L.f, x.id) ? '' : x.id)), n = new Map(), mine = (L.f[x.id] || []).map(lBare);
    for (const v of mine) n.set(v, 0);
    for (const g of l) for (const t of LFREE[x.id](g)) n.set(t, (n.get(t) || 0) + 1);
    return [...n].filter(([t, c]) => (!x.set || x.set(t)) && (q || x.id === 'tag' || c > 1 || mine.includes(t))).sort((a, b) => mine.includes(b[0]) - mine.includes(a[0]) || b[1] - a[1] || a[0].localeCompare(b[0])).map(([t, c]) => [t, t, c]);
  }
  function group(x, base) {
    const word = plainName(q).trim(), k = id(x), used = (L.f[x.id] || []).filter((v) => !x.set || x.set(lBare(v))), whole = word && plainName(x.name).includes(word), show = !!word || opened().has(k);
    let l = choices(x, base).filter(([v, n, c]) => (c || has(x.id, v) || has(x.id, '!' + v)) && (!word || whole || plainName(n).includes(word)));
    const range = LNUM[x.id] && (!word || whole), some = !range ? false : base.some((g) => LNUM[x.id].of(g) !== null);
    if (!l.length && (word || (!some && !used.length))) return '';
    const most = word ? 24 : LFREE[x.id] ? 10 : 99, rest = l.length - most, long = rest > 1 && !all.has(k); if (long) l = l.slice(0, most);
    const r = (L.f[x.id] || []).find((v) => v.startsWith('r:')) || 'r::', [, from, to] = r.split(':'), u = LNUM[x.id], num = (n, v, name) => `<input type="number" min="0"${u.max ? ` max="${u.max}"` : ''} step="any" inputmode="decimal" data-range="${n}" value="${esc(v)}" aria-label="${x.name}, ${name}">`;
    const both = x.id === 'play' || k === 'tag', each = lEach(L.f, x.id);
    return `<div class="lfgroup${show ? ' open' : ''}" data-g="${k}"><h3><button data-fold="${k}" aria-expanded="${show}">${icon('chev-left')}<span>${x.name}</span>${used.length ? `<em>${used.length}</em>` : ''}</button></h3>${show ? `<div class="fbody">
      ${both && !word ? `<div class="feach" role="group" aria-label="${x.name}: how choices combine"><button data-each="${x.id}:1" aria-pressed="${each}">Match all</button><button data-each="${x.id}:0" aria-pressed="${!each}">Match any</button></div>` : ''}
      <div class="fchips">${l.map(([v, n, c]) => chip(x.id, v, n, c)).join('')}${long ? `<button class="llink" data-all="${k}">${rest} more</button>` : rest > 1 && !word ? `<button class="llink" data-all="${k}">Show fewer</button>` : ''}</div>
      ${range && some ? `<form class="frange" data-of="${x.id}">${num('from', from, 'from')}<span>to</span>${num('to', to, 'up to')}<span>${u.unit}</span><button class="lact small">Set</button></form>` : ''}</div>` : ''}</div>`;
  }
  function body() {
    const h = LGROUPS.map((x) => group(x, games)).join(''), hid = ((S.prefs.hiddenGames || []).length || has('hid', 'yes')) && (!q || 'hidden games you hid'.includes(plainName(q).trim()));
    return h + (hid ? `<div class="lfgroup open"><div class="fbody"><div class="fchips"><span class="fchip solo${has('hid', 'yes') ? ' on' : ''}"><button class="lchip" data-f="hid:yes" aria-pressed="${has('hid', 'yes')}">Games you hid</button></span></div></div></div>` : '') || `<p class="fnone">No filter is called "${esc(q)}".</p>`;
  }
  /** The side with all choices. */
  function side(every) {
    const col = L.col && lCol(L.col); games = col ? every.filter(lIn(col)) : every; Space.want();
    return `<aside class="fside" aria-label="Filters"><input type="search" class="ffind" data-f="ffind" placeholder="Find a filter" aria-label="Find a filter" value="${esc(q)}"><div class="fall">${body()}</div></aside>`;
  }
  /** Above the games: what's picked, and what you can do with it. */
  function top() {
    const col = L.col && lCol(L.col), edit = L.edit && lCol(L.edit), picked = lPicked();
    return `<div class="lpanel"><div class="lptop"><button class="lbackbtn2" data-f="home">${icon('chev-left')}<span>Library</span></button><button class="lact small${L.panel ? ' on' : ''}" data-f="panel" aria-expanded="${L.panel}">${icon('filter')}<span>${L.panel ? 'Hide filters' : 'Filters'}</span></button>
      ${picked.map((p) => `<button class="lchip ${lNot(p.v) ? 'not' : 'on'}" data-x="${esc(p.group + ':' + p.v)}" aria-label="Remove ${esc(p.name)}">${esc(p.name)} <b>×</b></button>`).join('')}${picked.length ? '<button class="llink" data-f="clear">Clear filters</button>' : ''}<span class="lgap"></span>
      ${picked.length && !(L.f.hid || []).length && !col ? `${edit ? `<button class="llink" data-f="keep">Save to ${esc(edit.name)}</button>` : ''}<button class="llink" data-f="save">Save as ${edit ? 'new ' : ''}collection</button>` : ''}${col ? `${col.f ? '<button class="llink" data-f="edit">Change its filters</button>' : ''}<button class="llink" data-f="ren">Rename</button><button class="llink" data-f="del">Delete collection</button>` : ''}</div>
      ${col && col.f ? '<p class="meta">This collection fills itself: every game that fits is in it.</p>' : ''}
      ${L.panel && !picked.length && !col ? `<div class="fideas"><span>Try</span>${IDEAS.map(([n, f], i) => [n, games.filter((g) => lFits(g, f)).length, i]).filter((x) => x[1]).map(([n, c, i]) => `<button class="lchip" data-idea="${i}">${n} <small>${c}</small></button>`).join('')}</div>` : ''}</div>`;
  }
  function set(group, v, on) {
    const now = (L.f[group] || []).filter((x) => lBare(x) !== lBare(v)); L.f = { ...L.f, [group]: on ? [...now, v] : now };
    if (!L.f[group].length) delete L.f[group]; renderLib();
  }
  const split = (s) => [s.slice(0, s.indexOf(':')), s.slice(s.indexOf(':') + 1)];
  /** Draws again and puts the keyboard back where it was. */
  function again(find) { const b = document.querySelector(`.fside ${find}`); if (b) b.focus({ preventScroll: true }); }
  function wireTop(el) {
    const col = L.col && lCol(L.col);
    el.onclick = async (e) => {
      const b = e.target.closest('[data-f],[data-x],[data-idea]'); if (!b) return;
      const f = b.dataset.f;
      if (b.dataset.idea) { L.f = structuredClone(IDEAS[b.dataset.idea][1]); renderLib(); } else if (b.dataset.x) set(...split(b.dataset.x), false);
      else if (f === 'home') { L.q = $('lsearch').value = ''; L.show = $('lshow').value = 'all'; lBrowse(); } else if (f === 'panel') { L.panel = !L.panel; q = ''; renderLib(); } else if (f === 'clear') { L.f = {}; renderLib(); } else if (f === 'save') lNewCol({ f: L.f });
      else if (f === 'edit') { lBrowse({ f: structuredClone(col.f), panel: true }); L.edit = col.id; renderLib(); } else if (f === 'keep') { const id = L.edit, c = lCol(id); setPref({ collections: lCols().map((x) => (x.id === id ? { ...x, f: L.f } : x)) }); lBrowse({ col: id }); toastMsg(`${c.name} has its new filters`); }
      else if (f === 'ren') { const n = await lAsk('Rename collection', col.name, 'Rename'); if (n) lSaveCols(lCols().map((c) => (c.id === col.id ? { ...c, name: n } : c))); } else if (f === 'del') { const at = lCols(); lSaveCols(at.filter((c) => c.id !== col.id)); lBrowse(); toastMsg(`Deleted the collection ${col.name}. Its games are still in your library`); }
    };
  }
  let was = 0;
  function wire(el) {
    const box = el.querySelector('.fside'), find = box.querySelector('.ffind'), redo = () => { const at = box.scrollTop; box.querySelector('.fall').innerHTML = body(); box.scrollTop = at; };
    box.scrollTop = was; box.onscroll = () => { was = box.scrollTop; };
    find.oninput = () => { q = find.value; redo(); };
    find.onkeydown = (e) => { if (e.key === 'Escape' && find.value) { e.stopPropagation(); e.preventDefault(); q = find.value = ''; redo(); } };
    const not = (k) => { const [g, v] = split(k); set(g, '!' + v, !has(g, '!' + v)); };
    box.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.fold) { if (q) return; if (!opened().delete(d.fold)) opened().add(d.fold); kept(); redo(); again(`[data-fold="${d.fold}"]`); }
      else if (d.all) { if (!all.delete(d.all)) all.add(d.all); redo(); again(`[data-all="${d.all}"]`); }
      else if (d.each) { const [g, on] = d.each.split(':'), key = g === 'tag' ? 'any' : 'all', want = g === 'tag' ? on === '0' : on === '1', l = (L.f[key] || []).filter((x) => x !== g); L.f = { ...L.f, [key]: want ? [...l, g] : l }; if (!L.f[key].length) delete L.f[key]; renderLib(); again(`[data-each="${d.each}"]`); }
      else if (d.no) { not(d.no); again(`[data-no="${CSS.escape(d.no)}"]`); } else if (d.f) { const [g, v] = split(d.f); set(g, v, !has(g, v)); again(`[data-f="${CSS.escape(d.f)}"]`); }
    };
    box.oncontextmenu = (e) => { const b = e.target.closest('.fchip:not(.solo)'); if (b) { e.preventDefault(); e.stopPropagation(); not(b.querySelector('[data-no]').dataset.no); } };
    box.onsubmit = (e) => {
      e.preventDefault(); const g = e.target.dataset.of, max = LNUM[g].max || 1e6, val = (n) => { const i = e.target.querySelector(`[data-range=${n}]`), x = parseFloat(i.value); return i.value.trim() === '' || !(x >= 0) ? '' : Math.min(max, x); };
      let from = val('from'), to = val('to'); if (from !== '' && to !== '' && from > to) [from, to] = [to, from];
      const rest = (L.f[g] || []).filter((v) => !v.startsWith('r:')); L.f = { ...L.f, [g]: from === '' && to === '' ? rest : [...rest, `r:${from}:${to}`] }; if (!L.f[g].length) delete L.f[g]; renderLib(); again(`[data-of="${g}"] [data-range=from]`);
    };
  }
  return { top, side, wireTop, wire, choices, IDEAS };
})();
