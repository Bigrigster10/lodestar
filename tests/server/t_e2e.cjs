// End to end: the real app code (main.js) talking to the real server code (worker) over HTTP,
// with Steam faked and the "web browser" simulated by following the redirects.
process.env.AM_COMM_GAP = '5';
process.env.LODESTAR_STEAM_DIR = require('path').join(__dirname, 'no-steam');   // not there: never look at a real one
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { DatabaseSync } = require('node:sqlite');
const [, , APP, WORKER, SCHEMA] = process.argv;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-')), H = {}, sent = [];
let pass = 0, failn = 0;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); c ? pass++ : failn++; };

/* ---------- fake D1 ---------- */
const sql = new DatabaseSync(':memory:'); sql.exec(fs.readFileSync(SCHEMA, 'utf8'));
const stmt = (q, a = []) => ({ bind: (...x) => stmt(q, x), first: async () => { const r = sql.prepare(q).get(...a); return r ? { ...r } : null; }, all: async () => ({ results: sql.prepare(q).all(...a).map((r) => ({ ...r })) }), run: async () => { sql.prepare(q).run(...a); return {}; } });
const env = { DB: { prepare: (q) => stmt(q), batch: async (l) => { sql.exec('BEGIN'); try { for (const s of l) await s.run(); sql.exec('COMMIT'); } catch (e) { sql.exec('ROLLBACK'); throw e; } } }, STEAM_KEY: 'k' };

/* ---------- fake Steam (the server's outgoing calls) ---------- */
const realFetch = globalThis.fetch;
const steamFetch = async (u, opt = {}) => {
  u = new URL(String(u));
  const J = (b, s = 200) => new Response(JSON.stringify(b), { status: s });
  if (u.href.startsWith('https://steamcommunity.com/openid/login')) return new Response('is_valid:true\n');
  if (u.pathname.includes('GetPlayerSummaries')) return J({ response: { players: [{ personaname: 'Nova', avatarfull: 'https://avatars.steamstatic.com/x.jpg' }] } });
  if (u.pathname.includes('GetOwnedGames')) return J({ response: { games: Array.from({ length: 30 }, (_, i) => ({ appid: 100 + i, name: 'Game ' + i, playtime_forever: 10 + i })) } });
  if (u.pathname.includes('GetPlayerAchievements')) return J({ playerstats: { success: true, gameName: 'Game', achievements: [{ apiname: 'A', achieved: 1, unlocktime: 1700000000 }, { apiname: 'B', achieved: 0 }] } });
  return J({}, 404);
};
// Route by address instead of swapping the global fetch while the server works: the app runs in this same
// process, and its own requests (for example the background sync) must still reach the real server.
const isSteam = (u) => /^https:\/\/([a-z0-9-]+\.)*(steampowered|steamcommunity|steamstatic)\.com\//i.test(String(u && u.url ? u.url : u));
globalThis.fetch = (u, opt) => (isSteam(u) ? steamFetch(u, opt) : realFetch(u, opt));

(async () => {
  const worker = (await import(require('url').pathToFileURL(WORKER).href)).default;
  // Serve the worker on a local port.
  const srv = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await worker.fetch(new Request('http://127.0.0.1:' + srv.address().port + req.url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined, redirect: 'manual' }), env, {});
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const SERVER = 'http://127.0.0.1:' + srv.address().port;

  /* ---------- the app, with a "browser" that follows Steam's sign-in ---------- */
  let opened = null;
  const browser = async (url) => {
    opened = url;
    let r = await realFetch(url, { redirect: 'manual' });            // server -> Steam
    const steam = new URL(r.headers.get('location'));
    const ret = new URL(steam.searchParams.get('openid.return_to'));
    for (const [k, v] of Object.entries({ 'openid.ns': 'http://specs.openid.net/auth/2.0', 'openid.mode': 'id_res', 'openid.op_endpoint': 'https://steamcommunity.com/openid/login',
      'openid.claimed_id': 'https://steamcommunity.com/openid/id/76561198000000042', 'openid.identity': 'https://steamcommunity.com/openid/id/76561198000000042', 'openid.return_to': ret.toString(), 'openid.sig': 's' })) ret.searchParams.set(k, v);
    r = await realFetch(ret, { redirect: 'manual' });                 // Steam -> server
    const done = r.headers.get('location');
    browser.landed = done;
    const page = await realFetch(done);                               // server -> the app on this PC
    browser.page = await page.text();
  };
  const electron = {
    app: { requestSingleInstanceLock: () => true, setName() {}, setPath() {}, on() {}, getPath: () => tmp, commandLine: { appendSwitch() {} }, whenReady: () => new Promise(() => {}), setAppUserModelId() {}, setLoginItemSettings() {}, isPackaged: true, getAppPath: () => '/x', quit() {} },
    ipcMain: { handle: (n, f) => { H[n] = (...a) => f({}, ...a); } }, BrowserWindow: function () { return { webContents: { send: (...a) => sent.push(a) }, on() {}, isDestroyed: () => false }; },
    dialog: {}, shell: { openExternal: (u) => { setTimeout(() => browser(u).catch((e) => console.log('browser error', e)), 10); } },
    safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from('ENC:' + s), decryptString: (b) => b.toString().replace(/^ENC:/, '') },
    Tray: function () {}, Menu: {}, Notification: function () {}, nativeImage: {}, clipboard: {}, screen: {}, session: {},
  };
  const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? electron : orig.call(this, r, ...a); };
  require(APP);
  const call = async (n, ...a) => { const r = await H[n](...a); if (!r.ok) throw new Error(r.error); return r.data; };
  const err = async (n, ...a) => { const r = await H[n](...a); return r.ok ? null : r.error; };

  ok(!(await call('comm-status')).configured, 'not set up until a server address is known');
  ok(/Enter the server address/.test(await err('comm-set-url', 'http://evil.example.com')), 'refuses plain-http server addresses');
  await call('comm-set-url', SERVER);
  let st = await call('comm-status');
  ok(st.configured && !st.signedIn, 'server set, signed out');
  ok(await call('comm-signin') === true, 'sign-in finishes after the browser round trip');
  for (let i = 0; i < 50 && !browser.page; i++) await new Promise((r) => setTimeout(r, 20));
  ok(opened.startsWith(SERVER + '/auth/steam?port=') && /^http:\/\/127\.0\.0\.1:\d+\/done\?state=/.test(browser.landed) && /signed in to Lodestar/.test(browser.page), 'browser went: server → Steam → server → this app');
  const saved = fs.readFileSync(path.join(tmp, 'conn-community.json'), 'utf8');
  ok(JSON.parse(saved).enc && !saved.includes(new URL(browser.landed).searchParams.get('token')), 'token saved encrypted on disk');
  for (let i = 0; i < 500 && !((await call('comm-status')).me || {}).last_sync; i++) await new Promise((r) => setTimeout(r, 30));   // wait for the first sync (slow PCs too)
  st = await call('comm-status');
  ok(st.signedIn && st.me.name === 'Nova' && st.me.unlocked === 30 && st.me.last_sync, 'first sync ran by itself after sign-in (30 games read by the server)');
  const b = await call('comm-board', { board: 'unlocked' });
  ok(b.rows.length === 1 && b.rows[0].me && b.myRank === 1, 'leaderboard through the app');
  const g = await call('comm-game', 'steam', '105');
  ok(g.rows[0].me && g.myRank === 1, 'per-game board through the app');
  ok(/Only Steam and RetroAchievements/.test(await err('comm-game', 'local', 'C:\\x')), 'local games have no board');
  // A second sign-in attempt that is abandoned times out cleanly when cancelled.
  const p2 = H['comm-signin']();
  await new Promise((r) => setTimeout(r, 5));
  await call('comm-signin-cancel');
  ok(/cancel/i.test((await p2).error || ''), 'sign-in can be cancelled');
  await new Promise((r) => setTimeout(r, 200));
  // Server-side sign-out (e.g. account deleted elsewhere) signs the app out.
  sql.prepare('DELETE FROM sessions').run();
  ok(/sign-in expired/i.test(await err('comm-board', {})), 'expired sign-in explained');
  ok(!(await call('comm-status')).signedIn && !fs.existsSync(path.join(tmp, 'conn-community.json')), 'and the app forgets the old token');
  // Sign in again, then delete.
  await call('comm-signin');
  for (let i = 0; i < 50 && !(await call('comm-status')).me; i++) await new Promise((r) => setTimeout(r, 30));
  await new Promise((r) => setTimeout(r, 300));
  ok(await call('comm-delete') === true && !sql.prepare('SELECT 1 FROM users').get(), 'delete account from the app removes it on the server');
  ok(!(await call('comm-status')).signedIn, 'signed out after delete');
  srv.close();
  console.log(`\n${pass} passed, ${failn} failed`);
  process.exit(failn ? 1 : 0);
})();
