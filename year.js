/* Your year in games: a few full screens to step through, and a picture to keep or share. Everything in it comes from what the Library knows:
   achievements have a date, so they can be told apart by year. Hours only when last year's totals were written down (see disk/years.js). */
(() => {
  const n = (x) => Math.round(x).toLocaleString(), day = (d) => d.toLocaleDateString([], { month: 'long', day: 'numeric' }), MON = Array.from({ length: 12 }, (_, i) => new Date(2024, i, 1).toLocaleDateString([], { month: 'short' }));
  const usual = () => { const d = new Date(); return d.getFullYear() - (d.getMonth() === 0 ? 1 : 0); };
  /** The weeks in which people look back: Lodestar mentions it by itself then. */
  const season = () => [11, 0].includes(new Date().getMonth());
  const TIMES = [['Night owl', 'after midnight', 0, 5], ['Early bird', 'in the morning', 5, 12], ['Afternoon player', 'in the afternoon', 12, 18], ['Evening player', 'in the evening', 18, 24]];

  /** Every unlock of a year, once: { g, a, d }. A game in two places counts both, except for achievements that came from the other one. */
  function unlocks(y, games) {
    const from = new Date(y, 0, 1) / 1000, to = new Date(y + 1, 0, 1) / 1000, out = [];
    for (const g of games) {
      const seen = new Set();
      for (const c of g.copies || [g]) for (const a of Array.isArray(c.achievements) ? c.achievements : []) {
        if (!a.earned || !(a.time >= from && a.time < to)) continue;
        const k = plainName(a.name) + '|' + a.time; if (seen.has(k)) continue; seen.add(k); out.push({ g, a, d: new Date(a.time * 1000) });
      }
    }
    return out.sort((x, z) => x.a.time - z.a.time);
  }
  function count(y, hours = null) {
    const games = lEvery().filter((g) => !lHid(g)), all = unlocks(y, games), by = new Map(), days = new Map(), months = Array(12).fill(0), clock = Array(24).fill(0), start = new Date(y, 0, 1) / 1000, end = new Date(y + 1, 0, 1) / 1000;
    for (const u of all) { by.set(u.g, (by.get(u.g) || 0) + 1); const k = new Date(u.d.getFullYear(), u.d.getMonth(), u.d.getDate()).getTime(); days.set(k, (days.get(k) || 0) + 1); months[u.d.getMonth()]++; clock[u.d.getHours()]++; }
    let run = 0, best = 0, prev = 0; for (const k of [...days.keys()].sort((a, b) => a - b)) { run = Math.round((k - prev) / 864e5) === 1 ? run + 1 : 1; prev = k; best = Math.max(best, run); }
    const top = [...by].sort((a, b) => b[1] - a[1] || (b[0].last || 0) - (a[0].last || 0)), busy = [...days].sort((a, b) => b[1] - a[1])[0];
    const done = games.filter((g) => (g.copies || [g]).some((c) => { const l = Array.isArray(c.achievements) ? c.achievements : []; return l.length > 0 && !(c.total > c.earned) && l.every((a) => a.earned) && l.some((a) => a.time >= start && a.time < end) && l.every((a) => a.time > 0 && a.time < end); }));
    const rare = all.filter((u) => u.a.rarity > 0).sort((a, b) => a.a.rarity - b.a.rarity), tags = new Map(); for (const [g, k] of by) for (const t of lTags(g).filter((t) => LGENRES.has(t)).slice(0, 3)) tags.set(t, (tags.get(t) || 0) + k);
    const now = new Date().getFullYear() === y, played = new Set(by.keys()); if (now) for (const g of games) if (g.last >= start && g.last < end) played.add(g);   // of an earlier year you can't tell: you may have played it again since
    const part = TIMES.map(([name, say, a, b]) => ({ name, say, k: clock.slice(a, b).reduce((s, v) => s + v, 0) })).sort((a, b) => b.k - a.k)[0];
    let time = null; if (hours) { const l = games.map((g) => [g, g.keys.reduce((s, k) => s + (hours[k] || 0), 0)]).filter((x) => x[1] >= 60).sort((a, b) => b[1] - a[1]), secs = l.reduce((s, x) => s + x[1], 0); if (secs >= 3600) time = { secs, top: l }; }
    return { y, all, n: all.length, before: unlocks(y - 1, games).length, months, clock, top, busy: busy ? { d: new Date(busy[0]), k: busy[1] } : null, streak: best, days: days.size, done, rare, genres: [...tags].sort((a, b) => b[1] - a[1]), played: [...played], part, time, first: all[0] || null, now };
  }
  let memo = null; const enough = () => { const y = usual(); if (!memo || memo.lib !== S.lib || memo.y !== y || memo.hid !== S.prefs.hiddenGames) { const c = count(y); memo = { lib: S.lib, y, hid: S.prefs.hiddenGames, yes: c.n >= 10 || c.played.length >= 5 }; } return memo.yes; };
  const years = () => { const s = new Set([usual()]); for (const g of S.lib.games || []) for (const a of Array.isArray(g.achievements) ? g.achievements : []) if (a.earned && a.time > 1e9) s.add(new Date(a.time * 1000).getFullYear()); return [...s].filter((y) => y <= new Date().getFullYear()).sort((a, b) => b - a).slice(0, 8); };

  /* ---------- the screens ---------- */
  const cov = (g, cls = '') => { const u = lArt(g).thumb; return `<span class="ycov ${cls}" style="--h:${hue(g.name)}">${u ? `<img src="${esc(u)}" alt="" data-ny="${esc(g.name)}">` : `<i>${esc(g.name)}</i>`}</span>`; };
  const bars = (list, names, best, say) => `<div class="ybars" role="img" aria-label="${esc(list.map((v, i) => `${say(i)}: ${v}`).join(', '))}">${list.map((v, i) => `<div class="${i === best ? 'best' : ''}" title="${esc(say(i))}: ${v}"><b>${i === best ? n(v) : ''}</b><i style="--v:${Math.max(v ? 0.02 : 0.006, v / Math.max(...list, 1))}"></i><span>${names[i] || ''}</span></div>`).join('')}</div>`;
  const hourSay = (h) => new Date(2024, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' });
  function screens(c) {
    const out = [], heroes = [...c.top.map((x) => x[0]), ...c.played].filter((g) => lArt(g).hero), art = (i) => (heroes.length ? lArt(heroes[i % heroes.length]).hero : ''), add = (id, bg, html) => out.push({ id, bg, html });
    const fan = [...new Set([...c.top.map((x) => x[0]), ...c.played])].filter((g) => lArt(g).thumb).slice(0, 5);
    add('cover', art(0), `<div class="yfan">${fan.map((g) => cov(g)).join('')}</div><h1>Your ${c.y} in games</h1><p class="ylead">${c.n || c.played.length ? (c.now ? `Here's what you did so far.` : `Here's what you did.`) : `Lodestar knows nothing about ${c.y} yet.`}</p><p class="ynote" id="ymore" role="status"></p>`);
    if (c.time) add('time', lArt(c.time.top[0][0]).hero || art(1), `<h2>You played for</h2><p class="yhuge"><b data-n="${Math.round(c.time.secs / 3600)}">${n(c.time.secs / 3600)}</b> hours</p><ol class="ylist">${c.time.top.slice(0, 5).map(([g, s]) => `<li>${cov(g)}<strong>${esc(g.name)}</strong><span>${s >= 36000 ? n(s / 3600) : (s / 3600).toFixed(1)} h</span></li>`).join('')}</ol>`);
    if (c.n) {
      const m = c.months.indexOf(Math.max(...c.months)), d = c.before ? c.n - c.before : 0;
      add('unlocks', art(1), `<h2>You unlocked</h2><p class="yhuge"><b data-n="${c.n}">${n(c.n)}</b> achievement${c.n === 1 ? '' : 's'}</p><p class="ylead">${c.before ? (d > 0 ? `${n(d)} more than in ${c.y - 1}.` : d < 0 ? `In ${c.y - 1} it was ${n(c.before)}.` : `Exactly as many as in ${c.y - 1}.`) : ''} ${new Date(2024, m, 1).toLocaleDateString([], { month: 'long' })} was your best month.</p>${bars(c.months, MON, m, (i) => MON[i])}`);
      const [g, k] = c.top[0];
      add('top', lArt(g).hero || art(0), `<h2>${c.top.length > 1 ? 'The game you got the most out of' : 'Your game of the year'}</h2><div class="ytop">${cov(g, 'big')}<div><h1>${esc(g.name)}</h1><p class="ylead">${plural(k, 'achievement')} this year${g.total ? `, ${n(g.earned)} of ${n(g.total)} in all` : ''}</p>${c.top.length > 1 ? `<ol class="ylist" start="2">${c.top.slice(1, 5).map(([x, v]) => `<li>${cov(x)}<strong>${esc(x.name)}</strong><span>${n(v)}</span></li>`).join('')}</ol>` : ''}</div></div>`.replaceAll('this year', c.now ? 'this year' : `in ${c.y}`));
      if (c.rare.length) { const r = c.rare.slice(0, 4), f = r[0]; add('rare', lArt(f.g).hero || art(2), `<h2>Your rarest achievement</h2><div class="yrare"><span class="yico">${f.a.icon ? `<img src="${esc(f.a.icon)}" alt="">` : icon('trophy')}</span><div><h1>${esc(f.a.name)}</h1><p class="ylead">Only ${f.a.rarity}% of players have it. You got it in ${esc(f.g.name)} on ${esc(day(f.d))}.</p></div></div>${r.length > 1 ? `<ol class="ylist" start="2">${r.slice(1).map((u) => `<li><span class="yico">${u.a.icon ? `<img src="${esc(u.a.icon)}" alt="">` : icon('trophy')}</span><strong>${esc(u.a.name)}<small>${esc(u.g.name)}</small></strong><span>${u.a.rarity}%</span></li>`).join('')}</ol>` : ''}`); }
      if (c.done.length) add('done', lArt(c.done[0]).hero || art(3), `<h2>You finished</h2><p class="yhuge"><b data-n="${c.done.length}">${n(c.done.length)}</b> game${c.done.length === 1 ? '' : 's'}</p><p class="ylead">Every single achievement in ${c.done.length === 1 ? 'it' : 'them'}.</p><div class="yrow">${c.done.slice(0, 8).map((x) => `<figure>${cov(x)}<figcaption>${esc(x.name)}</figcaption></figure>`).join('')}</div>`);
      if (c.n >= 10) { const h = c.clock.indexOf(Math.max(...c.clock)); add('when', art(4), `<h2>You are</h2><h1>${/^[AE]/.test(c.part.name) ? 'An' : 'A'} ${c.part.name.toLowerCase()}</h1><p class="ylead">${Math.round((c.part.k / c.n) * 100)}% of your achievements came ${c.part.say}.</p>${bars(c.clock, c.clock.map((_, i) => (i % 6 ? '' : hourSay(i))), h, hourSay)}<dl class="yfacts"><div><dt>Busiest day</dt><dd>${esc(day(c.busy.d))}, with ${n(c.busy.k)}</dd></div>${c.streak > 1 ? `<div><dt>Longest streak</dt><dd>${c.streak} days in a row</dd></div>` : ''}<div><dt>First of the year</dt><dd>${esc(c.first.a.name)}, ${esc(day(c.first.d))}</dd></div></dl>`); }
      if (c.genres.length > 2) { const t = c.genres.slice(0, 5), max = t[0][1]; add('taste', art(5), `<h2>Your taste this year</h2><h1>${esc(t[0][0])}</h1><p class="ylead">Counted by the achievements you unlocked. A game counts for up to three genres.</p><table class="ytaste">${t.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td><i style="width:${Math.max(2, (v / max) * 100)}%"></i></td><td>${n(v)}</td></tr>`).join('')}</table>`.replace('this year', c.now ? 'this year' : `in ${c.y}`)); }
    }
    if (c.n || c.played.length) add('card', art(0), `<div class="ycard"><div class="ypic" id="ypic"><span>Drawing your picture…</span></div><div><h1>That was ${c.y}</h1><p class="ylead">Keep it, or show it to your friends.</p><p><button class="pick" id="ysave" disabled>Save the picture</button></p><p class="ynote" id="ysaid" role="status"></p><p class="ynote">${c.time ? '' : `Steam only counts your hours in total, so there are none for ${c.y}. ${c.y === usual() ? `From ${c.y + 1} on, Lodestar keeps track of them. ` : ''}`}Games you've hidden aren't in it.</p>${c.time || !(S.lib.connected || []).includes('steam') ? '' : '<p><button class="llink" id="yreplay">See your hours in Steam Replay</button></p>'}</div></div>`);
    return out;
  }

  /* ---------- the picture: 1080 x 1350 ---------- */
  async function picture(c) {
    const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'), cs = getComputedStyle(document.documentElement), v = (k, d) => cs.getPropertyValue(k).trim() || d, g1 = v('--gold1', '#ffe6a3'), g2 = v('--gold2', '#f6b545');
    try { await Promise.all(['700 90px Chakra', '600 30px Chakra', '500 26px Manrope'].map((f) => document.fonts.load(f))); } catch { /* another font, then */ }
    const img = (src) => new Promise((res) => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
    const get = async (u) => { if (!u) return null; if (/^data:/.test(u)) return img(u); try { return await img(await call(window.api.imageData(u))); } catch { return null; } };   // through the main program: a picture from the web would lock the canvas
    const fill = (i, X, Y, w, h) => { const s = Math.max(w / i.width, h / i.height); x.drawImage(i, X + (w - i.width * s) / 2, Y + (h - i.height * s) / 2, i.width * s, i.height * s); };
    const box = (X, Y, w, h, r, draw) => { x.save(); x.beginPath(); x.roundRect(X, Y, w, h, r); x.clip(); draw(); x.restore(); };
    const text = (s, X, Y, font, color, max = 9999, al = 'left') => { x.font = font; x.fillStyle = color; x.textAlign = al; s = String(s); if (x.measureText(s).width > max) { while (s && x.measureText(s + '…').width > max) s = s.slice(0, -1); s = s.trimEnd() + '…'; } x.fillText(s, X, Y); };
    const lead = c.time ? c.time.top : c.top.length ? c.top : c.played.sort((a, b) => (b.last || 0) - (a.last || 0)).map((g) => [g, 0]), five = lead.slice(0, 5), hero = await get(five[0] && (lArt(five[0][0]).hero || lArt(five[0][0]).thumb)), covers = await Promise.all(five.map(([g]) => get(lArt(g).thumb)));
    x.fillStyle = '#0a0c1c'; x.fillRect(0, 0, W, H); if (hero) { x.globalAlpha = 0.8; fill(hero, 0, 0, W, 620); x.globalAlpha = 1; } const sh = x.createLinearGradient(0, 0, 0, 640); sh.addColorStop(0, 'rgba(10,12,28,.45)'); sh.addColorStop(1, '#0a0c1c'); x.fillStyle = sh; x.fillRect(0, 0, W, 660);
    text(c.y, 64, 236, '700 200px Chakra, sans-serif', g2); text('My year in games', 72, 306, '600 50px Chakra, sans-serif', '#fff');
    const tiles = [c.time && [n(c.time.secs / 3600), 'hours played'], c.n && [n(c.n), c.n === 1 ? 'achievement' : 'achievements'], c.played.length && [n(c.played.length), `game${c.played.length === 1 ? '' : 's'} ${c.now ? 'played' : 'with unlocks'}`], c.done.length && [n(c.done.length), `game${c.done.length === 1 ? '' : 's'} finished`], c.streak > 1 && [c.streak, 'days in a row']].filter(Boolean).slice(0, 4), tw = (W - 128 - (tiles.length - 1) * 18) / Math.max(1, tiles.length);
    tiles.forEach(([a, b], i) => { const X = 64 + i * (tw + 18); x.fillStyle = 'rgba(20,24,52,.86)'; x.beginPath(); x.roundRect(X, 372, tw, 148, 22); x.fill(); text(a, X + tw / 2, 448, '700 64px Chakra, sans-serif', '#fff', tw - 20, 'center'); text(b, X + tw / 2, 492, '500 24px Manrope, sans-serif', '#b6bde0', tw - 16, 'center'); });
    text(c.time ? 'Most played' : c.top.length ? 'Most achievements in' : 'Played', 64, 598, '600 32px Chakra, sans-serif', g1);
    five.forEach(([g, k], i) => { const Y = 626 + i * 92; box(64, Y, 54, 78, 9, () => { x.fillStyle = `hsl(${hue(g.name)} 40% 28%)`; x.fillRect(64, Y, 54, 78); if (covers[i]) fill(covers[i], 64, Y, 54, 78); }); text(g.name, 142, Y + 50, '600 34px Chakra, sans-serif', '#fff', 700); if (k) text(c.time ? `${n(k / 3600)} h` : n(k), W - 64, Y + 50, '600 34px Chakra, sans-serif', '#b6bde0', 200, 'right'); });
    const r = c.rare[0]; if (r) { const ic = await get(r.a.icon), Y = 1112; x.fillStyle = 'rgba(20,24,52,.86)'; x.beginPath(); x.roundRect(64, Y, W - 128, 124, 22); x.fill(); box(84, Y + 20, 84, 84, 14, () => { x.fillStyle = '#1d2142'; x.fillRect(84, Y + 20, 84, 84); if (ic) fill(ic, 84, Y + 20, 84, 84); else text('★', 126, Y + 80, '700 48px Chakra, sans-serif', g2, 99, 'center'); }); text(`Rarest: ${r.a.name}`, 192, Y + 56, '600 32px Chakra, sans-serif', '#fff', W - 280); text(`${r.a.rarity}% of players have it. ${r.g.name}`, 192, Y + 94, '500 24px Manrope, sans-serif', '#b6bde0', W - 280); }
    let logo = null; try { logo = await img(await call(window.api.iconData())); } catch { /* without it */ } if (logo) x.drawImage(logo, 64, 1268, 44, 44); text('Made with Lodestar', logo ? 122 : 64, 1300, '600 26px Chakra, sans-serif', g2);
    const site = String((S.appInfo && S.appInfo.site) || '').replace(/^https?:\/\/|\/$/g, ''); if (site) text(site, W - 64, 1300, '500 24px Manrope, sans-serif', '#b6bde0', 560, 'right');
    return cv.toDataURL('image/png');
  }

  /* ---------- in and out ---------- */
  let el = null, list = [], at = 0, C = null, was = null, turn = 0, wheel = 0;
  async function draw(y, keep) {
    const me = ++turn; let hours = null; try { if (window.api.yearHours) hours = await call(window.api.yearHours(y)); } catch { /* without them */ }
    if (!el || me !== turn) return;
    C = count(y, hours); list = screens(C); const id = keep && el.dataset.at;
    el.querySelector('.yhead').innerHTML = `<div class="yprog">${list.map((s, i) => `<button data-to="${i}" aria-label="Page ${i + 1} of ${list.length}"><i></i></button>`).join('')}</div>${years().length > 1 ? `<label><span class="ysr">Year</span><select id="yyear">${years().map((k) => `<option${k === y ? ' selected' : ''}>${k}</option>`).join('')}</select></label>` : ''}<button class="yx" data-x aria-label="Close">×</button>`;
    const sel = el.querySelector('#yyear'); if (sel) sel.onchange = () => { draw(Number(sel.value)); el.focus({ preventScroll: true }); };
    el.dataset.y = y; go1(Math.max(0, list.findIndex((s) => s.id === id)), true); if (!keep) more(y, me);
  }
  function go1(i, same) {
    if (!el || !list.length) return; i = Math.max(0, Math.min(list.length - 1, i)); if (i === at && !same) return; const back = i < at; at = i; const s = list[i], box = el.querySelector('.ybody');
    el.dataset.at = s.id; el.classList.toggle('back', back); const bg = el.querySelector('.ybg'); if (bg.dataset.u !== s.bg) { bg.dataset.u = s.bg; bg.innerHTML = s.bg ? `<img src="${esc(s.bg)}" alt="">` : ''; }
    box.innerHTML = `<section class="ys y-${s.id}">${s.html}</section>`; box.scrollTop = 0;
    el.querySelectorAll('[data-to]').forEach((b, k) => { b.classList.toggle('on', k <= i); if (k === i) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    el.querySelector('.yprev').disabled = i === 0; const nx = el.querySelector('.ynext'); nx.disabled = i === list.length - 1; el.querySelector('.ysay').textContent = `Page ${i + 1} of ${list.length}`;
    const big = box.querySelector('[data-n]'); if (big && !RM) { const to = Number(big.dataset.n), t0 = performance.now(), step = (t) => { if (!big.isConnected) return; const p = Math.min(1, (t - t0) / 900); big.textContent = n(to * (1 - (1 - p) ** 3)); if (p < 1) requestAnimationFrame(step); }; big.textContent = '0'; requestAnimationFrame(step); }
    if (s.id === 'card') card();
  }
  async function card() {
    const mine = C, b = el.querySelector('#ysave'), r = el.querySelector('#yreplay'), said = (t) => { const p = el && el.querySelector('#ysaid'); if (p) p.textContent = t; }; if (r) r.onclick = () => window.api.openExternal('https://store.steampowered.com/replay/');
    let url = mine.pic; if (!url) { try { url = mine.pic = await picture(mine); } catch { return said("The picture couldn't be drawn."); } }
    const p = el && C === mine && el.querySelector('#ypic'); if (!p) return; p.innerHTML = `<img src="${url}" alt="Your ${mine.y} in games, as a picture">`; b.disabled = false;
    b.onclick = async () => { b.disabled = true; try { const x = await call(window.api.savePng(url, `My ${mine.y} in games`)); said(x && x.path ? `Saved to ${base(x.path)}, and copied` : 'Copied. Paste it anywhere with Ctrl+V'); } catch (e) { said(e.message); } b.disabled = false; };
  }
  /** Some stores only give a game's dates when it's opened. The ones you played that year are read now. */
  async function more(y, me) {
    const from = new Date(y, 0, 1) / 1000, con = S.lib.connected || [], l = (S.lib.games || []).filter((g) => /^(xbox|psn|ra|epic)$/.test(g.source) && con.includes(g.source) && g.earned > 0 && !Array.isArray(g.achievements) && g.last >= from).sort((a, b) => b.last - a.last).slice(0, 25); if (!l.length) return;
    const say = (t) => { const p = el && el.querySelector('#ymore'); if (p) p.textContent = t; }; let got = 0;
    for (const [i, g] of l.entries()) { if (!el || me !== turn) return; say(`Reading your achievements in ${plural(l.length - i, 'more game')}…`); try { await call(window.api.provGame(g.source, g.gid)); got++; } catch { /* that one stays out */ } }
    if (!el || me !== turn) return; say(''); if (got) { await loadLibrary(); if (el && me === turn) draw(y, true); }
  }
  function key(e) {
    if (!el) return; const k = e.key, inSel = e.target.matches && e.target.matches('select');
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
    if (inSel) { e.stopPropagation(); return; }
    if (k === 'Tab') { const f = [...el.querySelectorAll('button:not(:disabled),select')], i = f.indexOf(document.activeElement); e.preventDefault(); e.stopPropagation(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); return; }
    if (['ArrowRight', 'ArrowDown', 'PageDown'].includes(k) || (k === ' ' && e.target.tagName !== 'BUTTON')) { e.preventDefault(); go1(at + 1); } else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(k)) { e.preventDefault(); go1(at - 1); } else if (k === 'Home') go1(0); else if (k === 'End') go1(list.length - 1); else if (k === 'Enter' && e.target.tagName !== 'BUTTON') press();
    e.stopPropagation();
  }
  const press = () => { const b = el.querySelector('#ysave'); if (b) { if (!b.disabled) b.click(); } else go1(at + 1); };
  function open(y = usual()) {
    if (el) return; was = document.activeElement; document.querySelectorAll('.modal.lmod').forEach((m) => m.close && m.close()); at = 0;
    el = document.createElement('div'); el.id = 'year'; el.tabIndex = -1; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Your year in games');
    el.innerHTML = `<div class="ybg" aria-hidden="true"></div><div class="yshade" aria-hidden="true"></div><header class="yhead"></header><div class="ybody"></div><button class="yprev" aria-label="Back">${icon('chev-left')}</button><button class="ynext" aria-label="Next">${icon('chev-left')}</button><span class="ysr ysay" role="status"></span>`;
    document.body.append(el); document.body.classList.add('yearon');
    el.onclick = (e) => { const t = e.target.closest('[data-to]'); if (t) go1(Number(t.dataset.to)); else if (e.target.closest('[data-x]')) close(); else if (e.target.closest('.yprev')) go1(at - 1); else if (e.target.closest('.ynext')) go1(at + 1); };
    el.addEventListener('wheel', (e) => { const b = el.querySelector('.ybody'); if (b.scrollHeight > b.clientHeight + 4 || Math.abs(e.deltaY) < 20 || Date.now() - wheel < 450) return; wheel = Date.now(); go1(at + (e.deltaY > 0 ? 1 : -1)); }, { passive: true });
    el.addEventListener('error', (e) => { const i = e.target; if (i.tagName !== 'IMG') return; if (i.dataset.ny) { const t = document.createElement('i'); t.textContent = i.dataset.ny; i.replaceWith(t); } else i.remove(); }, true);
    addEventListener('keydown', key, true); el.focus({ preventScroll: true }); draw(y); syncChrome();   // it's always dark, and so Windows' own buttons turn white
  }
  function close() { if (!el) return; removeEventListener('keydown', key, true); el.remove(); el = null; turn++; C = null; list = []; document.body.classList.remove('yearon'); syncChrome(); if (was && was.isConnected) was.focus({ preventScroll: true }); }
  /** A controller's buttons, from big picture mode. */
  function pad(k) { if (k === 'b' || k === 'menu') close(); else if (['right', 'down', 'r', 'rt'].includes(k)) go1(at + 1); else if (['left', 'up', 'l', 'lt'].includes(k)) go1(at - 1); else if (k === 'a') press(); }
  window.Year = { open, close, pad, count, enough, season, usual, get on() { return !!el; } };
})();
