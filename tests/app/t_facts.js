// What a game is: genres, how it's played, reviews, a description and screenshots, from Steam's store. For filters, recommendations and game pages.
const fs = require('fs'), path = require('path');
const S = require('./stage')('facts', { AM_STEAMART_MS: '10' }), { D, w, web, until, sleep, call } = S;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const entry = (source, gid, name) => [`${source}:${gid}`, { key: `${source}:${gid}`, source, gid: String(gid), appId: source === 'steam' ? String(gid) : null, name, thumb: null, total: 0, earned: 0, achievements: null, last: 0 }];
const inner = global.fetch; let asked = [], lists = 0, down = false;
const item = (appid, more = {}) => ({ appid, full_description_bbcode: '[p]Online for up to 8 players.[/p][p]Two-player split-screen.[/p]', tags: [{ tagid: 1663, weight: 9 }, { tagid: 19, weight: 5 }, { tagid: 777777, weight: 1 }], categories: { supported_player_categoryids: [2, 38, 39], controller_categoryids: [28] },
  reviews: { summary_filtered: { review_count: 5000, percent_positive: 95, review_score_label: 'Overwhelmingly Positive' } }, basic_info: { short_description: 'Rip &amp; tear.', developers: [{ name: 'id Software' }], publishers: [{ name: 'Bethesda' }], franchises: [{ name: 'DOOM' }] }, release: { steam_release_date: 1463112000 },
  screenshots: { all_ages_screenshots: [{ filename: `steam/apps/${appid}/ss_abc.jpg?t=1`, ordinal: 1 }, { filename: 'https://evil.example/x.jpg', ordinal: 0 }], mature_content_screenshots: [{ filename: `steam/apps/${appid}/ss_def.jpg?t=1`, ordinal: 2 }] }, ...more });
const items = { 10: item(10), 60: item(60), 30: item(30, { content_descriptorids: [3] }) };
global.fetch = async (url) => {
  const u = new URL(String(url)), say = (o) => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify(o) });
  if (/GetTagList/.test(u.pathname)) { if (down) throw new Error('offline'); web.asked.push(u); lists++; return say({ response: { tags: [{ tagid: 1663, name: 'FPS' }, { tagid: 19, name: 'Action' }] } }); }
  const q = /GetItems/.test(u.pathname) && JSON.parse(u.searchParams.get('input_json'));
  if (!q || !q.data_request.include_tag_count) return inner(url);
  if (down) throw new Error('offline');
  web.asked.push(u); asked.push(...q.ids.map((x) => x.appid)); return say({ response: { store_items: q.ids.map((x) => items[x.appid]).filter(Boolean) } });
};
(async () => {
  S.conn('steam', { key: 'k', steamId: '76561197960265750' }); web.search['Epic Thing'] = 60;
  w(path.join(S.data, 'library.json'), Object.fromEntries([entry('steam', 10, 'Doom'), entry('steam', 30, 'Grown-up'), entry('steam', 40, 'Unknown'), entry('epic', 'e1', 'Epic Thing'), entry('ra', '7', 'Sonic')]));
  w(path.join(S.data, 'settings.json'), { dirs: [], prefs: {} });
  await S.start();
  let L = {}; const lib = async () => { L = Object.fromEntries((await call('library')).games.map((g) => [g.key, g])); return L; };
  await until(async () => { await lib(); return L['steam:10'].about && L['epic:e1'].about; });
  const a = L['steam:10'].about || {};
  ok(JSON.stringify(a.tags) === '["FPS","Action"]', 'its genres by name, the most fitting first: ' + JSON.stringify(a.tags));
  ok(JSON.stringify(a.can) === '["single","coop","couch","pad"]', 'how it can be played: ' + JSON.stringify(a.can));
  ok(JSON.stringify(a.party) === '["couch","online","coop"]' && JSON.stringify(a.most) === '[0,2,8]', 'how many can play it together: ' + JSON.stringify([a.party, a.most]));
  ok(a.score === 95 && a.votes === 5000 && a.series === 'DOOM' && a.released === 1463112000, 'what players think of it, its series and when it came out'); ok('dev' in a || !items[10].basic_info.developers, 'and who made it, for the filters');
  ok(L['epic:e1'].about.score === 95, 'an Epic game that Steam sells, too, has them as well');
  ok(!L['steam:40'].about && !L['ra:7'].about, "one the store doesn't know has none");
  const more = await call('game-facts', 'steam:10');
  ok(more.text === 'Rip & tear.' && more.dev === 'id Software' && more.pub === 'Bethesda' && more.label === 'Overwhelmingly Positive', 'a page gets the description and who made it');
  ok(more.shots.length === 2 && more.shots.every((s) => s.small.startsWith('https://shared.steamstatic.com/store_item_assets/steam/apps/10/ss_') && /600x338/.test(s.small) && /1920x1080/.test(s.big)), 'and screenshots, only from Steam');
  ok((await call('game-facts', 'steam:30')).shots.length === 1, 'none that are for adults only');
  ok(!(await call('game-facts', 'steam:40')) && !(await call('game-facts', 'nope')), 'nothing for a game without any');
  ok(asked.filter((x) => x === 10).length === 1 && lists === 1, 'each is asked for once');
  await call('prefs-set', { collections: [{ id: 'c1', name: 'Cozy', keys: ['steam:10'] }], libSkip: ['steam:30'] });
  const p = await call('prefs-get'); ok(p.collections[0].name === 'Cozy' && p.libSkip[0] === 'steam:30', 'your collections are kept');
  asked = []; lists = 0; await S.start(); await lib(); await sleep(300); await lib();
  ok(!asked.length && !lists && L['steam:10'].about.tags[0] === 'FPS', 'the next start remembers all of it');
  fs.rmSync(path.join(S.data, 'steam-facts.json')); down = true; await S.start(); await lib(); await sleep(200); down = false; await lib();
  ok(await until(async () => (await lib())['steam:10'].about), 'without internet it is asked again later');
  w(path.join(S.data, 'no-lookups.txt')); for (const f of ['conn-steam.json', 'steam-facts.json']) fs.rmSync(path.join(S.data, f)); asked = []; await S.start(); await lib(); await sleep(300);
  ok(!asked.length, 'with looking things up online off and Steam not connected, nobody is asked');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
