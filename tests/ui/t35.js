// Badges and mastery, how long you've played a game and correcting it, saying where a game is, and your wishlist in the Library.
const { launch, site } = require('./pw'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), errs = [], p = await b.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' }); p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(5000);
  await p.addInitScript(() => { let api; Object.defineProperty(window, 'api', { configurable: true, get: () => api, set: (a) => { api = a; const now = Math.floor(Date.now() / 1000), day = 86400, ans = (d) => Promise.resolve({ ok: true, data: d }), no = (e) => Promise.resolve({ ok: false, error: e });
    const noon = Math.floor(new Date().setHours(12, 0, 0, 0) / 1000), ach = (n, got, rare = 50) => Array.from({ length: n }, (_, i) => ({ id: 'a' + i, name: 'Feat ' + i, desc: '', earned: i < got, time: i < got ? noon - (i % 8) * day : 0, rarity: i === 0 ? rare : 50 }));
    const g = (key, name, o = {}) => { const [source, gid] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)], l = o.ach || null; return { key, source, gid, appId: source === 'steam' ? gid : null, name, total: l ? l.length : 0, earned: l ? l.filter((x) => x.earned).length : 0, achievements: l, last: o.last || 0, ...o.more }; };
    const W = window.__m = { rev: 1, sets: [], places: [], fail: '', wishFail: '', steam: [], games: [g('steam:1', 'Halo', { ach: ach(10, 10, 2), last: now - day }), g('local:D:\\G\\Sail', 'Sail Away', { last: now - 2 * day, more: { found: 'steam' } }), g('epic:e1', 'Deep Mine', { more: { secs: 7200, pc: true } }), g('local:D:\\G\\Lost', 'Lost One', { ach: ach(6, 2), more: { gone: 'deleted' } }), g('gog:9', 'Quiet One')] };
    a.library = () => ans({ rev: W.rev, games: W.games, playing: [], playtime: { 'D:\\G\\Sail': { secs: 5400, last: now - 2 * day } }, steamTime: { 1: 1300 }, here: [], sync: null, away: [], connected: ['steam'] });
    const prefs = a.prefsGet; a.prefsGet = async () => { const r = await prefs(); return { ok: true, data: { ...r.data, startIn: 'lib', motion: 'reduced', connectSeen: true, lookups: true, wishes: [{ id: 'steam:71', app: '71', name: 'Dear Game', at: ['Steam'], tags: [], shots: [], price: { now: '$30.00', n: 30 }, added: 2 }, { id: 'steam:72', app: '72', name: 'Cheap Game', at: ['Steam'], tags: [], shots: [], price: { now: '$20.00', n: 20 }, added: 1 }] } }; };
    const set = a.prefsSet; a.prefsSet = (x) => { W.sets.push(x); return set(x); };
    a.gamePlace = (gid) => { W.places.push(gid); if (W.fail) return no(W.fail); if (W.closed) return ans(null); W.games = W.games.map((x) => (x.gid === gid ? { ...x, key: 'local:E:\\New', gid: 'E:\\New', gone: undefined } : x)); W.rev++; return ans({ root: 'E:\\New', exe: 'E:\\New\\a.exe' }); };
    a.steamWishes = () => (W.wishFail ? no(W.wishFail) : ans(W.steam)); const list = a.shopList; a.shopList = (k, t, n) => (k === 'ids' ? ans({ items: [{ id: 'steam:71', app: '71', name: 'Dear Game', at: ['Steam'], tags: [], shots: [], price: { now: '$30.00', n: 30 } }, { id: 'steam:72', app: '72', name: 'Cheap Game', at: ['Steam'], tags: [], shots: [], price: { now: '$5.00', was: '$20.00', off: 75, n: 5 } }].filter((x) => t.split(',').includes(x.app)), more: false }) : list ? list(k, t, n) : ans({ items: [], more: false }));
  } }); });
  await p.goto(site('index.html')); await p.waitForTimeout(1200);
  const $ = (f, a) => p.evaluate(f, a), txt = (q) => $((q) => { const e = document.querySelector(q); return e ? e.innerText : ''; }, q), rest = (n = 250) => p.waitForTimeout(n), pic = (n) => (process.env.SAVE_PICS ? p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }) : null), show = async (k) => { await $((k) => { go('lib'); lOpen(k); }, k); await rest(); }, toast = () => $(() => [...document.querySelectorAll('.toast.plain')].map((x) => x.innerText).join('|'));
  await $(() => { go('lib'); }); await rest(1900);

  // ---- badges
  ok(await $(() => S.prefs.badges && S.prefs.badges.done === 1) && !/badge/i.test(await toast()), 'what you have already is written down, without a word');
  await p.click('[data-f=badges]'); await rest(); const t = await txt('.gbwin');
  ok(await $(() => document.querySelectorAll('.gbwin section:not([data-g="Almost there"]) .gbs li').length) === await $(() => Badges.list().length) && /Completionist Bronze/.test(t) && /Every achievement in 1 game\b/.test(t), 'the badges, with how far you are'); ok(/Silver: every achievement in 5 games/.test(t), 'and what the next step takes');
  ok(/On a roll Silver/.test(t) && /An achievement on 8 days in a row/.test(t) && /Rare finds Bronze/.test(t), 'days in a row and rare ones are counted: ' + JSON.stringify((t.match(/On a roll[^\n]*\n[^\n]*/) || [''])[0]));
  ok(await $(() => [...document.querySelectorAll('.gbg b')].map((x) => x.textContent).join()) === 'Halo,Lost One,Deep Mine,Sail Away' || /Halo/.test(await txt('.gbg button')), 'games with the highest mastery come first'); ok(await $(() => { const m = document.querySelector('.gbwin'); return m.scrollWidth <= m.clientWidth + 1; }), 'nothing sticks out'); await pic('bg-win');
  await p.click('.gbg button'); await rest(); ok(await $(() => L.sel) === 'steam:1', 'a game there opens its page'); ok(/Mastery\s*Diamond/.test(await txt('#lmst')), 'its page shows its mastery'); await pic('bg-game');
  ok(await $(() => [0, 3599, 3600, 18000, 72000, 180000, 360000, 900000, 1800000, 3600000].map((s) => { const g = { key: 'x', keys: ['zz:1'], total: 0, earned: 0 }; S.prefs.hours = { 'zz:1': { secs: s, was: 0 } }; const r = Badges.of(g).tier; S.prefs.hours = {}; return r; }).join()) === '0,0,1,2,3,4,5,6,7,8', 'the steps by hours');
  ok(await $(() => { const f = (e, n) => Badges.of({ key: 'x', keys: ['zz:1'], total: n, earned: e }).tier; return [f(1, 10), f(3, 10), f(6, 10), f(9, 10), f(10, 10), f(4, 4)].join(); }) === '1,2,3,4,5,0', 'and by achievements, when there are enough of them');

  // ---- play time
  await show('epic:e1'); ok(/Play time\s*2\.0 h/.test(await txt('.lplaybar')) || /2\.0 h/.test(await txt('.lfacts')), "what Epic counted is there: " + JSON.stringify((await txt('.lfacts')).slice(0, 120)));
  await show('local:D:\\G\\Sail'); ok(/1\.5 h/.test(await txt('.lplaybar')), 'and what Lodestar timed'); await p.click('#lhrs'); await rest();
  ok(/Timed by Lodestar\s*1\.5 h/.test(await txt('.mbox.lhrs')) && await p.inputValue('#lhh') === '1' && await p.inputValue('#lhm') === '30', 'it says who counted what'); await pic('bg-hours');
  await p.fill('#lhh', '60'); await p.fill('#lhm', '0'); await p.press('#lhh', 'Enter'); await rest();
  ok(/60 h/.test(await txt('.lplaybar')) && await $(() => S.prefs.hours['local:D:\\G\\Sail'].was) === 5400, 'your number counts'); await $(() => { S.lib.playtime['D:\\G\\Sail'].secs += 7200; renderLib(); }); await rest(); ok(/62 h/.test(await txt('.lplaybar')), 'and new play time is added to it');
  await rest(1700); ok(/New badge|new badges/.test(await toast()), 'a new badge is announced: ' + await toast());
  await p.click('#lhrs'); await rest(); await p.click('#lhx'); await rest(); ok(/3\.5 h/.test(await txt('.lplaybar')) && await $(() => !Object.keys(S.prefs.hours).length), 'and you can go back to the counted time');

  // ---- where it is
  await $(() => { window.__m.fail = "There's no program in that folder."; }); await p.click('#lmove'); await rest(); ok(/no program/.test(await txt('#lmsg')), "when it can't be there, it says why");
  await $(() => { window.__m.fail = ''; window.__m.closed = true; }); await p.click('#lmove'); await rest(); ok(await $(() => L.sel) === 'local:D:\\G\\Sail', 'nothing happens when you change your mind');
  await $(() => { window.__m.closed = false; }); await p.click('#lmove'); await rest(700); ok(await $(() => L.sel) === 'local:E:\\New' && /new folder/.test(await toast()), 'its page is the one of the new place: ' + await $(() => L.sel) + ' ' + await toast() + ' ' + await txt('#lmsg'));
  await $(() => { go('lib'); lOpen(null); }); await rest(); await $(() => { const g = lEvery().find((x) => x.name === 'Lost One'); if (g) lOpen(g.key); }); await rest();
  ok(/Show Lodestar where it is/.test(await txt('.lfacts')), 'a game that is gone can be shown'); await $(() => { go('ach'); }); await $(() => openGame('local', 'D:\\G\\Lost')); await rest(500);

  // ---- the wishlist
  await $(() => { go('lib'); lOpen(null); }); await rest(700); const w = await $(() => [...document.querySelectorAll('.lwish')].map((x) => x.innerText.replace(/\s+/g, ' ')));
  ok(w.length === 2 && /Cheap Game -75% ?\$5\.00/.test(w[0]), "the Library shows it, what's on sale first: " + JSON.stringify(w)); await pic('bg-lib');
  await p.click('[data-f=wishall]'); await rest(700); ok(/1 of 2 on sale/.test(await txt('.swhead')) && await $(() => document.querySelector('.sgrid .sname').textContent) === 'Dear Game', 'from there you get to all of it'); await pic('bg-wish');
  await p.selectOption('#swsort', 'off'); ok(await $(() => document.querySelector('.sgrid .sname').textContent) === 'Cheap Game', 'sorted by discount'); await p.selectOption('#swsort', 'new');
  await $(() => { window.__m.wishFail = 'Connect Steam first.'; }); await p.click('[data-steamwish]'); await rest(); ok(/Connect Steam first/.test(await txt('.swhead')), "without Steam it says what's missing");
  await $(() => { window.__m.wishFail = ''; const x = (n) => ({ id: 'steam:' + n, app: String(n), name: 'Wish ' + n, at: ['Steam'], tags: [], shots: [], price: null }); window.__m.steam = [x(72), x(73), x(74)]; }); await p.click('[data-steamwish]'); await rest(500);
  ok(/Added 2 games from Steam/.test(await txt('.swhead')) && await $(() => S.prefs.wishes.length) === 4 && await $(() => document.querySelectorAll('.sgrid .scard').length) === 4, 'your Steam wishlist is added, each game once');
  await p.click('[data-steamwish]'); await rest(500); ok(/All 3 from Steam are here already/.test(await txt('.swhead')), 'and only what is new');
  await $(() => { go('settings'); }); await rest(400); ok(await $(() => document.querySelector('[data-sw=wishSale]').getAttribute('aria-checked')) === 'true', 'the sale messages have a switch');
  for (const th of ['steam', 'aurora']) { await $((t) => { document.documentElement.dataset.theme = t; go('lib'); Badges.open(); }, th); await rest(); await pic('bg-' + th); await p.keyboard.press('Escape'); }
  ok(!errs.length, 'no errors: ' + errs.join('; ')); await b.close();
})().catch((e) => { console.log('FAIL crashed:', e.message.slice(0, 600)); process.exit(1); });
