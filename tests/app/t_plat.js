process.env.AM_SGDB_GAP = '5'; process.env.AM_EPIC_WAIT = '5'; process.env.AM_LOCAL_MS = '999999'; process.env.AM_ONLINE_MS = '150'; process.env.AM_PLAY_MS = '999999';
process.env.LODESTAR_STEAM_DIR = require('path').join(__dirname, 'no-steam');   // not there: never look at a real one
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'am-')), H = {}, sent = [];
process.env.APPDATA = tmp; process.env.USERPROFILE = tmp; delete process.env.LOCALAPPDATA; delete process.env.PROGRAMDATA;
const win = { webContents: { send: (...a) => sent.push(a), isLoading: () => false }, on() {}, loadFile() {}, isDestroyed: () => false, isVisible: () => true, isFocused: () => true, hide() {}, show() {}, focus() {}, isMinimized: () => false };
let dbgListeners = [], epicProfileData = null, epicProgressErr = false;
let epicTitle = 'Epic Games Store | store.epicgames.com', epicShown = 0, epicLoaded = null, epicJs = [];
function makeEpicWin(o) {
  const w = { o, visible: false, on() {}, isDestroyed: () => false, isVisible: () => w.visible, show() { w.visible = true; epicShown++; }, focus() {}, hide() { w.visible = false; },
    page: {},
    loadURL: async (u) => { epicLoaded = u; w.page = {}; if (/\/u\//.test(u) && epicProfileData) w.page.__REACT_QUERY_INITIAL_QUERIES__ = { queries: [{ queryKey: ['playerProfilePrivate', ['epicAccountId', 'x'], 'hash'], state: { status: 'success', data: epicProfileData } }] }; },
    webContents: { isLoading: () => false, setWindowOpenHandler() {}, on() {}, reload() {},
      executeJavaScript: async (code) => {
        epicJs.push(code);
        if (/document\.title/.test(code)) return epicTitle;
        const doc = { scripts: [] };
        const f = (u, o) => global.fetch('https://store.epicgames.com' + u, o);
        return new Function('window', 'document', 'fetch', 'return ' + code)(w.page, doc, f);
      } } };
  return w;
}
const electron = { app: { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName() {}, setPath() {}, on() {}, getPath: () => tmp, whenReady: () => Promise.resolve(), setAppUserModelId() {}, setLoginItemSettings() {}, isPackaged: true },
  ipcMain: { handle: (n, f) => { H[n] = (...a) => f({}, ...a); } }, BrowserWindow: function (o) { return o && o.webPreferences && o.webPreferences.session ? makeEpicWin(o) : win; }, session: { fromPartition: () => ({ setUserAgent(ua) { electron._ua = ua; } }) }, dialog: {}, shell: { openExternal: async (u) => { electron._opened = u; } },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from('ENC' + Buffer.from(s).toString('base64')), decryptString: (b) => Buffer.from(b.toString().slice(3), 'base64').toString() },
  Tray: function () { this.setToolTip = () => {}; this.on = () => {}; this.setContextMenu = () => {}; }, Menu: { buildFromTemplate: (t) => t },
  Notification: class extends EE { static isSupported() { return false; } }, nativeImage: { createFromPath: () => ({ resize: () => ({}) }) }, clipboard: {}, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 100, height: 100 } }) } };
const psnCalls = []; let refreshes = 0, psnEarned2 = false;
const psnMock = {
  exchangeNpssoForAccessCode: async (n) => { psnCalls.push(['npsso', n]); if (n.startsWith('BAD')) throw new Error('There was a problem retrieving your PSN access code'); return 'v3.CODE'; },
  exchangeAccessCodeForAuthTokens: async () => ({ accessToken: 'AT1', expiresIn: -1, refreshToken: 'RT1', refreshTokenExpiresIn: 5184000 }),
  exchangeRefreshTokenForAuthTokens: async (rt) => { refreshes++; psnCalls.push(['refresh', rt]); return { accessToken: 'AT2', expiresIn: 3600, refreshToken: 'RT2', refreshTokenExpiresIn: 5184000 }; },
  getUserTitles: async (auth, who, o) => { psnCalls.push(['titles', auth.accessToken, who]); return { totalItemCount: 1, trophyTitles: [{ npServiceName: 'trophy', npCommunicationId: 'NPWR01234_00', trophyTitleName: 'Bloodborne', trophyTitleIconUrl: 'https://image.api.playstation.com/x.png', trophyTitlePlatform: 'PS4', definedTrophies: { bronze: 2, silver: 1, gold: 0, platinum: 1 }, earnedTrophies: { bronze: 1, silver: 0, gold: 0, platinum: 0 }, lastUpdatedDateTime: '2025-02-01T10:00:00Z' }] }; },
  getTitleTrophies: async (a, c, g, o) => { psnCalls.push(['defs', c, o.npServiceName]); return { trophies: [{ trophyId: 0, trophyType: 'platinum', trophyName: 'Bloodborne', trophyDetail: 'All trophies', trophyIconUrl: 'https://psnobj.prod.dl.playstation.net/p.png' }, { trophyId: 1, trophyType: 'bronze', trophyName: 'Yharnam', trophyDetail: 'Arrive', trophyHidden: false }, { trophyId: 2, trophyType: 'silver', trophyName: 'Secret', trophyHidden: true }] }; },
  getUserTrophiesEarnedForTitle: async (a, who, c) => ({ trophies: [{ trophyId: 0, earned: false, trophyEarnedRate: '4.5' }, { trophyId: 1, earned: true, earnedDateTime: '2025-02-01T09:00:00Z', trophyEarnedRate: '88.1' }, { trophyId: 2, earned: psnEarned2, earnedDateTime: '2025-03-01T09:00:00Z', trophyEarnedRate: '20.0' }] }),
};
const orig = Module._load; Module._load = function (r, ...a) { if (r === 'electron') return electron; if (r === 'psn-api') return psnMock; return orig.call(this, r, ...a); };
const J = (o, s = 200) => ({ ok: s < 400, status: s, headers: { get: () => 'application/json' }, text: async () => (typeof o === 'string' ? o : JSON.stringify(o)) });
const xblHits = []; const epicOps = []; let epicBlock = false, xbAch2 = false, xbMode = 'normal';
global.fetch = async (u, opt = {}) => { u = String(u);
  if (u.startsWith('https://xbl.io/')) {
    xblHits.push(u); const hk = Object.keys(opt.headers || {}).filter((k) => /^x-authorization$/i.test(k)); if (hk.length !== 1 || opt.headers[hk[0]] !== 'GOODKEY') return J({ error: 'no' }, 401);
    if (u.endsWith('/account')) {
      if (xbMode === 'wrapped') return J({ content: { profileUsers: [{ id: '2533274800000000', settings: [{ id: 'Gamertag', value: 'MasterChief' }] }] }, code: 200 });
      if (xbMode === 'noaccount') return J({});
      if (xbMode === 'broken') return J({ something: 'weird', key: 'GOODKEY' });
      return J({ profileUsers: [{ id: '2533274800000000', settings: [{ id: 'Gamertag', value: 'MasterChief' }] }] });
    }
    if (u.endsWith('/achievements') && xbMode === 'more') return J({ titles: [
      { titleId: 1297287300, name: 'Fable II', devices: ['XboxOne', 'XboxSeries'], achievement: { currentAchievements: 2, totalAchievements: 50, sourceVersion: 1 }, titleHistory: { lastTimePlayed: '2024-01-01T00:00:00Z' } },
      { titleId: 1297287400, name: 'Old Zero', devices: ['Xbox360'], achievement: { currentAchievements: 4, totalAchievements: 0, currentGamerscore: 100 }, titleHistory: { lastTimePlayed: '2012-01-01T00:00:00Z' } },
      { titleId: 1297287500, name: 'Mislabeled', devices: ['XboxOne', 'PC'], achievement: { currentAchievements: 1, totalAchievements: 10, sourceVersion: 2 }, titleHistory: { lastTimePlayed: '2023-01-01T00:00:00Z' } },
      { titleId: 555, name: 'Gears 5', devices: ['XboxOne', 'PC'], achievement: { currentAchievements: 3, totalAchievements: 4, sourceVersion: 2 }, titleHistory: { lastTimePlayed: '2025-01-01T00:00:00Z' } }],
      pagingInfo: { continuationToken: 'T2' } });
    if (/\/achievements\?continuationToken=T2$/.test(u)) return J({ titles: [{ titleId: 777, name: 'Page Two Game', devices: ['PC'], achievement: { currentAchievements: 1, totalAchievements: 5, sourceVersion: 2 }, titleHistory: { lastTimePlayed: '2022-01-01T00:00:00Z' } }], pagingInfo: { continuationToken: null } });
    if (/x360\/2533274800000000\/title\/1297287300$/.test(u)) return J({ achievements: [{ id: 1, name: 'A', unlocked: true, timeUnlocked: '2009-01-01T00:00:00Z' }, { id: 2, name: 'B', unlocked: true }, { id: 3, name: 'C', unlocked: false }] });
    if (/x360\/2533274800000000\/title\/1297287400$/.test(u)) return J({ achievements: [1, 2, 3, 4, 5].map((id) => ({ id, name: 'Z' + id, unlocked: id < 5 })) });
    if (/x360\/2533274800000000\/title\/1297287500$/.test(u)) return J({ achievements: [{ id: 1, name: 'Real', unlocked: true }, { id: 2, name: 'Two', unlocked: false }] });
    if (/player\/2533274800000000\/1297287500$/.test(u)) return J({ achievements: [] });
    if (/player\/2533274800000000\/555$/.test(u)) return J({ achievements: [{ id: '1', name: 'P1', progressState: 'Achieved' }, { id: '2', name: 'P2', progressState: 'Achieved' }], pagingInfo: { continuationToken: 'NX', totalRecords: 4 } });
    if (/player\/2533274800000000\/555\?continuationToken=NX$/.test(u)) return J({ achievements: [{ id: '3', name: 'P3', progressState: 'Achieved' }, { id: '4', name: 'P4', progressState: 'NotStarted' }], pagingInfo: { continuationToken: null } });
    if (u.endsWith('/achievements') && xbMode === 'broken') return J({ nothing: true });
    if (u.endsWith('/achievements')) return J({ xuid: '2533274800000000', titles: [{ titleId: 219630713, name: 'Halo Infinite', displayImage: 'https://store-images.s-microsoft.com/h.png', devices: ['XboxSeries', 'PC'], achievement: { currentAchievements: 1, totalAchievements: 2, currentGamerscore: 10, totalGamerscore: 30 }, titleHistory: { lastTimePlayed: '2025-05-05T12:00:00Z' } }, { titleId: 1297287142, name: 'Halo 3', devices: ['Xbox360'], achievement: { currentAchievements: 3, totalAchievements: 4 }, titleHistory: { lastTimePlayed: '2010-01-01T00:00:00Z' } }, { titleId: 5, name: 'No Achievements App', achievement: { totalAchievements: 0 } }] });
    if (/achievements\/player\/2533274800000000\/219630713$/.test(u)) return J({ achievements: [{ id: '1', name: 'Spartan', description: 'Win', lockedDescription: 'Win', progressState: 'Achieved', progression: { timeUnlocked: '2025-05-05T11:00:00.123Z' }, mediaAssets: [{ name: 'i', type: 'Icon', url: 'https://images-eds-ssl.xboxlive.com/i.png' }], rewards: [{ type: 'Gamerscore', value: '10' }], rarity: { currentPercentage: 41.27 }, titleAssociations: [{ name: 'Halo Infinite', id: 219630713 }] }, { id: '2', name: 'Legend', description: 'Beat Legendary', lockedDescription: 'Secret', isSecret: true, progressState: xbAch2 ? 'Achieved' : 'NotStarted', progression: { timeUnlocked: xbAch2 ? '2025-06-01T00:00:00Z' : '0001-01-01T00:00:00Z' }, rewards: [{ type: 'Gamerscore', value: '20' }], rarity: { currentPercentage: 2.1 } }] });
    if (/achievements\/x360\/2533274800000000\/title\/1297287142$/.test(u)) return J({ achievements: [{ id: 7, name: 'Finish the Fight', description: 'Beat it', unlocked: true, timeUnlocked: '2009-01-01T00:00:00Z', gamerscore: 50 }] });
    return J({}, 404);
  }
  if (/epicgames\.com\/graphql/.test(u)) {
    if (epicBlock) return J('<html>Just a moment...</html>', 403);
    const b = JSON.parse(opt.body), v = b.variables;
    epicOps.push(b.operationName);
    const want = { playerProfilePrivate: '47d0391fa5ec42d829e4a03f399cb586a29cf3cebd940cc4747aed0192c61114', Achievement: '9284d2fe200e351d1496feda728db23bb52bfd379b236fc3ceca746c1f1b33f2', playerProfileAchievementsByProductId: '70ff714976f88a85aafa3cb5abb9909d52e12a3ff585d7b49550d2493a528fb0' }[b.operationName];
    if (!want || b.extensions.persistedQuery.sha256Hash !== want || require('crypto').createHash('sha256').update(b.query).digest('hex') !== want) return J({ errors: [{ message: 'PersistedQueryNotFound' }] });
    if (b.operationName === 'playerProfilePrivate') {
      if (epicProgressErr) return J({ errors: [{ message: 'Unauthorized: sign in required' }], data: { PlayerProfile: { playerProfile: null } } });
      if (v.epicAccountId === 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') return J({ data: { PlayerProfile: { playerProfile: { privacy: { accessLevel: 'PUBLIC' }, achievementsSummaries: { __typename: 'PlayerAchievementResponseSuccess', status: 200, data: [{ sandboxId: 'sbx0123456789abcdef', totalUnlocked: 1, product: { name: 'Alan Wake 2', slug: 'alan-wake-2' }, productAchievements: { totalAchievements: 2 }, baseOfferForSandbox: { keyImages: [{ type: 'DieselStoreFrontTall', url: 'https://cdn1.epicgames.com/tall.jpg' }] } }] } } } } });
      if (v.epicAccountId === 'cccccccccccccccccccccccccccccccc') return J({ data: { PlayerProfile: { playerProfile: { privacy: { accessLevel: 'PUBLIC' }, achievementsSummaries: { __typename: 'ServiceError', status: 403, message: 'achievements are private' } } } } });
      return J({ errors: [{ message: 'ProfileQuery/playerProfile: Request failed with status code 404' }], data: { PlayerProfile: { playerProfile: null } } });
    }
    if (b.operationName === 'Achievement') return J({ data: { Achievement: { productAchievementsRecordBySandbox: { productId: 'prod1', totalAchievements: 2, achievements: [{ achievement: { name: 'ACH_1', unlockedDisplayName: 'Writer', unlockedDescription: 'Write', XP: 10, unlockedIconLink: 'https://cdn1.epicgames.com/a.png', lockedIconLink: 'https://cdn1.epicgames.com/b.png', rarity: { percent: 61.2 } } }, { achievement: { name: 'ACH_2', unlockedDisplayName: 'Nightmare', hidden: true, XP: 50, rarity: { percent: 0.9 } } }] } } } });
    if (b.operationName === 'playerProfileAchievementsByProductId' && v.productId === 'prod1') return J({ data: { PlayerProfile: { playerProfile: { productAchievements: { __typename: 'PlayerProductAchievementsResponseSuccess', data: { totalUnlocked: 1, playerAchievements: [{ playerAchievement: { achievementName: 'ACH_1', unlocked: true, unlockDate: '2024-11-11T11:11:11.000Z' } }] } } } } } });
    return J({ errors: [{ message: 'unknown' }] });
  }
  if (/playstation\.com\/x\.png/.test(u)) return { ok: true, status: 200, headers: { get: () => 'image/png' }, arrayBuffer: async () => new TextEncoder().encode('PNG').buffer };
  return J({}, 404);
};
require(require('path').join(__dirname, '..', '..', 'main.js'));
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (n, ...a) => { const r = await H[n](...a); if (r && r.ok === false) throw new Error(r.error); return r && 'data' in r ? r.data : r; };
const err = async (n, ...a) => { const r = await H[n](...a); return r && r.ok === false ? r.error : null; };
(async () => {
  await sleep(30);
  // ---- Xbox
  ok(/rejected the API key/.test(await err('prov-connect', 'xbox', { key: 'nope' })), 'Xbox: bad key gets a clear message');
  xbMode = 'wrapped'; let xw = await call('prov-connect', 'xbox', { key: 'GOODKEY' }); ok(xw.label === 'Xbox: MasterChief', 'Xbox: wrapped {content:{...}} reply understood');
  xbMode = 'noaccount'; xw = await call('prov-connect', 'xbox', { key: 'GOODKEY' }); ok(xw.label === 'Xbox: Xbox' && xw.games.length === 2, 'Xbox: account call empty -> XUID taken from the achievements list');
  xbMode = 'broken'; const xe = await err('prov-connect', 'xbox', { key: 'GOODKEY' }); ok(/did not return your Xbox account/.test(xe) && /weird/.test(xe) && !xe.includes('GOODKEY'), 'Xbox: failure message includes a masked extract of the reply: ' + xe);
  xbMode = 'normal';
  let x = await call('prov-connect', 'xbox', { key: 'GOODKEY' });
  ok(x.label === 'Xbox: MasterChief' && x.games.length === 2 && x.games[0].name === 'Halo Infinite' && x.games[1].id === '1297287142:360', 'Xbox: gamertag, games (newest first), 360 game marked, no-achievement apps skipped');
  let g = await call('prov-game', 'xbox', '219630713');
  ok(g.achievements[0].earned && g.achievements[0].rarity === 41.3 && g.achievements[0].icon && /\(10 G\)/.test(g.achievements[0].desc), 'Xbox: unlocked, rarity, icon, gamerscore');
  ok(!g.achievements[1].earned && g.achievements[1].time === 0 && g.achievements[1].hidden && /Secret/.test(g.achievements[1].desc), 'Xbox: locked secret uses locked text, no bogus year-1 date');
  g = await call('prov-game', 'xbox', '1297287142:360'); ok(g.achievements[0].earned && g.achievements[0].name === 'Finish the Fight', 'Xbox 360 game uses the 360 endpoint');

  xbMode = 'more'; const xm = await call('prov-games', 'xbox');
  ok(xm.some((t) => t.id === '1297287300:360'), 'Xbox: back-compat 360 game played on Xbox One is read from the 360 service (sourceVersion 1)');
  ok(xm.some((t) => t.name === 'Old Zero'), 'Xbox: 360 title with a total of 0 is still listed');
  ok(xm.some((t) => t.name === 'Page Two Game'), 'Xbox: second page of the game list is read');
  let fg = await call('prov-game', 'xbox', '1297287300:360'); ok(fg.achievements.filter((a) => a.earned).length === 2, 'Xbox: back-compat progress shows (2 earned)');
  fg = await call('prov-game', 'xbox', '1297287500'); ok(fg.achievements.length === 2 && fg.achievements[0].earned, 'Xbox: empty answer from the new service falls back to the 360 one');
  fg = await call('prov-game', 'xbox', '555'); ok(fg.achievements.length === 4 && fg.achievements.filter((a) => a.earned).length === 3, 'Xbox: second page of achievements is read (4 total, 3 earned)');
  const oldZero = async () => (await call('library')).games.find((e) => e.key === 'xbox:1297287400:360'), full = () => call('prov-game', 'xbox', '1297287400:360');
  await full(); await call('prov-games', 'xbox'); const oz = await oldZero();
  ok(oz.total === 5 && oz.achievements.length === 5, "Xbox: a list that doesn't know the total leaves the one that is known alone: " + oz.total);
  xbMode = 'normal'; await call('prov-games', 'xbox');
  ok(fs.readFileSync(path.join(tmp, 'conn-xbox.json'), 'utf8').includes('"enc":true') && !fs.readFileSync(path.join(tmp, 'conn-xbox.json'), 'utf8').includes('GOODKEY'), 'Xbox: key saved encrypted');
  // ---- PlayStation
  ok(/does not look like an NPSSO/.test(await err('prov-connect', 'psn', { npsso: 'short' })), 'PS: rejects junk input');
  ok(/did not accept/.test(await err('prov-connect', 'psn', { npsso: 'BAD' + 'x'.repeat(61) })), 'PS: expired NPSSO gets a clear message');
  const npsso = 'A'.repeat(64);
  let p = await call('prov-connect', 'psn', { npsso: '{"npsso":"' + npsso + '"}' });
  ok(p.games[0].name === 'Bloodborne' && p.games[0].id === 'NPWR01234_00:trophy' && /1 of 4 trophies/.test(p.games[0].sub), 'PS: accepts pasted {"npsso":...}, lists trophy games');
  const saved = fs.readFileSync(path.join(tmp, 'conn-psn.json'), 'utf8'), plain = Buffer.from(Buffer.from(JSON.parse(saved).data, 'base64').toString().slice(3), 'base64').toString();
  ok(!saved.includes(npsso) && !plain.includes(npsso) && plain.includes('RT') , 'PS: NPSSO never stored; only the encrypted sign-in');
  ok(refreshes === 1, 'PS: expired access token refreshed automatically');
  g = await call('prov-game', 'psn', 'NPWR01234_00:trophy');
  ok(psnCalls.some((c) => c[0] === 'defs' && c[2] === 'trophy'), 'PS: PS4 title uses the right trophy service');
  ok(g.name === 'Bloodborne' && g.achievements.length === 3 && g.achievements[1].earned && g.achievements[1].rarity === 88.1 && /\(Platinum\)/.test(g.achievements[0].desc) && g.achievements[2].hidden, 'PS: trophies with type, rarity, hidden, and the game name kept');
  ok(/Bad PlayStation/.test(await err('prov-game', 'psn', '../etc')), 'PS: rejects bad ids');
  // ---- Epic
  ok(/32-character/.test(await err('prov-connect', 'epic', { profile: 'my name' })), 'Epic: asks for the profile link');
  ok(/could not find a public profile/.test(await err('prov-connect', 'epic', { profile: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' })), 'Epic: missing/private profile explains the privacy setting');
  ok(/achievements are not/.test(await err('prov-connect', 'epic', { profile: 'cccccccccccccccccccccccccccccccc' })), 'Epic: public profile with private achievements is explained');
  let e = await call('prov-connect', 'epic', { profile: 'https://store.epicgames.com/u/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' });
  ok(e.games[0].name === 'Alan Wake 2' && e.games[0].sub === '1 of 2 unlocked', 'Epic: game list with names + totals');
  ok(e.games[0].thumb === 'https://cdn1.epicgames.com/tall.jpg' && epicOps.includes('playerProfilePrivate'), 'Epic: uses the profile page query, with cover art');
  g = await call('prov-game', 'epic', 'sbx0123456789abcdef');
  ok(g.achievements[0].earned && g.achievements[0].time === Date.parse('2024-11-11T11:11:11Z') / 1000 && g.achievements[0].rarity === 61.2 && !g.achievements[1].earned && g.achievements[1].hidden, 'Epic: unlocked/locked, dates, rarity, hidden');
  ok(epicLoaded === 'https://store.epicgames.com/en-US/' && !/Electron/.test(electron._ua) && epicJs.some((c) => /fetch\('\/graphql'/.test(c)) && epicOps.includes('playerProfileAchievementsByProductId'), 'Epic: asks from inside the store page (normal browser identity)');
  epicBlock = true; let er = await err('prov-game', 'epic', 'sbx0123456789abcdef'); ok(/bot check/.test(er || ''), 'Epic: blocked request explains the bot check: ' + er);
  epicBlock = false; epicTitle = 'Just a moment... | store.epicgames.com';
  er = await err('prov-game', 'epic', 'sbx0123456789abcdef'); ok(/human/.test(er || '') && epicShown === 1, 'Epic: human check -> the Epic window is shown to you');
  epicTitle = 'Epic Games Store | store.epicgames.com'; g = await call('prov-game', 'epic', 'sbx0123456789abcdef'); ok(g.achievements.length === 2, 'Epic: works again once the check is passed');
  epicProgressErr = true; epicProfileData = null;
  let ee = await err('prov-connect', 'epic', { profile: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' });
  ok(/Epic said: Unauthorized: sign in required/.test(ee), 'Epic: shows Epic\'s real error: ' + ee);
  epicProfileData = { PlayerProfile: { playerProfile: { achievementsSummaries: { __typename: 'PlayerAchievementResponseSuccess', data: [{ sandboxId: 'sbx0123456789abcdef', totalUnlocked: 1, product: { name: 'Alan Wake 2' }, productAchievements: { totalAchievements: 2 } }] } } } };
  e = await call('prov-connect', 'epic', { profile: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' });
  ok(e.games.length === 1 && e.games[0].name === 'Alan Wake 2', 'Epic: falls back to reading your public profile page');
  ok(epicLoaded === 'https://store.epicgames.com/en-US/', 'Epic: window goes back to the store page afterwards');
  epicProgressErr = false; epicProfileData = null;
  ok(await call('epic-window') === true && epicShown >= 2, 'Epic: "Open Epic window" shows it');
  // ---- library + background pacing
  let L = await call('library');
  ok(['xbox:219630713', 'psn:NPWR01234_00:trophy', 'epic:sbx0123456789abcdef'].every((k) => L.games.some((x) => x.key === k)), 'library has Xbox, PlayStation and Epic games');
  ok(L.games.find((x) => x.key === 'psn:NPWR01234_00:trophy').name === 'Bloodborne', 'PS game keeps its real name in the library');
  await call('watch', 'xbox', '111', 'A', []); await call('watch', 'xbox', '222', 'B', []); await call('watch', 'xbox', '219630713', 'Halo Infinite', ['1']);
  await call('watch', 'psn', 'NPWR01234_00:trophy', 'Bloodborne', ['1']);
  const before = xblHits.length; xbAch2 = true; psnEarned2 = true;
  await sleep(700);
  const xbPolls = xblHits.length - before;
  ok(xbPolls >= 1 && xbPolls <= 4, 'Xbox polled gently (' + xbPolls + ' requests in the first round, max 2 games, unknown ones checked on both services once)');
  await sleep(500); ok(xblHits.length - before === xbPolls, 'Xbox not polled again within 10 minutes');
  await call('prov-disconnect', 'psn'); L = await call('library'); ok(!L.games.some((x) => x.source === 'psn') && !fs.existsSync(path.join(tmp, 'conn-psn.json')), 'PS disconnect deletes the sign-in and its games');
  ok(!(await err('open-external', 'https://ca.account.sony.com/api/v1/ssocookie')) && electron._opened === 'https://ca.account.sony.com/api/v1/ssocookie', 'PS help link opens');
  ok(/^data:image\/png/.test(String(await call('image-data', 'https://image.api.playstation.com/x.png'))), 'share image can load PlayStation art');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('ERR', e.stack); process.exit(1); });
