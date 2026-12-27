// What you can tell Lodestar about a game yourself: where it is now, how long you've played it. And your wishlist: what's on
// sale, and what Steam has on it.
const fs = require('fs'), path = require('path');
const { ok, eq, summary } = require('../adder/helpers');
const S = require('./stage')('place', { AM_WISH_MS: '150', AM_WISH_FIRST_MS: '60' }), { D, Q, w, exe, emu, saves, has, web, now, until, call, start, json, sleep } = S;
const list = async () => (await call('found-games')).games, one = async (n) => (await list()).find((g) => g.name === n), lib = async () => (await call('library')).games, inLib = async (n) => (await lib()).filter((e) => e.name === n);
const quiet = () => until(async () => { const { state: s } = await call('found-games'); return s.whole && !s.busy; }), prefs = async () => (await call('prefs-get'));
const fails = async (...a) => { try { await call(...a); return ''; } catch (e) { return e.message; } }, rel = (p) => path.relative(S.tmp, p || '');
setInterval(() => {}, 1000);
// the shop's prices, and Steam's wishlist
let off = { 10: 0, 20: 0 }, onSteam = [], asked = 0; const before = global.fetch, says = (o) => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(o), json: async () => o });
global.fetch = async (url, o) => {
  const u = new URL(String(url));
  if (/IWishlistService\/GetWishlist/.test(u.pathname)) { S.wishUrl = u; return says({ response: onSteam ? { items: onSteam.map((appid, i) => ({ appid, priority: i + 1, date_added: 1700000000 + i })) } : {} }); }
  if (/IStoreBrowseService\/GetItems/.test(u.pathname) && /include_all_purchase|data_request/.test(u.search)) { const ids = JSON.parse(u.searchParams.get('input_json')).ids.map((x) => x.appid); if (ids.some((id) => id in off)) { asked++; return says({ response: { store_items: ids.map((id) => ({ item_type: 0, id, appid: id, success: 1, visible: true, name: 'Wish ' + id, type: 0, best_purchase_option: { formatted_final_price: off[id] ? '$5.00' : '$20.00', formatted_original_price: off[id] ? '$20.00' : undefined, final_price_in_cents: off[id] ? '500' : '2000', discount_pct: off[id] || 0 }, assets: { asset_url_format: 'steam/apps/' + id + '/${FILENAME}', header: 'h.jpg' }, tagids: [] })) } }); } }
  if (/GetTagList/.test(u.pathname)) return says({ response: { tags: [{ tagid: 1, name: 'Action' }] } });
  return before(url, o);
};

(async () => {
  const G = (...p) => D('Games', ...p), N = (...p) => Q('Stuff', ...p);
  exe(G('Alpha', 'Alpha.exe')); emu(G('Alpha'), 100); saves(100, { A1: now() - 5000, A2: 0, A3: 0 }); web.names[100] = 'Alpha';
  exe(G('Beta', 'beta.exe')); exe(G('Gamma', 'gamma.exe')); fs.mkdirSync(Q('Stuff'), { recursive: true });
  const cuts = [{ name: 'Alpha', exe: G('Alpha', 'Alpha.exe') }, { name: 'Beta', exe: G('Beta', 'beta.exe') }, { name: 'Gamma', exe: G('Gamma', 'gamma.exe') }];
  await has(cuts); await start(); await call('prefs-set', { notifyStyle: 'windows', lookups: true }); await until(async () => (await list()).length === 3); await quiet();
  const root = async (n) => (await one(n) || {}).root, was = await root('Alpha'), beta = await root('Beta');
  await call('rename', was, 'My Alpha'); await call('prefs-set', { favs: ['local:' + was], hours: { ['local:' + was]: { secs: 7200, was: 0 } }, plan: { ['local:' + was]: { s: 'next', at: 5, o: 1 } }, gameNotes: { ['local:' + was]: 'At the bridge' }, party: { ['local:' + was]: 4 }, libSkip: ['local:' + was], collections: [{ id: 'c1', name: 'Cosy', keys: ['steam:1', 'local:' + was] }, { id: 'c2', name: 'Smart', f: {} }] });

  // ---- a game that is somewhere else now
  eq(await call('game-place', was), null, 'you closed the window: nothing happens');
  eq([S.app().dialogs.at(-1).title, S.app().dialogs.at(-1).properties], ['Where is My Alpha now?', ['openDirectory']], 'it asks for a folder');
  S.picks = was; ok(/already/.test(await fails('game-place', was)), 'the folder it is in is no news');
  const hush = process.env.LODESTAR_FAKE_DRIVE.split('|')[1]; fs.writeFileSync(hush, ''); setTimeout(() => fs.rmSync(hush), 2500);
  S.picks = Q('Stuff'); { const m = await fails('game-place', was); ok(/no program/i.test(m), 'a drive that needs a moment to wake up gets it: ' + m); }
  S.picks = Q('Stuff'); ok(/no program/i.test(await fails('game-place', was)), 'a folder without a program is not a game: ' + await fails('game-place', was));
  S.picks = beta; ok(/Beta is in that folder/.test(await fails('game-place', was)), 'nor can it be where another game is');
  ok(/not one of your/.test(await fails('game-place', D('Nowhere'))), 'only your own games can be placed');
  // copied, and what's in the old folder is still there; you pick the folder around it
  fs.cpSync(was, N('Alpha'), { recursive: true }); S.picks = Q('Stuff');
  const got = await call('game-place', was); eq([rel(got.root), path.basename(got.exe)], ['Q\\Stuff\\Alpha', 'Alpha.exe'], 'the folder around it will do, too');
  ok(await until(async () => await root('My Alpha') === N('Alpha')), 'it is listed in its new place'); await quiet();
  eq((await list()).map((g) => g.name).sort(), ['Beta', 'Gamma', 'My Alpha'], 'once: the copy left behind is not a game of its own');
  await until(async () => (await inLib('My Alpha')).length === 1);
  const e = (await inLib('My Alpha'))[0]; eq([rel(e.gid), e.earned], ['Q\\Stuff\\Alpha', 1], 'with what you unlocked');
  const p = await prefs(), moved = 'local:' + got.root; eq([p.plan[moved].s, p.gameNotes[moved], p.party[moved], p.libSkip, p.collections[0].keys, Object.keys(p.plan).length], ['next', 'At the bridge', 4, [moved], ['steam:1', moved], 1], 'its plan, notes, players and collections come along'); eq([p.favs.map((k) => rel(k.slice(6))), Object.keys(p.hours).map((k) => rel(k.slice(6)))], [['Q\\Stuff\\Alpha'], ['Q\\Stuff\\Alpha']], 'it is still a favorite, with the hours you gave it');
  S.launched.length = 0; await call('play', { type: 'local', root: N('Alpha') }); eq(S.launched.map((l) => rel(l.cmd)), ['Q\\Stuff\\Alpha\\Alpha.exe'], 'Play starts the one there');
  await start(); await quiet(); eq([rel(await root('My Alpha')), (await list()).length], ['Q\\Stuff\\Alpha', 3], 'and it stays there after a restart');
  S.picks = was; await call('game-place', N('Alpha')); ok(await until(async () => await root('My Alpha') === was), 'it can go back'); await quiet(); eq((await list()).length, 3, 'still listed once');

  // gone from its folder, and the library only has what you unlocked
  fs.renameSync(was, N('Renamed')); fs.rmSync(N('Alpha'), { recursive: true }); await call('found-look', true); await quiet();
  const lost = await until(async () => (await lib()).find((x) => x.gid === was && x.gone)); 
  if (lost) { S.picks = N('Renamed'); await call('game-place', was); }
  ok(await until(async () => await root('My Alpha') === N('Renamed')), 'a game that was gone is found again when you say where it is'); await quiet();
  ok(await until(async () => { const l = await inLib('My Alpha'); return l.length === 1 && l[0].earned === 1 && !l[0].gone; }), 'and nobody thinks it is gone any more');

  // ---- the wishlist
  await call('prefs-set', { wishes: [{ id: 'steam:10', app: '10', name: 'Wish 10' }, { id: 'steam:20', app: '20', name: 'Wish 20', price: { off: 40 } }] });
  off = { 10: 0, 20: 40 }; await sleep(100); const n0 = asked; const notes = () => S.app().notes; notes().length = 0;
  await until(() => asked > n0 + 1); eq(notes(), [], 'what was on sale when you chose it is no news');
  const look = async () => { const n = asked; await until(() => asked > n + 1); await sleep(30); };
  off[10] = 75; ok(await until(() => notes().length), 'a game on your wishlist that is on sale is announced'); eq(notes(), ['Wish 10 is 75% off'], 'with how much it is');
  await look(); eq(notes().length, 1, 'once');
  off[10] = 0; await look(); off = { 10: 50, 20: 60 }; await look(); await until(() => notes().length > 1); eq(notes().at(-1), '2 games on your wishlist are on sale', 'the next sale is news again, and several are one message');
  await call('prefs-set', { wishSale: false }); off = { 10: 0, 20: 0 }; await look(); off = { 10: 50, 20: 60 }; await look(); eq(notes().length, 2, 'it can be switched off');

  ok(/Connect Steam/.test(await fails('steam-wishes')), "Steam's wishlist needs to know who you are");
  S.conn('steam', { key: 'k', steamId: '76561190000000001' }); await start(); onSteam = [20, 10];
  eq((await call('steam-wishes')).map((x) => [x.id, x.name]), [['steam:20', 'Wish 20'], ['steam:10', 'Wish 10']], 'then it brings what you have there, in your order');
  eq([S.wishUrl.searchParams.get('steamid'), S.wishUrl.searchParams.has('key')], ['76561190000000001', false], 'without sending your key');
  onSteam = null; ok(/private|empty/.test(await fails('steam-wishes')), 'a private one is said to be');
  summary(); process.exit();
})().catch((e) => { console.log('FAIL crashed:', e); process.exit(1); });
