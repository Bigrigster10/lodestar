'use strict';
/* global vault */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let S = null;                       // state from the main process
let GAMES = {};                     // "mk/mk2" -> game
let SER = {};                       // "mk" -> series
let route = { view: 'hub', series: null };
let filter = 'all';
const sel = {};                     // "mk" -> the game its line is on
let look = localStorage.getItem('vault.look') === 'grid' ? 'grid' : 'line';
let PROG = {};                      // Steam app id -> [unlocked, total], from Lodestar
let openGame = null;                // game key shown in the drawer
let find = '';                      // what's typed in the start page's search
let by = 'keys';                    // 'xbox' or 'ps' while a controller is used

function setState(next) {
  S = next;
  GAMES = {};
  SER = {};
  for (const s of S.catalog.series) { SER[s.id] = s; for (const g of s.games) GAMES[g.key] = g; }
}

// ---------- Helpers ----------

const versionsOf = (key) => S.versions.filter(v => v.gameId === key);
const ready = (v) => v.status && v.status.ok;
const plat = (p) => S.catalog.platforms[p] || {};
const platName = (p) => plat(p).name || p;
const platShort = (p) => plat(p).short || p;
const playable = (p) => !plat(p).console;
const hereKeys = () => new Set(S.versions.map(v => v.gameId));
const ownedKeys = () => new Set([...S.versions.map(v => v.gameId), ...Object.keys(S.owned || {})]);   // also those you have but didn't install
const awayOf = (key) => (versionsOf(key).length ? [] : (S.owned || {})[key] || []);
const awayNote = (key) => { const l = awayOf(key); if (!l.length) return ''; const w = l[0].platform === 'pc' ? 'yours' : 'played'; return `${l[0].in ? `Part of ${l[0].in}, ${w}` : w[0].toUpperCase() + w.slice(1)} on ${[...new Set(l.map(o => o.from))].join(' and ')}, not installed`; };
const installOf = (key) => awayOf(key).find(o => o.path);
const agoText = (iso) => { const d = Math.floor((Date.now() - new Date(iso)) / 864e5); return d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 60 ? `${d} days ago` : new Date(iso).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); };
function playedText(key) {
  const p = (S.played || {})[key] || {}, at = S.config.lastPlayed[key];
  return [p.secs >= 360 ? `${(p.secs / 3600).toFixed(p.secs < 36000 ? 1 : 0)} h played` : '', at ? `Last played ${agoText(at)}` : ''].filter(Boolean);
}
const verLabel = (v) => v.label || (v.lode ? v.lode.from : v.steam ? 'Steam' : v.xbox ? 'Xbox app' : v.platform === 'pc' ? 'PC' : platName(v.platform));
const verShort = (v) => (v.lode && v.platform === 'pc' ? (/^local$/i.test(v.lode.from) ? 'PC' : v.lode.from.split(' + ')[0].toUpperCase()) : v.steam ? 'STEAM' : v.xbox ? 'XBOX APP' : v.label ? v.label.toUpperCase() : platShort(v.platform));
const steamArt = (id) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_600x900.jpg`;
const steamHero = (id) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_hero.jpg`;
const baseName = (p) => p.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');

function bestVersion(game) {
  const vs = versionsOf(game.key);
  const pref = vs.find(v => v.path === S.config.preferred[game.key] && ready(v));
  if (pref) return pref;
  // Otherwise: PC launchers, then the arcade original or a source port, then the newest console.
  const order = Object.keys(S.catalog.platforms);
  const rank = (v) => (v.steam || v.xbox ? 4 : v.platform === 'pc' ? 3 : ['arcade', 'doomwad', 'doompwad'].includes(v.platform) ? 2 : 0);
  return vs.filter(ready).sort((a, b) => rank(b) - rank(a) || order.indexOf(b.platform) - order.indexOf(a.platform))[0] || null;
}

function toast(msg, err) {
  const t = document.createElement('div');
  t.className = 'toast' + (err ? ' err' : '');
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), err ? 7000 : 3500);
}

async function update(p) { setState(await p); render(); }

// ---------- Art ----------

function thumbUrl(platform, name) {
  const repo = plat(platform).thumbs;
  if (!repo) return null;
  const clean = name.replace(/[&*/:`<>?\\|]/g, '_');
  return `https://raw.githubusercontent.com/libretro-thumbnails/${repo.replace(/ /g, '_')}/master/Named_Boxarts/${encodeURIComponent(clean)}.png`;
}

// Box art: your cover, Steam art, art matching your files, then a guess at the usual name.
// Whatever fails to load falls back to a generated, themed poster.
function artCandidates(game) {
  const urls = [];
  const custom = S.config.art[game.key];
  if (custom) urls.push(vault.fileUrl(custom));
  const vs = versionsOf(game.key), own = (S.arts || {})[game.key] || {};
  if (own.cover && !own.rom) urls.push(own.cover);
  for (const v of vs) if (v.steam && !v.hostedBy) urls.push(steamArt(v.steam.appid));
  for (const id of game.steam || []) urls.push(steamArt(id));
  if (own.cover) urls.push(own.cover);
  for (const v of vs) if (!v.steam && !v.xbox && !v.lode && plat(v.platform).thumbs) urls.push(thumbUrl(v.platform, baseName(v.path)));
  const libName = game.title.replace(/\s*\([^)]*\)\s*$/, '').replace(/:\s*/g, ' - ').replace(/\s+–\s+/g, ' - ') + ' (USA)';
  for (const p of game.platforms.filter(p => plat(p).thumbs).slice(0, 3)) urls.push(thumbUrl(p, libName));
  return [...new Set(urls.filter(Boolean))];
}

function genPoster(game) {
  const s = SER[game.series];
  // "Call of Duty: Ghosts" -> "Ghosts", but "Sonic the Hedgehog 3" stays whole.
  const prefix = new RegExp(`^${s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[:–-]\\s*`, 'i');
  const short = game.title.replace(prefix, '');
  return `<div class="gen">
    <div class="gen-year">${game.year}</div>
    <div class="gen-title">${esc(short || game.title)}</div>
    <div class="gen-sub">${short && short !== game.title ? esc(s.name) : ''}</div>
  </div>`;
}

function mountArt(el, game) {
  const urls = artCandidates(game);
  const pills = () => $$('.status-pill, .ach', el).map(p => p.outerHTML).join('');   // as they are now: a bar may change while the cover loads
  el.innerHTML = genPoster(game) + pills();
  let i = 0, asked = false;
  const tryNext = () => {
    if (!el.isConnected) return;
    if (i >= urls.length) { if (!asked) { asked = true; lookUp(game.key).then(a => { if (a && a.cover) { urls.push(a.thumb || a.cover); tryNext(); } }); } return; }
    const url = urls[i++];
    const img = new Image();
    img.onload = () => {
      if (!el.isConnected) return;
      const fill = Math.abs(img.naturalWidth / img.naturalHeight - 2 / 3) < 0.08;
      el.innerHTML = `<div class="art${fill ? ' fill' : ''}"><div class="bg" style="background-image:url('${url.replace(/'/g, '%27')}')"></div><img alt="" src="${esc(url)}"></div>${pills()}`;
    };
    img.onerror = tryNext;
    img.src = url;
  };
  tryNext();
}

// A cover nobody else has: Lodestar looks for it on SteamGridDB, once for each game.
const lookedUp = new Map();
function lookUp(key) {
  if (!lookedUp.has(key)) lookedUp.set(key, vault.art ? vault.art(key).catch(() => null) : Promise.resolve(null));
  return lookedUp.get(key);
}

function mountBackdrop(el, steamId) {
  if (!el || !steamId) return;
  const url = steamHero(steamId);
  const img = new Image();
  img.onload = () => { el.style.backgroundImage = `url('${url}')`; el.classList.add('loaded'); };
  img.src = url;
}

// ---------- Cards ----------

// How far a game's achievements are, when Lodestar follows it on Steam.
function progOf(game) {
  let best = null;
  for (const id of [...(game.steam || []), ...versionsOf(game.key).filter(v => v.steam).map(v => v.steam.appid)]) { const p = PROG[id]; if (p && (!best || p[1] > best[1])) best = p; }
  return best;
}
const achBar = (p) => (p ? `<span class="ach${p[0] >= p[1] ? ' full' : ''}" title="${p[0]} of ${p[1]} achievements"><i style="width:${Math.round(p[0] / p[1] * 100)}%"></i></span>` : '');

function cardHtml(game, opts = {}) {
  const vs = versionsOf(game.key);
  const plats = [...new Set(vs.map(verShort))];
  const broken = vs.length && !vs.some(ready);
  const consoleOnly = !game.platforms.some(playable);
  const away = awayOf(game.key);
  if (opts.note && !vs.length && away.length) opts.note += ', not installed';
  return `<button class="card${vs.length ? '' : away.length ? ' away' : ' missing'}" data-game="${game.key}"${opts.theme ? ` data-theme="${game.series}"` : ''}>
    <div class="poster" data-art="${game.key}">${opts.pill ? `<span class="status-pill">${esc(opts.pill)}</span>` : ''}${achBar(progOf(game))}</div>
    <div class="card-title">${esc(game.title)}</div>
    <div class="card-meta">${opts.note ? `<span>${esc(opts.note)}</span>` : vs.length
      ? plats.map(p => `<span class="tag owned">${esc(p)}</span>`).join('') + (broken ? '<span class="tag warn">Needs setup</span>' : '')
      : away.length ? `<span class="tag">${esc(away[0].from)}</span><span>not installed</span>`
      : `<span>${game.year}, ${consoleOnly && !game.fan ? 'console only' : 'not found'}</span>`}</div>
  </button>`;
}

function mountPosters(root) {
  $$('.poster[data-art]', root).forEach(p => mountArt(p, GAMES[p.dataset.art]));
}

// ---------- Hub ----------

// Your series first: those played lately, then the ones you have most of.
function seriesOrder() {
  const owned = ownedKeys(), at = {}, n = {};
  for (const [k, t] of Object.entries(S.config.lastPlayed)) if (GAMES[k]) { const id = GAMES[k].series; if (!at[id] || at[id] < t) at[id] = t; }
  for (const k of owned) if (GAMES[k]) n[GAMES[k].series] = (n[GAMES[k].series] || 0) + 1;
  return [...S.catalog.series].sort((a, b) => (at[b.id] || '').localeCompare(at[a.id] || '') || (n[b.id] || 0) - (n[a.id] || 0));
}
// The game after the one you played last in a series, if you have it and never played it.
function nextGames(recent, max) {
  const owned = ownedKeys(), done = new Set(), out = [], fresh = (g) => owned.has(g.key) && !S.config.lastPlayed[g.key] && !((S.played || {})[g.key] || {}).secs;
  for (const [k] of recent) {
    const s = SER[GAMES[k].series]; if (done.has(s.id)) continue; done.add(s.id);
    const line = s.eras.flatMap(e => s.games.filter(g => g.era === e.id)), next = line.slice(line.findIndex(g => g.key === k) + 1).find(fresh);
    if (next) out.push([next, GAMES[k]]);
  }
  return out.slice(0, max);
}
// Words as they're typed: "gta 5" is Grand Theft Auto V, "nfs" is Need for Speed.
const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', xi: '11', xii: '12', xiii: '13' };
const wordsOf = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean).map(w => ROMAN[w] || w);
function foundGames(q) {
  const ask = wordsOf(q), owned = ownedKeys();
  return S.catalog.series.flatMap(s => s.games).filter(g => { const has = [...wordsOf(g.title), ...wordsOf(SER[g.series].name), g.series, String(g.year)]; return ask.every(w => has.some(h => h.startsWith(w))); })
    .sort((a, b) => owned.has(b.key) - owned.has(a.key));
}

function renderHub() {
  const main = $('#main'), owned = ownedKeys();
  if (wordsOf(find).length) {
    const l = foundGames(find);
    main.innerHTML = `<div class="wrap"><h2 class="section-title">${l.length ? `${l.length} game${l.length === 1 ? '' : 's'}` : `No game in these series matches “${esc(find.trim())}”`}</h2><div class="grid">${l.slice(0, 60).map(g => cardHtml(g, { theme: true })).join('')}</div></div>`;
    mountPosters(main); return;
  }
  const played = Object.entries(S.config.lastPlayed).filter(([k]) => GAMES[k]).sort((a, b) => b[1].localeCompare(a[1]));
  const next = nextGames(played, 3), recent = played.slice(0, next.length ? 5 : 8);
  let html = '<div class="wrap">';
  if (S.config.folders.length === 0 && owned.size === 0) html += welcomeHtml();
  if (recent.length) {
    html += `<div class="shelves"><section style="--n:${recent.length}"><h2 class="section-title">Jump back in</h2><div class="recent">${recent.map(([k, t]) => cardHtml(GAMES[k], { theme: true, note: `Played ${agoText(t)}` })).join('')}</div></section>
      ${next.length ? `<section class="nexts" style="--n:${next.length}"><h2 class="section-title">Next in a series you play</h2><div class="recent">${next.map(([g, was]) => cardHtml(g, { theme: true, note: `After ${was.title}` })).join('')}</div></section>` : ''}</div>`;
  }
  html += `${recent.length ? '<h2 class="section-title">All series</h2>' : ''}<div class="tiles">`;
  for (const s of seriesOrder()) {
    const found = s.games.filter(g => owned.has(g.key)).length;
    html += `<button class="tile" data-series="${s.id}" data-theme="${s.id}">
      <div class="tile-img" data-hero="${s.hero || ''}"></div><div class="tile-shade"></div>
      <div class="tile-body">
        <h2 class="wordmark">${esc(s.name)}</h2>
        <div class="tile-tag">${esc(s.tagline)}</div>
        <div class="tile-stats">${found ? `<div class="meter"><i style="width:${Math.round(found / s.games.length * 100)}%"></i></div>${found} of ${s.games.length} yours` : `${s.games.length} games`}</div>
      </div>
    </button>`;
  }
  main.innerHTML = html + '</div></div>';
  $$('.tile-img[data-hero]', main).forEach(el => mountBackdrop(el, el.dataset.hero));
  mountPosters(main);
}

function welcomeHtml() {
  const emuCount = Object.keys(S.config.emulators).length;
  return `<div class="welcome">
    <h2 class="display">Every series. One place.</h2>
    <p>Show Lodestar where your games and emulators are. It recognises ROMs, disc images, Doom WADs, PC installs, Steam and Xbox app games, then sets each one up to launch the right way.</p>
    <div class="steps">
      <div class="step${S.config.folders.length ? ' done' : ''}"><div class="step-n">1</div><div class="step-body"><b>Add your games folder</b><span>ROMs, ISOs, CHDs, WADs and installs. Subfolders are searched too.</span></div><button class="btn btn-primary" data-act="add-folder">Choose folder</button></div>
      <div class="step${emuCount ? ' done' : ''}"><div class="step-n">2</div><div class="step-body"><b>Show it where your emulators live</b><span>${emuCount ? `${emuCount} found` : 'MAME, RetroArch, DuckStation, PCSX2, Dolphin, Xenia, GZDoom, Content Manager and so on.'}</span></div><button class="btn" data-act="emu-folder">Choose folder</button></div>
      <div class="step${S.config.steamPath ? ' done' : ''}"><div class="step-n">3</div><div class="step-body"><b>Steam and Xbox app</b><span>${S.config.steamPath ? esc(S.config.steamPath) + '. Xbox app games are found automatically.' : 'Steam wasn\'t found in its usual place. Xbox app games are found automatically.'}</span></div><button class="btn" data-act="steam-folder">${S.config.steamPath ? 'Change' : 'Choose folder'}</button></div>
    </div>
  </div>`;
}

// ---------- Series ----------

function lastPlayedKey() {
  const last = Object.entries(S.config.lastPlayed).sort((a, b) => b[1].localeCompare(a[1]))[0];
  return last ? last[0] : null;
}

const eraOf = (g) => SER[g.series].eras.find(e => e.id === g.era);
const shownGames = (s, owned = ownedKeys()) => s.eras.flatMap(e => s.games.filter(g => g.era === e.id)).filter(g => filter === 'all' || (filter === 'here' ? versionsOf(g.key).length > 0 : (filter === 'found') === owned.has(g.key)));
const filterChips = () => `<div class="filters">
      ${['all', 'found', 'here', 'missing'].map(f => `<button class="chip${filter === f ? ' active' : ''}" data-filter="${f}" aria-pressed="${filter === f}">${{ all: 'All games', found: 'Yours', here: 'Installed', missing: 'Missing' }[f]}</button>`).join('')}
      <span class="gap"></span>${[['line', 'One line'], ['grid', 'Grid']].map(([k, n]) => `<button class="chip${look === k ? ' active' : ''}" data-look="${k}" aria-pressed="${look === k}">${n}</button>`).join('')}
      <span class="hint"></span>
    </div>`;
const noneHere = () => `<div class="none-here">${filter === 'here' ? 'None of these games are installed on this PC.' : filter === 'found' ? 'None of these games yet. Lodestar shows what your Library has. For other games, add their folder in Setup, then scan.' : 'None missing. You have every game in this series.'}</div>`;

// One line of covers with a game picked out, like a console's home screen.
function renderLine() {
  const s = SER[route.series];
  const owned = ownedKeys();
  const games = shownGames(s, owned);
  const eras = s.eras.filter(e => games.some(g => g.era === e.id));
  if (!games.some(g => g.key === sel[s.id])) {
    // The game played last, else the first one that is here, else the first.
    const last = games.filter(g => S.config.lastPlayed[g.key]).sort((a, b) => S.config.lastPlayed[b.key].localeCompare(S.config.lastPlayed[a.key]))[0];
    const first = last || games.find(g => owned.has(g.key)) || games[0];
    if (first) sel[s.id] = first.key;
  }
  const main = $('#main');
  main.innerHTML = `<div class="stage"><div class="backs"></div>
    <div class="stage-head"><h1 class="wordmark">${esc(s.name)}</h1><div class="tagline">${esc(s.tagline)}</div></div>
    ${filterChips()}
    ${games.length ? `<div class="mid"><div class="line" id="line" role="group" aria-label="${esc(s.name)} games">${games.map(g => cardHtml(g)).join('')}</div><div class="now" id="now" aria-live="polite"></div></div>
    <div class="eras">${eras.map(e => `<button data-era="${e.id}">${esc(e.name)}<span>${esc(e.range)}</span></button>`).join('')}</div>` : noneHere()}</div>`;
  backFor = '';
  if (!games.length) { showBack(s.hero); return; }
  mountPosters(main);
  $('#line').addEventListener('wheel', (e) => {
    if (!e.deltaY || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const l = e.currentTarget, was = l.scrollLeft;
    l.scrollLeft += e.deltaY;
    if (l.scrollLeft !== was) e.preventDefault();
  }, { passive: false });
  pick(sel[s.id]);
}

// Moves the line to a game. smooth: slide there; focus: the keyboard goes along.
function pick(key, { smooth, focus } = {}) {
  const line = $('#line'), card = line && $(`.card[data-game="${key}"]`, line);
  if (!card) return;
  const g = GAMES[key], vs = versionsOf(key), best = bestVersion(g);
  sel[g.series] = key;
  for (const c of $$('.card', line)) {
    const on = c === card;
    c.classList.toggle('on', on);
    c.tabIndex = on ? 0 : -1;
    if (on) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current');
  }
  const to = Math.max(0, Math.min(line.scrollWidth - line.clientWidth, card.offsetLeft - (line.clientWidth - card.offsetWidth) / 2));
  card.classList.toggle('flip', card.offsetLeft - to + card.offsetWidth / 2 > line.clientWidth / 2 + 2);   // near the right edge the name runs to the left
  line.scrollTo({ left: to, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' });
  if (focus) card.focus({ preventScroll: true });
  $$('[data-era]').forEach(b => b.classList.toggle('active', b.dataset.era === g.era));
  const consoleOnly = !g.platforms.some(playable);
  $('#now').innerHTML = `<div class="now-meta"><span>${g.year}</span><span>${esc(eraOf(g).name)}</span>${[...new Set(vs.map(verShort))].map(p => `<span class="tag owned">${esc(p)}</span>`).join('')}${progOf(g) ? `<span class="tag">${progOf(g)[0]} of ${progOf(g)[1]} achievements</span>` : ''}${playedText(key).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>
    <p>${esc(g.blurb)}</p>
    <div class="now-acts">${best ? `<button class="btn btn-primary btn-play" data-act="play" data-path="${esc(best.path)}">Play</button>` : installOf(key) ? `<button class="btn btn-primary" data-act="play" data-path="${esc(installOf(key).path)}">Install</button>` : ''}<button class="btn" data-act="details" data-key="${key}">Details</button>
      ${best ? '' : `<span class="sub">${vs.length ? 'Found, but it needs setting up first' : awayNote(key) ? esc(awayNote(key)) : consoleOnly && !g.fan ? 'Only on consoles' : 'Not found on this PC'}</span>`}</div>`;
  clearTimeout(backTimer);
  hints();
  if (smooth) backTimer = setTimeout(() => backOf(g), 220); else backOf(g);   // not for every game you pass
}
// A game's own wide picture: from Steam, the Library or SteamGridDB. Until there's one, the series' own.
function backOf(g) {
  const own = (g.steam || [])[0] || ((S.arts || {})[g.key] || {}).hero;
  showBack(own || SER[g.series].hero);
  if (!own && !(S.arts || {})[g.key]) lookUp(g.key).then(a => { if (a && a.hero && route.view === 'series' && sel[route.series] === g.key) showBack(a.hero); });
}
function step(n) {
  const cards = $$('#line .card'), i = cards.findIndex(c => c.classList.contains('on'));
  pick(cards[Math.max(0, Math.min(cards.length - 1, i + n))].dataset.game, { smooth: true, focus: true });
}
window.addEventListener('resize', () => { if (route.view === 'series' && $('#line')) pick(sel[route.series]); });

// The wide picture behind the line. A game without one gets the series' own.
let backFor = '', backTimer = 0;
function showBack(id) {
  const backs = $('.stage .backs');
  if (!backs || !id || backFor === id) return;
  backFor = id;
  const img = new Image();
  img.onload = () => {
    if (backFor !== id || !backs.isConnected) return;
    const el = document.createElement('div');
    el.className = 'img';
    el.style.backgroundImage = `url('${img.src}')`;
    const old = $$('.img', backs);
    backs.append(el);
    requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.add('loaded'); old.forEach(o => o.classList.remove('loaded')); setTimeout(() => old.forEach(o => o.remove()), 600); }));
  };
  img.onerror = () => { const own = SER[route.series] && SER[route.series].hero; if (backFor === id && own && own !== id) showBack(own); };
  img.src = /^\w+:/.test(id) ? id : steamHero(id);
}

function renderSeries() {
  $('#main').classList.toggle('lined', look === 'line');
  if (look === 'line') { renderLine(); hints(); return; }
  const s = SER[route.series];
  const owned = ownedKeys();
  const found = s.games.filter(g => owned.has(g.key)).length;
  const readyCount = s.games.filter(g => versionsOf(g.key).some(ready)).length;
  let html = `<section class="hero-banner"><div class="img"></div><div class="fade"></div>
    <div class="content"><div><h1 class="wordmark">${esc(s.name)}</h1><div class="tagline">${esc(s.tagline)}</div></div>
    <div class="stats"><b>${found}<span style="font-size:.55em;color:var(--dim)"> / ${s.games.length}</span></b>yours &middot; ${readyCount} ready to play</div></div></section>
    <div class="wrap">${filterChips()}`;
  const shown = shownGames(s, owned);
  if (!shown.length) html += noneHere();
  const last = lastPlayedKey();
  for (const era of s.eras) {
    const games = shown.filter(g => g.era === era.id);
    if (!games.length) continue;
    html += `<section class="era"><div class="era-head"><h2 class="display">${esc(era.name)}</h2><span>${esc(era.range)}</span></div><div class="grid">`;
    html += games.map(g => cardHtml(g, { pill: last === g.key ? 'Last played' : '' })).join('');
    html += '</div></section>';
  }
  html += '</div>';
  const main = $('#main');
  main.innerHTML = html;
  mountBackdrop($('.hero-banner .img'), s.hero);
  mountPosters(main);
  hints();
}

// ---------- Drawer ----------

function openDrawer(key) {
  openGame = key;
  renderDrawer();
  $('#scrim').hidden = false;
  const d = $('#drawer');
  d.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => { d.classList.add('open'); ($('.btn-play', d) || $('.close', d)).focus(); });
}
function closeDrawer() {
  if (!openGame) return false;
  const key = openGame;
  openGame = null;
  const d = $('#drawer');
  d.classList.remove('open');
  d.setAttribute('aria-hidden', 'true');
  $('#scrim').hidden = true;
  const card = $(`.card[data-game="${key}"]`);
  if (card) card.focus();
  return true;
}

function renderDrawer() {
  const g = GAMES[openGame];
  if (!g) return;
  const vs = versionsOf(g.key);
  const best = bestVersion(g);
  const have = new Set(vs.map(v => v.platform));
  const notFound = g.platforms.filter(p => !have.has(p) && p !== 'doompwad');
  const consoleOnly = !g.platforms.some(playable);
  const base = g.requires ? GAMES[`${g.series}/${g.requires}`] : null;
  const addable = g.platforms.filter(playable);
  const d = $('#drawer');
  d.dataset.theme = g.series;
  d.innerHTML = `
    <div class="d-hero" id="dHero"></div>
    <button class="close" data-act="close" aria-label="Close">&times;</button>
    <div class="d-body">
      <div class="d-year">${esc(SER[g.series].name)}, ${g.year}</div>
      <h1 class="d-title display">${esc(g.title)}</h1>
      <p class="d-blurb">${esc(g.blurb)}</p>
      ${g.fan && !g.platforms.includes('pc') && !vs.some(v => v.platform === 'pc') ? `<div class="note">There's no official PC version, but fans got it running on PC (${esc(g.fan[0])}). You need your own copy of the game. Once it's on this PC, Lodestar finds it like any other game.</div>` : ''}
      ${consoleOnly && !vs.length && !g.fan ? `<div class="note">Console exclusive (${g.platforms.map(platName).join(', ')}). There's no PC version or working emulator yet, so it's listed to keep the collection complete.</div>` : ''}
      ${base ? `<div class="note">An add-on WAD: it runs on top of <b>${esc(base.title)}</b>, so that game's WAD needs to be in your library too.</div>` : ''}
      ${consoleOnly && !vs.length && !awayNote(g.key) ? '' : `<div class="d-play">
        ${best ? `<button class="btn btn-primary btn-play" data-act="play" data-path="${esc(best.path)}">Play</button>
                  <span class="sub">${esc(verLabel(best))}${vs.filter(ready).length > 1 ? ' version' : ''}</span>`
               : vs.length ? '<span class="sub">Found, but it needs setting up first. See below.</span>'
               : awayNote(g.key) ? `${installOf(g.key) ? `<button class="btn btn-primary" data-act="play" data-path="${esc(installOf(g.key).path)}">Install</button>` : ''}<span class="sub">${esc(awayNote(g.key))}</span>`
               : '<span class="sub">Not in your library yet. Add a folder in Setup and scan, or point to the file below.</span>'}
      </div>`}
      ${vs.length ? `<h3 class="sec">Your versions</h3><div class="versions">${vs.map(v => verHtml(v, best)).join('')}</div>` : ''}
      ${notFound.length ? `<h3 class="sec">${vs.length ? 'Also released on' : 'Released on'}</h3><div class="missing-list">${notFound.map(p => `<span class="tag">${esc(platName(p))}</span>`).join('')}${g.fan && !g.platforms.includes('pc') ? '<span class="tag">PC, unofficial</span>' : ''}</div>` : ''}
      <h3 class="sec">Options</h3>
      <div class="d-actions">
        ${toSteam([g]).length ? '<button class="btn btn-sm" data-act="steam">Add to Steam</button>' : ''}
        ${addable.length ? '<button class="btn btn-sm" data-act="toggle-add">Add a file for this game</button>' : ''}
        <button class="btn btn-sm" data-act="set-art">Set cover image</button>
        ${S.config.art[g.key] ? '<button class="btn btn-sm" data-act="clear-art">Use automatic cover</button>' : ''}
      </div>
      <div class="addform" id="addform">
        <select id="addPlat" aria-label="Platform">${addable.map(p => `<option value="${p}">${esc(p === 'pc' ? 'PC (game .exe)' : platName(p))}</option>`).join('')}</select>
        <button class="btn btn-sm btn-primary" data-act="add-file">Choose file</button>
      </div>
    </div>`;
  mountArt($('#dHero'), g);
  const wide = (g.steam || [])[0] ? steamHero(g.steam[0]) : ((S.arts || {})[g.key] || {}).hero;
  if (wide) { const img = new Image(); img.onload = () => { const h = $('#dHero'); if (h && openGame === g.key) { h.classList.add('wide'); h.style.backgroundImage = `url('${wide.replace(/'/g, '%27')}')`; } }; img.src = wide; }
}

function verHtml(v, best) {
  const loc = v.lode ? v.lode.name : v.steam ? v.steam.name : v.xbox ? v.xbox.name : v.path;
  return `<div class="ver">
    <div class="ver-name">${esc(verLabel(v))}${v === best ? ' <span class="tag owned">Default</span>' : ''}${v.guess ? ' <span class="guess">platform guessed</span>' : ''}</div>
    <div class="ver-actions">
      ${ready(v) ? `<button class="btn btn-sm${v === best ? '' : ' btn-ghost'}" data-act="play" data-path="${esc(v.path)}">Play</button>` : '<button class="btn btn-sm" data-act="setup">Set up</button>'}
      ${v.steam || v.xbox || v.lode ? '' : `<button class="btn btn-sm btn-ghost" data-act="reveal" data-path="${esc(v.path)}" title="Show in folder">Show</button>`}
      ${v.app || v.hostedBy ? '' : `<button class="btn btn-sm btn-ghost" data-act="remove" data-path="${esc(v.path)}" title="Hide this version">Remove</button>`}
    </div>
    <div class="ver-path" title="${esc(loc)}"><bdi>${esc(loc)}</bdi></div>
    ${ready(v) ? '' : `<div class="ver-problem">${esc(v.status.problem)}</div>`}
  </div>`;
}

// ---------- Setup ----------

function usedPlatforms() {
  const used = new Set();
  for (const g of Object.values(GAMES)) for (const p of g.platforms) if (playable(p) && p !== 'pc') used.add(p);
  return Object.keys(S.catalog.platforms).filter(p => used.has(p));
}

function renderSetup() {
  const c = S.config;
  const E = S.catalog.emulators;
  const plats = usedPlatforms();
  const usedEmus = new Set(plats.map(p => (c.platforms[p] && c.platforms[p].emulator) || plat(p).emu).filter(Boolean));
  for (const s of S.catalog.series) for (const a of s.apps) usedEmus.add(a.emu);
  const appFor = (id) => S.catalog.series.flatMap(s => s.apps.map(a => ({ ...a, series: s }))).find(a => a.emu === id);
  const unmatched = S.unmatched;
  const gameOptions = (sel) => S.catalog.series.map(s => `<optgroup label="${esc(s.name)}">${s.games.map(g => `<option value="${g.key}"${g.key === sel ? ' selected' : ''}>${esc(g.title)}</option>`).join('')}</optgroup>`).join('');
  const emus = Object.entries(E).filter(([id]) => usedEmus.has(id)), emuRow = ([id, e]) => {
        const p = c.emulators[id];
        const app = e.app ? appFor(id) : null;
        return `<div class="row"><span class="dot ${p ? 'ok' : ''}"></span><span class="lbl">${esc(e.name)}${app ? `<br><span style="font-weight:400;color:var(--dim);font-size:12px">for ${esc(app.series.name)}</span>` : ''}</span>
          <span class="grow path ${p ? '' : 'none'}" title="${esc(p || '')}">${esc(p || 'Not set')}</span>
          <button class="btn btn-sm" data-act="pick-emu" data-emu="${id}">Browse</button>
          ${p ? `<button class="btn btn-sm btn-ghost" data-act="clear-emu" data-emu="${id}">Clear</button>` : `<button class="btn btn-sm btn-ghost" data-act="url" data-url="${esc(e.url)}">Download</button>`}</div>`;
  };
  $('#main').innerHTML = `<div class="setup-wrap"><p class="setup-top">Games in your Library show up in their series by themselves. Set this up for games the Library doesn't have, or to use other emulators here.</p>${unmatched.length ? `
    <section class="panel">
      <h2 class="display">Unrecognised files (${unmatched.length})</h2>
      <p>These look like one of your series, but Lodestar couldn't tell which game or platform. Assign them once and they're remembered.</p>
      ${unmatched.map((u, i) => `<div class="row"><span class="grow path" title="${esc(u.path)}">${esc(u.path)}</span>
          <select data-um-game="${i}" aria-label="Game">${gameOptions(u.suggestion)}</select>
          <select data-um-plat="${i}" aria-label="Platform"></select>
          <button class="btn btn-sm btn-primary" data-act="assign" data-i="${i}">Assign</button>
          <button class="btn btn-sm btn-ghost" data-act="ignore" data-i="${i}">Ignore</button></div>`).join('')}
    </section>` : ''}
    <section class="panel">
      <h2 class="display">Game folders</h2>
      <p>Folders with your ROMs, disc images, WADs and installed games, for every series. Subfolders are searched, and folder names like <i>PS2</i>, <i>SNES</i> or <i>MAME</i> help tell platforms apart.</p>
      ${c.folders.length ? c.folders.map(f => `<div class="row"><span class="grow path">${esc(f)}</span><button class="btn btn-sm btn-ghost" data-act="rm-folder" data-path="${esc(f)}">Remove</button></div>`).join('') : '<div class="empty">No folders yet.</div>'}
      <div class="inline" style="margin-top:12px"><button class="btn" data-act="add-folder">Add folder</button><button class="btn btn-primary" data-act="scan">Scan now</button>
      ${S.scannedAt ? `<span class="count">Last scan ${new Date(S.scannedAt).toLocaleString()}</span>` : ''}</div>
    </section>

    <section class="panel">
      <h2 class="display">Emulators &amp; launchers</h2>
      <p>Choose the folder you keep emulators in and Lodestar finds them, or set each one by hand. You only need the ones for platforms you actually play.</p>
      <div class="inline"><input readonly value="${esc(c.emulatorFolder)}" placeholder="No emulators folder chosen" aria-label="Emulators folder"><button class="btn" data-act="emu-folder">Choose folder</button><button class="btn" data-act="detect">Find emulators</button></div>
      ${emus.filter(([id]) => c.emulators[id]).map(emuRow).join('')}
      ${emus.some(([id]) => !c.emulators[id]) ? `<details id="emuMore"><summary>${emus.some(([id]) => c.emulators[id]) ? 'The others' : 'All of them'} (${emus.filter(([id]) => !c.emulators[id]).length})</summary>${emus.filter(([id]) => !c.emulators[id]).map(emuRow).join('')}</details>` : ''}
    </section>

    <section class="panel">
      <h2 class="display">Steam &amp; Xbox app</h2>
      <p>Installed games from any of your Steam libraries are found automatically, and so are Xbox app and Game Pass games (Forza, Halo and the rest).</p>
      <div class="inline"><input readonly value="${esc(c.steamPath)}" placeholder="Steam not found" aria-label="Steam folder"><button class="btn" data-act="steam-folder">Choose folder</button></div>
    </section>

    <section class="panel">
      <h2 class="display">Platforms</h2>
      <p>Which emulator runs each platform and how it's started. The defaults suit standard installs; change them only if you use something else.</p>
      <details id="platMore"><summary>Show platform settings</summary>
      <table class="plat"><thead><tr><th>Platform</th><th>Emulator</th><th>RetroArch core</th><th>Arguments</th></tr></thead><tbody>
      ${plats.map(p => {
        const P = plat(p);
        const u = c.platforms[p] || {};
        const emu = u.emulator || P.emu;
        const defArgs = u.emulator ? E[emu].args : (P.args || E[emu].args);
        return `<tr><td class="name">${esc(P.name)}</td>
          <td><select data-plat-emu="${p}">${Object.entries(E).filter(([, e]) => !e.app).map(([id, e]) => `<option value="${id}"${id === emu ? ' selected' : ''}>${esc(e.name)}</option>`).join('')}</select></td>
          <td><input data-plat-core="${p}" value="${esc(u.core || '')}" placeholder="${esc(P.core || '')}" ${emu === 'retroarch' ? '' : 'disabled'}></td>
          <td><input data-plat-args="${p}" value="${esc(u.args || '')}" placeholder="${esc(defArgs)}"></td></tr>`;
      }).join('')}
      </tbody></table>
      <p style="color:var(--dim);margin:10px 0 0;font-size:12.5px">Placeholders: {rom} file, {romdir} its folder, {romname} name without extension, {setname} MAME set, {core} RetroArch core, {iwad} the base Doom WAD. Leave a box empty for the default shown.</p>
      </details>
    </section>
  </div>`;
  $$('[data-um-game]').forEach(sel => { fillPlatSelect(sel.dataset.umGame); sel.onchange = () => fillPlatSelect(sel.dataset.umGame); });
}

function fillPlatSelect(i) {
  const g = GAMES[$(`[data-um-game="${i}"]`).value];
  $(`[data-um-plat="${i}"]`).innerHTML = g.platforms.filter(playable).map(p => `<option value="${p}">${esc(platName(p))}</option>`).join('');
}

// ---------- Add to Steam ----------

// Of each game the copy that isn't on Steam yet. Lodestar's own Add to Steam does the rest.
const toSteam = (games) => games.map(g => { const vs = versionsOf(g.key); return vs.some(v => v.steam || (v.lode && /steam/i.test(v.lode.from))) ? null : vs.find(v => v.steamable && ready(v)); }).filter(Boolean);
async function sendToSteam(games) {
  const r = await vault.steamProgram(toSteam(games).map(({ path, gameId, platform }) => ({ path, gameId, platform })));
  if (r.problem) toast(r.problem, true);
  if (r.paths.length) parent.postMessage({ lodestarSteam: r.paths }, '*');
}

// ---------- Render ----------

function applyTheme(theme) {
  if (document.body.dataset.theme === theme) return;
  document.body.dataset.theme = theme;
  const cs = getComputedStyle(document.body);
  vault.setTitleBar({ color: cs.getPropertyValue('--bg').trim(), symbolColor: cs.getPropertyValue('--muted').trim() });
}

function render() {
  const owned = ownedKeys();
  const inSeries = route.view === 'series';
  applyTheme(inSeries ? route.series : 'hub');
  const s = inSeries ? SER[route.series] : null;
  $('.topbar .back').hidden = route.view === 'hub';
  $('#crumb').innerHTML = route.view === 'setup' ? '<span class="display">Setup</span>' : s ? '' : `<div class="hub-head"><h1 class="display">Series</h1><p>${Object.keys(GAMES).length} games. You have ${owned.size}, ${hereKeys().size} of them on this PC.</p></div>`;
  $('#find').hidden = route.view !== 'hub';
  const add = s ? toSteam(s.games).length : 0;
  $('#steamAll').hidden = add < 2;
  $('#steamAll').textContent = `Add ${add} games to Steam`;
  const total = s ? s.games.length : Object.keys(GAMES).length;
  const found = s ? s.games.filter(g => owned.has(g.key)).length : owned.size;
  $('#count').innerHTML = s ? `<b>${found}</b> of ${total} games yours` : '';
  const problems = S.unmatched.length + (S.versions.some(v => !ready(v)) ? 1 : 0);
  $('#setupBtn').innerHTML = `Setup${problems ? `<span class="badge">${problems}</span>` : ''}`;
  $('#setupBtn').classList.toggle('on', route.view === 'setup');
  if (route.view !== 'series') $('#main').classList.remove('lined');
  const back = place();
  if (route.view === 'hub') renderHub();
  else if (route.view === 'series') renderSeries();
  else renderSetup();
  if (openGame) renderDrawer();
  back();
}
// Drawing the page again keeps the keyboard and the controller where they were.
function place() {
  const f = document.activeElement, box = f && f !== document.body && ['#drawer', '#now', '#main'].find(b => f.closest(b));
  if (!box) return () => {};
  const key = f.dataset.game ? `[data-game="${f.dataset.game}"]` : f.dataset.series ? `[data-series="${f.dataset.series}"]` : '', i = $$(`${box} button`).indexOf(f);
  return () => {
    if (f.isConnected) return;
    const to = key ? $(`${box} ${key}`) : $$(`${box} button`)[i];
    if (to) to.focus({ preventScroll: true });
  };
}

function go(view, series) {
  closeDrawer();
  const same = route.view === view && route.series === (series || null), was = route;
  route = { view, series: series || null };
  if (!same) filter = 'all';
  render();
  if (same) return;
  $('#main').scrollTop = 0;
  // The keyboard and the controller go along: to the picked game, or back on the series you came from.
  const at = view === 'series' ? $('#line .card.on') || $('#main .card') : view === 'hub' && was.series ? $(`.tile[data-series="${was.series}"]`) : null;
  if (at) at.focus({ preventScroll: view === 'series' });
}

// ---------- Actions ----------

async function doScan() {
  const btn = $('#scanBtn');
  btn.disabled = true;
  btn.textContent = 'Scanning…';
  try {
    const before = ownedKeys().size;
    setState(await vault.scan());
    const after = ownedKeys().size;
    toast(`Scan finished: ${after} game${after === 1 ? '' : 's'} found${after > before ? `, ${after - before} new` : ''}${S.unmatched.length ? `. ${S.unmatched.length} file${S.unmatched.length === 1 ? '' : 's'} need sorting in Setup` : ''}.`);
    render();
  } catch (e) {
    toast('Scan failed: ' + e.message, true);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Scan for games';
  }
}
vault.onScanProgress((n) => { $('#scanBtn').textContent = `Scanning… ${n} files`; });

async function play(path) {
  const v = S.versions.find(x => x.path === path), away = !v && Object.entries(S.owned || {}).flatMap(([k, l]) => l.filter(o => o.path === path).map(o => ({ path: o.path, gameId: k, platform: o.platform })))[0];
  if (away) { const r = await vault.launch(away); toast(r.ok ? `Steam asks where to install ${GAMES[away.gameId].title}` : `Couldn't open Steam: ${r.problem}`, !r.ok); return; }
  if (!v) return;
  const r = await vault.launch(v);
  setState(r.state);
  if (r.ok) toast(`Starting ${GAMES[v.gameId].title}…`);
  else toast(`Couldn't start it: ${r.problem}`, true);
  render();
}

function emuToast(found) {
  toast(found.length ? `Found ${found.map(id => S.catalog.emulators[id].name).join(', ')}.` : 'No known emulators in that folder.', !found.length);
}

document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-act], [data-game], [data-series], [data-filter], [data-look], [data-era]');
  if (!t) return;
  if (t.dataset.filter) { filter = t.dataset.filter; render(); return; }
  if (t.dataset.look) { look = t.dataset.look; localStorage.setItem('vault.look', look); render(); $('#main').scrollTop = 0; return; }
  if (t.dataset.era) { const g = shownGames(SER[route.series]).find(x => x.era === t.dataset.era); if (g) pick(g.key, { smooth: true }); return; }
  if (t.dataset.series && !t.dataset.act) { go('series', t.dataset.series); return; }
  if (t.dataset.game && !t.dataset.act) {
    const g = GAMES[t.dataset.game];
    if (t.closest('#line') && !t.classList.contains('on')) { pick(g.key, { smooth: true, focus: true }); return; }
    sel[g.series] = g.key;
    if (route.view !== 'series' || route.series !== g.series) go('series', g.series);
    openDrawer(g.key);
    return;
  }
  const c = S.config;
  switch (t.dataset.act) {
    case 'home': go('hub'); break;
    case 'setup': go(route.view === 'setup' ? 'hub' : 'setup'); break;
    case 'close': closeDrawer(); break;
    case 'play': play(t.dataset.path); break;
    case 'details': openDrawer(t.dataset.key); break;
    case 'steam': sendToSteam([GAMES[openGame]]); break;
    case 'steam-all': sendToSteam(SER[route.series].games); break;
    case 'reveal': vault.showInFolder(t.dataset.path); break;
    case 'remove': await update(vault.removeVersion(t.dataset.path)); break;
    case 'url': vault.openExternal(t.dataset.url); break;
    case 'scan': doScan(); break;
    case 'toggle-add': $('#addform').classList.toggle('open'); break;
    case 'add-file': {
      const f = await vault.pickFile({ title: 'Choose the game file' });
      if (f) { await update(vault.addManual({ gameId: openGame, platform: $('#addPlat').value, file: f })); toast('Added.'); }
      break;
    }
    case 'set-art': {
      const f = await vault.pickFile({ title: 'Choose a cover image', filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }] });
      if (f) await update(vault.updateConfig({ art: { [openGame]: f } }));
      break;
    }
    case 'clear-art': await update(vault.updateConfig({ art: { [openGame]: null } })); break;
    case 'add-folder': {
      const f = await vault.pickFolder('Choose a folder with your games');
      if (f && !c.folders.includes(f)) { await update(vault.updateConfig({ folders: [...c.folders, f] })); doScan(); }
      break;
    }
    case 'rm-folder': await update(vault.updateConfig({ folders: c.folders.filter(x => x !== t.dataset.path) })); break;
    case 'emu-folder': {
      const f = await vault.pickFolder('Choose the folder that holds your emulators');
      if (f) {
        await vault.updateConfig({ emulatorFolder: f });
        const r = await vault.detectEmulators(f);
        setState(r.state); render(); emuToast(r.found);
      }
      break;
    }
    case 'detect': {
      if (!c.emulatorFolder) { toast('Choose an emulators folder first.', true); break; }
      const r = await vault.detectEmulators(c.emulatorFolder);
      setState(r.state); render(); emuToast(r.found);
      break;
    }
    case 'pick-emu': {
      const f = await vault.pickFile({ title: `Choose ${S.catalog.emulators[t.dataset.emu].name}`, filters: [{ name: 'Programs', extensions: ['exe'] }] });
      if (f) await update(vault.updateConfig({ emulators: { [t.dataset.emu]: f } }));
      break;
    }
    case 'clear-emu': await update(vault.updateConfig({ emulators: { [t.dataset.emu]: null } })); break;
    case 'steam-folder': {
      const f = await vault.pickFolder('Choose your Steam folder');
      if (f) { await update(vault.updateConfig({ steamPath: f })); doScan(); }
      break;
    }
    case 'assign': {
      const i = t.dataset.i;
      await update(vault.assign({ file: S.unmatched[i].path, gameId: $(`[data-um-game="${i}"]`).value, platform: $(`[data-um-plat="${i}"]`).value }));
      break;
    }
    case 'ignore': await update(vault.assign({ file: S.unmatched[t.dataset.i].path, ignore: true })); break;
  }
});

// Platform settings save as you edit them.
document.addEventListener('change', async (e) => {
  const el = e.target;
  const p = el.dataset.platEmu || el.dataset.platCore || el.dataset.platArgs;
  if (!p) return;
  const cur = { ...(S.config.platforms[p] || {}) };
  if (el.dataset.platEmu) { cur.emulator = el.value === plat(p).emu ? undefined : el.value; cur.args = undefined; }
  if (el.dataset.platCore) cur.core = el.value.trim() || undefined;
  if (el.dataset.platArgs) cur.args = el.value.trim() || undefined;
  Object.keys(cur).forEach(k => cur[k] === undefined && delete cur[k]);
  setState(await vault.updateConfig({ platforms: { [p]: Object.keys(cur).length ? cur : null } }));
  render();
  $('#platMore').open = true;
});

$('#scanBtn').onclick = doScan;
$('#scrim').onclick = closeDrawer;
$('#find').oninput = (e) => { find = e.target.value; renderHub(); $('#main').scrollTop = 0; };

// ---------- Keyboard & controller navigation ----------

function back() {
  if (closeDrawer()) return;
  if (route.view !== 'hub') go('hub');
}

const seen = (e) => e.getClientRects().length > 0;
const near = (l, x) => l.slice().sort((a, b) => { const c = (e) => { const r = e.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - x); }; return c(a) - c(b); })[0];
function land(e) { if (!e) return; e.focus({ preventScroll: true }); if (!e.closest('.topbar')) e.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); }

function moveFocus(dir) {
  const now = document.activeElement, flat = dir === 'left' || dir === 'right', fwd = dir === 'down' || dir === 'right';
  if (openGame) {
    const items = $$('#drawer button:not([disabled])').filter(seen), i = items.indexOf(now);
    land(items[Math.max(0, Math.min(items.length - 1, i + (fwd ? 1 : -1)))] || items[0]);
    return;
  }
  const bar = $$('.topbar button:not([disabled])').filter(seen);
  if ($('#line')) {   // rows: the bar, the filters, the line, its buttons, the eras
    const on = $('#line .card.on'), rows = [bar, $$('.filters button'), [on], $$('#now button'), $$('.eras button')], y = rows.findIndex(r => r.includes(now));
    if (y < 0) { on.focus({ preventScroll: true }); return; }
    if (flat) { if (y === 2) step(fwd ? 1 : -1); else { const r = rows[y]; r[Math.max(0, Math.min(r.length - 1, r.indexOf(now) + (fwd ? 1 : -1)))].focus(); } return; }
    const r = rows.slice(0, y).reverse().find(x => x.length), d = rows.slice(y + 1).find(x => x.length), to = fwd ? d : r;
    if (to) (to[0] === on ? on : to.find(b => b.classList.contains('active')) || to[0]).focus({ preventScroll: true });
    return;
  }
  const items = [...bar, ...$$('#main button:not([disabled]), #main summary').filter(seen)], cur = items.includes(now) ? now : null;
  if (!cur) { land($('#main .card') || $('#main .tile') || items[bar.length]); return; }
  const r = cur.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, others = items.filter(e => e !== cur).map(e => [e, e.getBoundingClientRect()]);
  if (flat) { const l = others.filter(([, b]) => Math.abs(b.top + b.height / 2 - y) < Math.max(12, r.height / 2) && (fwd ? b.left >= x : b.right <= x)); land(near(l.map(([e]) => e), x)); return; }
  const gap = (b) => (fwd ? b.top - r.bottom : r.top - b.bottom), l = others.filter(([, b]) => gap(b) > -5), least = Math.min(...l.map(([, b]) => gap(b)));
  land(near(l.filter(([, b]) => gap(b) < least + 24).map(([e]) => e), x));   // the nearest row, and in there the nearest one
}

document.addEventListener('keydown', (e) => {
  // Lodestar's own keys (Ctrl+0 to 5, Ctrl+comma, Alt+Home) go to the window around this page.
  const own = e.ctrlKey && !e.altKey && !e.shiftKey && /^[0-5,]$/.test(e.key) ? e.key : e.altKey && !e.ctrlKey && e.key === 'Home' ? '0' : '';
  if (own && parent !== window) { e.preventDefault(); parent.postMessage({ lodestarKey: own }, '*'); return; }
  using('keys');
  if (e.target.id === 'find') {
    if (e.key === 'Escape' && find) { e.preventDefault(); e.target.value = find = ''; renderHub(); }
    if (e.key === 'ArrowDown' || e.key === 'Enter') { const c = $('#main .card, #main .tile'); if (c) { e.preventDefault(); c.focus(); } }
    return;
  }
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (route.view === 'hub' && !openGame && (e.key === '/' || (e.ctrlKey && e.key.toLowerCase() === 'f'))) { e.preventDefault(); $('#find').focus(); return; }
  const dir = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key];
  if (dir) { e.preventDefault(); moveFocus(dir); }
  if ((e.key === 'Home' || e.key === 'End') && $('#line') && !openGame) { e.preventDefault(); step(e.key === 'End' ? Infinity : -Infinity); }
  if (e.key === 'Escape' || e.key === 'Backspace') back();
});

// What the buttons do, for the keyboard or for the controller you use.
const KEYS = { xbox: { a: 'A', b: 'B', y: 'Y', l: 'LB', r: 'RB' }, ps: { a: '✕', b: '○', y: '△', l: 'L1', r: 'R1' } };
function hints() {
  const h = $('.hint'); if (!h) return;
  const k = KEYS[by], line = !!$('#line'), g = line && GAMES[sel[route.series]];
  const l = k ? [...(g && bestVersion(g) ? [[k.a, 'Play'], [k.y, 'Details']] : [[k.a, 'Details']]), [k.b, 'Back'], [`${k.l}</kbd><kbd>${k.r}`, 'Other series']] : [['Arrows', 'Move'], ['Enter', 'Details'], ['Esc', 'Back']];
  const html = l.map(([a, t]) => `<span><kbd>${a}</kbd>${t}</span>`).join('');
  if (h.innerHTML !== html) h.innerHTML = html;
}
function using(what) { if (by !== what) { by = what; document.body.classList.toggle('pad', what !== 'keys'); hints(); } }
addEventListener('pointermove', (e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 3) using('keys'); }, { passive: true });

// The controller. It only counts while this page is in front: a game gets the same button presses.
const PAD = { 0: 'a', 1: 'b', 2: 'x', 3: 'y', 4: 'l', 5: 'r', 6: 'lt', 7: 'rt', 12: 'up', 13: 'down', 14: 'left', 15: 'right' }, MOVES = ['up', 'down', 'left', 'right'];
const held = new Map();
let letGo = true, watching = 0;
const padsNow = () => { try { return [...navigator.getGamepads()].filter(p => p && p.connected); } catch { return []; } };
function pollPads(now) {
  watching = 0;
  const all = padsNow();
  if (!all.length) { held.clear(); return; }
  if (!document.hasFocus() || document.hidden) { letGo = true; held.clear(); watching = setTimeout(() => pollPads(performance.now()), 200); return; }
  watching = requestAnimationFrame(pollPads);
  const down = new Set(); let kind = '';
  for (const p of all) {
    const n = down.size; p.buttons.forEach((b, i) => { if (PAD[i] && (b.pressed || b.value > .6)) down.add(PAD[i]); });
    const x = p.axes[0] || 0, y = p.axes[1] || 0, lim = (d) => (held.has(d) ? .4 : .6);
    if (Math.abs(x) > Math.abs(y)) { if (x > lim('right')) down.add('right'); else if (x < -lim('left')) down.add('left'); } else if (y > lim('down')) down.add('down'); else if (y < -lim('up')) down.add('up');
    if (down.size > n) kind = /054c|playstation|dualsense|dualshock|wireless controller/i.test(p.id) ? 'ps' : 'xbox';
  }
  if (letGo) { if (down.size) return; letGo = false; }   // what's still held down from the game doesn't count
  for (const k of [...held.keys()]) if (!down.has(k)) held.delete(k);
  if (!down.size) return;
  using(kind);
  for (const k of down) {
    const h = held.get(k);
    if (!h) { held.set(k, { next: now + 380, n: 0 }); padDo(k); } else if (MOVES.includes(k) && now >= h.next) { h.n++; h.next = now + (h.n > 8 ? 70 : 120); padDo(k); }
  }
}
function padDo(k) {
  if (MOVES.includes(k)) { moveFocus(k); return; }
  if (k === 'b') { if (route.view === 'hub' && !openGame && find) { $('#find').value = find = ''; renderHub(); } else back(); return; }
  const f = document.activeElement, card = f && f.closest && f.closest('.card'), g = GAMES[openGame || (card && card.dataset.game)], best = g && bestVersion(g);
  if (k === 'a') { if (card && best && $('#line') && !openGame) play(best.path); else if (f && /^(BUTTON|SUMMARY)$/.test(f.tagName)) f.click(); return; }
  if (k === 'x') { if (best) play(best.path); return; }
  if (openGame) return;
  if (k === 'y') { if (g) openDrawer(g.key); return; }
  if (route.view === 'series' && (k === 'l' || k === 'r')) { const l = seriesOrder(), i = l.findIndex(s => s.id === route.series); go('series', l[(i + (k === 'r' ? 1 : -1) + l.length) % l.length].id); return; }
  if (k === 'lt' || k === 'rt') {
    const eras = $$('.eras button'), i = eras.findIndex(b => b.classList.contains('active')), to = eras[i + (k === 'rt' ? 1 : -1)];
    if (eras.length) { if (to) { to.click(); $('#line .card.on').focus({ preventScroll: true }); } } else $('#main').scrollBy({ top: (k === 'rt' ? .8 : -.8) * $('#main').clientHeight, behavior: 'smooth' });
  }
}
const watchPads = () => { if (!watching) pollPads(performance.now()); };
addEventListener('gamepadconnected', watchPads);
watchPads();

// ---------- From Lodestar: its look and the achievements it follows ----------

function applyLook(L) {
  const st = $('#lookcss') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'lookcss' }));
  // The start page and Setup wear Lodestar's theme, over its sky. Series and their tiles keep their own looks.
  st.textContent = `${L.fonts.join('\n')}
:root { --ui: ${L.body}; --mono: ${L.body}; }
body { font-family: ${L.body}; }
body[data-theme="hub"] { --bg: ${L.ink}; --bg-2: ${L.surface}; --panel: ${L.surface}; --line: ${L.line}; --line-2: ${L.line2}; --text: ${L.text}; --muted: ${L.dim}; --dim: ${L.faint};
  --accent: ${L.accent}; --accent-hi: ${L.accent}; --on-accent: ${L.light ? '#fff' : L.ink}; --alt: ${L.accent}; --glow: ${L.line2};
  --display: ${L.display}; --display-weight: 600; --display-stretch: normal; --display-case: none; --display-track: 0; --mono: ${L.body};
  background: transparent; font-family: ${L.body}; }
body[data-theme="hub"] .topbar { background: transparent; border-color: transparent; }
body[data-theme="hub"] .card-title { color: ${L.text}; } body[data-theme="hub"] .card-meta { color: ${L.dim}; }
body[data-theme="hub"] input, body[data-theme="hub"] select { background: ${L.surface2}; }
:where(body[data-theme="hub"] [data-theme]) { --display: 'Bahnschrift', 'Arial Narrow', 'Segoe UI', sans-serif; --display-weight: 700; --display-stretch: condensed; --display-style: normal;
  --display-case: uppercase; --display-track: .06em; --mono: ${L.body}; }`;
}
// New unlocks change the bars and the line's text in place, so nothing moves and the keyboard stays where it was.
function paintProgress() {
  for (const p of $$('.poster[data-art]')) {
    const old = $('.ach', p), html = achBar(progOf(GAMES[p.dataset.art]));
    if (old && html) old.outerHTML = html;
    else if (old) old.replaceWith();
    else if (html) p.insertAdjacentHTML('beforeend', html);
  }
  if ($('#line') && sel[route.series]) {
    const i = $$('#now button').indexOf(document.activeElement);
    pick(sel[route.series]);
    if (i >= 0 && $$('#now button')[i]) $$('#now button')[i].focus();
  }
}
// The Library has news: the games are looked at again, unless you're busy in Setup.
async function refresh() {
  if (!S || route.view === 'setup') return;
  const pick = (s) => JSON.stringify([s.versions, s.owned, s.played, s.arts, s.config.lastPlayed]), next = await vault.state();
  if (pick(next) === pick(S)) return;
  const at = $('#main') && $('#main').scrollTop, y = scrollY, line = $('#line') && $('#line').contains(document.activeElement);
  setState(next); render();
  if ($('#main')) $('#main').scrollTop = at; scrollTo(0, y); if (line && $('#line .card.on')) $('#line .card.on').focus({ preventScroll: true });
}
window.addEventListener('message', (e) => {
  if (e.source !== parent || !e.data) return;
  if (e.data.lodestarLook) applyLook(e.data.lodestarLook);
  if (e.data.lodestarHave) refresh();
  if (e.data.lodestarProgress && JSON.stringify(e.data.lodestarProgress) !== JSON.stringify(PROG)) { PROG = e.data.lodestarProgress; if (S) paintProgress(); }
});
if (parent !== window) parent.postMessage({ lodestarHello: 1 }, '*');   // asks for the look as soon as it can hear it

// ---------- Start ----------
(async () => { setState(await vault.state()); render(); })();
