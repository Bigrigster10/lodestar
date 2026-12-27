// The All tab has every game you have, not just the ones you've played or installed: unplayed Steam and family games, your
// whole GOG list, what Epic's launcher on this PC lists, the PlayStation games you bought, and games that are no longer on
// the PC but whose progress is. Runs main.js with a pretend Electron, pretend websites and pretend launcher files.
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await f(); if (v) return v; await sleep(15); } return null; };
const MAIN = path.join(__dirname, '..', '..', 'main.js'), noop = () => {};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-all-'));
const games = path.join(tmp, 'Games'), data = path.join(tmp, 'data'), roaming = path.join(tmp, 'appdata'), localApp = path.join(tmp, 'local'), pd = path.join(tmp, 'pd');
for (const d of [games, data, roaming, path.join(tmp, 'home', 'Documents')]) fs.mkdirSync(d, { recursive: true });
Object.assign(process.env, {
  LODESTAR_DATA_DIR: data, USERPROFILE: path.join(tmp, 'home'), APPDATA: roaming, LOCALAPPDATA: localApp, PUBLIC: path.join(tmp, 'public'), PROGRAMDATA: pd,
  LODESTAR_STEAM_DIR: path.join(tmp, 'no-steam'), LODESTAR_FAKE_STEAM: 'stopped', LODESTAR_LEGACY_ADDER_CONFIG: path.join(tmp, 'none.json'),
  AM_LOCAL_MS: '120', AM_EMU_MS: '999999', AM_ONLINE_MS: '999999', AM_PLAY_MS: '999999', AM_FAST_MS: '999999', AM_EMU_FAST_MS: '999999', AM_SYNC_DELAY: '200', AM_SYNC_GAP: '40', AM_SYNC_CHECK_MS: '999999',
  AM_SGDB_GAP: '1', AM_LIST_DELAY: '200', AM_LIST_GAP: '1', AM_EPIC_MS: '150', AM_SAVES_MS: '200', AM_SAVES_SOON_MS: '200', AM_ROOTS_MS: '200', AM_DIP_MS: '300',
});
const w = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof c === 'string' ? c : JSON.stringify(c)); };
const conn = (id, c) => w(path.join(data, `conn-${id}.json`), { enc: false, data: JSON.stringify(c) });
const hex = (c) => c.repeat(32);

// ---- games in your folders, and progress on this PC
const got = (ids, all = ids) => JSON.stringify(Object.fromEntries(all.map((id) => [id, { earned: ids.includes(id), earned_time: ids.includes(id) ? 1700000000 : 0 }])));
const make = (name, appId, ids) => {
  const root = path.join(games, name);
  w(path.join(root, 'steam_settings', 'achievements.json'), ['A', 'B', 'C'].map((id) => ({ name: id, displayName: 'Nice ' + id, description: 'd' })));
  w(path.join(root, 'steam_appid.txt'), appId); w(path.join(root, 'local_save.txt'), './sv');
  w(path.join(root, 'sv', appId, 'achievements.json'), got(ids, ['A', 'B', 'C']));
  return root;
};
const alpha = make('Alpha Quest', '100', ['A', 'B']), beta = make('Beta Run', '200', []), gamma = make('Gamma Trail', '300', ['A']);
const saves = (id, ids, all) => w(path.join(roaming, 'Goldberg SteamEmu Saves', id, 'achievements.json'), got(ids, all));
saves('100', ['A', 'B'], ['A', 'B', 'C']);   // a game you still have
saves('777', ['X1'], ['X1', 'X2', 'X3']);    // deleted long ago
saves('778', [], ['Y1', 'Y2']);              // deleted, nothing unlocked
w(path.join(tmp, 'home', 'Documents', 'Steam', 'RUNE', '781', 'achievements.ini'), '[SteamAchievements]\r\nCount=0\r\n');   // deleted, played, nothing unlocked
saves('779', ['Z1'], ['Z1']);                // a demo
saves('480', ['ACH_WIN'], ['ACH_WIN']);      // Steam's test app, which other games borrow
saves('500', [], ['S1']);                    // you own it on Steam: it's in the list already
fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ dirs: [games], prefs: {}, steamSyncWith: 2, steamSyncAt: Date.now() - 3600e3 }));   // as the version before left it

// ---- Epic's launcher
const epicDir = path.join(localApp, 'com.epicgames.eglv2', 'cache', 'prod'), G = 'games', APP = 'applications';
const epicAll = {
  a: ['Sail Away', [G, APP]], b: ['Second Sun', [G, APP]], c: ['Extra Levels', ['addons', APP]], d: ['Paint Program', ['software', APP]], e: ['Deep Mine', [G, APP]],
};
const epicItem = (k, title = epicAll[k][0], cats = epicAll[k][1], ns = hex(k), id = hex(k)) => [{ appId: { namespaceId: ns, itemId: id, appName: 'app-' + id.slice(0, 4) }, recordType: 'APPLICATION', acquisitionDate: '2024-01-01T00:00:00Z', title, owned: true },
  { item: { id, namespace: ns, title, keyImages: [{ type: 'DieselGameBox', url: 'https://cdn1.epicgames.com/wide.jpg' }, { type: 'DieselGameBoxTall', url: `https://cdn1.epicgames.com/${id.slice(0, 4)}.jpg` }], categories: cats.map((p) => ({ path: p })), mainGameItem: null } }];
function epicWrite(keys) {
  const rows = keys.map((k) => epicItem(k));
  if (keys.includes('a')) rows.unshift(epicItem('a', 'Sail Away Beta Test', [G, APP], hex('a'), hex('f')));   // same game, its test version
  w(path.join(epicDir, 'account', hex('9'), 'library-cache.json'), { items: rows.map((r) => r[0]), cachedAt: 1 });
  w(path.join(epicDir, 'catalog-cache.json'), { items: Object.fromEntries(rows.map((r) => [r[1].item.id, r[1]])) });
  w(path.join(epicDir, 'account', hex('9'), 'playtime-cache.json'), { items: [{ accountId: hex('9'), artifactId: 'app-bbbb', totalTime: 7200 }] });
  w(path.join(epicDir, '..', '..', 'last-played.json'), { [hex('9')]: { 'app-bbbb': '2026-11-02T10:00:00.000Z' } });
}
epicWrite(['a', 'b', 'c', 'd', 'e']);

// ---- websites
conn('steam', { key: 'THE-KEY', steamId: '76561197960266729' }); conn('gog', { user: 'me', userId: '1' }); conn('psn', { accessToken: 'AT', accessExp: Date.now() + 9e6, refreshToken: 'RT' });
let gogPct = 50, gogFails = false, storeDown = false;
const asked = [], own = [{ appid: 10, name: 'Own Quest', playtime_forever: 120, rtime_last_played: 1700000100 }, { appid: 12, name: 'Unplayed Own Game', playtime_forever: 0 }, { appid: 13, name: 'Played Without Any', playtime_forever: 50, rtime_last_played: 1700000000 }, { appid: 500, name: 'Both Places', playtime_forever: 0 }, { appid: 14, name: 'Stubborn Game', playtime_forever: 0 }];
const gogItem = (id, title, achievementSupport, stats) => ({ game: { id, title, url: '/x', achievementSupport, image: `https://images.gog.com/${id}.jpg` }, stats });
const STORE = { 777: ['Long Gone Saga', 0], 778: ['Barely Tried', 0], 781: ['Empty Handed', 0], 779: ['Some Demo', 1], 480: ['Spacewar', 0], 500: ['Both Places', 0] };
global.fetch = async (url) => {
  const u = new URL(String(url)), q = (k) => u.searchParams.get(k), id = Number(q('appid'));
  asked.push(u);
  const answer = (o, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, text: async () => (typeof o === 'string' ? o : JSON.stringify(o)) });
  if (u.hostname === 'www.gog.com') {
    if (gogFails) return answer('no', 500);
    if (/games\/stats/.test(u.pathname)) return answer({ pages: 1, _embedded: { items: [gogItem('1', 'Gog Started', true, { 1: { playtime: 90, achievementsPercentage: gogPct } }), gogItem('2', 'Gog Untouched', true, []), gogItem('3', 'Gog Oldie', false, { 1: { playtime: 30 } })] } });
    const a = (n, on) => ({ achievement: { id: n, name: 'G' + n, description: '', visible: true, imageUrlUnlocked: '//x/a.png', imageUrlLocked: '//x/b.png', rarity: 5 }, stats: { 1: { isUnlocked: on, unlockDate: on ? '2024-01-01T00:00:00Z' : null } } });
    if (/game\/1$/.test(u.pathname)) return answer(`<script>window.profilesData.achievements = ${JSON.stringify([a('1', true), a('2', gogPct > 50)])};</script>`);
    if (/game\/2$/.test(u.pathname)) return answer(`<script>window.profilesData.achievements = ${JSON.stringify([a('1', false)])};</script>`);
    return answer('<html>nothing here</html>');
  }
  if (u.hostname !== 'api.steampowered.com') throw new Error('offline');
  if (/GetOwnedGames/.test(u.pathname)) return answer({ response: { game_count: own.length, games: own } });
  if (/GetItems/.test(u.pathname)) { if (storeDown) return answer('x', 500); return answer({ response: { store_items: JSON.parse(q('input_json')).ids.filter((x) => STORE[x.appid]).map((x) => ({ appid: x.appid, id: x.appid, success: 1, name: STORE[x.appid][0], type: STORE[x.appid][1], categories: {} })) } }); }
  if (/GetSchemaForGame/.test(u.pathname) && id === 14) return answer('busy', 500);
  if (/GetSchemaForGame/.test(u.pathname)) return answer({ game: id === 10 || id === 12 ? { gameName: 'x', availableGameStats: { achievements: [{ name: 'A', displayName: 'First' }, { name: 'B', displayName: 'Second' }] } } : id === 777 ? { availableGameStats: { achievements: ['X1', 'X2', 'X3'].map((n) => ({ name: n, displayName: 'Saga ' + n })) } }
    : id === 778 || id === 781 ? { availableGameStats: { achievements: ['Y1', 'Y2'].map((n) => ({ name: n, displayName: 'Tried ' + n })) } } : {} });   // others have none on Steam
  if (/GetPlayerAchievements/.test(u.pathname)) return id === 10 || id === 12 ? answer({ playerstats: { success: true, gameName: 'x', achievements: ['A', 'B'].map((a) => ({ apiname: a, achieved: id === 10 && a === 'A' ? 1 : 0, unlocktime: 0 })) } }) : answer({ playerstats: { error: 'Requested app has no stats', success: false } }, 400);
  return answer({});
};
let bought = [['Star Courier', 'CUSA00001_00', 'PS4', 1], ['Star Courier', 'PPSA00001_00', 'PS5', 1], ['Bloodborne™', 'CUSA00002_00', 'PS4', 2], ['Renamed Thing', 'CUSA00003_00', 'PS4', 3]], boughtFails = false;
let special = 0;
const psnMock = {
  getUserTitles: async () => ({ totalItemCount: 2, trophyTitles: [['NPWR01234_00', 'Bloodborne'], ['NPWR05678_00', 'Other Name Entirely']].map(([npCommunicationId, trophyTitleName]) => ({ npServiceName: 'trophy', npCommunicationId, trophyTitleName, trophyTitleIconUrl: 'https://i/x.png', trophyTitlePlatform: 'PS4', definedTrophies: { bronze: 4 }, earnedTrophies: { bronze: 1 }, lastUpdatedDateTime: '2025-01-01T00:00:00Z' })) }),
  getPurchasedGames: async (_a, o) => { if (boughtFails) throw new Error('down'); return { data: { purchasedTitlesRetrieve: { games: o.membership || o.start ? [] /* that's how Sony answers when asked for a membership */ : bought.map(([name, titleId, platform, conceptId]) => ({ name, titleId, platform, conceptId: String(conceptId), image: { url: 'https://image.api.playstation.com/' + titleId + '.png' }, isActive: true })) } } }; },
  getUserTrophiesForSpecificTitle: async (_a, _w, o) => { special++; return { titles: o.npTitleIds.split(',').map((npTitleId) => ({ npTitleId, trophyTitles: npTitleId === 'CUSA00003_00' ? [{ npCommunicationId: 'NPWR05678_00', npServiceName: 'trophy' }] : [] })) }; },
};

// ---- the pretend Electron
const H = {}, told = [], saved = {}; let notes = 0;
const epicAsked = []; let epicBlocks = false, shown = 0;
async function epicPage(js) {
  if (/location\.host/.test(js)) return 'Epic Games Store | store.epicgames.com';
  const m = js.match(/\}\)\("(\w+)", (\{.*?\}), /); if (!m) return null;
  const [, name, v] = m, vars = JSON.parse(v), say = (data) => ({ status: 200, text: JSON.stringify({ data }) });
  epicAsked.push(name + ' ' + (vars.sandboxId || ''));
  if (name === 'playerProfilePrivate') return say({ PlayerProfile: { playerProfile: { achievementsSummaries: { __typename: 'PlayerAchievementResponseSuccess', data: [] } } } });
  if (epicBlocks) return { status: 403, text: '<html>' };
  return say({ Achievement: { productAchievementsRecordBySandbox: vars.sandboxId === hex('b') ? { productId: 'p', totalAchievements: 12, achievements: [] } : null } });
}
class Win extends EE {
  constructor(o = {}) { super(); this.epic = /Epic/.test(o.title); this.webContents = Object.assign(new EE(), { send: (c, d) => { if (c === 'changed') told.push(d); }, isLoading: () => false, getURL: () => '', setWindowOpenHandler: noop, setUserAgent: noop, reload: noop, executeJavaScript: epicPage }); }
  isVisible() { return false; } isDestroyed() { return false; } isMinimized() { return false; } isFocused() { return false; }
}
Win.prototype.loadURL = async () => {};
for (const m of ['hide', 'focus', 'restore', 'loadFile', 'removeMenu', 'flashFrame', 'setTitleBarOverlay', 'setBackgroundColor', 'setBounds', 'setAlwaysOnTop', 'setIgnoreMouseEvents', 'showInactive']) Win.prototype[m] = noop;
Win.prototype.show = function () { if (this.epic) shown++; };
const image = { resize: () => image, isEmpty: () => true, toPNG: () => Buffer.alloc(0) };
const electron = {
  app: Object.assign(new EE(), { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName: noop, setPath: noop, getPath: () => data, getAppPath: () => data, getVersion: () => '3.0.0', whenReady: () => Promise.resolve(), setAppUserModelId: noop, setLoginItemSettings: noop, getLoginItemSettings: () => ({}), isPackaged: false, quit: noop }),
  ipcMain: { handle: (n, f) => { H[n] = (...a) => f({}, ...a); }, on: noop }, BrowserWindow: Win, dialog: { showSaveDialog: async () => ({ filePath: path.join(tmp, 'out.csv') }) }, clipboard: {}, session: { fromPartition: () => ({ setUserAgent: noop }) },
  shell: { openExternal: async () => {}, openPath: async () => '' }, safeStorage: { isEncryptionAvailable: () => false }, Menu: { buildFromTemplate: (t) => t },
  Tray: class extends EE { setToolTip() {} setContextMenu() {} }, Notification: class extends EE { show() { notes++; } static isSupported() { return true; } },
  nativeImage: { createFromPath: () => image, createFromDataURL: () => image }, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
};
const load = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? electron : r === 'psn-api' ? psnMock : load.call(this, r, ...a); };
const call = async (n, ...a) => { const r = await H[n](...a); if (r && r.ok === false) throw new Error(r.error); return r && 'data' in r ? r.data : r; };
const all = async () => (await call('library')).games, named = async (n, src) => (await all()).find((e) => e.name === n && (!src || e.source === src));

(async () => {
  require(MAIN);
  // ---- Steam: straight away, before every played game has been looked at
  const early = await until(() => named('Unplayed Own Game'));
  ok(early && early.key === 'steam:12' && early.played === false && !early.total && early.achievements === null, 'a Steam game you never played is in your library');
  ok(!asked.some((u) => u.searchParams.get('appid') === '12'), 'before Steam has been asked about it');
  ok(await until(() => named('Own Quest').then((e) => e && e.total === 2 && e.earned === 1 && e.played !== false)), 'played ones have their achievements, also right after the update');
  const none = await until(async () => { const e = await named('Played Without Any'); return e && Array.isArray(e.achievements) && e; });
  ok(none && none.total === 0 && none.played === true, 'a played game without achievements is there, too');
  const steamAsked = (id, re = /GetSchemaForGame/) => asked.filter((u) => re.test(u.pathname) && u.searchParams.get('appid') === String(id)).length;
  const un = await until(async () => { const e = await named('Unplayed Own Game'); return e && e.total && e; });
  ok(un && un.total === 2 && un.earned === 0 && un.played === false && un.achievements === null, 'a game you never played says how many achievements it has, without being opened');
  ok(steamAsked(12) === 1 && !steamAsked(12, /GetPlayerAchievements/), 'one question was enough for that');
  const empty = await until(async () => { const e = await named('Both Places', 'steam'); return e && Array.isArray(e.achievements) && e; });
  ok(empty && !empty.total && !empty.achievements.length, 'one that has none is known to have none');
  await until(() => steamAsked(14)); await until(async () => !(await call('library')).sync);
  const odd = await named('Stubborn Game'); ok(odd && odd.achievements === null && !odd.total, 'no answer is not the same as none');
  const tries = steamAsked(14), others = steamAsked(500); await call('steam-sync'); await until(() => steamAsked(14) > tries); await until(async () => !(await call('library')).sync);
  ok(steamAsked(14) === tries + 1 && steamAsked(12) === 1 && steamAsked(500) === others, 'the next time only that one is asked about again: ' + [steamAsked(14), steamAsked(12), steamAsked(500)]);
  const opened = await call('prov-game', 'steam', '12');
  ok(opened.achievements.length === 2 && (await named('Unplayed Own Game')).total === 2, 'opening one fills in its achievements');
  ok(!(await call('prov-games', 'steam')).some((g, i, l) => l.findIndex((x) => x.id === g.id) !== i), 'nothing is on the Steam tab twice');

  // ---- GOG
  const gog = await until(async () => { const l = (await all()).filter((e) => e.source === 'gog'); return l.length === 3 && l.some((e) => e.total === 2) && l; });
  ok(gog, 'your whole GOG list is in the library: ' + (await all()).filter((e) => e.source === 'gog').map((e) => e.name).join());
  ok((await named('Gog Started')).earned === 1, 'with what you unlocked, without opening the game');
  const gu = await until(async () => { const e = await named('Gog Untouched'); return e && e.total && e; });
  ok(gu && gu.played === false && gu.total === 1 && !gu.earned, 'one you never played has its achievements, too');
  const old = await named('Gog Oldie');
  ok(old.played === true && Array.isArray(old.achievements) && !old.achievements.length, 'one without achievements, too');
  ok(old.thumb === 'https://images.gog.com/3.jpg', 'with a picture');
  ok((await call('prov-game', 'gog', '3')).achievements.length === 0, 'and can be opened');
  const pages = () => asked.filter((u) => /\/game\/1$/.test(u.pathname)).length, had = pages(), other = () => asked.filter((u) => /\/game\/2$/.test(u.pathname)).length, hadOther = other();
  await call('list-sync'); ok(pages() === had && other() === hadOther && hadOther === 1, 'nothing new at GOG: its pages are left alone');
  gogPct = 100; await call('list-sync');
  ok((await named('Gog Started')).earned === 2 && pages() === had + 1, 'a new percentage: looked at again');

  // ---- Epic, without being connected
  const epic = () => all().then((l) => l.filter((e) => e.source === 'epic').map((e) => e.name).sort().join());
  ok(await until(async () => (await epic()) === 'Deep Mine,Sail Away,Second Sun'), "the games Epic's launcher lists, without add-ons, programs and test versions: " + await epic());
  const sail = await named('Sail Away');
  ok(sail.gid === hex('a') && sail.thumb === 'https://cdn1.epicgames.com/aaaa.jpg', 'known by the same number as its achievements, with the tall picture');
  ok(sail.played !== true && (await named('Second Sun')).played === true, 'and whether you played it, as far as Epic knows');
  { const b = await named('Second Sun'); ok(b.secs === 7200 && b.last === Date.parse('2026-11-02T10:00:00Z') / 1000, 'with how long you played it, and when, as the launcher counts'); }
  epicWrite(['a', 'b']);
  ok(await until(async () => (await epic()) === 'Sail Away,Second Sun'), 'given back or bought: the list follows');
  fs.writeFileSync(path.join(epicDir, 'account', hex('9'), 'library-cache.json'), '{"items":[');
  await sleep(500); ok((await epic()) === 'Sail Away,Second Sun', 'half a file changes nothing');
  fs.rmSync(path.join(localApp, 'com.epicgames.eglv2'), { recursive: true });
  await sleep(500); ok((await epic()) === 'Sail Away,Second Sun', 'nor does removing the launcher');
  const cat = [{ id: hex('1'), namespace: hex('b'), title: 'Second Sun', categories: [{ path: 'games' }], keyImages: [] }, { id: hex('2'), namespace: hex('2'), title: 'Old Launcher Game', categories: [{ path: 'games' }], keyImages: [{ type: 'DieselGameBoxTall', url: 'https://cdn1.epicgames.com/old.jpg' }] },
    { id: hex('3'), namespace: hex('2'), title: 'Old Launcher Pack', categories: [{ path: 'addons' }, { path: 'games' }], mainGameItem: { id: hex('2') } }];
  w(path.join(pd, 'Epic', 'EpicGamesLauncher', 'Data', 'Catalog', 'catcache.bin'), Buffer.from(JSON.stringify(cat)).toString('base64'));
  ok(await until(async () => (await epic()) === 'Old Launcher Game,Second Sun'), "the older launcher's list works, too: " + await epic());
  await call('prefs-set', { epicPc: false });
  ok(await until(async () => (await epic()) === ''), 'switched off in Settings: gone');
  await call('prefs-set', { epicPc: true });
  ok(await until(async () => (await epic()) === 'Old Launcher Game,Second Sun'), 'and on again');

  // ---- Epic, connected: its store says how many a game has. Its window stays hidden, and a bot check ends the questions
  ok((await all()).filter((e) => e.source === 'epic').every((e) => e.achievements === null && !e.total) && !epicAsked.length, 'without connecting Epic, nobody asks its store anything');
  conn('epic', { accountId: hex('9') }); epicBlocks = true; await call('list-sync');
  ok(epicAsked.filter((n) => n.startsWith('Achievement')).length === 1 && (await all()).filter((e) => e.source === 'epic').every((e) => e.achievements === null && !e.total), 'Epic blocks the question: no second one, and nothing is made up');
  epicBlocks = false; epicAsked.length = 0; await call('list-sync');
  const sun = await named('Second Sun'), olg = await named('Old Launcher Game');
  ok(sun.total === 12 && !sun.earned && sun.achievements === null, 'connected, a game says how many it has: ' + sun.total);
  ok(!olg.total && Array.isArray(olg.achievements), 'or that it has none');
  const n9 = epicAsked.filter((n) => n.startsWith('Achievement')).length; await call('list-sync');
  ok(n9 === 2 && epicAsked.filter((n) => n.startsWith('Achievement')).length === 2 && !shown, 'each is asked about once, and no window comes up: ' + [n9, epicAsked.join(), shown]);

  // ---- PlayStation
  const psn = async () => (await all()).filter((e) => e.source === 'psn').map((e) => e.name).sort().join();
  ok(await until(async () => (await psn()) === 'Bloodborne,Other Name Entirely,Star Courier'), 'a PlayStation game you bought but never played, once for PS4 and PS5: ' + await psn());
  ok((await named('Star Courier')).played === false, 'says it was not played');
  const sc = await named('Star Courier'), err = await call('prov-game', 'psn', sc.gid).then(() => '', (e) => e.message);
  ok(/once you've started/.test(err), 'opening it explains why there is nothing yet: ' + err);
  const before = special; await call('list-sync'); ok(special === before, "Sony isn't asked the same thing again and again");
  boughtFails = true; await call('list-sync'); ok((await psn()).includes('Star Courier'), 'no answer: the list stays'); boughtFails = false;
  bought = bought.slice(2); await call('list-sync'); ok(!(await psn()).includes('Star Courier'), 'no longer yours: gone');

  // ---- games that aren't on the PC any more
  const left = await until(() => named('Long Gone Saga'));
  ok(left && left.source === 'local' && left.gone === 'left' && left.earned === 1 && left.appId === '777', 'a deleted game whose progress is still on the PC is back');
  ok(await until(async () => { const e = await named('Long Gone Saga'); return e.total === 3 && e.achievements[0].name === 'Saga X1'; }), "with Steam's names for its achievements");
  ok(await named('Barely Tried'), 'also when nothing is unlocked');
  ok(await until(() => named('Empty Handed')), 'and when its file says just that');
  const locals = async () => (await all()).filter((e) => e.source === 'local').map((e) => e.name).sort().join();
  ok((await locals()) === 'Alpha Quest,Barely Tried,Beta Run,Empty Handed,Gamma Trail,Long Gone Saga', "nothing twice, no demos, no test app, and not what's on your Steam list: " + await locals());
  fs.rmSync(gamma, { recursive: true }); fs.rmSync(beta, { recursive: true });
  const gone = await until(async () => { const e = await named('Gamma Trail'); return e && e.gone && e; });
  ok(gone && gone.gone === 'deleted' && gone.earned === 1 && gone.total === 3, 'a game you delete stays, with everything you unlocked');
  ok(await until(async () => !(await named('Beta Run'))), 'one you never unlocked anything in goes');
  const list = await call('gone-games');
  ok(list.map((g) => g.name).sort().join() === 'Barely Tried,Empty Handed,Gamma Trail,Long Gone Saga' && list.every((g) => g.gone && g.seen && g.achievements), 'the Local tab gets them, marked: ' + list.map((g) => g.name + ' ' + g.gone).join());
  ok(/isn't in your folders any more/.test(list.find((g) => g.gone === 'deleted').meta) && /progress/.test(list.find((g) => g.gone === 'left').meta), 'and says what happened');
  ok(!(await call('seen', [games])).some((g) => g.name === 'Gamma Trail'), 'they are no part of the folder');
  make('Gamma Trail Again', '300', ['A', 'B']);
  ok(await until(async () => { const l = (await all()).filter((e) => e.appId === '300'); return l.length === 1 && !l[0].gone && l[0].earned === 2; }, 9000), 'installed again, even somewhere else: there once, as usual');
  await call('local-forget', left.gid); await sleep(600);
  ok(!(await named('Long Gone Saga')), 'taken out of the list by hand: it stays out');
  fs.rmSync(alpha, { recursive: true });
  ok(await until(async () => { const l = (await all()).filter((e) => e.appId === '100'); return l.length === 1 && l[0].gone === 'deleted'; }), 'deleted, with its progress still on the PC: there once');
  await call('set-dirs', []); await sleep(500);
  ok((await named('Barely Tried')) && !(await all()).some((e) => e.source === 'local' && !e.gone), 'without any folder, the ones with progress on the PC remain');
  ok(notes === 0, 'and all of that without a single popup');

  // ---- the window gets everything once, and then only what changed
  const full = await call('library'), same = await call('library', { since: full.rev });
  ok(full.rev && full.games.length > 5 && same.since === full.rev && !same.games.length && !same.gone.length, 'nothing changed: nothing is sent again');
  bought = bought.concat([['Comet Post', 'CUSA00009_00', 'PS4', 9]]); await call('list-sync'); const d1 = await call('library', { since: same.rev });
  ok(d1.games.map((g) => g.name).join() === 'Comet Post' && !d1.gone.length, 'a new game comes on its own: ' + d1.games.map((g) => g.name).join());
  bought = bought.slice(0, -1); await call('list-sync'); const d2 = await call('library', { since: d1.rev });
  ok(!d2.games.length && d2.gone.length === 1 && d2.gone[0] === d1.games[0].key, 'and so does word that one is gone');
  ok((await call('library', { since: full.rev })).since === undefined && (await call('library', { since: 'x' })).games.length === full.games.length, 'a window that missed something gets everything');

  // ---- export
  await call('export', 'csv'); const csv = fs.readFileSync(path.join(tmp, 'out.csv'), 'utf8');
  ok(/Stubborn Game,.*\(not played\)/.test(csv) && !/0 of 0/.test(csv), 'the export says not played instead of 0 of 0');
  // ---- disconnecting still takes a platform's games out
  await call('prov-disconnect', 'gog'); await call('prov-disconnect', 'steam');
  ok(!(await all()).some((e) => e.source === 'gog' || e.source === 'steam'), 'disconnected: gone from the library');
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  process.exit();
})().catch((e) => { console.log('FAIL', 'stopped: ' + (e && e.stack)); process.exit(1); });
