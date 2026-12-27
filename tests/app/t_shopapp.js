// The Store tab in the whole program: what the window can ask for, what is asked of whom, and which addresses its buttons may open.
const S = require('./stage')('shopapp'), { call, w } = S, path = require('path'), fs = require('fs');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const fails = async (f) => { try { await f(); return ''; } catch (e) { return e.message; } };
(async () => {
  const asked = [], web = global.fetch, HOSTS = /steampowered\.com|catalog\.gog\.com|epicgames\.com|gamepass\.com|mp\.microsoft\.com|cheapshark\.com|itch\.io/;
  global.fetch = async (u, o = {}) => {
    u = String(u); if (!HOSTS.test(u)) return web(u, o); asked.push([u, (o.headers || {})['User-Agent']]);
    if (/catalog\.gog/.test(u)) return { ok: true, status: 200, json: async () => ({ productCount: 1, products: [{ id: '7', slug: 'old_castle', title: 'Old Castle', coverHorizontal: 'https://images.gog-statics.com/a.png', price: { final: '$5.00', base: '$5.00', finalMoney: { amount: '5.00' } }, storeLink: 'https://www.gog.com/en/game/old_castle' }] }) };
    return { ok: false, status: 503, json: async () => ({}), text: async () => '' };
  };
  await S.start(); const before = asked.filter((x) => /gog|gamepass|cheapshark|itch|microsoft/.test(x[0])).length; ok(before === 0, 'the shops are not asked until the page is opened');
  const f = await call('shop-front', [['RPG', 'Fantasy']]); ok(f.rows.length === 1 && f.rows[0].items[0].name === 'Old Castle' && f.missing.includes('Steam'), 'the page has what the shops that answer have: ' + f.missing);
  ok(asked.filter((x) => /gog/.test(x[0])).every((x) => /^Lodestar\/\d/.test(x[1])), 'they learn that it is Lodestar'); ok(!asked.some((x) => /[?&](key|token|steamid)=/i.test(x[0])), 'and no key');
  const n = asked.length; await call('shop-game', 'gog:7', f.rows[0].items[0]); ok(asked.length > n, "a game's page asks for its prices"); ok(/no such list/.test(await fails(() => call('shop-list', 'nonsense', '', 0))), 'a list that does not exist is said to');
  for (const u of ['https://www.gog.com/en/game/x', 'https://store.epicgames.com/en-US/p/x', 'https://www.xbox.com/en-US/games/store/x/ABC', 'https://dev.itch.io/tiny', 'https://www.cheapshark.com/redirect?dealID=1']) await call('open-external', u);
  ok(S.openedUrls().length === 5, 'the shops open in the browser'); for (const u of ['https://evil.example/', 'https://www.cheapshark.com/other', 'file:///C:/x.exe', 'https://itch.io.evil.example/']) await call('open-external', u); ok(S.openedUrls().length === 5, 'nothing else does');
  await call('prefs-set', { wishes: [{ id: 'gog:7', name: 'Old Castle' }], oneEach: false, splitGames: ['old castle'] }); const p = await call('prefs-get'); ok(p.wishes.length === 1 && p.oneEach === false && p.splitGames.length === 1, 'the wishlist and which copies stay apart are kept');
  process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
