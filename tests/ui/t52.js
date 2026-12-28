// How long games take: on a game's page, as a filter and as an order, also in big picture mode. The times are made up.
const { launch, site } = require('./pw'), shelf = require('./shelf'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = (n = 250) => p.waitForTimeout(n), pic = (n) => (process.env.SAVE_PICS ? p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }) : null);
  p.on('pageerror', (e) => errs.push(e.message)); await p.goto(site('index.html')); await rest(900);
  const text = (s) => p.locator(s).first().innerText().catch(() => '');
  // nobody has times: nothing about them
  await shelf(p); await $(() => lOpen('steam:1')); await rest(); ok(!await p.locator('.llong').count(), 'without times there is no box for them');
  await $(() => { lOpen(null); lBrowse({ panel: true }); }); await rest(); ok(!await p.locator('[data-g="long"]').count() && !await p.locator('#lsortsel option[value=long]').count(), 'and no filter or order'); await $(() => { L.panel = false; lBrowse(); });

  await shelf(p, ((lib) => { const t = { 1: [720, 1230, 2400], 2: [45, 0, 0], 3: [0, 0, 1800], 4: [450, 0, 0], 5: [6000, 9000, 18000] }; for (const g of lib.games) if (t[g.gid]) g.long = t[g.gid]; lib.steamTime = { 1: 300 };
    lib.games.push({ ...lib.games[0], key: 'gog:1', source: 'gog', gid: '1', appId: null, long: undefined }); }).toString());
  await $(() => lOpen('steam:1')); await rest(400); const box = (await text('.llong')).replace(/\s+/g, ' ');
  ok(/Story 12 h/.test(box) && /Story and extras 21 h/.test(box) && /Everything 40 h/.test(box), "a game's page says how long it takes: " + box); ok(/You've played 5 h/.test(box), 'next to how long you played'); await pic('long-page');
  await $(() => { window.__out = []; window.api.openExternal = async (u) => { window.__out.push(u); }; }); ok(/Data from IGDB\.com/.test(box), 'and where that comes from'); await p.click('.llong a'); ok((await $(() => window.__out)).join() === 'https://www.igdb.com/', 'with a link');
  ok(await $(() => { const g = lEvery().find((x) => x.name === 'Steam game 1'); return !!lLong(g) && g.keys.length === 2; }), 'a game you have twice needs it only once');
  await $(() => lOpen('steam:3')); await rest(); ok(/Everything 30 h/.test((await text('.llong')).replace(/\s+/g, ' ')) && !/Story/.test(await text('.llong')), "only what's known is there"); await $(() => lOpen('steam:6')); await rest(); ok(!await p.locator('.llong').count(), 'a game without times has no box');
  ok((await $(() => [45, 60, 90, 450, 470, 599, 1230, 18000].map(lSpan))).join('|') === '45 min|1 h|1.5 h|7.5 h|8 h|10 h|21 h|300 h', 'times are easy to read: ' + await $(() => [45, 60, 90, 450, 470, 599, 1230, 18000].map(lSpan).join('|')));

  // filters
  const names = () => $(() => lGames().map((g) => g.gid).join());
  await $(() => { lOpen(null); lBrowse({ panel: true }); }); await rest(); await p.click('[data-fold="long"]'); await rest(); const g = (await text('[data-g="long"]')).replace(/\s+/g, ' '); ok(/Short, under 5 hours 1/.test(g) && /Medium, 5 to 15 hours 2/.test(g) && /Huge, 40 hours and up 1/.test(g) && !/Long, 15/.test(g), 'there is a filter: ' + g); await pic('long-filter');
  await p.click('[data-f="long:m"]'); await rest(); ok((await names()).split(',').sort().join() === '1,4', 'it finds the games: ' + await names());
  await $(() => { L.f = { long: ['r:10:15'] }; renderLib(); }); await rest(); ok(await names() === '1' && /10 to 15 hours to finish/.test(await text('.lpanel')), 'your own range works: ' + (await text('.lpanel')).replace(/\s+/g, ' ')); ok(await $(() => Filters.IDEAS.some(([n, f]) => n === 'Short and loved' && f.long)), 'there is an idea with it');
  await $(() => { L.f = {}; renderLib(); }); await rest(); await p.selectOption('#lsortsel', 'long'); await rest(); ok(/^2,4,1,5,/.test(await names()), 'the shortest come first: ' + await names()); await $(() => { L.rev = true; renderLib(); }); await rest(); ok(/^5,1,4,2,/.test(await names()), 'or the longest, and games without a time are last'); await $(() => { L.rev = false; L.sort = 'recent'; L.panel = false; renderLib(); });

  // big picture mode
  await $(() => { document.hasFocus = () => true; Big.open(); }); await rest(500); await $(() => document.querySelector('.btab[data-tab=lib]').click()); await rest(400);
  await $(() => document.querySelector('#big [data-id="c/sort"]').click()); await rest(300); await p.locator('#big .bitem', { hasText: 'Length' }).click(); await rest(400); ok(await $(() => [...document.querySelectorAll('#big .bscr:not([hidden]) .bgrid [data-k]')].slice(0, 4).map((x) => x.dataset.k.split(':')[1]).join()) === '2,4,1,5', 'big picture mode can sort by it, too');
  await $(() => document.querySelector('#big [data-id="c/filter"]').click()); await rest(300); await p.locator('#big .bitem', { hasText: 'Short, under 5 hours' }).click(); await rest(300); await p.keyboard.press('Escape'); await rest(300); ok(/^1 game/.test(await text('#big .bscr:not([hidden]) .bcount')), 'and filter: ' + await text('#big .bscr:not([hidden]) .bcount'));
  await $(() => document.querySelector('#big .bscr:not([hidden]) .bgrid .bf').click()); await rest(500); ok(/45 min/.test(await text('#big .bscr:not([hidden])')) && /Data from IGDB\.com/.test(await text('#big .bscr:not([hidden])')), "a game's page says it there, too"); await pic('long-big');
  ok(!errs.length, 'no errors: ' + errs.join(' | ')); await b.close(); process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
