// How long games take: the program that makes the list of times (run on GitHub), and how Lodestar uses that list. All times are made up.
const fs = require('fs'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `\n  got  ${JSON.stringify(a)}\n  want ${JSON.stringify(b)}`));
const H = 3600;

(async () => {
  /* The list. A pretend IGDB answers its questions: ids after a given one, at most 500 at a time. */
  const { make } = require('../../tools/lengths');
  const times = [{ id: 1, game_id: 10, hastily: 12 * H, normally: 20 * H, completely: 40 * H, count: 90 }, { id: 2, game_id: 11, hastily: 5 * H, count: 3 }, { id: 3, game_id: 12, hastily: 10 * H, normally: 2 * H, completely: 3 * H, count: 8 },
    { id: 4, game_id: 13, count: 0 }, { id: 5, game_id: 14, hastily: 900000 * H, count: 1 }, { id: 6, game_id: 15, hastily: 9 * H, count: 2 }, { id: 7, game_id: 16, completely: 30 * H, count: 2 }];
  for (let i = 0; i < 1200; i++) times.push({ id: 100 + i, game_id: 1000 + i, hastily: 60 * (i + 60), count: 1 });
  const links = [[10, '620'], [10, '621'], [11, '70'], [12, '80'], [13, '90'], [14, '91'], [15, '620'], [16, '92'], [11, 'not-a-number'], ...Array.from({ length: 1200 }, (_, i) => [1000 + i, String(5000 + i)])].map(([game, uid], i) => ({ id: i + 1, game, uid }));
  let calls = [], busy = 2, open = 0, most = 0;
  const igdb = async (url, o = {}) => {
    const say = (status, x) => ({ ok: status < 300, status, json: async () => x, text: async () => JSON.stringify(x) });
    if (String(url).startsWith('https://id.twitch.tv/oauth2/token')) { calls.push('token'); return o.method === 'POST' && /client_secret=sec/.test(String(o.body)) && !/sec/.test(String(url)) ? say(200, { access_token: 'tok' }) : say(403, {}); }
    if (o.headers['Client-ID'] !== 'cid' || o.headers.Authorization !== 'Bearer tok') return say(401, {});
    open++; most = Math.max(most, open); await new Promise((r) => setTimeout(r, 1)); open--;
    if (busy-- > 0) return say(429, {});
    const what = new URL(url).pathname.split('/').pop(), q = o.body, after = Number(/id > (\d+)/.exec(q)[1]), n = Number(/limit (\d+)/.exec(q)[1]); calls.push(what);
    if (n > 500 || !/sort id asc/.test(q)) return say(400, {});
    let l = what === 'game_time_to_beats' ? times : links;
    if (what === 'external_games') { if (!/external_game_source = 1/.test(q)) return say(400, {}); const want = new Set(/game = \(([\d,]+)\)/.exec(q)[1].split(',').map(Number)); if (want.size > 500) return say(400, {}); l = links.filter((x) => want.has(x.game)); }
    return say(200, l.filter((x) => x.id > after).slice(0, n));
  };
  const opt = { id: 'cid', secret: 'sec', fetch: igdb, gap: 1, now: () => 1.8e12, least: 100 }, list = await make(opt);
  same([list.v, list.at, list.from], [1, 1.8e9, 'IGDB.com'], 'the list says when it was made, and where the times are from');
  same(list.games['620'], [720, 1200, 2400], 'minutes for the story, with extras, and for everything'); same(list.games['621'], list.games['620'], 'every Steam number of a game gets them');
  same(list.games['70'], [300, 0, 0], "what isn't known is 0"); same(list.games['80'], [600, 0, 0], "times that can't be, like everything being quicker than the story, are left out");
  same([list.games['90'], list.games['91'], list.games['not-a-number']], [undefined, undefined, undefined], 'nothing without times, no nonsense'); same(list.games['92'], [0, 0, 1800], 'a game with only one kind of time keeps it');
  ok(Object.keys(list.games).length === 1205 && list.games['6199'][0] === 1259, 'more than one page is read: ' + Object.keys(list.games).length); ok(calls.filter((x) => x === 'token').length === 1 && most === 1, 'one question at a time');
  const fails = async (o) => { try { await make({ ...opt, ...o }); return ''; } catch (e) { return e.message; } };
  ok(/only 1205/i.test(await fails({ least: 5000 })), 'a list that is far too short is not published'); const bad = await fails({ secret: 'wrong-one' }); ok(bad && !bad.includes('wrong-one'), 'a wrong key is an error that does not show it: ' + bad);
  busy = 1e9; ok(/429/.test(await fails({ tries: 2 })), 'it gives up when IGDB stays busy');

  /* Lodestar */
  const S = require('./stage')('lengths', { AM_STEAMART_MS: '10' }), { w, until, sleep, call } = S, inner = global.fetch, file = path.join(S.data, 'game-lengths.json');
  let asked = 0, down = false, served = { v: 1, at: 1.8e9, from: 'IGDB.com', games: { 10: [720, 1200, 2400], 20: [0, 0, 1800], 40: 'x', 50: [-5, 1e12, '7'], 60: [90, 0, 0] } };
  global.fetch = async (url, o) => { if (!/raw\.githubusercontent\.com\/Bigrigster10\/lodestar\/data\/lengths\.json$/.test(String(url))) return inner(url, o); asked++; if (down) throw new Error('offline'); return { ok: true, status: 200, headers: { get: () => null }, text: async () => (typeof served === 'string' ? served : JSON.stringify(served)) }; };
  const entry = (source, gid, name) => [`${source}:${gid}`, { key: `${source}:${gid}`, source, gid: String(gid), appId: source === 'steam' ? String(gid) : null, name, thumb: null, total: 0, earned: 0, achievements: null, last: 0 }];
  w(path.join(S.data, 'library.json'), Object.fromEntries([entry('steam', 10, 'Ten'), entry('steam', 20, 'Twenty'), entry('steam', 30, 'Thirty'), entry('steam', 40, 'Forty'), entry('steam', 50, 'Fifty'), entry('steam', 60, 'Sixty')]));
  w(path.join(S.data, 'settings.json'), { dirs: [], prefs: {} });
  const long = async () => Object.fromEntries((await call('library')).games.map((g) => [g.gid, g.long]));
  await S.start(); const got = await until(async () => { const l = await long(); return l[10] && l; });
  same(got && [got[10], got[20], got[60]], [[720, 1200, 2400], [0, 0, 1800], [90, 0, 0]], 'the games in the library say how long they take'); same(got && [got[30], got[40], got[50]], [undefined, undefined, undefined], "those that aren't in the list, or make no sense there, don't");
  await long(); await sleep(60); ok(asked === 1, 'the list is fetched once'); await S.start(); same((await long())[10], [720, 1200, 2400], 'the next start has them right away'); await sleep(60); ok(asked === 1, 'without fetching it again');
  const age = (days) => { const k = JSON.parse(fs.readFileSync(file, 'utf8')); k.got = Date.now() - days * 864e5; w(file, k); };
  served.games[10] = [600, 0, 0]; age(8); await S.start(); ok(await until(async () => ((await long())[10] || [])[0] === 600), 'after a week there is a new one');
  age(8); down = true; asked = 0; await S.start(); await long(); await sleep(80); same((await long())[10], [600, 0, 0], 'without internet the old one stays'); await sleep(60); ok(asked === 1, 'and it does not keep trying'); down = false;
  served = '404: Not Found'; age(8); await S.start(); await long(); await sleep(80); same((await long())[10], [600, 0, 0], "something that isn't a list changes nothing");
  fs.rmSync(file); w(path.join(S.data, 'no-lookups.txt')); asked = 0; await S.start(); await long(); await sleep(80); ok(!asked, 'with looking things up online off, nothing is fetched');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
