// Memory: the lists ask the stores for small covers, and nothing is redrawn while nobody can see the window.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: 'reduce' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => {
    localStorage.setItem('mode', 'home');
    const T = window.__t = { asked: 0, hidden: false, name: 'Halo' }, answer = (data) => Promise.resolve({ ok: true, data });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => T.hidden });
    const row = (source, gid, name, thumb) => ({ key: source + ':' + gid, source, gid, appId: null, name, thumb, total: 4, earned: 1, achievements: null, last: 9, played: true });
    let api;
    Object.defineProperty(window, 'api', { configurable: true, get: () => api, set: (a) => {
      api = a; const on = a.onChanged; a.onChanged = (f) => { T.fire = f; return on && on(f); };
      a.library = () => { T.asked++; return answer({ games: [row('xbox', '1', T.name, 'http://store-images.s-microsoft.com/image/apps.1.2'), row('xbox', '2', 'Old Box', 'https://images-eds-ssl.xboxlive.com/image?url=abc.def'),
        row('epic', '3', 'Sail', 'https://cdn1.epicgames.com/x/Tall_1200x1600-ff'), row('gog', '4', 'Goggles', 'https://images.gog-statics.com/0123abcd.png'), row('steam', '5', 'Grid', 'https://cdn2.steamgriddb.com/thumb/5.jpg')], playing: [], playtime: {}, sync: null, away: [] }); };
    } });
  });
  await p.route(/^https?:\/\/(store-images|images-eds|cdn1|images\.gog|cdn2)/, (r) => (/vertical_cover/.test(r.request().url()) ? r.abort() : r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="3"/>' })));
  await p.goto(site('index.html')); await p.waitForTimeout(1200);
  const src = (n) => p.evaluate((n) => [...document.querySelectorAll('.gtile')].filter((t) => t.querySelector('b').textContent === n).map((t) => (t.querySelector('img') || {}).src || 'none')[0], n);
  ok(/apps\.1\.2\?.*w=\d{3}&h=\d{3}/.test(await src('Halo')), 'Xbox: ' + await src('Halo'));
  ok(/url=abc\.def&.*w=\d{3}&h=\d{3}/.test(await src('Old Box')), 'the older Xbox address: ' + await src('Old Box'));
  ok(/resize=1&h=\d{3}$/.test(await src('Sail')), 'Epic: ' + await src('Sail'));
  ok(await src('Goggles') === 'https://images.gog-statics.com/0123abcd.png', "GOG has no small one of this: the full one is taken instead of none: " + await src('Goggles'));
  ok(await src('Grid') === 'https://cdn2.steamgriddb.com/thumb/5.jpg', 'one that is small already stays as it is');
  const asked = () => p.evaluate(() => __t.asked), had = await asked();
  await p.evaluate(() => { __t.hidden = true; __t.name = 'Halo Again'; document.dispatchEvent(new Event('visibilitychange')); for (const source of ['library', 'playing', 'local', 'library']) __t.fire({ source }); });
  await p.waitForTimeout(400); ok(await asked() === had, 'in the tray nothing is read or drawn again: ' + (await asked() - had));
  await p.evaluate(() => { __t.hidden = false; document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForTimeout(500); ok(await src('Halo Again') !== undefined && await src('Halo Again') !== 'none', 'back on screen it shows what is new');
  const then = await asked(); await p.evaluate(() => { __t.hidden = true; document.dispatchEvent(new Event('visibilitychange')); __t.hidden = false; document.dispatchEvent(new Event('visibilitychange')); });
  await p.waitForTimeout(300); ok(await asked() === then, 'without anything new there is nothing to do');
  // ---- only what changed
  await p.evaluate(() => { const full = window.api.library; let rev = 0; __t.ask = []; window.__node = null;
    __t.next = { games: [], gone: [] };
    const was = window.api; window.__lib = async (o) => { __t.ask.push(o && o.since); const r = await full(); if (o && o.since && o.since === rev) { const n = __t.next; __t.next = { games: [], gone: [] }; return { ok: true, data: { ...r.data, since: rev, rev: ++rev, ...n } }; } return { ok: true, data: { ...r.data, rev: ++rev } }; };
    was.library = window.__lib; });
  const fire = async (next) => { await p.evaluate(async (n) => { if (n) __t.next = n; __t.fire({ source: 'library' }); await new Promise((r) => setTimeout(r, 250)); }, next); };
  await fire(); await p.evaluate(() => { window.__node = document.querySelector('.homehead'); window.__games = S.lib.games; });
  await fire(); ok(await p.evaluate(() => __node === document.querySelector('.homehead') && __games === S.lib.games && __node.isConnected), 'nothing changed: nothing is drawn again');
  await fire({ games: [{ key: 'gog:4', source: 'gog', gid: '4', name: 'Goggles Two', thumb: null, total: 4, earned: 2, achievements: null, last: 9, played: true }, { key: 'gog:9', source: 'gog', gid: '9', name: 'Brand New', thumb: null, total: 0, earned: 0, achievements: null, last: 0, played: false }], gone: ['epic:3'] });
  const now = await p.evaluate(() => [...document.querySelectorAll('.gtile b')].map((x) => x.textContent).sort().join());
  ok(now === 'Brand New,Goggles Two,Grid,Halo Again,Old Box', 'one changed, one new, one gone: ' + now);
  ok(await p.evaluate(() => __t.ask.slice(1).every((x) => x > 0)), 'the window says what it has');
  ok(!errs.length, 'no errors: ' + errs.join(' | ')); await b.close();
})();
