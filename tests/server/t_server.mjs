// Runs the Lodestar community Worker in Node against a real SQLite database (node:sqlite) shaped like D1,
// with Steam and RetroAchievements faked.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const SRC = process.argv[2];
const worker = (await import(pathToFileURL(SRC).href)).default;

let pass = 0, failn = 0;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); c ? pass++ : failn++; };

/* --- D1 on top of node:sqlite --- */
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync(process.argv[3], 'utf8'));
let reads = 0;
const stmt = (q, args = []) => ({
  bind: (...a) => stmt(q, a),
  first: async () => { reads++; const r = sql.prepare(q).get(...args); return r ? { ...r } : null; },
  all: async () => { reads++; return { results: sql.prepare(q).all(...args).map((r) => ({ ...r })) }; },
  run: async () => { const r = sql.prepare(q).run(...args); return { meta: { changes: r.changes, last_row_id: r.lastInsertRowid } }; },
  _q: q, _a: args,
});
let maxBound = 0;
const DB = {
  prepare: (q) => { const s = stmt(q); const bind = s.bind; s.bind = (...a) => { maxBound = Math.max(maxBound, a.length); return bind(...a); }; return s; },
  batch: async (list) => { sql.exec('BEGIN'); try { const out = []; for (const s of list) out.push(await s.run()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; } },
};
const env = { DB, STEAM_KEY: 'k', RA_KEY: 'rk', ADMIN_KEY: 'adm', OWNER_CONTACT: 'me@example.com', DOWNLOAD_URL: 'https://github.com/me/lodestar/releases', DISCORD_INVITE: 'https://discord.gg/lodestar' };
const posts = [];

/* --- fake Steam / RA --- */
const ACH = (n, got, t = 1700000000) => Array.from({ length: n }, (_, i) => ({ apiname: 'A' + i, achieved: i < got ? 1 : 0, unlocktime: i < got ? t + i : 0 }));
const steamData = {
  '76561198000000001': { name: 'Alice', games: [{ appid: 10, name: 'Hades', playtime_forever: 100 }, { appid: 20, name: 'Celeste', playtime_forever: 50 }, { appid: 30, name: 'Unplayed', playtime_forever: 0 }, ...Array.from({ length: 45 }, (_, i) => ({ appid: 1000 + i, name: 'Filler ' + i, playtime_forever: 5 }))],
    ach: { 10: ACH(10, 10), 20: ACH(5, 2), ...Object.fromEntries(Array.from({ length: 45 }, (_, i) => [1000 + i, ACH(4, 1)])) }, friends: ['76561198000000002', '76561198000000099'] },
  '76561198000000002': { name: 'Bob <script>alert(1)</script>', games: [{ appid: 10, name: 'Hades', playtime_forever: 300 }], ach: { 10: ACH(10, 4) }, friends: [] },
  '76561198000000003': { name: 'Private Pat', private: true },
};
let steamCalls = 0, openidValid = true, raMotto = 'hello';
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, opt = {}) => {
  u = new URL(String(u));
  const J = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
  if (u.href.startsWith('https://steamcommunity.com/openid/login')) {
    const b = new URLSearchParams(opt.body);
    return new Response(b.get('openid.mode') === 'check_authentication' && openidValid ? 'ns:http://specs.openid.net/auth/2.0\nis_valid:true\n' : 'is_valid:false\n');
  }
  if (u.host === 'api.steampowered.com') {
    steamCalls++;
    if (u.searchParams.get('key') !== 'k') return J({}, 403);
    const sid = u.searchParams.get('steamid') || u.searchParams.get('steamids'), d = steamData[sid];
    if (u.pathname.includes('GetPlayerSummaries')) return J({ response: { players: d ? [{ personaname: d.name, avatarfull: 'https://avatars.steamstatic.com/' + sid + '.jpg' }] : [] } });
    if (u.pathname.includes('GetOwnedGames')) return J({ response: d && !d.private ? { game_count: d.games.length, games: d.games } : {} });
    if (u.pathname.includes('GetPlayerAchievements')) {
      const list = d && d.ach[u.searchParams.get('appid')];
      return list ? J({ playerstats: { steamID: sid, gameName: (d.games.find((g) => String(g.appid) === u.searchParams.get('appid')) || {}).name, success: true, achievements: list } }) : J({ playerstats: { error: 'Requested app has no stats', success: false } }, 400);
    }
    if (u.pathname.includes('GetFriendList')) return J({ friendslist: { friends: (d.friends || []).map((s) => ({ steamid: s, relationship: 'friend' })) } });
  }
  if (u.host === 'retroachievements.org') {
    if (u.searchParams.get('y') !== 'rk') return J({}, 401);
    if (u.pathname.endsWith('API_GetUserProfile.php')) return J(u.searchParams.get('u').toLowerCase() === 'retrofan' ? { User: 'RetroFan', Motto: raMotto } : {});
    if (u.pathname.endsWith('API_GetUserCompletionProgress.php')) return J({ Count: 2, Total: 2, Results: [{ GameID: 1446, Title: 'Super Mario World', ImageIcon: '/Images/1.png', MaxPossible: 96, NumAwarded: 96, MostRecentAwardedDate: '2024-05-01T00:00:00+00:00' }, { GameID: 2, Title: 'Zelda', MaxPossible: 40, NumAwarded: 10 }] });
  }
  if (u.host === 'discord.com') { posts.push(['discord', JSON.parse(opt.body)]); return new Response(null, { status: 204 }); }
  if (u.host === 'bsky.social' && u.pathname.endsWith('createSession')) { posts.push(['bsky-login', JSON.parse(opt.body)]); return J({ accessJwt: 'jwt', did: 'did:plc:abc' }); }
  if (u.host === 'bsky.social' && u.pathname.endsWith('createRecord')) { posts.push(['bsky', JSON.parse(opt.body), opt.headers.authorization]); return J({ uri: 'at://x' }); }
  throw new Error('unexpected fetch ' + u.href);
};

const BASE = 'https://lodestar.example.workers.dev';
const call = async (method, path, { token, body, headers } = {}) => {
  const r = await worker.fetch(new Request(BASE + path, { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' }), env, {});
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, j, t, loc: r.headers.get('location') };
};
async function signIn(steamid, port = 50123, state = 'abcdefghijklmnop1234') {
  const start = await call('GET', `/auth/steam?port=${port}&state=${state}`);
  const to = new URL(start.loc);
  const ret = to.searchParams.get('openid.return_to');
  const back = new URL(ret);
  for (const [k, v] of Object.entries({ 'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'id_res', 'openid.op_endpoint': 'https://steamcommunity.com/openid/login',
    'openid.claimed_id': 'https://steamcommunity.com/openid/id/' + steamid, 'openid.identity': 'https://steamcommunity.com/openid/id/' + steamid, 'openid.return_to': ret,
    'openid.response_nonce': '2026-11-19T00:00:00Zabc', 'openid.assoc_handle': '1234567890', 'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle', 'openid.sig': 'xyz' })) back.searchParams.set(k, v);
  const r = await call('GET', back.pathname + back.search);
  return { start, r, token: r.loc && new URL(r.loc).searchParams.get('token') };
}

/* --- sign-in --- */
let s = await call('GET', '/auth/steam?port=80&state=abcdefghijklmnop1234');
ok(s.status === 400, 'sign-in refuses ports below 1024');
const A = await signIn('76561198000000001');
const to = new URL(A.start.loc);
ok(to.origin + to.pathname === 'https://steamcommunity.com/openid/login' && to.searchParams.get('openid.realm') === BASE, 'sign-in goes to Steam\'s own page');
ok(A.r.status === 302 && A.r.loc.startsWith('http://127.0.0.1:50123/done?state=abcdefghijklmnop1234&token='), 'after Steam, the token goes back only to the app on this PC (127.0.0.1)');
ok(!sql.prepare('SELECT hash FROM sessions').all().some((r) => r.hash === A.token), 'only a hash of the token is stored');
openidValid = false;
ok((await signIn('76561198000000002')).r.status === 400, 'a sign-in Steam does not confirm is refused');
openidValid = true;
{
  const st = await call('GET', '/auth/steam?port=50123&state=abcdefghijklmnop1234');
  const ret = new URL(st.loc).searchParams.get('openid.return_to');
  const evil = new URL(BASE + '/auth/steam/return?port=50123&state=abcdefghijklmnop1234');
  for (const [k, v] of Object.entries({ 'openid.mode': 'id_res', 'openid.op_endpoint': 'https://steamcommunity.com/openid/login', 'openid.claimed_id': 'https://steamcommunity.com/openid/id/76561198000000002', 'openid.return_to': ret.replace('50123', '50999') })) evil.searchParams.set(k, v);
  ok((await call('GET', evil.pathname + evil.search)).status === 400, 'a tampered return address is refused');
}
const B = await signIn('76561198000000002', 50200, 'qrstuvwxyzabcdef5678');
const P = await signIn('76561198000000003', 50300, 'privateprivatepriv12');
ok(A.token && B.token && P.token, 'three players signed in');
ok((await call('GET', '/api/me')).status === 401 && (await call('GET', '/api/me', { token: 'x'.repeat(43) })).status === 401, 'API needs a valid sign-in');

/* --- syncing --- */
let me = await call('GET', '/api/me', { token: A.token });
ok(me.j.me.name === 'Alice' && /^[a-z0-9]{8}$/.test(me.j.me.code), 'profile made from Steam (name + follow code)');
steamCalls = 0;
let steps = 0, r;
do { r = await call('POST', '/api/sync', { token: A.token }); steps++; } while (r.j && r.j.done === false && steps < 20);
ok(r.status === 200 && r.j.done && steps === 3, `sync runs in small batches (${steps} requests for 47 played games)`);
ok(steamCalls === 1 + 47, 'server read every played game itself, skipped the unplayed one (' + steamCalls + ' Steam calls)');
ok(r.j.me.unlocked === 10 + 2 + 45 && r.j.me.perfect === 1 && r.j.me.started === 47, 'totals: 57 achievements, 1 perfect game');
ok(maxBound <= 100, 'never binds more than D1\'s 100-parameter limit (' + maxBound + ')');
steamCalls = 0;
r = await call('POST', '/api/sync', { token: A.token });
ok(r.j.done && r.j.fresh && steamCalls === 0, 'syncing again right away costs nothing');
steamData['76561198000000001'].games[1].playtime_forever = 80;
steamData['76561198000000001'].ach[20] = ACH(5, 5, Math.floor(Date.now() / 1000) - 60);
sql.prepare('UPDATE users SET last_sync = 0').run();
steamCalls = 0;
do { r = await call('POST', '/api/sync', { token: A.token }); } while (r.j.done === false);
ok(steamCalls === 2 && r.j.me.perfect === 2, 'later syncs only re-read games you played since (2 Steam calls)');
let f = await call('GET', '/api/feed?scope=following', { token: A.token });
ok(f.j.items.length === 2 && f.j.items[0].kind === 'perfect' && f.j.items[0].game === 'Celeste' && f.j.items[1].n === 3, 'feed shows the 3 new unlocks and the perfect game, not the whole backlog');
do { r = await call('POST', '/api/sync', { token: B.token }); } while (r.j.done === false);
r = await call('POST', '/api/sync', { token: P.token });
ok(r.status === 409 && /Game details/.test(r.j.error), 'private Steam profile gets clear instructions');

/* --- leaderboards --- */
let L = await call('GET', '/api/leaderboard?board=unlocked', { token: B.token });
ok(L.j.rows.length === 2 && L.j.rows[0].name === 'Alice' && L.j.rows[1].me && L.j.myRank === 2, 'global board ranks players; your row is marked');
ok(!L.j.rows.some((x) => x.steamid), 'boards do not expose Steam IDs');
L = await call('GET', '/api/leaderboard?board=perfect', { token: A.token });
ok(L.j.rows[0].perfect === 2 && L.j.myRank === 1, 'perfect-games board');
L = await call('GET', '/api/leaderboard?board=completion', { token: A.token });
ok(L.j.rows.length === 1, 'completion board needs at least 5 started games');
let G = await call('GET', '/api/game/steam/10', { token: B.token });
ok(G.j.game.name === 'Hades' && G.j.players === 2 && G.j.rows[0].name === 'Alice' && G.j.myRank === 2 && G.j.mine.unlocked === 4, 'per-game board (Hades: Alice 10/10, Bob 4/10)');

/* --- following --- */
const codeA = (await call('GET', '/api/me', { token: A.token })).j.me.code, codeB = (await call('GET', '/api/me', { token: B.token })).j.me.code;
ok((await call('POST', '/api/follow', { token: B.token, body: { code: 'nope1234' } })).status === 404, 'unknown follow code explained');
ok((await call('POST', '/api/follow', { token: B.token, body: { code: BASE + '/u/' + codeA } })).j.ok, 'follow by pasting a profile link');
L = await call('GET', '/api/leaderboard?scope=following', { token: B.token });
ok(L.j.rows.length === 2, 'following board = you + people you follow');
r = await call('POST', '/api/follow/steam', { token: A.token });
ok(r.j.friends === 2 && r.j.onLodestar === 1, 'Steam friends who use Lodestar are followed automatically');
ok((await call('GET', '/api/following', { token: A.token })).j.users[0].code === codeB, 'following list');
f = await call('GET', '/api/feed?scope=following', { token: B.token });
ok(f.j.items.some((x) => x.code === codeA), 'feed includes people you follow');

/* --- privacy controls --- */
await call('PATCH', '/api/me', { token: B.token, body: { public: false } });
L = await call('GET', '/api/leaderboard', { token: A.token });
ok(L.j.rows.length === 1 && (await call('GET', '/u/' + codeB)).status === 404 && (await call('GET', '/api/game/steam/10', { token: A.token })).j.players === 1, 'turning Public off hides you everywhere');
ok(!(await call('GET', '/api/feed?scope=global', { token: A.token })).j.items.some((x) => x.code === codeB), 'private players are not in the global feed');
await call('PATCH', '/api/me', { token: B.token, body: { public: true } });
const pg = await call('GET', '/u/' + codeB);
ok(pg.status === 200 && !pg.t.includes('<script>alert') && pg.t.includes('&lt;script&gt;'), 'profile page escapes names (no script injection)');
ok(/not affiliated with or endorsed by Valve/i.test(pg.t), 'pages say they are not endorsed by Valve');
ok((await call('GET', '/privacy')).t.includes('me@example.com'), 'privacy page with contact');

/* --- RetroAchievements --- */
r = await call('POST', '/api/ra/link', { token: A.token, body: { username: 'RetroFan' } });
const code = r.j.code;
ok(/^lodestar-[a-z0-9]{6}$/.test(code), 'RA link gives a code to put in your RA motto');
r = await call('POST', '/api/ra/verify', { token: A.token });
ok(r.status === 409 && r.j.code === 'ra-motto', 'RA verify fails until the code is in the motto');
raMotto = 'I love games ' + code;
r = await call('POST', '/api/ra/verify', { token: A.token });
ok(r.j.ok && r.j.ra_user === 'RetroFan', 'RA account verified by the motto code');
do { r = await call('POST', '/api/sync', { token: A.token }); } while (r.j.done === false);
ok(r.j.me.unlocked === 10 + 5 + 45 + 96 + 10 && r.j.me.perfect === 3, 'RA progress counted after verifying');
G = await call('GET', '/api/game/ra/1446', { token: A.token });
ok(G.j.game.name === 'Super Mario World' && G.j.rows[0].perfect_at, 'RA per-game board');
r = await call('POST', '/api/ra/link', { token: B.token, body: { username: 'RetroFan' } });
r = await call('POST', '/api/ra/verify', { token: B.token });
ok(r.status === 409, 'someone else cannot claim an RA account (motto code differs)');


/* --- public pages (marketing) --- */
let h = await call('GET', '/');
ok(h.status === 200 && /Every game in Steam\./.test(h.t) && /Add any game to Steam/.test(h.t) && h.t.includes('href="https://github.com/me/lodestar/releases"') && /Top hunters/.test(h.t) && /og:title/.test(h.t) && h.t.includes('discord.gg/lodestar'), 'landing page: pitch, download button, top hunters, link preview tags');
ok(/Popular leaderboards/.test(h.t) && h.t.includes('/game/steam/10'), 'landing page links to game leaderboards');
let ic = await worker.fetch(new Request(BASE + '/icon.png'), env, {});
const icb = new Uint8Array(await ic.arrayBuffer());
ok(ic.headers.get('content-type') === 'image/png' && icb[1] === 0x50 && icb[2] === 0x4e && icb.length > 1000, 'serves the Lodestar icon');
h = await call('GET', '/game/steam/10');
ok(h.status === 200 && /<title>Hades achievement leaderboard · Lodestar<\/title>/.test(h.t) && h.t.includes(`/u/${codeA}`) && /rel="canonical" href="https:\/\/lodestar\.example\.workers\.dev\/game\/steam\/10"/.test(h.t) && /Get on the Hades leaderboard/.test(h.t), 'public game leaderboard page for search engines');
ok(!h.t.includes('<script>alert') && h.t.includes('&lt;script&gt;'), 'game page escapes player names');
ok((await call('GET', '/game/steam/999')).status === 404, 'unknown game: 404 with an invite');
h = await call('GET', '/u/' + codeA);
ok(/Think you can beat Alice\?/.test(h.t) && /noindex/.test(h.t) && /og:description" content="[\d,]+ achievements/.test(h.t), 'profile page has an invite box and link preview, kept out of search');
h = await call('GET', `/c/${codeA}/steam/10`);
ok(h.status === 200 && /got every achievement in Hades/.test(h.t) && /og:title" content="Alice 100%&#39;d Hades\. Can you\?"/.test(h.t), 'game challenge link: "Alice 100%\'d Hades. Can you?"');
h = await call('GET', `/c/${codeB}/steam/10`);
ok(/has 4 of 10 achievements in Hades/.test(h.t) && /#2 of 2/.test(h.t), 'challenge shows score and rank in the game');
h = await call('GET', `/c/${codeA}`);
ok(/Alice has [\d,]+ achievements\./.test(h.t) && /Think you can beat that\?/.test(h.t), 'general invite link');
h = await call('GET', '/sitemap.xml');
ok(h.t.includes('<loc>https://lodestar.example.workers.dev/game/steam/10</loc>') && !h.t.includes('/u/'), 'sitemap lists game pages, not people');
ok(/Disallow: \/u\//.test((await call('GET', '/robots.txt')).t), 'robots.txt keeps profiles out of search');
ok(/weekly highlights/.test((await call('GET', '/privacy')).t), 'privacy page mentions game pages and weekly highlights');

/* --- weekly highlights --- */
sql.prepare("UPDATE users SET name = 'Alice @everyone **bold**' WHERE code = ?").run(codeA);
ok((await call('POST', '/admin/highlights', { body: {} })).status === 403, 'highlights need the admin key');
env.DISCORD_WEBHOOK = 'https://discord.com/api/webhooks/1/abc';
await worker.scheduled({ cron: '41 16 * * 5' }, env, {});
ok(posts.length === 0, 'scheduled highlights wait until PUBLIC_URL is set');
delete env.DISCORD_WEBHOOK;
env.PUBLIC_URL = 'https://lodestar.example.workers.dev';
let hl = await call('POST', '/admin/highlights', { body: {}, headers: { 'x-admin-key': 'adm' } });
ok(hl.j.preview && /Top hunters/.test(JSON.stringify(hl.j.preview.discord)) && posts.length === 0, 'dry run previews without posting');
env.DISCORD_WEBHOOK = 'https://discord.com/api/webhooks/1/abc'; env.BSKY_HANDLE = 'lodestar.bsky.social'; env.BSKY_APP_PASSWORD = 'app-pass';
await worker.scheduled({ cron: '41 16 * * 5' }, env, {});
const dpost = posts.find((p) => p[0] === 'discord'), bpost = posts.find((p) => p[0] === 'bsky');
const hunt = dpost && dpost[1].embeds[0].fields[0].value;
ok(dpost && dpost[1].allowed_mentions.parse.length === 0 && /This week on Lodestar/.test(dpost[1].embeds[0].title) && hunt.includes('\\@everyone') && hunt.includes('\\*\\*bold'), 'weekly post to Discord (names can\'t ping @everyone or inject formatting)');
ok(/Celeste/.test(JSON.stringify(dpost[1])), 'Discord post includes the new 100%');
const rec = bpost && bpost[1].record, enc = new TextEncoder();
const linkBytes = rec && enc.encode(rec.text).slice(rec.facets[0].index.byteStart, rec.facets[0].index.byteEnd);
ok(rec && [...rec.text].length <= 300 && new TextDecoder().decode(linkBytes) === 'https://lodestar.example.workers.dev' && bpost[2] === 'Bearer jwt', 'weekly post to Bluesky (under 300 characters, clickable link)');
posts.length = 0;
await worker.scheduled({ cron: '17 4 * * *' }, env, {});
ok(posts.length === 0, 'daily tidy-up does not post');
sql.prepare("UPDATE users SET name = 'Alice' WHERE code = ?").run(codeA);

/* --- budget, admin, delete --- */
sql.prepare("INSERT INTO budget(day, steam) VALUES(?, 95000) ON CONFLICT(day) DO UPDATE SET steam = 95000").run(new Date().toISOString().slice(0, 10));
sql.prepare('UPDATE users SET last_sync = 0').run();
r = await call('POST', '/api/sync', { token: B.token });
ok(r.status === 503 && r.j.code === 'budget', 'stops before going over Steam\'s 100,000 calls/day');
sql.prepare('DELETE FROM budget').run();
ok((await call('POST', '/admin/ban', { body: { code: codeB } })).status === 403, 'admin needs the admin key');
await call('POST', '/admin/ban', { body: { code: codeB }, headers: { 'x-admin-key': 'adm' } });
ok((await call('GET', '/api/me', { token: B.token })).status === 403, 'banned player is locked out');
ok((await call('GET', '/api/leaderboard', { token: A.token })).j.rows.length === 1, 'banned player removed from boards');
r = await call('DELETE', '/api/me', { token: A.token });
ok(r.j.ok && !sql.prepare("SELECT 1 FROM users WHERE steamid = '76561198000000001'").get() && !sql.prepare('SELECT 1 FROM progress WHERE user_id = 1').get() && !sql.prepare('SELECT 1 FROM events WHERE user_id = 1').get() && !sql.prepare('SELECT 1 FROM follows WHERE follower = 1 OR followee = 1').get(), 'delete account removes everything');
ok((await call('GET', '/api/me', { token: A.token })).status === 401, 'deleted account is signed out');
await worker.scheduled({}, env, {});
ok(true, 'daily tidy-up runs');
console.log(`\n${pass} passed, ${failn} failed`);
process.exit(failn ? 1 : 0);
