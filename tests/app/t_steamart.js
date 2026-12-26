// Steam's own artwork. What Steam keeps on this PC comes first, then what its store says. SteamGridDB fills the gaps, and your own pick beats them all.
const fs = require('fs'), path = require('path');
const S = require('./stage')('steamart', { AM_STEAMART_MS: '10' }), { D, w, web, until, sleep, call } = S;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const cache = (...p) => path.join(S.steamDir, 'appcache', 'librarycache', ...p), CDN = 'https://shared.steamstatic.com/';
const ICON = 'b6e72ff47d1990cb644700751eeeff14e0aba6dc', H = 'e670b2a17acb4bfd60dfb8fb6d4d8cb5b1d5c07c';
const entry = (source, gid, name, more = {}) => [`${source}:${gid}`, { key: `${source}:${gid}`, source, gid: String(gid), appId: source === 'steam' ? String(gid) : null, name, thumb: null, total: 0, earned: 0, achievements: null, last: 0, ...more }];
const sg = (id, name, off = true) => ({ id, name, official: off, release: 1463112000, cover: `https://cdn2.steamgriddb.com/grid/${id}.png`, thumb: `https://cdn2.steamgriddb.com/thumb/${id}.jpg`, hero: `https://cdn2.steamgriddb.com/hero/${id}.png`, at: Date.now() });
// the store, with pictures
const inner = global.fetch, assets = {
  30: { asset_url_format: 'steam/apps/30/${FILENAME}?t=5', library_capsule: H + '/library_600x900.jpg', library_capsule_2x: H + '/library_600x900_2x.jpg', library_hero: 'aa/library_hero.jpg', community_icon: ICON, header: 'header.jpg' },
  50: { asset_url_format: 'steam/apps/50/${FILENAME}?t=5', header: 'header.jpg' },
  60: { asset_url_format: 'steam/apps/60/${FILENAME}?t=5', library_capsule: 'library_600x900.jpg', library_hero: 'library_hero.jpg' },
  70: { asset_url_format: 'https://evil.example/${FILENAME}', library_capsule: '../../x.jpg' },
};
let asked = [];
global.fetch = async (url) => {
  const u = new URL(String(url)), q = /GetItems/.test(u.pathname) && JSON.parse(u.searchParams.get('input_json'));
  if (!q || !q.data_request.include_assets) return inner(url);
  web.asked.push(u); asked.push(q.ids.map((x) => x.appid));
  return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ response: { store_items: q.ids.filter((x) => assets[x.appid]).map((x) => ({ appid: x.appid, assets: assets[x.appid] })) } }) };
};
(async () => {
  for (const f of [ICON + '.jpg', 'header.jpg', 'library_600x900.jpg', 'library_hero.jpg', 'library_hero_blur.jpg', 'logo.png']) w(cache('10', f));
  for (const f of ['aa/library_capsule.jpg', 'bb/library_hero.jpg', 'cc/logo.png', ICON + '.jpg']) w(cache('20', f));
  w(path.join(S.steamDir, 'steamapps', 'libraryfolders.vdf'), '"libraryfolders"\n{\n"0"\n{\n"path" "C:\\\\Steam"\n"apps"\n{\n"10" "123"\n"30" "5"\n}\n}\n}\n');
  S.conn('sgdb', { key: 'K' }); S.conn('steam', { key: 'k', steamId: '76561197960265750' });
  S.played({ 10: 125 });
  web.search['Epic Thing'] = 60;
  w(path.join(S.data, 'library.json'), Object.fromEntries([
    entry('steam', 10, 'Doom', { family: true }), entry('steam', 20, 'Hashed'), entry('steam', 30, 'Not here'), entry('steam', 40, 'Only SteamGridDB'), entry('steam', 50, 'Old one'), entry('steam', 70, 'Odd'),
    entry('epic', 'e1', 'Epic Thing', { thumb: 'https://cdn1.epicgames.com/a.jpg' }), entry('epic', 'e2', 'Epic Only', { thumb: 'https://cdn1.epicgames.com/b.jpg' }), entry('ra', '7', 'Sonic'),
  ]));
  w(path.join(S.data, 'sgdb-cache.json'), { 'steam:10': sg(1010, 'Doom'), 'steam:40': sg(1040, 'Only SteamGridDB'), 'name:sonic': sg(77, 'Sonic', false), 'name:epiconly': sg(88, 'Something Else', false), 'sgdb:999': sg(999, 'Picked') });
  w(path.join(S.data, 'settings.json'), { dirs: [], prefs: {} });
  S.exe(D('Games', 'Mine', 'Mine.exe')); const pic = await S.has([{ name: 'Mine', exe: D('Games', 'Mine', 'Mine.exe') }], {}, { Mine: ['cover.jpg', 'hero.png'] }), own = (k) => pic('Mine', 'cover').replace(/p\.jpg$/, k);
  w(own('_logo.png')); w(own('_icon.png'));
  await S.start();
  const lib = async () => Object.fromEntries((await call('library')).games.map((g) => [g.key, g]));
  let L = await lib();
  await until(async () => { L = await lib(); return L['steam:10'].pic && L['steam:30'].pic && L['epic:e1'].pic && /steamstatic/.test(L['epic:e1'].pic.hero || ''); });
  const p = (k) => L[k].pic || {}, f = (...x) => S.url(cache(...x));
  ok(L['steam:10'].thumb === f('10', 'library_600x900.jpg'), "a family game gets Steam's own cover, from this PC: " + path.basename(L['steam:10'].thumb || 'none'));
  ok(p('steam:10').hero === f('10', 'library_hero.jpg') && p('steam:10').logo === f('10', 'logo.png') && p('steam:10').icon === f('10', ICON + '.jpg'), 'with its banner, logo and icon');
  ok(L['steam:20'].thumb === f('20', 'aa', 'library_capsule.jpg') && p('steam:20').hero === f('20', 'bb', 'library_hero.jpg') && p('steam:20').logo === f('20', 'cc', 'logo.png'), 'also where newer games keep them, a folder deeper');
  ok(L['steam:30'].thumb === `${CDN}store_item_assets/steam/apps/30/${H}/library_600x900.jpg?t=5` && /library_600x900_2x/.test(p('steam:30').cover) && /aa\/library_hero/.test(p('steam:30').hero) && p('steam:30').logo === CDN + 'store_item_assets/steam/apps/30/logo.png', "one Steam hasn't shown here yet gets them from its store");
  ok(p('steam:30').icon === `${CDN}community_assets/images/apps/30/${ICON}.jpg`, 'its icon, too');
  ok(L['steam:40'].thumb.endsWith('/thumb/1040.jpg') && p('steam:40').hero.endsWith('/hero/1040.png'), 'without any there, SteamGridDB has it. It was in the cache all along, and shows without waiting for a download');
  ok(/apps\/50\/header/.test(p('steam:50').wide || ''), 'a game from before Steam had covers has at least its wide picture');
  ok(!/evil|\.\./.test(JSON.stringify(L['steam:70'])), "an address that isn't Steam's is not used");
  ok(/apps\/60\/library_600x900/.test(L['epic:e1'].thumb) && /apps\/60\/library_hero/.test(p('epic:e1').hero), 'an Epic game that Steam sells, too, gets the same pictures');
  ok(L['epic:e2'].thumb === 'https://cdn1.epicgames.com/b.jpg' && !p('epic:e2').hero, "one that Steam doesn't have keeps Epic's cover, and doesn't get another game's banner");
  ok(L['ra:7'].thumb.endsWith('/thumb/77.jpg'), 'a console game has its cover from SteamGridDB');
  const mine = await until(async () => { L = await lib(); return Object.values(L).find((g) => g.name === 'Mine' && g.pic && g.pic.logo); });
  ok(mine && mine.pic.logo === S.url(own('_logo.png')) && mine.pic.icon === S.url(own('_icon.png')) && /_hero\.png$/.test(mine.pic.hero), 'a game you added to Steam yourself brings the logo and icon it has there');
  const flat = asked.flat(); ok(!flat.includes(10) && !flat.includes(20) && flat.filter((x) => x === 30).length === 1, 'only what is missing here is asked for, once: ' + flat.join(', '));
  const news = await call('library'); ok(JSON.stringify([...(news.here || [])].sort()) === '["10","30"]', 'it says which Steam games are installed');
  ok(news.steamTime && news.steamTime['10'] === 125, 'and how long you played them on Steam');
  ok(/library_hero\.jpg$/.test((await call('art-map', [{ gk: 'steam:10', name: 'Doom' }]))['steam:10'].hero), 'the Achievements tab shows the same banner');
  ok((await call('art-list')).find((r) => r.gk === 'steam:30').status === 'ok', 'the Art manager counts it as done');
  await call('art-set', 'steam:10', 999);
  L = await lib(); ok(L['steam:10'].thumb.endsWith('/thumb/999.jpg') && p('steam:10').hero.endsWith('/hero/999.png') && !p('steam:10').logo, 'what you picked in the Art manager beats it');
  await call('art-set', 'steam:10', null); L = await lib(); ok(L['steam:10'].thumb === f('10', 'library_600x900.jpg'), 'and taking the pick back brings it back');
  asked = []; await S.start(); await lib(); await sleep(400); L = await lib();
  ok(!asked.flat().includes(30) && /library_600x900/.test(L['steam:30'].thumb), 'the next start remembers, and asks nothing again');
  // off: nobody is asked
  w(path.join(S.data, 'no-lookups.txt')); fs.rmSync(path.join(S.data, 'conn-steam.json')); fs.rmSync(path.join(S.data, 'steam-art.json'), { force: true });
  asked = []; await S.start(); await lib(); await sleep(400);
  ok(!asked.length, 'with looking things up online off and Steam not connected, the store is not asked');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
