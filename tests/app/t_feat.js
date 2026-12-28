process.env.AM_DIP_MS = '1'; process.env.AM_SGDB_GAP = '5'; process.env.AM_SYNC_GAP = '5'; process.env.AM_PLAY_MS = '120'; process.env.AM_FAST_MS = '100'; process.env.AM_LOCAL_MS = '999999';
process.env.LODESTAR_STEAM_DIR = require('path').join(__dirname, 'no-steam');   // not there: never look at a real one
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'am-')), H = {}, notes = [], sent = [], wins = [];
process.env.APPDATA = path.join(tmp, 'appdata'); fs.mkdirSync(process.env.APPDATA, { recursive: true });
delete process.env.LOCALAPPDATA; delete process.env.PROGRAMDATA; delete process.env.PUBLIC; process.env.USERPROFILE = tmp;
class N extends EE { constructor(o) { super(); this.o = o; } show() { notes.push(this.o); } static isSupported() { return true; } }
function BW(opts) {
  const w = { opts, bounds: null, shown: 0, focused: false, visible: true, sends: [], destroyed: false,
    webContents: { send: (...a) => { (opts.transparent ? w.sends : sent).push(a); }, isLoading: () => false, once() {} },
    on() {}, loadFile() {}, show() {}, focus() {}, hide() { w.visible = false; }, isMinimized: () => false, isDestroyed: () => false,
    isVisible: () => w.visible, isFocused: () => w.focused, setAlwaysOnTop() {}, setIgnoreMouseEvents() {}, setBounds(b) { w.bounds = b; }, showInactive() { w.shown++; } };
  wins.push(w); return w;
}
let clipImg = null, saveTo = null;
const electron = {
  app: { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName() {}, setPath() {}, on() {}, getPath: (k) => tmp, whenReady: () => Promise.resolve(), setAppUserModelId() {}, setLoginItemSettings() {}, isPackaged: true, getAppPath: () => '/x', quit() {} },
  ipcMain: { handle: (n, f) => { H[n] = (...a) => f({}, ...a); } }, BrowserWindow: BW,
  dialog: { showSaveDialog: async () => ({ canceled: false, filePath: saveTo }), showOpenDialog: async () => ({ canceled: true }) },
  shell: { openExternal: async (u) => { electron._opened = u; } },
  safeStorage: { isEncryptionAvailable: () => false }, Tray: function () { this.setToolTip = () => {}; this.on = () => {}; this.setContextMenu = () => {}; },
  Menu: { buildFromTemplate: (t) => t }, Notification: N, nativeImage: { createFromPath: () => ({ resize: () => ({}) }), createFromDataURL: (u) => ({ isEmpty: () => !/^data:image/.test(u), toPNG: () => Buffer.from('PNG') }) },
  clipboard: { writeText() {}, writeImage: (i) => { clipImg = i; } }, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
};
let procs = '';
// Fake Discord app listening on its local socket
process.env.XDG_RUNTIME_DIR = tmp; process.env.LODESTAR_DISCORD_ID = '123456';
// A private pipe/socket for this test run, so the real Discord (if it is open) is never touched.
const dpipe = process.platform === 'win32' ? `\\\\?\\pipe\\lodestar-test-${process.pid}-discord-ipc-` : path.join(tmp, 'discord-ipc-');
process.env.LODESTAR_DISCORD_PIPE = dpipe;
const dframes = []; let dconns = 0;
require('net').createServer((c) => { dconns++; let buf = Buffer.alloc(0);
  c.on('data', (d) => { buf = Buffer.concat([buf, d]); while (buf.length >= 8) { const op = buf.readUInt32LE(0), len = buf.readUInt32LE(4); if (buf.length < 8 + len) break; const m = JSON.parse(buf.slice(8, 8 + len)); buf = buf.slice(8 + len); dframes.push([op, m]);
    if (op === 0) { const j = Buffer.from(JSON.stringify({ cmd: 'DISPATCH', evt: 'READY', data: { v: 1 } })), h = Buffer.alloc(8); h.writeUInt32LE(1, 0); h.writeUInt32LE(j.length, 4); c.write(Buffer.concat([h, j])); } } });
}).listen(dpipe + '0');
const cp = { ...require('child_process'), execFile: (c, a, o, cb) => cb(null, procs), spawn: () => { const c = new EE(); c.unref = () => {}; process.nextTick(() => c.emit('spawn')); return c; } };
const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? electron : r === 'child_process' ? cp : orig.call(this, r, ...a); };
const J = (o, s = 200) => ({ ok: s < 400, status: s, headers: { get: () => 'image/png' }, text: async () => JSON.stringify(o), arrayBuffer: async () => new TextEncoder().encode('IMG').buffer });
let ra2 = false;
global.fetch = async (u) => { u = String(u);
  if (/GetGlobalAchievementPercentagesForApp.*gameid=(500|10)/.test(u)) return J({ achievementpercentages: { achievements: [{ name: 'A', percent: '62.44' }, { name: 'B', percent: 0.73 }] } });
  if (/GetOwnedGames/.test(u)) return J({ response: { games: [{ appid: 10, name: 'CS', playtime_forever: 120, rtime_last_played: 1700000000 }, { appid: 20, name: 'Unplayed', playtime_forever: 0 }, { appid: 30, name: 'NoStats', playtime_forever: 5 }] } });
  if (/GetSchemaForGame.*appid=10/.test(u)) return J({ game: { gameName: 'CS', availableGameStats: { achievements: [{ name: 'A', displayName: 'First' }, { name: 'B', displayName: 'Second' }] } } });
  if (/GetPlayerAchievements.*appid=10/.test(u)) return J({ playerstats: { achievements: [{ apiname: 'A', achieved: 1, unlocktime: 1700000100 }, { apiname: 'B', achieved: 0 }] } });
  if (/GetSchemaForGame|GetPlayerAchievements|GetGlobal/.test(u)) return J({ playerstats: { success: false, error: 'Requested app has no stats' } });
  if (/ResolveVanity/.test(u)) return J({ response: { success: 1, steamid: '76561190000000001' } });
  if (/API_GetUserCompletionProgress/.test(u)) return J({ Total: 1, Results: [{ GameID: 7, Title: 'Sonic', ConsoleName: 'MD', MaxPossible: 4, NumAwarded: 2, MostRecentAwardedDate: '2024-05-01T00:00:00+00:00' }] });
  if (/API_GetGameInfoAndUserProgress/.test(u)) return J({ Title: 'Sonic', NumDistinctPlayers: 200, Achievements: { 1: { ID: 1, Title: 'Rings', BadgeName: '1', NumAwarded: 150, DisplayOrder: 0, DateEarned: '2024-05-01 00:00:00' }, 2: { ID: 2, Title: 'Rare', BadgeName: '2', NumAwarded: 3, DisplayOrder: 1, ...(ra2 ? { DateEarned: '2024-06-01 00:00:00' } : {}) } } });
  if (/cdn2\.steamgriddb\.com/.test(u)) return J({});
  return J({}, 404);
};
require(require('path').join(__dirname, '..', '..', 'main.js'));
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const w = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof c === 'string' ? c : JSON.stringify(c)); };
const call = async (n, ...a) => { const r = await H[n](...a); if (r && r.ok === false) throw new Error(r.error); return r && 'data' in r ? r.data : r; };
(async () => {
  await sleep(50);
  const libd = path.join(tmp, 'lib');
  // local game with app id 500, emulator folder bin/x64 and a duplicate root at the top
  w(libd + '/Rogue/Rogue.exe', 'x'); w(libd + '/Rogue/steam_appid.txt', '500');
  w(libd + '/Rogue/bin/x64/steam_settings/achievements.json', [{ name: 'A', displayName: 'Alpha' }, { name: 'B', displayName: 'Beta' }]);
  w(libd + '/Rogue/bin/x64/steam_appid.txt', '500'); w(libd + '/Rogue/bin/x64/RogueGame.exe', 'x');
  w(process.env.APPDATA + '/GSE Saves/500/achievements.json', { A: { earned: true, earned_time: 1700000500 } });
  await call('set-dirs', [libd]); await sleep(60);
  await call('scan', libd); await sleep(200);   // queues rarity fetch
  // less progress than before has to be seen a few times before it counts (see t_hiccup)
  const reset = async (to) => { w(process.env.APPDATA + '/GSE Saves/500/achievements.json', to); for (let i = 0; i < 4; i++) { await call('set-dirs', [libd]); await sleep(60); } };
  const g = (await call('scan', libd))[0];
  ok(g.achievements[0].rarity === 62.4 && g.achievements[1].rarity === 0.7, 'local game gets Steam global rarity: ' + g.achievements.map((a) => a.rarity));
  await sleep(150); // let trackLocal from set-dirs + record finish
  H['set-dirs']([libd]); await sleep(150);
  let L = await call('library');
  const locals = L.games.filter((e) => e.source === 'local');
  ok(locals.length === 1 && locals[0].earned === 1 && locals[0].appId === '500', 'library has the local game once (duplicate folder collapsed)');
  // playtime + now playing
  procs = '"System","4","Services"\n"RogueGame.exe","1234","Console"\n';
  await sleep(0);
  const mainMod = null;
  // trigger trackPlaying via internal timer is slow; call through the exported timers by waiting? use env-less path: invoke twice via setInterval replacement
  ok(true, '(playtime checked below)');
  await sleep(500);
  L = await call('library');
  const root = locals[0].gid;
  ok(L.playing.includes(root) && L.playtime[root] && L.playtime[root].secs > 0, 'running RogueGame.exe detected: playing now + playtime ' + (L.playtime[root] && L.playtime[root].secs.toFixed(2)) + 's');
  ok(sent.some((x) => x[1].source === 'playing'), 'window told the game started');
  await sleep(200);
  const acts = dframes.filter(([op, m]) => op === 1 && m.cmd === 'SET_ACTIVITY');
  const hs = dframes.find(([op]) => op === 0);
  const a = acts.length && acts[acts.length - 1][1].args.activity;
  ok(hs && hs[1].client_id === '123456' && a && /Rogue/.test(a.details) && a.state === '1 of 2 achievements, 50%' && a.assets.large_image === 'lodestar' && a.timestamps.start > 0, 'Discord status shows the game and progress: ' + (a && a.details + ' | ' + a.state));
  ok(!a.buttons, 'no "Get Lodestar" button until a community server is set');
  await call('prefs-set', { discordStatus: false }); await sleep(100);
  const last = dframes.filter(([op, m]) => op === 1).pop();
  ok(last && last[1].args.activity === null, 'turning Discord status off clears it');
  await call('prefs-set', { discordStatus: true }); await sleep(200);
  // while playing, a new unlock is noticed within a fraction of a second
  wins[0].focused = false;
  w(process.env.APPDATA + '/GSE Saves/500/achievements.json', { A: { earned: true, earned_time: 1700000500 }, B: { earned: true, earned_time: 1763000001 } });
  await sleep(350);
  const ov0 = wins.find((x) => x.opts.transparent);
  ok(ov0 && ov0.shown >= 1, 'mid-game unlock popped up fast (no 10 s wait)');
  await reset({ A: { earned: true, earned_time: 1700000500 } });
  procs = '"System","4"\n'; await sleep(400);
  L = await call('library'); ok(!L.playing.length, 'closing the game clears playing now');
  ok(dframes.filter(([op]) => op === 1).pop()[1].args.activity === null && dconns === 1, 'closing the game clears the Discord status (one connection reused)');
  if (ov0) { ov0.shown = 0; ov0.sends.length = 0; }
  // connect Steam -> background sync
  await call('prov-connect', 'steam', { key: 'K', profile: 'me' }); await sleep(2200);
  L = await call('library');
  const st = L.games.find((e) => e.key === 'steam:10');
  ok(st && st.earned === 1 && st.total === 2 && st.achievements[1].rarity === 0.7 && st.last === 1700000000, 'Steam library sync recorded played game with rarity + last played');
  const un = L.games.find((e) => e.key === 'steam:20'), bare = L.games.find((e) => e.key === 'steam:30');
  ok(un && un.played === false && un.achievements === null && bare && bare.played && !bare.total, 'unplayed and stat-less games are listed, as what they are');
  // RetroAchievements: list summaries + detailed rarity
  const raList = (await call('prov-connect', 'ra', { user: 'u', key: 'k' })).games;
  ok(raList[0].last === Date.parse('2024-05-01T00:00:00Z') / 1000, 'RA game list carries last-unlock time');
  L = await call('library'); ok(L.games.find((e) => e.key === 'ra:7').earned === 2 && L.games.find((e) => e.key === 'ra:7').achievements === null, 'RA summary recorded without details');
  const rg = await call('prov-game', 'ra', '7');
  ok(rg.achievements[0].rarity === 75 && rg.achievements[1].rarity === 1.5, 'RA rarity from players who have it');
  L = await call('library'); ok(L.games.find((e) => e.key === 'ra:7').achievements.length === 2, 'opening an RA game stores its details');
  // prefs
  let P = await call('prefs-get'); ok(P.accent === 'gold' && P.notifyStyle === 'overlay' && P.notify === true, 'default prefs');
  await call('prefs-set', { accent: 'emerald', chase: { 'local:x|A': { chase: true } }, notify: true, soundFile: 'C:/evil.exe', bogus: 1 });
  P = await call('prefs-get'); ok(P.accent === 'emerald' && P.chase['local:x|A'] && !P.soundFile && !('bogus' in P), 'prefs saved, unknown keys and soundFile ignored');
  // overlay popup on new unlock in background (app not focused)
  wins[0].focused = false;
  w(process.env.APPDATA + '/GSE Saves/500/achievements.json', { A: { earned: true, earned_time: 1700000500 }, B: { earned: true, earned_time: 1763000000 } });
  H['set-dirs']([libd]); await sleep(200);
  const ov = wins.find((x) => x.opts.transparent);
  ok(ov && ov.shown >= 1 && ov.sends[0][1].items[0].name === 'Beta' && ov.sends[0][1].items[0].rarity === 0.7 && /chime\.wav$/.test(ov.sends[0][1].sound), 'overlay pops over the game with rarity + chime');
  ok(ov.bounds.x === 1920 - 420 - 24 && ov.bounds.y + ov.bounds.height === 1040 - 24, 'overlay placed bottom-right');
  ok(!notes.some((n) => /Beta/.test(n.title)), 'Windows notification not used in overlay mode');
  await call('prefs-set', { notifyStyle: 'windows' });
  await reset({});
  w(process.env.APPDATA + '/GSE Saves/500/achievements.json', { A: { earned: true } }); H['set-dirs']([libd]); await sleep(150);
  ok(notes.some((n) => /Alpha/.test(n.title)) && ov.shown === 1, 'windows style uses Windows notifications only');
  // RA unlock while focused: no overlay (app celebrates itself)
  await call('prefs-set', { notifyStyle: 'both' }); wins[0].focused = true; wins[0].visible = true;
  await call('test-overlay'); ok(ov.shown === 2, 'Test popup button works');
  // sounds: one per unlock, and each kind can be off
  const unlock = async (prefs, got) => { await call('prefs-set', prefs); await reset({}); w(process.env.APPDATA + '/GSE Saves/500/achievements.json', {}); H['set-dirs']([libd]); await sleep(150); wins[0].focused = false; notes.length = 0; ov.sends.length = 0; w(process.env.APPDATA + '/GSE Saves/500/achievements.json', got); H['set-dirs']([libd]); await sleep(200); return [ov.sends.filter((x) => x[0] === 'show').map((x) => !!x[1].sound), notes.map((n) => !!n.silent)]; };
  const two = { A: { earned: true }, B: { earned: true } }, is = async (p, want, what) => { const r = JSON.stringify(await unlock(p, two)); ok(r === JSON.stringify(want), `${what} ${r}`); };
  await is({ notifyStyle: 'both', sound: 'chime' }, [[true], [true, true]], 'popup and Windows notifications: only the chime is heard');
  await is({ notifyStyle: 'both', sound: 'none' }, [[false], [true, true]], 'with the sound off, neither makes one');
  await is({ notifyStyle: 'windows', sound: 'chime' }, [[], [false, true]], 'only Windows notifications: two at once, one sound');
  await is({ notifyStyle: 'windows', sound: 'none' }, [[], [true, true]], 'and none with the sound off');
  await is({ notifyStyle: 'windows', sound: 'chime', sndWin: false }, [[], [false, true]], 'the switch for other notifications leaves achievements alone');
  await call('prefs-set', { notifyStyle: 'both' }); wins[0].focused = true;
  // export
  saveTo = path.join(tmp, 'out.csv'); const out = await call('export', 'csv');
  const csv = fs.readFileSync(out, 'utf8');
  ok(/^\ufeffSource,Game/.test(csv) && /Steam,CS,10,A,First,,yes,2023-11-14/.test(csv) && /RetroAchievements,Sonic/.test(csv) && /Local,Rogue/.test(csv), 'CSV export has every source');
  saveTo = path.join(tmp, 'out.json'); await call('export', 'json'); ok(JSON.parse(fs.readFileSync(saveTo, 'utf8')).games.length >= 3, 'JSON export');
  // image + share
  ok((await call('image-data', 'https://evil.example.com/x.png')) === null, 'image fetch refuses unknown hosts');
  ok(/^data:image\/png;base64,/.test(await call('image-data', 'https://cdn2.steamgriddb.com/grid/a.png')), 'image fetch allows SteamGridDB');
  ok((await call('image-data', 'file:///etc/passwd')) === null, 'image fetch refuses files outside your folders');
  saveTo = path.join(tmp, 'share.png'); const sp = await call('save-png', 'data:image/png;base64,AAAA', 'My: Game?');
  ok(sp.copied && clipImg && fs.existsSync(saveTo), 'share image saved + copied');
  // guide link allowed, others not
  await call('open-external', 'https://www.google.com/search?q=x'); ok(electron._opened === 'https://www.google.com/search?q=x', 'guide search opens');
  { const i = await call('app-info'), a = (i.data || i).site; ok(a === 'https://bigrigster10.github.io/lodestar', 'the pictures you share say where to get Lodestar: ' + a); }
  electron._opened = null; await call('open-external', 'https://ko-fi.com/righismith'); ok(electron._opened === 'https://ko-fi.com/righismith', 'the tip page opens'); electron._opened = null; await call('open-external', 'https://ko-fi.com/someoneelse'); ok(electron._opened === null, 'only that one'); await call('prefs-set', { tip: { done: true } }); ok((await call('prefs-get')).tip.done === true, 'it remembers that it asked');
  await call('open-external', 'https://evil.com/'); ok(electron._opened === null, 'other links blocked');
  // disconnect prunes library
  await call('prov-disconnect', 'ra'); L = await call('library'); ok(!L.games.some((e) => e.source === 'ra'), 'disconnecting a source removes it from the library');
  await call('set-dirs', []); await sleep(50); L = await call('library'); ok(!L.games.some((e) => e.source === 'local'), 'removing folders removes local games');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('ERR', e.stack); process.exit(1); });
