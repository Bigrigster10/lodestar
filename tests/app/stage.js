// The stage for the tests of the games Lodestar finds by itself: the whole program (main.js) with a pretend Electron, a
// pretend PC with two drives (D and Q:, which can go silent), pretend running programs and pretend websites. It can be
// closed and opened again, and nothing of the PC it runs on is ever looked at.
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const { AsyncLocalStorage } = require('async_hooks');
const { pathToFileURL } = require('url');
const { makeSteam, makeGame, tmpdir, sleep } = require('../adder/helpers'), { writePc, writeShortcuts } = require('./pc');
const noop = () => {};

module.exports = (name, timers = {}) => {
  const tmp = tmpdir(`lodestar-${name}-`), at = (...p) => path.join(tmp, ...p), D = (...p) => at('D', ...p), Q = (...p) => at('Q', ...p), data = at('data'), flag = at('silent'), pc = at('pc.json');
  for (const d of [D(), Q(), data, at('home', 'Documents')]) fs.mkdirSync(d, { recursive: true });
  const steamDir = makeSteam(tmp, { 22: 'Me' });
  Object.assign(process.env, {
    LODESTAR_DATA_DIR: data, USERPROFILE: at('home'), APPDATA: at('appdata'), LOCALAPPDATA: at('local'), PUBLIC: at('public'), PROGRAMDATA: at('pd'),
    LODESTAR_STEAM_DIR: steamDir, LODESTAR_FAKE_ACTIVE_USER: '22', LODESTAR_FAKE_STEAM: 'stopped', LODESTAR_LEGACY_ADDER_CONFIG: at('none.json'), LODESTAR_PC_LISTS: pc,
    LODESTAR_FAKE_DRIVE: `${Q()}|${flag}`, AM_DRIVE_LATE_MS: '1500', AM_DRIVE_FRESH_MS: '50', AM_DRIVE_PAUSE_MS: '60',
    AM_LOCAL_MS: '60', AM_PLAY_MS: '60', AM_FAST_MS: '60', AM_EMU_MS: '999999', AM_EMU_FAST_MS: '999999', AM_ONLINE_MS: '999999', AM_SYNC_DELAY: '999999999', AM_LIST_DELAY: '999999999', AM_EPIC_MS: '999999',
    AM_DIP_MS: '200', AM_SAVES_MS: '200', AM_SAVES_SOON_MS: '200', AM_ROOTS_MS: '200', AM_ROOTS_SOON_MS: '200', AM_SGDB_GAP: '1',
    AM_FOUND_DELAY: '10', AM_FOUND_MS: '999999', AM_FOUND_WATCH_MS: '60', AM_FOUND_WAIT_MS: '40', AM_FOUND_REST_MS: '1', AM_FOUND_READ_MS: '60', ...timers,
  });

  // ---- what's on the PC
  const w = (p, c = 'x') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof c === 'string' ? c : JSON.stringify(c)); return p; };
  const exe = (...p) => { const f = path.join(...p); return makeGame(path.dirname(f), path.basename(f), 60000); };
  /** An emulator next to a game: its App ID (or none) and its achievements. */
  const emu = (dir, id, names = ['A1', 'A2', 'A3']) => {
    if (id) w(path.join(dir, 'steam_settings', 'steam_appid.txt'), String(id));
    if (names) w(path.join(dir, 'steam_settings', 'achievements.json'), names.map((n) => ({ name: n, displayName: 'The ' + n, description: 'd' })));
    w(path.join(dir, 'steam_api64.dll'));
  };
  const now = () => Math.floor(Date.now() / 1000);
  /** What an emulator saved: { A1: when it was unlocked, or 0 } */
  const saves = (id, got, folder = at('appdata', 'GSE Saves')) => w(path.join(folder, String(id), 'achievements.json'), Object.fromEntries(Object.entries(got).map(([k, t]) => [k, { earned: !!t, earned_time: t || 0 }])));
  const conn = (id, c) => w(path.join(data, `conn-${id}.json`), { enc: false, data: JSON.stringify(c) });
  /** What you played on Steam itself, in minutes: { App ID: 60 } */
  const played = (mins) => w(path.join(steamDir, 'userdata', '22', 'config', 'localconfig.vdf'), `"UserLocalConfigStore"\n{\n\t"Software"\n\t{\n\t\t"Valve"\n\t\t{\n\t\t\t"Steam"\n\t\t\t{\n\t\t\t\t"apps"\n\t\t\t\t{\n${
    Object.entries(mins).map(([id, m]) => `\t\t\t\t\t"${id}"\n\t\t\t\t\t{\n\t\t\t\t\t\t"LastPlayed"\t\t"1700000000"\n\t\t\t\t\t\t"Playtime"\t\t"${m}"\n\t\t\t\t\t}\n`).join('')}\t\t\t\t}\n\t\t\t}\n\t\t}\n\t}\n}\n`);
  /** The games you added to Steam, what the launchers' lists say, and Steam's pictures of a game: { name: ['cover.jpg', 'hero.png'] } */
  async function has(cuts, registry = {}, pictures = {}) {
    const ids = await writeShortcuts(steamDir, '22', cuts), grid = path.join(steamDir, 'userdata', '22', 'config', 'grid');
    cuts.forEach((c, i) => { for (const p of pictures[c.name] || []) w(path.join(grid, ids[i] + (/^cover/.test(p) ? 'p' : '_hero') + path.extname(p)), 'PICTURE ' + p); });
    writePc(pc, { drives: [D(), Q()], registry });
    return (c, kind, ext = '.jpg') => path.join(grid, ids[cuts.findIndex((x) => x.name === c)] + (kind === 'cover' ? 'p' : '_hero') + ext);
  }

  // ---- websites
  // steam: your account there, once a test has one: { own: [what GetOwnedGames says], private: Set of App IDs, got: { App ID: [what you unlocked there] }, down: Set }
  // late: how long the store thinks about a name (ms). offline: it can't be reached
  const web = { asked: [], names: {}, search: {}, schemas: {}, art: {}, steam: null, late: 0, offline: false };
  global.fetch = async (url) => {
    const u = new URL(String(url)), id = u.searchParams.get('appid');
    web.asked.push(u);
    const answer = (o, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, text: async () => JSON.stringify(o) });
    if (u.hostname === 'store.steampowered.com') { if (web.late) await sleep(web.late); if (web.offline) throw new Error('offline'); const n = u.searchParams.get('term'); return answer({ items: web.search[n] ? [{ type: 'app', id: web.search[n], name: n }] : [] }); }
    if (/GetItems/.test(u.pathname)) return answer({ response: { store_items: JSON.parse(u.searchParams.get('input_json')).ids.filter((x) => web.names[x.appid]).map((x) => ({ appid: x.appid, id: x.appid, name: web.names[x.appid], type: 0 })) } });
    if (/GetSchemaForGame/.test(u.pathname)) return answer({ game: web.schemas[id] ? { availableGameStats: { achievements: web.schemas[id].map((n) => ({ name: n, displayName: 'Official ' + n })) } } : {} });
    if (web.steam && /GetOwnedGames/.test(u.pathname)) return answer({ response: { game_count: web.steam.own.length, games: web.steam.own } });
    if (web.steam && /GetPlayerAchievements/.test(u.pathname)) {
      const no = (error, status) => answer({ playerstats: { error, success: false } }, status);
      if (web.steam.down.has(id)) return no('Internal server error', 500);
      if (web.steam.private.has(id)) return no('Profile is not public', 403);
      return web.steam.got[id] ? answer({ playerstats: { success: true, gameName: web.names[id], achievements: ['A1', 'A2', 'A3'].map((a) => ({ apiname: a, achieved: web.steam.got[id].includes(a) ? 1 : 0, unlocktime: 1700000000 })) } }) : no('Requested app has no stats', 400);
    }
    if (u.hostname === 'www.steamgriddb.com') {
      const [, kind, which, key] = u.pathname.match(/\/api\/v2\/(\w+)\/(\w+)\/(.+)$/) || [], of = (k) => web.art[decodeURIComponent(k || '')];
      if (kind === 'search') return answer({ success: true, data: of(key) ? [{ id: of(key), name: decodeURIComponent(key) }] : [] });
      if (kind === 'games') return of(which === 'id' ? 'id ' + key : 'app ' + key) ? answer({ success: true, data: { id: of(which === 'id' ? 'id ' + key : 'app ' + key), name: 'Official Name' } }) : answer({ success: false }, 404);
      if (kind === 'grids') return answer({ success: true, data: [{ url: `https://cdn2.steamgriddb.com/grid/${key}.png`, thumb: `https://cdn2.steamgriddb.com/thumb/${key}.jpg` }] });
      if (kind === 'heroes') return answer({ success: true, data: [{ url: `https://cdn2.steamgriddb.com/hero/${key}.png` }] });
    }
    throw new Error('offline');
  };

  // ---- the program. Everything one run of it starts later on belongs to that run, and ends with it.
  const stage = { running: [], launched: [], switches: [], children: [], refuses: new Set(), really: new Set() }, runs = new AsyncLocalStorage();
  let app = null;
  for (const k of ['setTimeout', 'setInterval', 'setImmediate']) {
    const real = global[k];
    global[k] = (fn, ...a) => {
      const mine = runs.getStore(), over = !!mine && mine.over, t = over ? real(noop, 0) : real(fn, ...a);
      if (mine && !over) mine.timers.push(t);
      return t;
    };
  }
  const clear = (t) => { clearTimeout(t); clearImmediate(t); };
  class Win extends EE {
    constructor() { super(); const mine = runs.getStore() || app; this.webContents = Object.assign(new EE(), { send: (c, d) => { if (c === 'changed') mine.told.push(d); }, isLoading: () => false, getURL: () => '', setWindowOpenHandler: noop, capturePage: async () => null }); }
    isVisible() { return !!app.front; } isDestroyed() { return false; } isMinimized() { return false; } isFocused() { return !!app.front; }
  }
  for (const m of ['destroy', 'show', 'hide', 'focus', 'restore', 'loadFile', 'removeMenu', 'flashFrame', 'setTitleBarOverlay', 'setBackgroundColor', 'setBounds', 'setAlwaysOnTop', 'setIgnoreMouseEvents', 'showInactive']) Win.prototype[m] = noop;
  const image = { resize: () => image, isEmpty: () => true, toPNG: () => Buffer.alloc(0) };
  const electron = (mine) => ({
    app: Object.assign(new EE(), { requestSingleInstanceLock: () => true, commandLine: { appendSwitch: (s) => stage.switches.push(s) }, setName: noop, setPath: noop, getPath: () => data, getAppPath: () => data, getVersion: () => '3.0.0', whenReady: () => Promise.resolve(), setAppUserModelId: noop, setLoginItemSettings: noop, quit: noop, isPackaged: false }),
    ipcMain: { handle: (n, f) => { mine.H[n] = (...a) => f({}, ...a); }, on: noop }, BrowserWindow: Win, clipboard: { writeText: noop }, session: stage.session || {},
    dialog: { showOpenDialog: async (_w, o) => { mine.dialogs.push(o); return stage.picks ? { filePaths: [stage.picks] } : { canceled: true, filePaths: [] }; }, showSaveDialog: async () => (stage.saveTo ? { filePath: stage.saveTo } : { canceled: true }) },
    shell: { openExternal: async (u) => { mine.opened.push(u); }, openPath: async (p) => { mine.opened.push(p); return ''; }, showItemInFolder: (p) => { mine.shown.push(p); }, writeShortcutLink: (p, how, o) => { mine.links[p] = o || how; fs.writeFileSync(p, 'link'); return true; } },
    globalShortcut: { register: (k, f) => { if (stage.taken === k) return false; mine.keys[k] = f; return true; }, unregister: (k) => { delete mine.keys[k]; } }, safeStorage: { isEncryptionAvailable: () => false }, Menu: { buildFromTemplate: (t) => t },
    Tray: class extends EE { setToolTip() {} setContextMenu() {} }, Notification: class extends EE { constructor(o) { super(); mine.notes.push(o.title); } show() {} static isSupported() { return true; } },
    nativeImage: { createFromPath: () => image, createFromDataURL: () => image, createThumbnailFromPath: async (p, size) => { if (!stage.shrink) throw new Error('no thumbnail'); return stage.shrink(p, size); } }, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
  });
  const real = require('child_process'), cp = { ...real,
    execFile: (c, a, o, cb) => { const line = [c, ...a].join(' '); if (/tasklist/.test(line)) stage.asked = (stage.asked || 0) + 1; cb(null, c === 'reg' && stage.registry ? stage.registry(a[1]) : /tasklist/.test(line) ? stage.running.map((n) => `"${n}","1234","Console"`).join('\r\n') : ''); return { pid: 4242 }; },
    // Only Lodestar's own helpers really run. A game that is started is written down instead.
    spawn: (cmd, args, opts) => {
      if (cmd === process.execPath || /\\cmd\.exe$/i.test(cmd)) return real.spawn(cmd, args, opts);
      stage.launched.push({ cmd, args, cwd: opts.cwd });
      if (stage.really.has(cmd)) return real.spawn(cmd, args, opts);
      if (/\.(bat|cmd)$/i.test(cmd)) throw Object.assign(new Error('spawn EINVAL'), { code: 'EINVAL' });   // Node only runs programs
      const child = Object.assign(new EE(), { unref: noop }); stage.children.push(child);
      setTimeout(() => (stage.refuses.has(cmd) ? child.emit('error', Object.assign(new Error('spawn UNKNOWN'), { code: 'UNKNOWN' })) : child.emit('spawn')), 1);
      return child;
    } };
  const osx = { ...os, setPriority: noop }, load = Module._load;
  Module._load = function (r, ...a) {
    if (r === 'electron') return app.electron;
    if (r === 'child_process') return cp;
    if (r === 'os') return osx;
    const got = load.call(this, r, ...a);
    return r === './adder/ipc' ? { ...got, registerAdder: (o) => { app.adder = o; return got.registerAdder(o); } } : got;
  };

  Object.assign(stage, {
    tmp, at, D, Q, data, flag, steamDir, w, exe, emu, saves, conn, played, has, web, now, sleep, url: (p) => pathToFileURL(p).href,
    json: (f) => JSON.parse(fs.readFileSync(path.join(data, f), 'utf8')),
    until: async (f, ms = 8000) => { const t0 = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(15); } },
    app: () => app,
    /** Opens Lodestar. One that was open is closed first, after it has written down what it knows. */
    start: async (env = {}) => {
      if (app) { await sleep(1700); app.over = true; app.timers.forEach(clear); await sleep(30); }
      Object.assign(process.env, env);
      app = { told: [], notes: [], opened: [], shown: [], dialogs: [], links: {}, keys: {}, H: {}, timers: [] };
      app.electron = electron(app);
      const keep = /node_modules|[\\/]tests[\\/]/;
      for (const k of Object.keys(require.cache)) if (!keep.test(k)) delete require.cache[k];
      runs.run(app, () => require(path.join(__dirname, '..', '..', 'main.js')));
      await sleep(20);
    },
    /** The addresses that were opened in the browser. */
    openedUrls: () => app.opened, keys: () => app.keys,
    call: async (n, ...a) => {
      if (!app.H[n]) throw new Error('nobody answers "' + n + '"');
      const r = await runs.run(app, () => app.H[n](...a));
      if (r && r.ok === false) throw new Error(r.error);
      return r && 'ok' in r && 'data' in r ? r.data : r;
    },
  });
  return stage;
};
