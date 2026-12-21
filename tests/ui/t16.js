// The random game button: it picks one of the games the list shows right now, never a hidden or filtered-out one, and not the same one twice in a row.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: 'reduce' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => {
    localStorage.setItem('mode', 'home');
    window.__t = { games: [] };
    const row = (gid, name) => ({ key: 'steam:' + gid, source: 'steam', gid, appId: +gid, name, thumb: null, total: 4, earned: 1, achievements: null, last: 9, played: true });
    let api;
    Object.defineProperty(window, 'api', { configurable: true, get: () => api, set: (a) => {
      api = a; a.library = () => Promise.resolve({ ok: true, data: { games: __t.games.map(([g, n]) => row(g, n)), playing: [], playtime: {}, sync: null, away: [] } });
    } });
  });
  await p.goto(site('index.html')); await p.waitForTimeout(1000);
  ok(await p.evaluate(() => !document.getElementById('grand') || document.getElementById('grand').closest('[hidden]') !== null), 'with no games there is no button');
  await p.evaluate(async () => { __t.games = [['1', 'Halo'], ['2', 'Hollow'], ['3', 'Portal'], ['4', 'Doom'], ['5', 'Hidden one']];
    await setPref({ hiddenGames: ['steam:5'] }); await loadLibrary(true); renderAll(); });
  await p.waitForTimeout(300);
  ok(await p.evaluate(() => { const g = document.getElementById('grand'); return !!g && !g.closest('[hidden]'); }), 'with games the button is there');
  await p.evaluate(() => { window.openGame = (s, gid) => { __t.opened = gid; }; });
  const picks = [];
  for (let i = 0; i < 30; i++) picks.push(await p.evaluate(() => { __t.opened = null; document.getElementById('grand').click(); return __t.opened; }));
  ok(picks.every((g) => ['1', '2', '3', '4'].includes(g)), 'it only picks games the list shows: ' + [...new Set(picks)].join(','));
  ok(!picks.includes('5'), 'never a hidden game');
  ok(new Set(picks).size >= 3, 'it really picks at random: ' + new Set(picks).size + ' different');
  ok(picks.every((g, i) => !i || g !== picks[i - 1]), 'never the same one twice in a row');
  await p.evaluate(() => { const s = document.getElementById('gsearch'); s.value = 'ho'; s.dispatchEvent(new Event('input')); });
  const some = [];
  for (let i = 0; i < 10; i++) some.push(await p.evaluate(() => { __t.opened = null; document.getElementById('grand').click(); return __t.opened; }));
  ok(some.every((g) => ['1', '2'].includes(g)), 'with a search it picks only from what matches: ' + [...new Set(some)].join(','));
  await p.evaluate(() => { const s = document.getElementById('gsearch'); s.value = 'halo'; s.dispatchEvent(new Event('input')); });
  const one = await p.evaluate(() => [1, 2, 3].map(() => { __t.opened = null; document.getElementById('grand').click(); return __t.opened; }));
  ok(one.every((g) => g === '1'), 'with only one game left it picks that one each time');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
