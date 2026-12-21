/* Lodestar community server — runs free on Cloudflare Workers + D1.
 *
 * What it does
 *  - Sign in with Steam (Steam's own OpenID page, opened in the player's normal browser; no passwords here).
 *  - Reads each player's achievements ITSELF from Steam (and RetroAchievements, once the player proves the
 *    RA account is theirs), so leaderboard numbers can't be typed in or faked by the app.
 *  - Leaderboards, per-game boards, following, an activity feed and public profile pages.
 *  - Local / emulator games never reach this server.
 *
 * Secrets (set with `npx wrangler secret put NAME`): STEAM_KEY (required), RA_KEY (optional), ADMIN_KEY (optional).
 */

import { ICON_PNG } from './icon.js';

const STEAM = 'https://api.steampowered.com';
const OPENID = 'https://steamcommunity.com/openid/login';
const RA = 'https://retroachievements.org/API';
const STEAM_DAILY = 90000;      // Steam allows 100,000 calls a day per key; keep a safety margin
const RA_DAILY = 20000;
const BATCH = 20;               // games read per sync request (free plan allows 50 outside calls per request)
const RESYNC_MS = 10 * 60e3;    // a full re-read at most every 10 minutes per player
const FEED_DAYS = 30;
const WEEKLY_CRON = '41 16 * * 5';   // Fridays, 16:41 UTC (must match wrangler.toml)

const now = () => Date.now();
const sec = () => Math.floor(Date.now() / 1000);
const day = () => new Date().toISOString().slice(0, 10);
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
const fail = (status, error, code) => json({ error, code: code || undefined }, status);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const randomToken = () => { const b = crypto.getRandomValues(new Uint8Array(32)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const randomCode = (n = 8) => { const abc = 'abcdefghjkmnpqrstuvwxyz23456789'; const b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map((x) => abc[x % abc.length]).join(''); };
const chunk = (a, n) => { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };

class HttpError extends Error { constructor(status, msg, code) { super(msg); this.status = status; this.code = code; } }

/* ---------------- outside APIs, with a daily budget ---------------- */
async function spend(env, which, n = 1) {
  const d = day();
  await env.DB.prepare(`INSERT INTO budget(day, ${which}) VALUES(?, ?) ON CONFLICT(day) DO UPDATE SET ${which} = ${which} + excluded.${which}`).bind(d, n).run();
  const row = await env.DB.prepare(`SELECT ${which} AS n FROM budget WHERE day = ?`).bind(d).first();
  if (row && row.n > (which === 'steam' ? STEAM_DAILY : RA_DAILY)) throw new HttpError(503, 'The community server has used its daily Steam allowance. Syncing works again after midnight UTC.', 'budget');
}
async function steamApi(env, path, params) {
  if (!env.STEAM_KEY) throw new HttpError(500, 'Server is missing its Steam key (STEAM_KEY).', 'config');
  const u = new URL(STEAM + path);
  for (const [k, v] of Object.entries({ key: env.STEAM_KEY, format: 'json', ...params })) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { 'user-agent': 'Lodestar community server' } });
  let body = null;
  try { body = await r.json(); } catch {}
  return { status: r.status, body };
}
async function raApi(env, file, params) {
  if (!env.RA_KEY) throw new HttpError(501, 'RetroAchievements is not set up on this server.', 'ra-off');
  const u = new URL(`${RA}/${file}`);
  for (const [k, v] of Object.entries({ y: env.RA_KEY, ...params })) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { 'user-agent': 'Lodestar community server' } });
  let body = null;
  try { body = await r.json(); } catch {}
  return { status: r.status, body };
}

/* ---------------- sessions ---------------- */
async function auth(req, env) {
  const m = (req.headers.get('authorization') || '').match(/^Bearer ([A-Za-z0-9_-]{20,100})$/);
  if (!m) throw new HttpError(401, 'Not signed in.', 'auth');
  const h = await sha256(m[1]);
  const s = await env.DB.prepare('SELECT user_id, used FROM sessions WHERE hash = ?').bind(h).first();
  if (!s) throw new HttpError(401, 'Your sign-in expired. Sign in with Steam again.', 'auth');
  const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(s.user_id).first();
  if (!u) throw new HttpError(401, 'Account not found.', 'auth');
  if (u.banned) throw new HttpError(403, 'This account is suspended from the community features.', 'banned');
  if (now() - s.used > 3600e3) await env.DB.prepare('UPDATE sessions SET used = ? WHERE hash = ?').bind(now(), h).run();
  u._session = h;
  return u;
}

/* ---------------- Steam sign-in (OpenID 2.0) ---------------- */
function signInStart(req, url) {
  const port = Number(url.searchParams.get('port')), state = url.searchParams.get('state') || '';
  if (!(port >= 1024 && port <= 65535) || !/^[A-Za-z0-9_-]{16,64}$/.test(state)) return fail(400, 'Bad sign-in request.');
  const back = new URL('/auth/steam/return', url.origin);
  back.searchParams.set('port', String(port)); back.searchParams.set('state', state);
  const to = new URL(OPENID);
  const p = { 'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'checkid_setup', 'openid.return_to': back.toString(), 'openid.realm': url.origin,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select', 'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select' };
  for (const [k, v] of Object.entries(p)) to.searchParams.set(k, v);
  return Response.redirect(to.toString(), 302);
}
async function signInReturn(req, env, url) {
  const q = url.searchParams, port = Number(q.get('port')), state = q.get('state') || '';
  if (!(port >= 1024 && port <= 65535) || !/^[A-Za-z0-9_-]{16,64}$/.test(state)) return page(env, 'Sign-in failed', '<p>That sign-in link was not valid. Go back to Lodestar and try again.</p>', 400);
  const ret = q.get('openid.return_to') || '';
  const expect = new URL('/auth/steam/return', url.origin);
  let retUrl = null;
  try { retUrl = new URL(ret); } catch {}
  const claimed = (q.get('openid.claimed_id') || '').match(/^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
  if (q.get('openid.mode') !== 'id_res' || q.get('openid.op_endpoint') !== OPENID || !retUrl || retUrl.origin + retUrl.pathname !== expect.origin + expect.pathname
      || retUrl.searchParams.get('port') !== String(port) || retUrl.searchParams.get('state') !== state || !claimed) {
    return page(env, 'Sign-in failed', '<p>Steam did not confirm the sign-in. Go back to Lodestar and try again.</p>', 400);
  }
  // Ask Steam itself whether this answer is genuine.
  const check = new URLSearchParams();
  for (const [k, v] of q) if (k.startsWith('openid.')) check.set(k, v);
  check.set('openid.mode', 'check_authentication');
  const r = await fetch(OPENID, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: check.toString() });
  const txt = await r.text();
  if (!/is_valid\s*:\s*true/.test(txt)) return page(env, 'Sign-in failed', '<p>Steam said this sign-in was not valid. Go back to Lodestar and try again.</p>', 400);
  const steamid = claimed[1];
  let user = await env.DB.prepare('SELECT * FROM users WHERE steamid = ?').bind(steamid).first();
  const prof = await steamProfile(env, steamid).catch(() => null);
  if (!user) {
    let code = randomCode();
    for (let i = 0; i < 5 && await env.DB.prepare('SELECT 1 FROM users WHERE code = ?').bind(code).first(); i++) code = randomCode();
    await env.DB.prepare('INSERT INTO users(steamid, code, name, avatar, created) VALUES(?, ?, ?, ?, ?)').bind(steamid, code, prof ? prof.name : 'Steam player', prof ? prof.avatar : null, now()).run();
    user = await env.DB.prepare('SELECT * FROM users WHERE steamid = ?').bind(steamid).first();
  } else if (prof) {
    await env.DB.prepare('UPDATE users SET name = ?, avatar = ? WHERE id = ?').bind(prof.name, prof.avatar, user.id).run();
  }
  if (user.banned) return page(env, 'Account suspended', '<p>This Steam account is suspended from Lodestar\'s community features.</p>', 403);
  const token = randomToken();
  await env.DB.prepare('INSERT INTO sessions(hash, user_id, created, used) VALUES(?, ?, ?, ?)').bind(await sha256(token), user.id, now(), now()).run();
  const done = new URL(`http://127.0.0.1:${port}/done`);
  done.searchParams.set('state', state); done.searchParams.set('token', token);
  return Response.redirect(done.toString(), 302);
}
async function steamProfile(env, steamid) {
  await spend(env, 'steam');
  const r = await steamApi(env, '/ISteamUser/GetPlayerSummaries/v2/', { steamids: steamid });
  const p = r.body && r.body.response && (r.body.response.players || [])[0];
  if (!p) return null;
  return { name: String(p.personaname || 'Steam player').slice(0, 64), avatar: p.avatarfull || p.avatarmedium || null, visibility: p.communityvisibilitystate };
}

/* ---------------- syncing (the server reads the data itself) ---------------- */
async function sync(env, user, force) {
  let st = user.sync_state ? JSON.parse(user.sync_state) : null;
  if (!st) {
    const age = user.last_sync ? now() - user.last_sync : Infinity;
    if (age < (force ? 60e3 : RESYNC_MS)) return { done: true, fresh: true, ...(await me(env, user)) };
    st = await planSteam(env, user);
    if (user.ra_user && env.RA_KEY) st.ra = 0;   // RetroAchievements page offset to read next
  }
  let processed = 0;
  if (st.queue && st.queue.length) {
    const part = st.queue.splice(0, BATCH);
    await readSteamGames(env, user, part);
    processed = part.length;
  } else if (st.ra != null) {
    const more = await readRa(env, user, st.ra);
    st.ra = more == null ? null : more;
  }
  const done = !(st.queue && st.queue.length) && st.ra == null;
  if (done) {
    await finishSync(env, user, st);
    const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    return { done: true, processed, ...(await me(env, fresh)) };
  }
  await env.DB.prepare('UPDATE users SET sync_state = ? WHERE id = ?').bind(JSON.stringify(st), user.id).run();
  return { done: false, processed, remaining: (st.queue ? st.queue.length : 0) + (st.ra != null ? 1 : 0) };
}
async function planSteam(env, user) {
  await spend(env, 'steam');
  const r = await steamApi(env, '/IPlayerService/GetOwnedGames/v1/', { steamid: user.steamid, include_appinfo: 1, include_played_free_games: 1 });
  const games = r.body && r.body.response && r.body.response.games;
  if (!Array.isArray(games)) {
    if (r.status === 401 || r.status === 403) throw new HttpError(502, 'Steam refused the server\'s key. (Server owner: check STEAM_KEY.)', 'config');
    throw new HttpError(409, 'Steam did not share your game list. In Steam, open your Profile, then Edit Profile, then Privacy Settings, and set "Game details" to Public. Then sync again.', 'private');
  }
  const { results } = await env.DB.prepare("SELECT gid, playtime FROM progress WHERE user_id = ? AND source = 'steam'").bind(user.id).all();
  const known = new Map(results.map((x) => [x.gid, x.playtime]));
  // Only games you've played can have achievements; only re-read games whose playtime changed.
  const queue = games.filter((g) => g.playtime_forever > 0 && known.get(String(g.appid)) !== g.playtime_forever)
    .sort((a, b) => (b.rtime_last_played || 0) - (a.rtime_last_played || 0))
    .map((g) => [g.appid, g.playtime_forever, String(g.name || '').slice(0, 120), g.img_icon_url || '']);
  return { queue };
}
async function readSteamGames(env, user, part) {
  await spend(env, 'steam', part.length);
  const rows = await Promise.all(part.map(async ([appid, playtime, name, icon]) => {
    const r = await steamApi(env, '/ISteamUserStats/GetPlayerAchievements/v1/', { steamid: user.steamid, appid, l: 'english' }).catch(() => null);
    const ps = r && r.body && r.body.playerstats;
    if (r && r.status === 403) throw new HttpError(409, 'Steam did not share your achievements. Set "Game details" to Public in your Steam privacy settings, then sync again.', 'private');
    const list = ps && ps.success && Array.isArray(ps.achievements) ? ps.achievements : [];
    const got = list.filter((a) => a.achieved);
    const last = got.reduce((m, a) => Math.max(m, a.unlocktime || 0), 0) || null;
    return { gid: String(appid), name: (ps && ps.gameName) || name, icon: icon ? `https://media.steampowered.com/steamcommunity/public/images/apps/${appid}/${icon}.jpg` : null,
      total: list.length, unlocked: got.length, playtime, last, recent: got.filter((a) => a.unlocktime && a.unlocktime > sec() - 3 * 86400).length };
  }));
  await saveProgress(env, user, 'steam', rows, user.steam_baseline);
}
async function readRa(env, user, offset) {
  await spend(env, 'ra');
  const r = await raApi(env, 'API_GetUserCompletionProgress.php', { u: user.ra_user, c: 500, o: offset });
  const res = r.body && Array.isArray(r.body.Results) ? r.body.Results : null;
  if (!res) return null;
  const rows = res.filter((g) => g.MaxPossible > 0).map((g) => {
    const last = g.MostRecentAwardedDate ? Math.floor(Date.parse(g.MostRecentAwardedDate) / 1000) || null : null;
    return { gid: String(g.GameID), name: String(g.Title || '').slice(0, 120), icon: g.ImageIcon ? 'https://media.retroachievements.org' + g.ImageIcon : null,
      total: g.MaxPossible, unlocked: Math.min(g.NumAwarded || 0, g.MaxPossible), playtime: 0, last, recent: last && last > sec() - 3 * 86400 ? 1 : 0 };
  });
  await saveProgress(env, user, 'ra', rows, user.ra_baseline);
  const total = r.body.Total || 0;
  return offset + res.length < total && res.length ? offset + res.length : null;
}
async function saveProgress(env, user, source, rows, baseline) {
  if (!rows.length) return;
  const prev = new Map();
  for (const ids of chunk(rows.map((r) => r.gid), 90)) {
    const { results } = await env.DB.prepare(`SELECT gid, unlocked, perfect_at FROM progress WHERE user_id = ? AND source = ? AND gid IN (${ids.map(() => '?').join(',')})`).bind(user.id, source, ...ids).all();
    for (const x of results) prev.set(x.gid, x);
  }
  const st = [];
  for (const r of rows) {
    const old = prev.get(r.gid), perfect = r.total > 0 && r.unlocked >= r.total;
    const perfectAt = perfect ? (old && old.perfect_at) || r.last || sec() : null;
    st.push(env.DB.prepare('INSERT INTO games(source, gid, name, total, icon) VALUES(?, ?, ?, ?, ?) ON CONFLICT(source, gid) DO UPDATE SET name = excluded.name, total = MAX(games.total, excluded.total), icon = COALESCE(excluded.icon, games.icon)')
      .bind(source, r.gid, r.name || null, r.total, r.icon || null));
    st.push(env.DB.prepare('INSERT INTO progress(user_id, source, gid, unlocked, total, playtime, last_unlock, perfect_at) VALUES(?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, source, gid) DO UPDATE SET unlocked = excluded.unlocked, total = excluded.total, playtime = excluded.playtime, last_unlock = excluded.last_unlock, perfect_at = excluded.perfect_at')
      .bind(user.id, source, r.gid, r.unlocked, r.total, r.playtime, r.last, perfectAt));
    // Feed: new unlocks since the last sync. On your very first sync only the last 3 days count, so the feed isn't flooded.
    const gained = old ? r.unlocked - old.unlocked : (baseline ? r.unlocked : r.recent);
    if (gained > 0) st.push(env.DB.prepare('INSERT INTO events(user_id, kind, source, gid, n, at) VALUES(?, ?, ?, ?, ?, ?)').bind(user.id, 'unlock', source, r.gid, gained, r.last || sec()));
    if (perfect && !(old && old.perfect_at) && (baseline || (r.last && r.last > sec() - 3 * 86400)))
      st.push(env.DB.prepare('INSERT INTO events(user_id, kind, source, gid, n, at) VALUES(?, ?, ?, ?, ?, ?)').bind(user.id, 'perfect', source, r.gid, r.total, (r.last || sec()) + 1));
  }
  for (const part of chunk(st, 50)) await env.DB.batch(part);
}
async function finishSync(env, user, st) {
  const a = await env.DB.prepare(`SELECT COALESCE(SUM(unlocked), 0) AS unlocked,
      COALESCE(SUM(CASE WHEN total > 0 AND unlocked >= total THEN 1 ELSE 0 END), 0) AS perfect,
      COALESCE(SUM(CASE WHEN unlocked > 0 THEN 1 ELSE 0 END), 0) AS started,
      COALESCE(AVG(CASE WHEN unlocked > 0 AND total > 0 THEN unlocked * 1.0 / total END), 0) AS completion
    FROM progress WHERE user_id = ?`).bind(user.id).first();
  await env.DB.prepare('UPDATE users SET sync_state = NULL, last_sync = ?, steam_baseline = 1, ra_baseline = CASE WHEN ra_user IS NOT NULL THEN 1 ELSE ra_baseline END, total_unlocked = ?, perfect_games = ?, games_started = ?, completion = ? WHERE id = ?')
    .bind(now(), a.unlocked, a.perfect, a.started, Math.round(a.completion * 1000) / 10, user.id).run();
}

/* ---------------- RetroAchievements: prove the account is yours ---------------- */
async function raLink(env, user, body) {
  if (!env.RA_KEY) throw new HttpError(501, 'RetroAchievements is not set up on this server.', 'ra-off');
  const name = String((body && body.username) || '').trim();
  if (!/^[A-Za-z0-9_.-]{2,32}$/.test(name)) throw new HttpError(400, 'Enter your RetroAchievements username.');
  const code = 'lodestar-' + randomCode(6);
  await env.DB.prepare('UPDATE users SET ra_pending = ?, ra_code = ? WHERE id = ?').bind(name, code, user.id).run();
  return { code, username: name };
}
async function raVerify(env, user) {
  if (!user.ra_pending || !user.ra_code) throw new HttpError(400, 'Start by entering your RetroAchievements username.');
  await spend(env, 'ra');
  const r = await raApi(env, 'API_GetUserProfile.php', { u: user.ra_pending });
  const p = r.body;
  if (!p || !p.User) throw new HttpError(404, 'RetroAchievements has no user called ' + user.ra_pending + '.');
  if (!String(p.Motto || '').toLowerCase().includes(user.ra_code)) throw new HttpError(409, `Your RetroAchievements motto doesn't contain ${user.ra_code} yet. Set it on retroachievements.org (Settings, then Motto), save, then press Verify again.`, 'ra-motto');
  const taken = await env.DB.prepare('SELECT id FROM users WHERE ra_user = ? AND id != ?').bind(p.User, user.id).first();
  if (taken) throw new HttpError(409, 'That RetroAchievements account is already linked to another Lodestar player.');
  await env.DB.prepare('UPDATE users SET ra_user = ?, ra_pending = NULL, ra_code = NULL, ra_baseline = 0, last_sync = NULL WHERE id = ?').bind(p.User, user.id).run();
  return { ok: true, ra_user: p.User };
}
async function raUnlink(env, user) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM progress WHERE user_id = ? AND source = 'ra'").bind(user.id),
    env.DB.prepare("DELETE FROM events WHERE user_id = ? AND source = 'ra'").bind(user.id),
    env.DB.prepare('UPDATE users SET ra_user = NULL, ra_pending = NULL, ra_code = NULL, ra_baseline = 0 WHERE id = ?').bind(user.id),
  ]);
  await finishSync(env, user, {});
  return { ok: true };
}

/* ---------------- reading ---------------- */
const pub = (u) => ({ code: u.code, name: u.name, avatar: u.avatar, unlocked: u.total_unlocked, perfect: u.perfect_games, started: u.games_started, completion: u.completion, ra: u.ra_user || null });
async function me(env, u) {
  const rank = u.public && u.last_sync ? ((await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE public = 1 AND banned = 0 AND last_sync IS NOT NULL AND total_unlocked > ?').bind(u.total_unlocked).first()).n + 1) : null;
  return { me: { ...pub(u), steamid: u.steamid, public: !!u.public, last_sync: u.last_sync, rank, ra_pending: u.ra_pending, ra_code: u.ra_code, syncing: !!u.sync_state }, ra_available: !!env.RA_KEY };
}
const BOARDS = {
  unlocked: { col: 'total_unlocked', order: 'total_unlocked DESC, perfect_games DESC', where: 'total_unlocked > 0' },
  perfect: { col: 'perfect_games', order: 'perfect_games DESC, total_unlocked DESC', where: 'perfect_games > 0' },
  completion: { col: 'completion', order: 'completion DESC, games_started DESC', where: 'games_started >= 5' },
};
async function board(env, user, url) {
  const b = BOARDS[url.searchParams.get('board')] || BOARDS.unlocked;
  const following = url.searchParams.get('scope') === 'following';
  const off = Math.max(0, Math.min(10000, Number(url.searchParams.get('offset')) || 0));
  let sql = `SELECT * FROM users WHERE public = 1 AND banned = 0 AND last_sync IS NOT NULL AND ${b.where}`;
  const args = [];
  if (following) { sql = `SELECT * FROM users WHERE banned = 0 AND last_sync IS NOT NULL AND (id = ? OR (public = 1 AND id IN (SELECT followee FROM follows WHERE follower = ?)))`; args.push(user.id, user.id); }
  const { results } = await env.DB.prepare(`${sql} ORDER BY ${b.order} LIMIT 50 OFFSET ?`).bind(...args, off).all();
  let myRank = null;
  if (!following && user.public && user.last_sync) {
    const r = await env.DB.prepare(`SELECT COUNT(*) AS n FROM users WHERE public = 1 AND banned = 0 AND last_sync IS NOT NULL AND ${b.where} AND ${b.col} > ?`).bind(user[b.col]).first();
    myRank = r.n + 1;
  }
  return { rows: results.map((u, i) => ({ rank: off + i + 1, ...pub(u), me: u.id === user.id })), myRank, offset: off };
}
async function gameBoard(env, user, source, gid, url) {
  if (!/^(steam|ra)$/.test(source) || !/^\d{1,12}$/.test(gid)) throw new HttpError(400, 'Bad game.');
  const following = url.searchParams.get('scope') === 'following';
  const g = await env.DB.prepare('SELECT * FROM games WHERE source = ? AND gid = ?').bind(source, gid).first();
  let filter = 'u.public = 1';
  const args = [source, gid];
  if (following) { filter = '(u.id = ? OR (u.public = 1 AND u.id IN (SELECT followee FROM follows WHERE follower = ?)))'; args.push(user.id, user.id); }
  const { results } = await env.DB.prepare(`SELECT p.unlocked, p.total, p.perfect_at, p.last_unlock, u.* FROM progress p JOIN users u ON u.id = p.user_id
      WHERE p.source = ? AND p.gid = ? AND p.unlocked > 0 AND u.banned = 0 AND ${filter}
      ORDER BY p.unlocked DESC, (p.perfect_at IS NULL), p.perfect_at ASC, p.last_unlock ASC LIMIT 50`).bind(...args).all();
  const players = await env.DB.prepare('SELECT COUNT(*) AS n FROM progress p JOIN users u ON u.id = p.user_id WHERE p.source = ? AND p.gid = ? AND p.unlocked > 0 AND u.public = 1 AND u.banned = 0').bind(source, gid).first();
  const mine = await env.DB.prepare('SELECT * FROM progress WHERE user_id = ? AND source = ? AND gid = ?').bind(user.id, source, gid).first();
  let myRank = null;
  if (mine && mine.unlocked > 0 && user.public) {
    const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM progress p JOIN users u ON u.id = p.user_id WHERE p.source = ? AND p.gid = ? AND u.public = 1 AND u.banned = 0 AND (p.unlocked > ? OR (p.unlocked = ? AND p.perfect_at IS NOT NULL AND ? IS NOT NULL AND p.perfect_at < ?))')
      .bind(source, gid, mine.unlocked, mine.unlocked, mine.perfect_at, mine.perfect_at).first();
    myRank = r.n + 1;
  }
  return { game: g ? { name: g.name, total: g.total, icon: g.icon } : null, players: players.n, myRank, mine: mine ? { unlocked: mine.unlocked, total: mine.total, perfect_at: mine.perfect_at } : null,
    rows: results.map((x, i) => ({ rank: i + 1, ...pub(x), unlocked: x.unlocked, total: x.total, perfect_at: x.perfect_at, me: x.id === user.id })) };
}
async function feed(env, user, url) {
  const following = url.searchParams.get('scope') !== 'global';
  const where = following ? '(e.user_id = ? OR (u.public = 1 AND e.user_id IN (SELECT followee FROM follows WHERE follower = ?)))' : 'u.public = 1';
  const { results } = await env.DB.prepare(`SELECT e.kind, e.source, e.gid, e.n, e.at, u.code, u.name, u.avatar, g.name AS game, g.total, g.icon
      FROM events e JOIN users u ON u.id = e.user_id LEFT JOIN games g ON g.source = e.source AND g.gid = e.gid
      WHERE u.banned = 0 AND ${where} ORDER BY e.at DESC LIMIT 60`).bind(...(following ? [user.id, user.id] : [])).all();
  return { items: results };
}
async function follow(env, user, body) {
  const code = String((body && body.code) || '').trim().toLowerCase().replace(/^.*\/u\//, '').replace(/[^a-z0-9]/g, '');
  const t = code && await env.DB.prepare('SELECT * FROM users WHERE code = ? AND public = 1 AND banned = 0').bind(code).first();
  if (!t) throw new HttpError(404, 'No public Lodestar profile has that code.');
  if (t.id === user.id) throw new HttpError(400, 'That\'s your own code.');
  await env.DB.prepare('INSERT OR IGNORE INTO follows(follower, followee, created) VALUES(?, ?, ?)').bind(user.id, t.id, now()).run();
  return { ok: true, user: pub(t) };
}
async function followSteamFriends(env, user) {
  await spend(env, 'steam');
  const r = await steamApi(env, '/ISteamUser/GetFriendList/v1/', { steamid: user.steamid, relationship: 'friend' });
  const ids = ((r.body && r.body.friendslist && r.body.friendslist.friends) || []).map((f) => String(f.steamid)).filter((s) => /^\d{17}$/.test(s));
  if (!r.body || !r.body.friendslist) throw new HttpError(409, 'Steam did not share your friends list. Set "Friends List" to Public in your Steam privacy settings, then try again.', 'private');
  let added = 0;
  for (const part of chunk(ids, 90)) {
    const { results } = await env.DB.prepare(`SELECT id FROM users WHERE public = 1 AND banned = 0 AND steamid IN (${part.map(() => '?').join(',')})`).bind(...part).all();
    if (results.length) {
      await env.DB.batch(results.map((x) => env.DB.prepare('INSERT OR IGNORE INTO follows(follower, followee, created) VALUES(?, ?, ?)').bind(user.id, x.id, now())));
      added += results.length;
    }
  }
  return { friends: ids.length, onLodestar: added };
}
async function followingList(env, user) {
  const { results } = await env.DB.prepare('SELECT u.* FROM follows f JOIN users u ON u.id = f.followee WHERE f.follower = ? AND u.banned = 0 ORDER BY u.name COLLATE NOCASE').bind(user.id).all();
  return { users: results.filter((u) => u.public).map(pub) };
}
async function profileData(env, code) {
  const u = await env.DB.prepare('SELECT * FROM users WHERE code = ? AND public = 1 AND banned = 0').bind(code).first();
  if (!u) return null;
  const { results: perfect } = await env.DB.prepare("SELECT p.source, p.gid, p.total, p.perfect_at, g.name, g.icon FROM progress p LEFT JOIN games g ON g.source = p.source AND g.gid = p.gid WHERE p.user_id = ? AND p.perfect_at IS NOT NULL ORDER BY p.perfect_at DESC LIMIT 24").bind(u.id).all();
  const { results: recent } = await env.DB.prepare('SELECT e.kind, e.source, e.gid, e.n, e.at, g.name AS game, g.total FROM events e LEFT JOIN games g ON g.source = e.source AND g.gid = e.gid WHERE e.user_id = ? ORDER BY e.at DESC LIMIT 20').bind(u.id).all();
  const rank = (await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE public = 1 AND banned = 0 AND last_sync IS NOT NULL AND total_unlocked > ?').bind(u.total_unlocked).first()).n + 1;
  return { ...pub(u), steamid: u.steamid, rank, perfect, recent };
}
async function deleteAccount(env, user) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM progress WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM events WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM follows WHERE follower = ? OR followee = ?').bind(user.id, user.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
  ]);
  return { ok: true };
}

/* ---------------- web pages (every one of them also advertises the app) ---------------- */
const fmtDate = (s) => s ? new Date(s * 1000).toISOString().slice(0, 10) : '';
const num = (n) => Number(n || 0).toLocaleString('en-US');
const dl = (env) => (/^https:\/\//.test(env.DOWNLOAD_URL || '') ? env.DOWNLOAD_URL : null);
const srcName = (s) => (s === 'ra' ? 'RetroAchievements' : 'Steam');
const STYLE = `:root{color-scheme:dark;--gold:#f6b545;--gold1:#ffe6a3;--dim:#9aa3b5;--line:#252b38;--card:#151922}
*{box-sizing:border-box}html{background:#0d1017}body{margin:0;min-height:100vh;background:radial-gradient(1200px 600px at 70% -10%,#2a2140 0,transparent 60%),#0d1017;color:#e8eaf0;font:15px/1.6 system-ui,Segoe UI,sans-serif}
a{color:var(--gold)}main{max-width:900px;margin:0 auto;padding:0 16px 40px}
.top{display:flex;align-items:center;gap:12px;max-width:900px;margin:0 auto;padding:16px}.top a.brand{display:flex;align-items:center;gap:10px;color:#fff;text-decoration:none;font-weight:800;font-size:19px}
.top img{width:34px;height:34px;border-radius:9px}.top .sp{flex:1}
.btn{display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border-radius:12px;background:linear-gradient(135deg,var(--gold1),var(--gold) 55%,#d5742a);color:#1d1204;font-weight:800;text-decoration:none;border:0}
.btn.alt{background:#1b2030;color:#e8eaf0;border:1px solid var(--line)}.btn.small{padding:7px 13px;font-size:14px}
h1{font-size:30px;line-height:1.2;margin:8px 0 8px}h2{font-size:19px;margin:30px 0 12px}.muted{color:var(--dim)}
.row{display:flex;gap:16px;align-items:center;flex-wrap:wrap}.av{width:84px;height:84px;border-radius:18px;object-fit:cover;background:#222}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:22px 0}.stat{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 14px}.stat b{display:block;font-size:24px}
.list{display:grid;gap:8px;padding:0;margin:0;list-style:none}.list li{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:9px 12px;display:flex;gap:12px;align-items:center}
.list img{width:36px;height:36px;border-radius:8px;object-fit:cover}.list .rk{width:28px;text-align:center;font-weight:800;color:var(--dim)}.list .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.list .v{font-weight:700;white-space:nowrap}.list li.g1 .rk{color:var(--gold1)}.list li.g2 .rk{color:#d9dde6}.list li.g3 .rk{color:#d79a63}
.cta{margin:30px 0;padding:22px;border-radius:18px;border:1px solid #3a3150;background:linear-gradient(135deg,#221a36,#141824);display:flex;gap:18px;align-items:center;flex-wrap:wrap}
.cta img{width:64px;height:64px;border-radius:16px}.cta div{flex:1;min-width:220px}.cta b{font-size:18px}
.hero{text-align:center;padding:40px 0 10px}.hero img{width:110px;height:110px;border-radius:26px;box-shadow:0 20px 60px -20px rgba(246,181,69,.5)}
.hero h1{font-size:40px;margin:18px 0 10px}.hero p{max-width:620px;margin:0 auto 22px;color:var(--dim);font-size:17px}
.feat{display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:12px;margin:30px 0}.feat div{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px}.feat b{display:block;margin-bottom:4px}
.games{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}.games a{display:block;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:10px;color:#e8eaf0;text-decoration:none}
.games img{width:100%;height:94px;object-fit:cover;border-radius:9px;background:#222}.games small{display:block;color:var(--dim)}
.big{font-size:20px}.gold{color:var(--gold1)}
footer{max-width:900px;margin:0 auto;padding:20px 16px 40px;font-size:13px;color:#7c8598}`;
function page(env, title, body, status = 200, o = {}) {
  const d = dl(env), og = o.og || {};
  const meta = [
    `<meta property="og:site_name" content="Lodestar">`, `<meta property="og:title" content="${esc(og.title || title)}">`,
    og.desc ? `<meta property="og:description" content="${esc(og.desc)}"><meta name="description" content="${esc(og.desc)}">` : '',
    `<meta property="og:image" content="${esc(og.image || (o.origin ? o.origin + '/icon.png' : '/icon.png'))}">`,
    `<meta name="twitter:card" content="summary">`, `<meta name="theme-color" content="#f6b545">`,
    o.noindex ? '<meta name="robots" content="noindex">' : '', o.canonical ? `<link rel="canonical" href="${esc(o.canonical)}">` : '',
  ].join('');
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}${title === 'Lodestar' ? '' : ' · Lodestar'}</title>
<link rel="icon" href="/icon.png">${meta}<style>${STYLE}</style></head><body>
<div class="top"><a class="brand" href="/"><img src="/icon.png" alt="">Lodestar</a><span class="sp"></span>${d ? `<a class="btn small" href="${esc(d)}">Get Lodestar, free</a>` : ''}</div>
<main>${body}</main>
<footer>Lodestar · <a href="/privacy">Privacy</a>${env.DISCORD_INVITE ? ` · <a href="${esc(env.DISCORD_INVITE)}">Discord</a>` : ''} · Achievement data via the <a href="https://steamcommunity.com/dev">Steam Web API</a> and <a href="https://retroachievements.org">RetroAchievements</a>. Not affiliated with or endorsed by Valve, Microsoft, Sony, Epic Games, GOG or RetroAchievements.</footer></body></html>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'; img-src 'self' https:; style-src 'unsafe-inline'" } });
}
function ctaBox(env, line) {
  const d = dl(env);
  return `<div class="cta"><img src="/icon.png" alt=""><div><b>${esc(line || 'Track every achievement in one place')}</b><br><span class="muted">Steam, Xbox, PlayStation, Epic, GOG, RetroAchievements and emulators, with unlock popups, leaderboards and friends. Free for Windows.</span></div>${d ? `<a class="btn" href="${esc(d)}">Get Lodestar</a>` : ''}</div>`;
}
const playerRow = (r, i, val) => `<li class="${i < 3 ? 'g' + (i + 1) : ''}"><span class="rk">${i + 1}</span>${r.avatar ? `<img src="${esc(r.avatar)}" alt="">` : ''}<a class="nm" href="/u/${esc(r.code)}">${esc(r.name)}</a><span class="v">${val}</span></li>`;

async function siteStats(env) {
  const a = await env.DB.prepare('SELECT COUNT(*) AS players, COALESCE(SUM(total_unlocked), 0) AS unlocked, COALESCE(SUM(perfect_games), 0) AS perfect FROM users WHERE banned = 0 AND last_sync IS NOT NULL').first();
  return a || { players: 0, unlocked: 0, perfect: 0 };
}
async function landingPage(env, origin) {
  const st = await siteStats(env);
  const { results: top } = await env.DB.prepare('SELECT * FROM users WHERE public = 1 AND banned = 0 AND last_sync IS NOT NULL AND total_unlocked > 0 ORDER BY total_unlocked DESC LIMIT 5').all();
  const { results: games } = await env.DB.prepare(`SELECT p.source, p.gid, g.name, g.icon, COUNT(*) AS players FROM progress p JOIN users u ON u.id = p.user_id JOIN games g ON g.source = p.source AND g.gid = p.gid
      WHERE p.unlocked > 0 AND u.public = 1 AND u.banned = 0 GROUP BY p.source, p.gid ORDER BY players DESC LIMIT 8`).all();
  const d = dl(env);
  return page(env, 'Lodestar', `<div class="hero"><img src="/icon.png" alt=""><h1>Every game in Steam.<br>Every achievement in one place.</h1>
<p>Lodestar adds any game on your PC to your Steam library with real covers and artwork, and brings your Steam, Xbox, PlayStation, Epic, GOG and RetroAchievements trophies together with your emulators and local games. It pops up every unlock over your game and lets you race your friends on the leaderboards.</p>
${d ? `<a class="btn big" href="${esc(d)}">Download for Windows, free</a>` : '<span class="muted">Download coming soon.</span>'}${env.DISCORD_INVITE ? ` <a class="btn alt big" href="${esc(env.DISCORD_INVITE)}">Join the Discord</a>` : ''}</div>
${st.players ? `<div class="stats"><div class="stat"><b>${num(st.players)}</b><span class="muted">players</span></div><div class="stat"><b>${num(st.unlocked)}</b><span class="muted">achievements tracked</span></div><div class="stat"><b>${num(st.perfect)}</b><span class="muted">perfect games</span></div></div>` : ''}
<div class="feat"><div><b>Add any game to Steam</b><span class="muted">Pick a folder. Lodestar finds the games, gets covers, logos and banners from SteamGridDB, and adds them to your Steam library.</span></div>
<div><b>All your platforms</b><span class="muted">Steam, Xbox, PlayStation, Epic, GOG and RetroAchievements side by side, plus RPCS3, shadPS4 and Xenia.</span></div>
<div><b>Unlock popups</b><span class="muted">A popup and a chime over your game the moment you unlock something, with how rare it is.</span></div>
<div><b>Leaderboards and friends</b><span class="muted">Global and per-game boards, verified straight from Steam, plus an activity feed of what your friends unlock.</span></div>
<div><b>Make it yours</b><span class="muted">19 themes, cover art for every game, playtime, chase lists, notes and share images.</span></div></div>
${top.length ? `<h2>Top hunters</h2><ol class="list">${top.map((u, i) => playerRow(u, i, `${num(u.total_unlocked)} <span class="muted">achievements</span>`)).join('')}</ol>` : ''}
${games.length ? `<h2>Popular leaderboards</h2><div class="games">${games.map((g) => `<a href="/game/${esc(g.source)}/${esc(g.gid)}">${g.icon ? `<img src="${esc(g.source === 'steam' ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.gid}/header.jpg` : g.icon)}" alt="" loading="lazy">` : ''}<b>${esc(g.name || 'Game')}</b><small>${num(g.players)} player${g.players > 1 ? 's' : ''} · ${srcName(g.source)}</small></a>`).join('')}</div>` : ''}`,
  200, { origin, canonical: origin + '/', og: { title: 'Lodestar: add any game to Steam, track every achievement', desc: 'A free Windows app that adds any game to Steam with real artwork and tracks Steam, Xbox, PlayStation, Epic, GOG and RetroAchievements achievements in one place, with unlock popups, leaderboards and friends.' } });
}
async function profilePage(env, code, origin) {
  const p = await profileData(env, code);
  if (!p) return page(env, 'Profile not found', '<h1>Profile not found</h1><p class="muted">This profile does not exist or is private.</p>' + ctaBox(env), 404, { origin, noindex: true });
  const perfect = p.perfect.map((g) => `<li>${g.icon ? `<img src="${esc(g.icon)}" alt="">` : ''}<a class="nm" href="/game/${esc(g.source)}/${esc(g.gid)}">${esc(g.name || 'Game ' + g.gid)}</a><span class="v muted">${g.total}/${g.total} · ${esc(fmtDate(g.perfect_at))}</span></li>`).join('');
  const recent = p.recent.map((e) => `<li><span class="nm">${e.kind === 'perfect' ? 'Got every achievement in' : `Unlocked ${e.n} achievement${e.n > 1 ? 's' : ''} in`} <a href="/game/${esc(e.source)}/${esc(e.gid)}">${esc(e.game || 'a game')}</a></span><span class="v muted">${esc(fmtDate(e.at))}</span></li>`).join('');
  return page(env, p.name, `<div class="row">${p.avatar ? `<img class="av" src="${esc(p.avatar)}" alt="">` : ''}<div><h1>${esc(p.name)}</h1><div class="muted">Rank #${num(p.rank)} on Lodestar · <a href="https://steamcommunity.com/profiles/${esc(p.steamid)}">Steam profile</a>${p.ra ? ` · <a href="https://retroachievements.org/user/${esc(p.ra)}">RetroAchievements</a>` : ''}</div></div></div>
<div class="stats"><div class="stat"><b>${num(p.unlocked)}</b><span class="muted">achievements</span></div><div class="stat"><b>${num(p.perfect)}</b><span class="muted">perfect games</span></div><div class="stat"><b>${p.completion}%</b><span class="muted">average completion</span></div><div class="stat"><b>${num(p.started)}</b><span class="muted">games started</span></div></div>
${ctaBox(env, `Think you can beat ${p.name}?`)}
${perfect ? `<h2>Perfect games</h2><ul class="list">${perfect}</ul>` : ''}${recent ? `<h2>Recently</h2><ul class="list">${recent}</ul>` : ''}
<p class="muted">Already on Lodestar? Follow with code <b class="gold">${esc(p.code)}</b> in the Social tab.</p>`,
  200, { origin, noindex: true, og: { title: `${p.name} on Lodestar`, desc: `${num(p.unlocked)} achievements · ${num(p.perfect)} perfect games · rank #${num(p.rank)}`, image: p.avatar } });
}
async function challengePage(env, code, source, gid, origin) {
  const u = await env.DB.prepare('SELECT * FROM users WHERE code = ? AND public = 1 AND banned = 0').bind(code).first();
  if (!u) return page(env, 'Lodestar', '<h1>This challenge has expired</h1><p class="muted">The player hid their profile or left Lodestar.</p>' + ctaBox(env), 404, { origin, noindex: true });
  const rank = (await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE public = 1 AND banned = 0 AND last_sync IS NOT NULL AND total_unlocked > ?').bind(u.total_unlocked).first()).n + 1;
  if (source) {
    const g = await env.DB.prepare('SELECT * FROM games WHERE source = ? AND gid = ?').bind(source, gid).first();
    const pr = await env.DB.prepare('SELECT * FROM progress WHERE user_id = ? AND source = ? AND gid = ?').bind(u.id, source, gid).first();
    if (g && pr && pr.unlocked > 0) {
      const grank = (await env.DB.prepare('SELECT COUNT(*) AS n FROM progress p JOIN users x ON x.id = p.user_id WHERE p.source = ? AND p.gid = ? AND x.public = 1 AND x.banned = 0 AND p.unlocked > ?').bind(source, gid, pr.unlocked).first()).n + 1;
      const players = (await env.DB.prepare('SELECT COUNT(*) AS n FROM progress p JOIN users x ON x.id = p.user_id WHERE p.source = ? AND p.gid = ? AND x.public = 1 AND x.banned = 0 AND p.unlocked > 0').bind(source, gid).first()).n;
      const done = pr.total && pr.unlocked >= pr.total;
      const line = done ? `${u.name} got every achievement in ${g.name}.` : `${u.name} has ${pr.unlocked} of ${pr.total} achievements in ${g.name}.`;
      return page(env, `${u.name} challenges you: ${g.name}`, `<div class="row">${u.avatar ? `<img class="av" src="${esc(u.avatar)}" alt="">` : ''}<div><div class="muted">Achievement challenge</div><h1>${esc(line)}</h1><div class="muted">#${num(grank)} of ${num(players)} Lodestar player${players > 1 ? 's' : ''} in this game</div></div></div>
${ctaBox(env, done ? 'Can you match it?' : 'Can you beat that?')}<p><a href="/game/${esc(source)}/${esc(gid)}">See the ${esc(g.name)} leaderboard</a> · <a href="/u/${esc(u.code)}">${esc(u.name)}'s profile</a></p>`,
      200, { origin, noindex: true, og: { title: done ? `${u.name} 100%'d ${g.name}. Can you?` : `${u.name} has ${pr.unlocked}/${pr.total} in ${g.name}. Can you beat it?`, desc: 'Track your achievements on every platform with Lodestar, free.', image: g.icon || u.avatar } });
    }
  }
  return page(env, `${u.name} challenges you`, `<div class="row">${u.avatar ? `<img class="av" src="${esc(u.avatar)}" alt="">` : ''}<div><div class="muted">Achievement challenge</div><h1>${esc(u.name)} has ${num(u.total_unlocked)} achievements.</h1><div class="muted">${num(u.perfect_games)} perfect games · rank #${num(rank)} on Lodestar</div></div></div>
${ctaBox(env, 'Think you can beat that?')}<p><a href="/u/${esc(u.code)}">See ${esc(u.name)}'s profile</a></p>`,
  200, { origin, noindex: true, og: { title: `${u.name} has ${num(u.total_unlocked)} achievements. Can you beat that?`, desc: 'Track your achievements on every platform with Lodestar, free.', image: u.avatar } });
}
async function gamePage(env, source, gid, origin) {
  const g = await env.DB.prepare('SELECT * FROM games WHERE source = ? AND gid = ?').bind(source, gid).first();
  const { results } = g ? await env.DB.prepare(`SELECT p.unlocked, p.total, p.perfect_at, u.code, u.name, u.avatar FROM progress p JOIN users u ON u.id = p.user_id
      WHERE p.source = ? AND p.gid = ? AND p.unlocked > 0 AND u.public = 1 AND u.banned = 0 ORDER BY p.unlocked DESC, (p.perfect_at IS NULL), p.perfect_at ASC LIMIT 50`).bind(source, gid).all() : { results: [] };
  if (!g || !results.length) return page(env, 'Leaderboard not found', '<h1>No leaderboard yet</h1><p class="muted">No Lodestar players have shared achievements in this game yet.</p>' + ctaBox(env, 'Be the first on this leaderboard'), 404, { origin, noindex: true });
  const total = g.total || 0, perfects = results.filter((r) => r.perfect_at).length;
  const art = source === 'steam' ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${gid}/header.jpg` : g.icon;
  return page(env, `${g.name} achievement leaderboard`, `<div class="row">${art ? `<img src="${esc(art)}" alt="" style="width:230px;max-width:100%;border-radius:12px">` : ''}<div><div class="muted">${srcName(source)} achievement leaderboard</div><h1>${esc(g.name)}</h1><div class="muted">${num(results.length)}${results.length === 50 ? '+' : ''} player${results.length > 1 ? 's' : ''} · ${total ? `${num(total)} achievements · ` : ''}${num(perfects)} with 100%</div></div></div>
<h2>Leaderboard</h2><ol class="list">${results.map((r, i) => playerRow(r, i, `${r.unlocked}${total || r.total ? `/${r.total || total}` : ''}${r.perfect_at ? ' <span class="gold">100%</span>' : ''}`)).join('')}</ol>
${ctaBox(env, `Get on the ${g.name} leaderboard`)}`,
  200, { origin, canonical: `${origin}/game/${source}/${gid}`, og: { title: `${g.name} achievement leaderboard · Lodestar`, desc: `Who has the most ${g.name} achievements? ${num(results.length)} players ranked, ${num(perfects)} with 100%. Track yours free with Lodestar.`, image: art } });
}
async function sitemap(env, origin) {
  const { results } = await env.DB.prepare(`SELECT p.source, p.gid FROM progress p JOIN users u ON u.id = p.user_id WHERE p.unlocked > 0 AND u.public = 1 AND u.banned = 0 GROUP BY p.source, p.gid ORDER BY COUNT(*) DESC LIMIT 20000`).all();
  const urls = [origin + '/', ...results.map((r) => `${origin}/game/${r.source}/${r.gid}`)];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${esc(u)}</loc></url>`).join('\n')}\n</urlset>\n`, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
}
const robots = (origin) => new Response(`User-agent: *\nDisallow: /api/\nDisallow: /auth/\nDisallow: /admin/\nDisallow: /u/\nDisallow: /c/\nSitemap: ${origin}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain' } });
function privacyPage(env, origin) {
  const who = esc(env.OWNER_CONTACT || 'the person who runs this server');
  return page(env, 'Privacy', `<h1>Privacy</h1>
<p>Lodestar's community features are optional. Nothing is sent here unless you choose "Sign in with Steam" in the app.</p>
<h2>What is stored</h2><ul><li>Your Steam ID, Steam display name and avatar (from Steam).</li><li>Achievement counts per game for Steam games you've played, read from Steam by this server, plus the date of your latest unlock and when you completed a game.</li><li>If you link RetroAchievements: your RA username and the same per-game counts.</li><li>Who you follow, and a list of recent unlock events for the activity feed (kept ${FEED_DAYS} days).</li><li>A sign-in record (only a hash of your sign-in token).</li></ul>
<h2>What is never stored</h2><ul><li>Passwords. You sign in on Steam's own website.</li><li>Your local or emulator games, files or folders.</li><li>Xbox, PlayStation, Epic or GOG data.</li></ul>
<h2>Who can see it</h2><p>If your profile is public (the default), your name, avatar and achievement stats appear on leaderboards (including public game leaderboard pages that search engines can find), in activity feeds, on your profile page and on challenge links you share, and you may be named in Lodestar's weekly highlights posted to Lodestar's Discord and Bluesky. Turn "Public profile" off in the app to hide all of it.</p>
<h2>Deleting</h2><p>Press "Delete my community account" in the app's Social tab. Everything above is removed immediately.</p>
<h2>Where</h2><p>Data is stored with Cloudflare (Workers and D1). Contact: ${who}.</p>
<p class="muted">Lodestar uses the Steam Web API. It is not affiliated with or endorsed by Valve.</p>`, 200, { origin });
}
function iconResponse() {
  const bin = Uint8Array.from(atob(ICON_PNG), (c) => c.charCodeAt(0));
  return new Response(bin, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=604800' } });
}
// Public pages are cached for a few minutes so a busy page costs almost no database reads.
async function cached(req, ctx, seconds, make) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (cache) { const hit = await cache.match(req); if (hit) return hit; }
  const res = await make();
  if (cache && res.status === 200) {
    const copy = new Response(res.clone().body, res);
    copy.headers.set('cache-control', `public, max-age=${seconds}`);
    const put = cache.put(req, copy);
    if (ctx && ctx.waitUntil) ctx.waitUntil(put); else await put;
  }
  return res;
}

/* ---------------- weekly highlights (Discord + Bluesky) ---------------- */
async function weekly(env) {
  const since = sec() - 7 * 86400;
  const { results: hunters } = await env.DB.prepare(`SELECT u.name, u.code, SUM(e.n) AS n FROM events e JOIN users u ON u.id = e.user_id
      WHERE e.kind = 'unlock' AND e.at > ? AND u.public = 1 AND u.banned = 0 GROUP BY e.user_id ORDER BY n DESC LIMIT 5`).bind(since).all();
  const { results: perfects } = await env.DB.prepare(`SELECT u.name, g.name AS game FROM events e JOIN users u ON u.id = e.user_id LEFT JOIN games g ON g.source = e.source AND g.gid = e.gid
      WHERE e.kind = 'perfect' AND e.at > ? AND u.public = 1 AND u.banned = 0 ORDER BY e.at DESC LIMIT 8`).bind(since).all();
  const perfectCount = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM events e JOIN users u ON u.id = e.user_id WHERE e.kind = 'perfect' AND e.at > ? AND u.public = 1 AND u.banned = 0`).bind(since).first()).n;
  const { results: hot } = await env.DB.prepare(`SELECT g.name, e.source, e.gid, COUNT(DISTINCT e.user_id) AS players, SUM(e.n) AS n FROM events e JOIN users u ON u.id = e.user_id JOIN games g ON g.source = e.source AND g.gid = e.gid
      WHERE e.kind = 'unlock' AND e.at > ? AND u.public = 1 AND u.banned = 0 GROUP BY e.source, e.gid ORDER BY players DESC, n DESC LIMIT 3`).bind(since).all();
  const joined = (await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE created > ? AND banned = 0').bind(Date.now() - 7 * 86400e3).first()).n;
  return { hunters, perfects, perfectCount, hot, joined, total: hunters.reduce((n, h) => n + h.n, 0) };
}
const mdSafe = (s) => String(s || '').replace(/[\\*_~`|>#\[\]()@<]/g, (c) => '\\' + c).replace(/\n/g, ' ').slice(0, 60);
const plain = (s) => String(s || '').replace(/[\n@]/g, ' ').slice(0, 40);
const MEDAL = ['🥇', '🥈', '🥉', '4.', '5.'];
async function postHighlights(env, origin, dry) {
  const w = await weekly(env);
  if (!w.hunters.length && !w.perfectCount) return { posted: false, reason: 'quiet week', data: w };
  const site = String(env.PUBLIC_URL || origin || '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(site)) return { posted: false, reason: 'Set PUBLIC_URL in wrangler.toml', data: w };
  const out = { posted: false, data: w, discord: null, bluesky: null };
  // Discord embed. allowed_mentions stops anyone's name from pinging @everyone.
  const fields = [];
  if (w.hunters.length) fields.push({ name: 'Top hunters', value: w.hunters.map((h, i) => `${MEDAL[i]} [${mdSafe(h.name)}](${site}/u/${h.code}) · ${h.n} unlocks`).join('\n') });
  if (w.perfectCount) fields.push({ name: `New 100%s (${w.perfectCount})`, value: w.perfects.map((p) => `✨ ${mdSafe(p.name)} · ${mdSafe(p.game || 'a game')}`).join('\n') });
  if (w.hot.length) fields.push({ name: 'Busiest games', value: w.hot.map((g) => `🔥 [${mdSafe(g.name)}](${site}/game/${g.source}/${g.gid}) · ${g.players} player${g.players > 1 ? 's' : ''}`).join('\n') });
  const embed = { title: '🏆 This week on Lodestar', url: site, color: 0xf6b545, description: `${w.total.toLocaleString('en-US')} achievements unlocked by public players${w.joined ? ` · ${w.joined} new player${w.joined > 1 ? 's' : ''}` : ''}`, fields, footer: { text: 'Track yours free with Lodestar' } };
  // Bluesky post (300 characters max), with the link made clickable.
  const lines = ['🏆 This week on Lodestar'];
  w.hunters.slice(0, 3).forEach((h, i) => lines.push(`${MEDAL[i]} ${plain(h.name)}: ${h.n} unlocks`));
  if (w.perfectCount) lines.push(`✨ ${w.perfectCount} new 100%${w.perfectCount > 1 ? 's' : ''}${w.perfects[0] ? `, incl. ${plain(w.perfects[0].game)}` : ''}`);
  if (w.hot[0]) lines.push(`🔥 Busiest: ${plain(w.hot[0].name)}`);
  let text = lines.join('\n');
  const tail = '\n' + site;
  if ([...text + tail].length > 300) text = [...text].slice(0, 300 - [...tail].length - 1).join('') + '…';
  text += tail;
  out.preview = { discord: embed, bluesky: text };
  if (dry) return out;
  if (env.DISCORD_WEBHOOK) {
    const r = await fetch(env.DISCORD_WEBHOOK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'Lodestar', avatar_url: site + '/icon.png', embeds: [embed], allowed_mentions: { parse: [] } }) }).catch(() => null);
    out.discord = r ? r.status : 'failed';
  }
  if (env.BSKY_HANDLE && env.BSKY_APP_PASSWORD) {
    try {
      const pds = env.BSKY_PDS || 'https://bsky.social';
      const s = await (await fetch(pds + '/xrpc/com.atproto.server.createSession', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: env.BSKY_HANDLE, password: env.BSKY_APP_PASSWORD }) })).json();
      const enc = new TextEncoder(), start = enc.encode(text.slice(0, text.lastIndexOf(site))).length;
      const record = { $type: 'app.bsky.feed.post', text, createdAt: new Date().toISOString(), langs: ['en'],
        facets: [{ index: { byteStart: start, byteEnd: start + enc.encode(site).length }, features: [{ $type: 'app.bsky.richtext.facet#link', uri: site }] }],
        embed: { $type: 'app.bsky.embed.external', external: { uri: site, title: 'Lodestar: every achievement, every platform', description: 'Free Windows app with unlock popups, leaderboards and friends.' } } };
      const r = await fetch(pds + '/xrpc/com.atproto.repo.createRecord', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + s.accessJwt }, body: JSON.stringify({ repo: s.did, collection: 'app.bsky.feed.post', record }) });
      out.bluesky = r.status;
    } catch { out.bluesky = 'failed'; }
  }
  out.posted = !!(out.discord || out.bluesky);
  return out;
}

/* ---------------- router ---------------- */
async function readBody(req) { try { return await req.json(); } catch { return {}; } }
async function route(req, env, ctx) {
  const url = new URL(req.url), p = url.pathname, m = req.method;
  if (m === 'OPTIONS') return new Response(null, { status: 204 });
  const origin = url.origin;
  if (p === '/' && m === 'GET') return cached(req, ctx, 300, () => landingPage(env, origin));
  if (p === '/icon.png') return iconResponse();
  if (p === '/robots.txt') return robots(origin);
  if (p === '/sitemap.xml') return cached(req, ctx, 3600, () => sitemap(env, origin));
  if (p === '/privacy') return privacyPage(env, origin);
  if (p === '/health') return json({ ok: true, steam: !!env.STEAM_KEY, ra: !!env.RA_KEY });
  if (p === '/auth/steam') return signInStart(req, url);
  if (p === '/auth/steam/return') return signInReturn(req, env, url);
  let mm;
  if ((mm = p.match(/^\/u\/([a-z0-9]{4,16})$/)) && m === 'GET') return cached(req, ctx, 120, () => profilePage(env, mm[1], origin));
  if ((mm = p.match(/^\/c\/([a-z0-9]{4,16})(?:\/(steam|ra)\/(\d{1,12}))?$/)) && m === 'GET') return cached(req, ctx, 120, () => challengePage(env, mm[1], mm[2], mm[3], origin));
  if ((mm = p.match(/^\/game\/(steam|ra)\/(\d{1,12})$/)) && m === 'GET') return cached(req, ctx, 600, () => gamePage(env, mm[1], mm[2], origin));
  if (p.startsWith('/admin/')) {
    if (!env.ADMIN_KEY || req.headers.get('x-admin-key') !== env.ADMIN_KEY) return fail(403, 'Forbidden');
    const b = await readBody(req);
    if (p === '/admin/highlights') return json(await postHighlights(env, origin, b.dry !== false));
    if (p === '/admin/ban') { await env.DB.prepare('UPDATE users SET banned = ? WHERE steamid = ? OR code = ?').bind(b.banned === false ? 0 : 1, String(b.steamid || ''), String(b.code || '')).run(); return json({ ok: true }); }
    return fail(404, 'Not found');
  }
  if (!p.startsWith('/api/')) return fail(404, 'Not found');
  if (mm = p.match(/^\/api\/profile\/([a-z0-9]{4,16})$/)) { const d = await profileData(env, mm[1]); return d ? json(d) : fail(404, 'Profile not found or private.'); }
  const user = await auth(req, env);
  if (p === '/api/me' && m === 'GET') return json(await me(env, user));
  if (p === '/api/me' && m === 'PATCH') {
    const b = await readBody(req);
    if (typeof b.public === 'boolean') await env.DB.prepare('UPDATE users SET public = ? WHERE id = ?').bind(b.public ? 1 : 0, user.id).run();
    return json(await me(env, await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first()));
  }
  if (p === '/api/me' && m === 'DELETE') return json(await deleteAccount(env, user));
  if (p === '/api/logout' && m === 'POST') { await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(user._session).run(); return json({ ok: true }); }
  if (p === '/api/sync' && m === 'POST') { const b = await readBody(req); return json(await sync(env, user, !!b.force)); }
  if (p === '/api/leaderboard' && m === 'GET') return json(await board(env, user, url));
  if ((mm = p.match(/^\/api\/game\/(steam|ra)\/(\d{1,12})$/)) && m === 'GET') return json(await gameBoard(env, user, mm[1], mm[2], url));
  if (p === '/api/feed' && m === 'GET') return json(await feed(env, user, url));
  if (p === '/api/following' && m === 'GET') return json(await followingList(env, user));
  if (p === '/api/follow' && m === 'POST') return json(await follow(env, user, await readBody(req)));
  if ((mm = p.match(/^\/api\/follow\/([a-z0-9]{4,16})$/)) && m === 'DELETE') {
    await env.DB.prepare('DELETE FROM follows WHERE follower = ? AND followee = (SELECT id FROM users WHERE code = ?)').bind(user.id, mm[1]).run();
    return json({ ok: true });
  }
  if (p === '/api/follow/steam' && m === 'POST') return json(await followSteamFriends(env, user));
  if (p === '/api/ra/link' && m === 'POST') return json(await raLink(env, user, await readBody(req)));
  if (p === '/api/ra/verify' && m === 'POST') return json(await raVerify(env, user));
  if (p === '/api/ra' && m === 'DELETE') return json(await raUnlink(env, user));
  return fail(404, 'Not found');
}

export default {
  async fetch(req, env, ctx) {
    try { return await route(req, env, ctx); }
    catch (e) {
      if (e instanceof HttpError) return fail(e.status, e.message, e.code);
      console.error(e && e.stack || e);
      return fail(500, 'Server error. Try again in a moment.');
    }
  },
  // Daily tidy-up (free plan allows 5 scheduled jobs): old feed items and stale sign-ins.
  async scheduled(evt, env, ctx) {
    if (evt && evt.cron === WEEKLY_CRON) { await postHighlights(env, env.PUBLIC_URL || '', false); return; }
    await env.DB.batch([
      env.DB.prepare('DELETE FROM events WHERE at < ?').bind(sec() - FEED_DAYS * 86400),
      env.DB.prepare('DELETE FROM sessions WHERE used < ?').bind(now() - 180 * 86400e3),   // unused for 6 months
      env.DB.prepare('DELETE FROM budget WHERE day < ?').bind(new Date(Date.now() - 7 * 86400e3).toISOString().slice(0, 10)),
    ]);
  },
};
