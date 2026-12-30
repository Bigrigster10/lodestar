// Steam games that aren't your own: the ones your Steam family shares with you, and ones you played without owning them.
// Steam's list only has games you own. The rest is worked out from Steam's own files on this PC (who's in the family, what
// you played, what's installed) and from the game lists of the others in the family. Runs main.js with a pretend Electron,
// a pretend Steam folder and a pretend Steam website.
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await f(); if (v) return v; await sleep(15); } return null; };
const ROOT = path.join(__dirname, '..', '..'), MAIN = path.join(ROOT, 'main.js'), noop = () => {};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-family-'));
const steam = path.join(tmp, 'Steam'), data = path.join(tmp, 'data');
for (const d of [data, path.join(tmp, 'appdata'), path.join(tmp, 'home', 'Documents')]) fs.mkdirSync(d, { recursive: true });
Object.assign(process.env, {
  LODESTAR_DATA_DIR: data, USERPROFILE: path.join(tmp, 'home'), APPDATA: path.join(tmp, 'appdata'), LOCALAPPDATA: path.join(tmp, 'local'), PUBLIC: path.join(tmp, 'public'), PROGRAMDATA: path.join(tmp, 'pd'),
  LODESTAR_STEAM_DIR: steam, LODESTAR_FAKE_STEAM: 'stopped', LODESTAR_LEGACY_ADDER_CONFIG: path.join(tmp, 'none.json'),
  AM_LOCAL_MS: '999999', AM_EMU_MS: '999999', AM_ONLINE_MS: '999999', AM_PLAY_MS: '999999', AM_FAST_MS: '999999', AM_EMU_FAST_MS: '999999', AM_SYNC_DELAY: '250', AM_SYNC_GAP: '1', AM_SYNC_CHECK_MS: '100', AM_FAMILY_MS: '400', AM_SGDB_GAP: '5', AM_HERE_MS: '30', AM_STEAM_RUN_MS: '40',
});
// What Windows' registry says about Steam: the game that runs, and who is signed in to Steam
const cp = require('child_process'), execFile = cp.execFile, reg = { RunningAppID: 0, ActiveUser: 1001 };
cp.execFile = (exe, args, o, done) => { if (exe !== 'reg') return execFile(exe, args, o, done); const k = args[args.indexOf('/v') + 1]; setTimeout(() => done(k in reg ? null : new Error('none'), `    ${k}    REG_DWORD    0x${(reg[k] || 0).toString(16)}\r\n`), 1); };
const w = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof c === 'string' ? c : JSON.stringify(c)); };

// ---- the people: you, and three others in your Steam family
const ME = 1001, SAM = 2002, HIDDEN = 3003, KIM = 4004, STRANGER = 5005;
const sid = (account) => String(76561197960265728n + BigInt(account)), KEY = 'THE-KEY';
// ---- the games, as Steam's store describes them: name, kind (0 game, 1 demo, 6 program), free, can be shared
const STORE = {
  10: ['Own Quest', 0, false, true], 11: ['Tiny Own Game', 0, false, true], 12: ['Unplayed Own Game', 0, false, true], 13: ['Quiet Hours', 0, false, true],
  20: ['Shared Quest', 0, false, true], 21: ['Shared Later', 0, false, true], 22: ['Not For Sharing', 0, false, false], 23: ['Kim Racer', 0, false, true], 24: ['Shared Paint', 6, false, true],
  30: ['Hidden Owner Saga', 0, false, true], 31: ['Free For All', 0, true, true], 32: ['Saga Demo', 1, false, false], 33: ['Keep This Quiet', 0, false, true], 34: ['Free And Played', 0, true, true],
  40: ['Old Favourite', 0, false, true], 41: ['Old Tool', 6, false, false], 42: ['Private Matter', 0, false, true], 44: ['Wobbly Answer', 0, false, true], 45: ['Never Any Answer', 0, false, true], 46: ['Sold Long Ago', 0, false, true], 47: ['Quiet Since Then', 0, false, true], 99: ['Not Your Business', 0, false, true],
};
const own = [{ appid: 10, name: 'Own Quest', playtime_forever: 120, rtime_last_played: 1700000100 }, { appid: 12, name: 'Unplayed Own Game', playtime_forever: 0 }, { appid: 13, name: 'Quiet Hours', playtime_forever: 0 }];
let noTiny = false;
const tiny = { appid: 11, name: 'Tiny Own Game', playtime_forever: 30, rtime_last_played: 1700000050 };   // "limited profile features": Steam only lists it when asked to
const lists = {
  [sid(SAM)]: [{ appid: 10, name: 'Own Quest', playtime_forever: 7777 }, { appid: 20, name: 'Shared Quest', playtime_forever: 9999, rtime_last_played: 1800000000 }, { appid: 21, name: 'Shared Later', playtime_forever: 600 }, { appid: 22, name: 'Not For Sharing', playtime_forever: 1 }, { appid: 24, name: 'Shared Paint', playtime_forever: 0 }],
  [sid(KIM)]: [{ appid: 23, name: 'Kim Racer', playtime_forever: 60 }, { appid: 20, name: 'Shared Quest', playtime_forever: 3 }],
};
// ---- achievements: which of the two in each game you have. 41 has none. Steam refuses 33 and 42 (marked as private), and fails for 44 and 45.
const got = { 10: ['A'], 11: ['A'], 12: [], 13: ['B'], 20: ['A'], 21: [], 23: [], 24: [], 30: ['A', 'B'], 34: ['B'], 40: ['A', 'B'], 43: ['B'], 46: ['A'], 47: ['A'], 480: ['A'], 99: ['A'] };
const broken = new Set([44, 45]), refused = new Set([33, 42]);
let hold = null, slow = 0, kimFails = false, kimHangs = false, profile = 'open';   // your own profile: 'open', 'closing' (private as soon as the list has been read) or 'closed'

// ---- Steam's own files: what you played (minutes), who's in the family, and what's installed on which drive
const played = { 10: 120, 11: 30, 13: 48, 20: 90, 30: 45, 40: 300, 41: 500, 42: 60, 43: 15, 44: 20, 45: 25, 34: 25, 480: 1000, 31: 0 };
const lately = {};   // played again since
const appsVdf = (mins) => Object.entries(mins).map(([id, m], i) => `\t\t\t\t\t"${id}"\n\t\t\t\t\t{\n\t\t\t\t\t\t"LastPlayed"\t\t"${lately[id] || 1700000000 + i * 10}"\n${m ? `\t\t\t\t\t\t"Playtime"\t\t"${m}"\n` : ''}\t\t\t\t\t}\n`).join('');
const familyVdf = (people) => (people.length ? `\t"FamilyGroup"\n\t{\n\t\t"groupid"\t\t"77"\n\t\t"name"\t\t"The \\"Best\\" Family"\n\t\t"members"\n\t\t{\n${people.map((p, i) => `\t\t\t"${i}"\n\t\t\t{\n\t\t\t\t"accountid"\t\t"${p}"\n\t\t\t\t"role"\t\t"1"\n\t\t\t}\n`).join('')}\t\t}\n\t}\n` : '');
const account = (id, mins, people) => w(path.join(steam, 'userdata', String(id), 'config', 'localconfig.vdf'),
  `"UserLocalConfigStore"\n{\n\t"friends"\n\t{\n\t\t"PersonaName"\t\t"Someone"\n\t}\n\t"Software"\n\t{\n\t\t"Valve"\n\t\t{\n\t\t\t"Steam"\n\t\t\t{\n\t\t\t\t"apps"\n\t\t\t\t{\n${appsVdf(mins)}\t\t\t\t}\n\t\t\t}\n\t\t}\n\t}\n${familyVdf(people)}}\n`);
account(ME, played, [ME, SAM, HIDDEN, KIM]);
account(STRANGER, { 99: 5000 }, []);   // somebody else who uses this PC
w(path.join(steam, 'steamapps', 'libraryfolders.vdf'), '"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"C:\\\\Steam"\n\t\t"apps"\n\t\t{\n\t\t\t"10"\t\t"1"\n\t\t\t"228980"\t\t"1"\n\t\t}\n\t}\n\t"1"\n\t{\n\t\t"path"\t\t"D:\\\\Games"\n\t\t"apps"\n\t\t{\n\t\t\t"30"\t\t"1"\n\t\t\t"31"\t\t"1"\n\t\t\t"32"\t\t"1"\n\t\t\t"33"\t\t"1"\n\t\t\t"34"\t\t"1"\n\t\t}\n\t}\n}\n');

// ---- Steam's website
const asked = [];
global.fetch = async (url, { signal } = {}) => {
  const u = new URL(String(url)), q = (k) => u.searchParams.get(k), id = Number(q('appid'));
  asked.push(u);
  const answer = (o, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, text: async () => (typeof o === 'string' ? o : JSON.stringify(o)) });
  if (u.hostname !== 'api.steampowered.com') throw new Error('offline');
  if (slow) await sleep(slow);
  if (hold && hold.what(u, id)) await new Promise((go) => hold.waiting.push(go));
  if (/GetOwnedGames/.test(u.pathname)) {
    if (q('key') !== KEY) return answer('<html>Forbidden</html>', 403);
    if (q('steamid') === sid(ME) && profile === 'closed') return answer({ response: {} });
    if (q('steamid') === sid(ME) && profile === 'closing') profile = 'closed';
    if (q('steamid') === sid(ME)) return answer({ response: { game_count: own.length, ...(own.length ? { games: q('skip_unvetted_apps') === '0' && !noTiny ? [...own, tiny] : own } : {}) } });
    if (q('steamid') === sid(KIM) && kimHangs) return new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('timeout'))));
    if (q('steamid') === sid(KIM) && kimFails) return answer('<html>Service Unavailable</html>', 503);
    const l = lists[q('steamid')];
    return answer({ response: l ? { game_count: l.length, games: l } : {} });   // a list that isn't public comes back empty
  }
  if (/GetItems/.test(u.pathname)) {
    const want = JSON.parse(q('input_json')).ids.map((x) => x.appid);
    return answer({ response: { store_items: want.map((a) => { const s = STORE[a]; return s ? { item_type: 0, id: a, appid: a, success: 1, visible: true, name: s[0], type: s[1], ...(s[2] ? { is_free: true } : {}), categories: { feature_categoryids: s[3] ? [22, 62] : [22] } } : { item_type: 0, id: a, appid: a, success: 1, visible: false }; }) } });
  }
  const has = got[id] || id === 44;
  if (/GetSchemaForGame/.test(u.pathname)) return answer({ game: has || refused.has(id) ? { gameName: 'ValveTestApp' + id, availableGameStats: { achievements: [{ name: 'A', displayName: 'First' }, { name: 'B', displayName: 'Second' }] } } : {} });
  if (/GetPlayerAchievements/.test(u.pathname)) {
    if (refused.has(id) || profile === 'closed') return answer({ playerstats: { error: 'Profile is not public', success: false } }, 403);
    if (broken.has(id)) return answer({ playerstats: { error: 'Internal server error', success: false } }, 500);
    if (!has) return answer({ playerstats: { error: 'Requested app has no stats', success: false } }, 400);
    return answer({ playerstats: { steamID: q('steamid'), gameName: id === 43 ? 'Gone From The Store' : (STORE[id] || ['Spacewar'])[0], success: true, achievements: ['A', 'B'].map((a) => ({ apiname: a, achieved: got[id].includes(a) ? 1 : 0, unlocktime: got[id].includes(a) ? 1700000200 : 0 })) } });
  }
  return answer({});
};

// ---- the pretend Electron
let env = null;
class Win extends EE {
  constructor() { super(); const mine = env; this.webContents = Object.assign(new EE(), { send: (c, d) => { if (c === 'changed') mine.told.push(d); }, isLoading: () => false, getURL: () => '', setWindowOpenHandler: noop, capturePage: async () => null }); }
  isVisible() { return false; } isDestroyed() { return false; } isMinimized() { return false; } isFocused() { return false; }
}
for (const m of ['show', 'hide', 'focus', 'restore', 'loadFile', 'removeMenu', 'flashFrame', 'setTitleBarOverlay', 'setBackgroundColor', 'setBounds', 'setAlwaysOnTop', 'setIgnoreMouseEvents', 'showInactive']) Win.prototype[m] = noop;
const image = { resize: () => image, isEmpty: () => true, toPNG: () => Buffer.alloc(0) };
const electron = (mine) => ({
  app: Object.assign(new EE(), { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName: noop, setPath: noop, getPath: () => data, getAppPath: () => data, getVersion: () => '3.0.0', whenReady: () => Promise.resolve(), setAppUserModelId: noop, setLoginItemSettings: noop, quit: noop, isPackaged: false }),
  ipcMain: { handle: (n, f) => { mine.H[n] = (...a) => f({}, ...a); }, on: noop }, BrowserWindow: Win, dialog: {}, clipboard: {}, session: {},
  shell: { openExternal: async () => {}, openPath: async () => '' }, safeStorage: { isEncryptionAvailable: () => false }, Menu: { buildFromTemplate: (t) => t },
  Tray: class extends EE { setToolTip() {} setContextMenu() {} }, Notification: class extends EE { show() { mine.notes++; } static isSupported() { return true; } },
  nativeImage: { createFromPath: () => image, createFromDataURL: () => image }, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
});
const load = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? env.electron : load.call(this, r, ...a); };
function start() {
  asked.length = 0;
  env = { told: [], H: {}, notes: 0 };
  env.electron = electron(env);
  for (const k of Object.keys(require.cache)) if (!k.includes('node_modules')) delete require.cache[k];
  require(MAIN);
}
const raw = (n, ...a) => env.H[n](...a);
const call = async (n, ...a) => { const r = await raw(n, ...a); if (r && r.ok === false) throw new Error(r.error); return r && 'ok' in r && 'data' in r ? r.data : r; };
const tab = async () => Object.fromEntries((await call('prov-games', 'steam')).map((g) => [g.id, g]));
const library = async () => Object.fromEntries((await call('library')).games.filter((g) => g.source === 'steam').map((g) => [g.gid, g]));
const synced = () => until(async () => { const l = await call('library'); return l.steamSyncAt > started && !l.sync; });
const asksFor = (re) => asked.filter((u) => re.test(u.pathname));
let started = 0;

(async () => {
  // Connected before, and the old Lodestar went through the games a minute ago
  w(path.join(data, 'conn-steam.json'), { enc: false, data: JSON.stringify({ key: KEY, steamId: sid(ME) }) });
  w(path.join(data, 'settings.json'), { steamSyncAt: Date.now() - 60000, galaxyDefault: true, adderMotion: true });
  const old = (id, name) => ({ key: 'steam:' + id, source: 'steam', gid: String(id), appId: String(id), name, thumb: null, total: 2, earned: 1, achievements: [{ id: 'A', name: 'First', earned: true, time: 1600000000 }, { id: 'B', name: 'Second', earned: false, time: 0 }], last: 1600000000 });
  w(path.join(data, 'library.json'), { 'steam:46': old(46, 'Sold Long Ago'), 'steam:47': old(47, 'Quiet Since Then') });
  started = Date.now();
  start(); await sleep(60);

  // ---- the Steam tab
  let l = await tab();
  ok(l[20] && l[20].family === true && l[20].name === 'Shared Quest', 'a game someone in your Steam family owns is on the Steam tab, marked as one');
  ok(l[20] && l[20].hours === 1.5 && l[20].sub === '1.5 h played' && l[20].last === 1700000030, 'with your own playtime, not theirs: ' + (l[20] && l[20].sub));
  ok(l[21] && l[21].family && l[21].sub === 'Not played' && l[23] && l[23].family && l[24] && l[24].family, "so are the family's games you haven't played, whoever owns them");
  ok(l[10] && !l[10].family && l[10].hours === 2 && l[12] && !l[12].family, 'a game you both own is yours');
  ok(!l[22], "a game that can't be shared isn't listed");
  ok(l[30] && l[30].family && l[30].name === 'Hidden Owner Saga' && l[30].hours === 0.8, 'someone keeps their list private: their game is there because it is installed on this PC');
  ok(!l[31] && !l[32] && !l[34] && !l[228980], 'other things that are installed (free games, demos, tools) are not');
  ok(!l[33], 'nor is a game of yours that you marked as private in Steam');
  ok(l[11] && !l[11].family && l[11].hours === 0.5, 'your own games that Steam leaves out unless asked are there as well');
  ok(!l[99], "what another account on this PC played stays out of it");
  ok(l[13] && !l[13].family && l[13].hours === 0.8 && l[13].last > 0, 'playtime you hide from the website is taken from Steam\'s files: ' + (l[13] && l[13].sub));
  const note = (await call('prov-status', 'steam')).note;
  ok(note === "5 games from your Steam family are marked Family. One family member's game list is private, so their games only show up once you install or play them, or when that person sets Game details to Public in Steam.", 'the tab explains it: ' + note);

  // ---- the background sync: everything you played goes into the library
  ok(await synced(), 'after an update the games are gone through again, even though that was done a minute ago');
  let lib = await library();
  ok(lib[20] && lib[20].earned === 1 && lib[20].total === 2 && lib[20].last === 1700000030, 'the family game you played is in the library with its achievements');
  ok(lib[30] && lib[30].earned === 2 && lib[10] && lib[10].earned === 1 && lib[11] && lib[11].earned === 1 && lib[13] && lib[13].earned === 1, 'and so are the one of the private list and your own');
  ok(lib[40] && lib[40].earned === 2 && lib[40].name === 'Old Favourite', "a game you played but don't own (any more) keeps its achievements too");
  ok(lib[43] && lib[43].name === 'Gone From The Store', 'also one the store has forgotten, under its real name: ' + (lib[43] && lib[43].name));

  // ---- when you last played: Steam's file knows it right away, its website is only asked twice a day
  const lastOf = async (id) => ((await library())[id] || {}).last, now = () => Math.floor(Date.now() / 1000), recent = (t) => Math.abs(now() - t) < 20;
  lately[10] = 1700009000; account(ME, played, [ME, SAM, HIDDEN, KIM]);
  ok(await until(async () => await lastOf(10) === 1700009000), "you played one since the last sync: it says so, without waiting for the next one");
  ok(await lastOf(20) === 1700000030 && (await library())[10].earned === 1, 'the others stay as they were, and so do its achievements');
  reg.ActiveUser = STRANGER; reg.RunningAppID = 20; await sleep(200); reg.RunningAppID = 0; await sleep(200); ok(await lastOf(20) === 1700000030, 'somebody else on this PC plays one: that is not you');
  reg.ActiveUser = ME; reg.RunningAppID = 20; ok(await until(async () => recent(await lastOf(20))), 'you start a game: you played it just now');
  const t1 = await lastOf(20); await sleep(1100); reg.RunningAppID = 0; ok(await until(async () => await lastOf(20) > t1), 'and when you quit, that is when you last played it');
  const t2 = await lastOf(20), soFar = asked.length; started = Date.now(); await call('steam-sync'); ok(await synced(), 'another sync'); asked.length = soFar; ok(await lastOf(20) === t2 && await lastOf(10) === 1700009000, "Steam's website still says an older time: the newer one stays");
  ok([21, 23, 12].every((i) => lib[i] && lib[i].played === false && !lib[i].earned && !asked.some((u) => /GetPlayerAchievements/.test(u.pathname) && u.searchParams.get('appid') === String(i))) && lib[21].family && !lib[12].family, "games you haven't played are in the library as just that, without asking about each");
  ok(!lib[33] && !lib[42] && !lib[480] && !lib[22], 'private ones, the test app and what cannot be shared are not');
  ok(!lib[41] && !lib[480], "nor are things without achievements and Steam's test app, which other games borrow");
  ok(!lib[33] && !lib[42], "a game Steam keeps private isn't there either");
  ok(!lib[44] && !lib[45], "a game Steam couldn't answer for isn't shown as if nothing were unlocked");
  ok(env.notes === 0, 'none of this is announced as a new achievement');
  ok(env.told.some((d) => d.source === 'games' && d.data === 'steam'), 'the window hears that the list has grown');
  l = await tab();
  ok(l[40] && !l[40].family && l[40].hours === 5 && l[43] && l[43].name === 'Gone From The Store' && l[34] && !l[34].family, 'then they are on the Steam tab, not marked as family');
  ok(!l[33] && !l[41] && !l[42] && !l[44] && !l[45] && !l[480] && !l[99], "what has no achievements, is private or isn't yours never shows up there");

  // ---- opening one
  const g20 = await call('prov-game', 'steam', '20'), g10 = await call('prov-game', 'steam', '10'), g40 = await call('prov-game', 'steam', '40');
  ok(g20.meta === 'From your Steam family' && g20.achievements.filter((a) => a.earned).length === 1, 'opening a family game says where it comes from: ' + g20.meta);
  ok(g10.meta === 'From your Steam account' && g40.meta === "Played on your Steam account, but not in your library", 'the others do too: ' + g40.meta);
  ok(g20.name === 'Shared Quest', 'and goes by its real name: ' + g20.name);
  const g21 = await call('prov-game', 'steam', '21');
  ok(g21.achievements.length === 2 && !g21.achievements.some((a) => a.earned), "a family game you haven't played shows what there is to unlock");
  const no42 = await raw('prov-game', 'steam', '42'), no44 = await raw('prov-game', 'steam', '44'), none = await raw('prov-game', 'steam', '45');
  ok(!no42.ok && /this game/.test(no42.error) && !/Privacy Settings/.test(no42.error), 'a private game says so, instead of asking for a public profile: ' + no42.error);
  ok(!no44.ok && /this game/.test(no44.error), "a game Steam can't answer for says that: " + no44.error);
  ok(none.ok && none.data.achievements.length === 0, 'one it can never answer for, because it has no achievements, simply has none');

  // ---- what leaves this PC
  const LIST = 'https://raw.githubusercontent.com/Bigrigster10/lodestar/data/lengths.json';   // the same file for everybody, without a word about your games
  ok(asked.every((u) => u.hostname === 'api.steampowered.com' || u.href === LIST), 'only Steam is asked: ' + [...new Set(asked.map((u) => u.hostname))].join(', '));
  ok(asksFor(/GetItems/).length > 0 && asksFor(/GetItems/).every((u) => !String(u).includes(KEY) && !String(u).includes(sid(ME))), 'the store is asked about games only, without your key or account');
  const files = fs.readdirSync(data).filter((f) => /\.json$/.test(f) && f !== 'conn-steam.json').map((f) => fs.readFileSync(path.join(data, f), 'utf8')).join('\n');
  ok(!/Keep This Quiet|Private Matter/.test(files) && !asksFor(/GetItems/).some((u) => JSON.parse(u.searchParams.get('input_json')).ids.some((x) => x.appid === 42)), 'the name of a private game is nowhere to be found');
  ok(![SAM, HIDDEN, KIM].some((p) => files.includes(sid(p)) || files.includes(`"${p}"`)), "nothing about who's in your family is stored");

  // ---- the next start, with Steam not answering for one of them
  await sleep(1700);   // the library is written a moment later
  const all = asksFor(/GetItems/), facts = all.filter((u) => /include_tag_count/.test(u.searchParams.get('input_json'))).length, items = all.length - facts, at = (await call('library')).steamSyncAt;
  const each = all.flatMap((u) => { const j = JSON.parse(u.searchParams.get('input_json')); return j.ids.map((x) => x.appid + JSON.stringify(j.data_request)); });
  ok(each.length === new Set(each).size && items <= 3 && facts <= 2, `the store is asked once, not for every list: ${items}, and ${facts} for genres`);
  kimFails = true; started = Date.now();
  start(); await sleep(60);
  l = await tab();
  ok(l[23] && l[23].family && l[20] && l[20].family, "a family list that can't be read for a moment: its games stay");
  ok(asksFor(/GetItems/).length === 0, 'and what the store said is still known');
  kimFails = false; kimHangs = true;
  const t0 = Date.now(); l = await tab();
  ok(Date.now() - t0 < 1500 && l[23] && l[23].family && l[10], 'one that never comes: the tab doesn\'t wait for it, ' + (Date.now() - t0) + ' ms');
  kimHangs = false;
  await sleep(700);
  ok((await call('library')).steamSyncAt === at, "no second sync when the last one was just now");
  kimFails = false;

  // ---- an answer that goes wrong later doesn't undo anything
  broken.add(20); broken.add(10); started = Date.now();
  await call('steam-sync'); await synced();
  lib = await library();
  ok(lib[20].earned === 1 && lib[10].earned === 1, "when Steam can't answer, what was unlocked stays");
  broken.delete(20); broken.delete(10);
  refused.add(40); env.told.length = 0; started = Date.now();
  await call('steam-sync'); await synced(); l = await tab();
  ok(!(await library())[40] && !l[40] && env.told.some((d) => d.source === 'games'), 'a game you mark as private in Steam later on disappears here too');
  ok(lib[20] && l[20] && l[34], 'and only that one');
  refused.add(20); started = Date.now();
  await call('steam-sync'); await synced(); l = await tab();
  ok(!(await library())[20] && !l[20] && l[21], "the same goes for one that's on a family member's public list");
  refused.delete(40); refused.delete(20);
  const apps = JSON.parse(fs.readFileSync(path.join(data, 'steam-apps.json'), 'utf8'));
  for (const id of [20, 40]) apps.apps[id].at -= 31 * 864e5;   // a month later they're asked about again
  await sleep(1700); fs.writeFileSync(path.join(data, 'steam-apps.json'), JSON.stringify(apps)); started = Date.now();
  start(); await sleep(60); await tab(); await call('steam-sync'); await synced(); l = await tab(); lib = await library();
  ok(lib[20] && l[20] && l[20].family && lib[40] && l[40], 'not private any more: within a month it is back');

  // ---- your whole profile becomes private while the games are gone through
  const before = Object.keys(lib).join(), listBefore = Object.keys(l).join();
  profile = 'closing'; asked.length = 0;
  await call('steam-sync'); await until(async () => asksFor(/GetPlayerAchievements/).length && !(await call('library')).sync); await sleep(30);
  ok(Object.keys(await library()).join() === before, "that isn't mistaken for every game being private: nothing is thrown out");
  profile = 'open'; l = await tab();
  ok(Object.keys(l).join() === listBefore, 'and once it is public again everything is there');

  // ---- you buy it yourself, and later leave the family
  own.push({ appid: 20, name: 'Shared Quest', playtime_forever: 96, rtime_last_played: 1700000900 });
  l = await tab();
  ok(l[20] && !l[20].family && l[20].hours === 1.6, 'a family game you bought is yours from then on');
  own.pop();
  account(ME, played, []); asked.length = 0; refused.add(47);
  l = await tab();
  ok(!l[21] && !l[23] && l[20] && !l[20].family && l[30] && !l[30].family && l[10], "out of the family: their games are gone, the ones you played stay");
  ok((await call('prov-status', 'steam')).note === '', 'and there is nothing left to explain');
  ok(asksFor(/GetOwnedGames/).length === 1 && asksFor(/GetOwnedGames/)[0].searchParams.get('steamid') === sid(ME), 'and nobody else is asked about any more');
  // In the library: 21 was only looked at. 46 was yours once and isn't in Steam's files here, and 47 neither, but you made it private.
  lib = await library();
  ok(lib[21] && !lib[21].earned && lib[46] && lib[47], '(before that, the library still has them)');
  started = Date.now(); await call('steam-sync'); await synced(); lib = await library(); l = await tab();
  ok(!lib[21], "a family game you only looked at doesn't stay behind in the library");
  ok(lib[46] && lib[46].earned === 1 && l[46] && lib[20] && lib[30], 'what you unlocked something in does');
  ok(!lib[47] && !l[47], 'unless Steam keeps it private by now');

  // ---- without Steam on this PC
  await until(() => { try { fs.renameSync(steam, steam + ' (gone)'); return true; } catch { return false; } }); started = Date.now();
  fs.rmSync(path.join(data, 'library.json'), { force: true }); fs.rmSync(path.join(data, 'steam-apps.json'), { force: true });
  start(); await sleep(60);
  l = await tab();
  ok(Object.keys(l).join() === '10,11,12,13' && !Object.values(l).some((g) => g.family), 'without Steam on this PC the tab has your own games: ' + Object.keys(l));
  ok((await call('prov-status', 'steam')).note === '' && asksFor(/GetItems/).length === 0, 'and asks nothing else');
  await until(() => { try { fs.renameSync(steam + ' (gone)', steam); return true; } catch { return false; } });

  // ---- connecting for the first time
  account(ME, played, [ME, SAM, HIDDEN, KIM]);
  await call('prov-disconnect', 'steam');
  ok(!Object.keys(await library()).length, 'disconnecting takes the Steam games out');
  start(); await sleep(60);
  const first = await call('prov-connect', 'steam', { key: KEY, profile: sid(ME) });
  ok(first.games.some((g) => g.id === '20' && g.family) && /^5 games from your Steam family/.test(first.note), 'connecting brings the family games right away');

  // ---- an account that owns nothing and plays the family's games
  await sleep(1700); await until(async () => !(await call('library')).sync);
  const mine = own.splice(0); noTiny = true;
  const none2 = await raw('prov-games', 'steam');
  ok(none2.ok && none2.data.some((g) => g.id === '20' && g.family && g.hours === 1.5), 'an account without any games of its own has the family\'s: ' + (none2.error || none2.data.length));
  own.push(...mine); noTiny = false;

  // ---- what was remembered is damaged
  await sleep(1700);
  for (const broken of ['null', '[]', '"x"', '{"family":{},"apps":null}', '{"apps":{"20":null}}', '{"fam']) {
    fs.writeFileSync(path.join(data, 'steam-apps.json'), broken);
    start(); await sleep(60);
    const r = await raw('prov-games', 'steam');
    if (!r.ok || !r.data.some((g) => g.id === '20' && g.family)) ok(false, 'a damaged file is no problem: ' + broken + ' ' + r.error);
  }
  ok(true, 'a damaged file is no problem');

  // ---- Lodestar stays open for days
  await sleep(1700); await until(async () => !(await call('library')).sync);
  const set = JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8'));
  w(path.join(data, 'settings.json'), { ...set, steamSyncAt: Date.now() - 12 * 3600e3 + 1200 });   // half a day is over in a moment
  start(); await sleep(700);
  ok(!asksFor(/GetPlayerAchievements/).length, "half a day isn't over yet: nothing to do");
  started = Date.now();
  ok(await synced() && asksFor(/GetPlayerAchievements/).length > 5, 'half a day later the games are gone through again, without starting Lodestar anew');
  await sleep(400); const n = asksFor(/GetPlayerAchievements/).length; await sleep(400);
  ok(asksFor(/GetPlayerAchievements/).length === n, 'once');

  // ---- disconnecting while that happens
  const conn = fs.readFileSync(path.join(data, 'conn-steam.json'), 'utf8');
  asked.length = 0; slow = 60;
  await call('steam-sync'); await until(() => asksFor(/GetPlayerAchievements/).length > 2);
  await call('prov-disconnect', 'steam');
  await until(async () => !(await call('library')).sync); await sleep(200); slow = 0;
  ok(!Object.keys(await library()).length && !fs.existsSync(path.join(data, 'steam-apps.json')), 'disconnecting in the middle of it leaves nothing behind: ' + Object.keys(await library()));
  asked.length = 0; slow = 60;
  w(path.join(data, 'conn-steam.json'), conn);
  const late = raw('prov-games', 'steam'); await until(() => asksFor(/GetOwnedGames/).length); await call('prov-disconnect', 'steam'); await late; slow = 0;
  ok(!fs.existsSync(path.join(data, 'steam-apps.json')), 'nor does it while the list is being read');

  // ---- somebody else's profile by mistake, and then your own, while Steam takes its time to answer for the wrong one
  const letGo = () => { const h = hold; hold = null; for (const go of h.waiting) go(); };
  hold = { what: (u, id) => id === 21 && /GetPlayerAchievements/.test(u.pathname) && u.searchParams.get('steamid') === sid(SAM), waiting: [] };
  await call('prov-connect', 'steam', { key: KEY, profile: sid(SAM) });
  await until(() => hold.waiting.length, 9000);   // its games are being gone through
  await call('prov-disconnect', 'steam');
  await call('prov-connect', 'steam', { key: KEY, profile: sid(ME) });
  await sleep(1700);   // by now your own would have started
  asked.length = 0; letGo();
  await until(async () => (await library())[40] && !(await call('library')).sync, 9000);
  const mix = await library(), theirs = asksFor(/GetPlayerAchievements/).filter((u) => u.searchParams.get('steamid') === sid(SAM)).length;
  ok(mix[21] && mix[21].family && mix[21].played === false && !mix[21].earned && mix[21].achievements === null && !theirs, 'nothing of the wrong profile gets into your library: ' + JSON.stringify([mix[21].played, mix[21].earned]) + ', ' + theirs + ' more asked');
  ok(mix[10] && mix[10].earned === 1 && mix[20] && mix[40], 'and your own games are gone through right after: ' + Object.keys(mix));
  await sleep(1700); await until(async () => !(await call('library')).sync);

  // the same while the list of the wrong one is still being read
  await call('prov-disconnect', 'steam'); w(path.join(data, 'conn-steam.json'), JSON.stringify({ enc: false, data: JSON.stringify({ key: KEY, steamId: sid(SAM) }) }));
  hold = { what: (u) => /GetOwnedGames/.test(u.pathname) && u.searchParams.get('steamid') === sid(SAM) && u.searchParams.get('include_played_free_games') === '1', waiting: [] };
  const wrong = raw('prov-games', 'steam'); await until(() => hold.waiting.length);
  await call('prov-disconnect', 'steam');
  const right = await call('prov-connect', 'steam', { key: KEY, profile: sid(ME) });
  letGo(); await wrong;
  ok((await call('prov-status', 'steam')).note === right.note && /family/.test(right.note), 'the note under the list stays the one of your own profile');
  await sleep(1700); await until(async () => !(await call('library')).sync);

  // ---- odd files
  const { accountGames } = require(path.join(ROOT, 'adder', 'steam.js'));
  const odd = path.join(tmp, 'Odd');
  ok(await accountGames(odd, sid(ME)) === null && await accountGames(steam, '76561190000000001') === null && await accountGames(steam, 'nonsense') === null, "no file, or an account number that can't be: nothing known");
  w(path.join(odd, 'userdata', String(ME), 'config', 'localconfig.vdf'), '"UserLocalConfigStore"\n{\n\t"software"\n\t{\n\t\t"valve"\n\t\t{\n\t\t\t"steam"\n\t\t\t{\n\t\t\t\t"Apps"\n\t\t\t\t{\n\t\t\t\t\t"7"\n\t\t\t\t\t{\n\t\t\t\t\t\t"playtime"\t\t"61"\n\t\t\t\t\t}\n\t\t\t\t\t"8"\t\t"what"\n\t\t\t\t\t"nine"\n\t\t\t\t\t{\n\t\t\t\t\t\t"Playtime"\t\t"5"\n\t\t\t\t\t}\n\t\t\t\t\t"9"\n\t\t\t\t\t{\n\t\t\t\t\t\t"Playtime"\t\t"many"\n\t\t\t\t\t}\n\t\t\t\t}\n\t\t\t}\n\t\t}\n\t}\n\t"FamilyGroup"\n\t{\n\t\t"members"\n\t\t{\n\t\t\t"0"\t\t"x"\n\t\t\t"1"\n\t\t\t{\n\t\t\t\t"accountid"\t\t"no"\n\t\t\t}\n\t\t\t"2"\n\t\t\t{\n\t\t\t\t"accountid"\t\t"2002"\n\t\t\t}\n\t\t}\n\t}\n');
  const here = await accountGames(odd, sid(ME));
  ok(here && [...here.played.keys()].join() === '7' && here.played.get('7').mins === 61 && here.family.join() === sid(SAM) && here.installed.size === 0, 'a file with odd entries: what makes sense is used');
  await sleep(1700);
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
