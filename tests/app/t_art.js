process.env.AM_SGDB_GAP = '5'; process.env.AM_SYNC_GAP = '5'; process.env.AM_LOCAL_MS = '999999'; process.env.AM_ONLINE_MS = '999999'; process.env.AM_PLAY_MS = '999999'; process.env.AM_EMU_MS = '999999'; process.env.AM_EMU_FAST_MS = '999999'; process.env.AM_SYNC_DELAY = '999999';
process.env.LODESTAR_STEAM_DIR = require('path').join(__dirname, 'no-steam');   // not there: never look at a real one
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'am-')), H = {}, sent = [];
process.env.APPDATA = tmp; process.env.USERPROFILE = tmp;
const win = { webContents: { send: (...a) => sent.push(a), isLoading: () => false }, on() {}, loadFile() {}, isDestroyed: () => false, isVisible: () => true, isFocused: () => true, hide() {}, show() {}, focus() {}, isMinimized: () => false };
const electron = { app: { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName() {}, setPath() {}, on() {}, getPath: () => tmp, whenReady: () => Promise.resolve(), setAppUserModelId() {}, setLoginItemSettings() {}, isPackaged: true },
  ipcMain: { handle: (n, f) => { H[n] = (...a) => f({}, ...a); } }, BrowserWindow: function () { return win; }, dialog: {}, shell: {}, safeStorage: { isEncryptionAvailable: () => false }, session: { fromPartition: () => ({ setUserAgent() {} }) },
  Tray: function () { this.setToolTip = () => {}; this.on = () => {}; this.setContextMenu = () => {}; }, Menu: { buildFromTemplate: (t) => t },
  Notification: class extends EE { static isSupported() { return false; } }, nativeImage: { createFromPath: () => ({ resize: () => ({}) }) }, clipboard: {}, screen: {} };
const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? electron : orig.call(this, r, ...a); };
const sg = [];
const J = (o, s = 200) => ({ ok: s < 400, status: s, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(o) });
global.fetch = async (u) => { u = String(u);
  if (u.includes('steamgriddb.com')) { sg.push(u.replace('https://www.steamgriddb.com/api/v2/', ''));
    let m;
    if ((m = u.match(/games\/steam\/(\d+)/))) return J({ success: true, data: { id: 1000 + +m[1], name: 'SGDB ' + m[1], release_date: 1500000000 } });
    if ((m = u.match(/games\/id\/(\d+)/))) return J({ success: true, data: { id: +m[1], name: 'Picked ' + m[1] } });
    if ((m = u.match(/search\/autocomplete\/([^?]+)/))) { const t = decodeURIComponent(m[1]); if (t === 'celeste') return J({ success: true, data: [{ id: 1, name: 'Celeste' }] }); return J({ success: true, data: t.includes('Sonic') ? [{ id: 77, name: 'Sonic the Hedgehog' }, { id: 78, name: 'Sonic 2' }] : [] }); }
    if ((m = u.match(/grids\/game\/(\d+)/))) return J({ success: true, data: [{ url: `https://cdn2.steamgriddb.com/grid/${m[1]}.png`, thumb: `https://cdn2.steamgriddb.com/thumb/${m[1]}.png` }] });
    if ((m = u.match(/heroes\/game\/(\d+)/))) return J({ success: true, data: [{ url: `https://cdn2.steamgriddb.com/hero/${m[1]}.png` }] });
    return J({ success: false }, 404);
  }
  if (/ResolveVanity|GetOwnedGames/.test(u)) return J({ response: { success: 1, steamid: '76561190000000001', games: [{ appid: 10, name: 'CS', playtime_forever: 0 }, { appid: 20, name: 'TF', playtime_forever: 0 }] } });
  if (/API_GetUserCompletionProgress/.test(u)) return J({ Total: 1, Results: [{ GameID: 7, Title: 'Sonic the Hedgehog™ (PS4)', ConsoleName: 'MD', MaxPossible: 4, NumAwarded: 2 }] });
  return J({}, 404);
};
require(require('path').join(__dirname, '..', '..', 'main.js'));
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (n, ...a) => { const r = await H[n](...a); if (r && r.ok === false) throw new Error(r.error); return r && 'data' in r ? r.data : r; };
(async () => {
  await sleep(30);
  await call('sgdb-connect', 'KEY');
  let st = await call('prov-connect', 'steam', { key: 'K', profile: 'me' });
  ok(st.games.every((g) => !g.art), 'first time: no art yet, fetching starts in the background');
  await sleep(300);
  const g2 = await call('prov-games', 'steam');
  ok(g2.find((g) => g.id === '10').art.thumb === 'https://cdn2.steamgriddb.com/thumb/1010.png', 'Steam games get covers matched by App ID');
  ok(sg.some((u) => u === 'games/steam/10') && !sg.some((u) => /autocomplete\/CS/.test(u)), 'Steam match is exact (no name guessing)');
  const ra = await call('prov-connect', 'ra', { user: 'u', key: 'k' }); await sleep(250);
  ok(sg.some((u) => u === 'search/autocomplete/Sonic%20the%20Hedgehog'), 'name search cleans "™ (PS4)" off titles: ' + sg.filter((u) => /autocomplete/.test(u)).join(' | '));
  let L = await call('library');
  ok(L.games.find((e) => e.key === 'ra:7').thumb === 'https://cdn2.steamgriddb.com/thumb/77.png', 'Home/library picks up the new cover');
  let list = await call('art-list');
  ok(list.length >= 1 && list.find((r) => r.gk === 'ra:7').status === 'ok' && list.find((r) => r.gk === 'ra:7').art.sgdbName === 'Sonic the Hedgehog', 'Art manager lists every game with its match');
  const res = await call('art-search', 'Sonic');
  ok(res.length === 2 && res[1].thumb === 'https://cdn2.steamgriddb.com/thumb/78.png' && res[1].name === 'Sonic 2', 'manual search shows choices with covers');
  await call('art-set', 'ra:7', 78); await sleep(200);
  list = await call('art-list');
  ok(list.find((r) => r.gk === 'ra:7').override === '78' && list.find((r) => r.gk === 'ra:7').art.thumb.endsWith('/78.png') && sg.includes('games/id/78'), 'picking a different match fixes the cover');
  L = await call('library'); ok(L.games.find((e) => e.key === 'ra:7').thumb.endsWith('/78.png'), 'fixed cover shows on Home');
  process.env.AM_SGDB_GAP = '150'; const before = sg.length; const f = await call('art-fetch', { force: true });
  ok(f.queued >= 1, 'Refresh all re-queues every game: ' + f.queued);
  const s1 = await call('sgdb-status'); ok(s1.progress && s1.progress.total >= 1, 'progress is reported while it runs');
  await sleep(700); process.env.AM_SGDB_GAP = '5'; ok(sg.length > before && !(await call('sgdb-status')).progress, 'bulk refresh finished');
  await call('art-set', 'ra:7', null); await sleep(150);
  ok((await call('art-list')).find((r) => r.gk === 'ra:7').art.thumb.endsWith('/77.png'), 'reset goes back to the automatic match');
  const mp = await call('art-map', [{ gk: 'steam:20', name: 'TF' }]); ok(mp['steam:20'] && mp['steam:20'].hero, 'art-map gives covers for games already on screen');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('ERR', e.stack); process.exit(1); });
