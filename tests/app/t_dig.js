process.env.AM_SGDB_GAP = '5'; process.env.AM_LOCAL_MS = '999999'; process.env.AM_ONLINE_MS = '999999'; process.env.AM_PLAY_MS = '999999'; process.env.AM_EMU_MS = '999999'; process.env.AM_EMU_FAST_MS = '999999';
process.env.LODESTAR_STEAM_DIR = require('path').join(__dirname, 'no-steam');   // not there: never look at a real one
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'am-')), H = {}, sent = [];
process.env.APPDATA = path.join(tmp, 'Roaming'); process.env.LOCALAPPDATA = path.join(tmp, 'Local'); process.env.USERPROFILE = path.join(tmp, 'me'); delete process.env.PROGRAMDATA; delete process.env.PUBLIC;
for (const d of [process.env.APPDATA, process.env.LOCALAPPDATA, process.env.USERPROFILE]) fs.mkdirSync(d, { recursive: true });
const win = { webContents: { send: (...a) => sent.push(a), isLoading: () => false }, on() {}, loadFile() {}, isDestroyed: () => false, isVisible: () => true, isFocused: () => true, hide() {}, show() {}, focus() {}, isMinimized: () => false };
const electron = { app: { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName() {}, setPath() {}, on() {}, getPath: () => tmp, whenReady: () => Promise.resolve(), setAppUserModelId() {}, setLoginItemSettings() {}, isPackaged: true },
  ipcMain: { handle: (n, f) => { H[n] = (...a) => f({}, ...a); } }, BrowserWindow: function () { return win; }, dialog: {}, shell: {}, safeStorage: { isEncryptionAvailable: () => false },
  Tray: function () { this.setToolTip = () => {}; this.on = () => {}; this.setContextMenu = () => {}; }, Menu: { buildFromTemplate: (t) => t },
  Notification: class extends EE { static isSupported() { return false; } }, nativeImage: { createFromPath: () => ({ resize: () => ({}) }) }, clipboard: {}, screen: {} };
const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? electron : orig.call(this, r, ...a); };
const searches = [];
const J = (o, s = 200) => ({ ok: s < 400, status: s, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(o) });
global.fetch = async (u) => { u = String(u);
  if (/storesearch/.test(u)) { searches.push(decodeURIComponent(u.split('term=')[1])); if (/Digging/i.test(u)) return J({ total: 2, items: [{ type: 'app', id: 9999, name: 'A Game About Digging A Hole Demo' }, { type: 'app', id: 2904890, name: 'A Game About Digging A Hole' }] }); return J({ total: 1, items: [{ type: 'app', id: 1, name: 'Something Else Entirely' }] }); }
  if (/GetSchemaForGame.*appid=2904890/.test(u)) return J({ game: { availableGameStats: { achievements: [{ name: 'ACH_DIG_10', displayName: 'Ten Meters Down', description: 'Dig 10 m', icon: 'https://cdn.steamstatic.com/i.jpg', icongray: 'https://cdn.steamstatic.com/g.jpg' }, { name: 'ACH_GOLD', displayName: 'Gold Rush', description: 'Find gold' }, { name: 'ACH_END', displayName: 'The Bottom', description: 'Reach the bottom', hidden: 1 }] } } });
  if (/GetGlobalAchievementPercentages.*gameid=2904890/.test(u)) return J({ achievementpercentages: { achievements: [{ name: 'ACH_DIG_10', percent: '81.5' }, { name: 'ACH_GOLD', percent: '40.1' }, { name: 'ACH_END', percent: '12.3' }] } });
  if (/GetOwnedGames/.test(u)) return J({ response: { games: [{ appid: 1, name: 'x', playtime_forever: 0 }] } });
  return J({}, 404);
};
require(require('path').join(__dirname, '..', '..', 'main.js'));
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const w = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); };
const call = async (n, ...a) => { const r = await H[n](...a); if (r && r.ok === false) throw new Error(r.error); return r && 'data' in r ? r.data : r; };
(async () => {
  await sleep(30);
  const lib = path.join(tmp, 'Games'), wrap = path.join(lib, 'A-Game-About-Digging-A-Hole-SteamRIP.com'), game = path.join(wrap, 'A Game About Digging A Hole');
  const dllDir = path.join(game, 'Engine', 'Binaries', 'ThirdParty', 'Steamworks', 'Steamv153', 'Win64');
  w(path.join(dllDir, 'steam_api64.dll'), 'x'); w(path.join(game, 'AGameAboutDiggingAHole.exe'), 'x');
  w(path.join(process.env.APPDATA, 'Goldberg SteamEmu Saves', '2904890', 'achievements.json'), JSON.stringify({ ACH_DIG_10: { earned: true, earned_time: 1763500000 }, ACH_GOLD: { earned: false, earned_time: 0 } }));
  // a normal Steam game with just the DLL and no emulator saves must stay hidden
  w(path.join(lib, 'Normal Steam Game', 'steam_api64.dll'), 'x');

  // ---- Case 1: SteamConfig.ini WITHOUT an App ID (needs the Steam store lookup), game folder added directly like in the report
  w(path.join(dllDir, 'SteamConfig.ini'), '[Settings]\nLanguage=english\n');
  await call('set-dirs', [game]); await sleep(30);
  let g = await call('scan', game); await sleep(200);   // first pass queues the store lookup
  g = (await call('scan', game))[0];
  ok(g && g.name === 'A Game About Digging A Hole', 'found + named from the folder (not "Steamv153"/"Win64"): ' + (g && g.name));
  ok(g && g.appId === '2904890' && /Steam store name match/.test(g.appIdFrom), 'App ID worked out from the Steam store (exact match, demo ignored): ' + (g && g.appId));
  ok(g && /Goldberg SteamEmu Saves[\\/]2904890[\\/]achievements\.json$/.test(g.progressFile) && g.achievements.filter((a) => a.earned).length === 1, 'progress read from Goldberg SteamEmu Saves\\2904890');
  ok(g && g.achievements[0].name === 'Dig 10' && /Connect the Steam tab/.test(g.achievements[0].desc), 'without Steam: readable internal names + a hint');
  ok(searches.length === 1, 'store looked up once (cached): ' + searches.join(' | '));
  // ---- report explains it
  const rep = await call('scan-report');
  ok(/Possible game folders found: 1/.test(rep) && /App ID: 2904890 \(from Steam store name match/.test(rep) && /Goldberg SteamEmu Saves/.test(rep) && !/Normal Steam Game/.test(rep.split('Folders with steam_api')[0]), 'scan report shows the game, its App ID source and progress');
  // ---- Steam connected: real names, descriptions, icons, rarity
  await call('prov-connect', 'steam', { key: 'K', profile: '76561190000000001' }).catch(() => {});
  await call('scan', game); await sleep(250);
  g = (await call('scan', game))[0];
  ok(g && g.defsFrom === 'Steam schema' && g.achievements.length === 3 && g.achievements[0].name === 'Ten Meters Down' && g.achievements[0].earned && g.achievements[2].hidden, 'with Steam: real names, all 3 achievements (incl. hidden)');
  await sleep(150); g = (await call('scan', game))[0];
  ok(g && g.achievements[0].rarity === 81.5, 'rarity filled in');

  // ---- Case 2: SteamConfig.ini WITH an App ID, added as a library folder, release wrapper folder name
  w(path.join(dllDir, 'SteamConfig.ini'), '[Settings]\nAppId = 2904890\nLanguage=english\n');
  await call('set-dirs', [lib]); await sleep(30);
  const all = await call('scan', lib);
  const g2 = all.find((x) => x.appId === '2904890');
  ok(g2 && g2.appIdFrom === 'SteamConfig.ini' && g2.name === 'A Game About Digging A Hole', 'library folder: App ID from SteamConfig.ini, name skips the "-SteamRIP.com" wrapper: ' + (g2 && g2.name));
  ok(all.length === 1, 'plain Steam-DLL folder with no saves is not listed (' + all.map((x) => x.name).join(', ') + ')');
  // ---- name cleanup on its own (wrapper folder only)
  fs.renameSync(game, path.join(lib, 'tmpgame')); fs.rmSync(wrap, { recursive: true }); fs.renameSync(path.join(lib, 'tmpgame'), path.join(lib, 'A-Game-About-Digging-A-Hole-SteamRIP.com'));
  const g3 = (await call('scan', lib)).find((x) => x.appId === '2904890');
  ok(g3 && g3.name === 'A Game About Digging A Hole', 'single release folder "A-Game-About-Digging-A-Hole-SteamRIP.com" → "A Game About Digging A Hole"');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('ERR', e.stack); process.exit(1); });
