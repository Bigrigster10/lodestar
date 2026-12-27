(() => {
  const now = Math.floor(Date.now() / 1000), day = 86400;
  const names = [['First Steps','Finish the tutorial'],['Sharpshooter','Land 100 headshots'],['Cartographer','Reveal every map region'],['Iron Will','Beat a boss without healing'],['Collector','Find all 50 relics'],['Night Owl','Play past midnight'],['Speed Demon','Finish chapter 2 in under 20 minutes'],['Pacifist','Clear a level without attacking'],['Hoarder','Carry 9,999 gold'],['Untouchable','Take no damage in an arena'],['Master Chef','Cook every recipe'],['Legend','Beat the game on Nightmare'],['The Truth','???']];
  const rar = [71.2, 38.5, 12.1, 6.4, 3.3, 22.8, 0.8, 9.9, 48.1, 2.2, 15.5, 0.4, 1.1];
  const mk = (earned, off = 0) => names.map((n, i) => ({ id: 'A' + i, name: n[0], desc: n[1], hidden: i === 12, earned: earned.includes(i), time: earned.includes(i) ? now - (i * 9 + off) * day - i * 3000 : 0, icon: null, iconGray: null, rarity: rar[i] }));
  window.__games = [
    { root: 'D:/Games/Hollow Depths', name: 'Hollow Depths', appId: '1145360', progressFile: 'C:/Users/me/AppData/Roaming/GSE Saves/1145360/achievements.json', art: { hero: 'hero.jpg', release: 1600000000 }, achievements: mk([0,1,2,3,5,7,9]) },
    { root: 'D:/Games/Stardew Ranch', name: 'Stardew Ranch', appId: '413150', progressFile: 'x', achievements: mk([0,1,2,3,4,5,6,7,8,9,10,11,12], 20) },
    { root: 'D:/Games/Neon Drift', name: 'Neon Drift', appId: '9', progressFile: 'x', achievements: mk([0], 3) },
  ];
  const libFor = () => {
    const L = window.__games.map((g) => ({ key: 'local:' + g.root, source: 'local', gid: g.root, appId: g.appId, name: g.name, total: g.achievements.length, earned: g.achievements.filter((a) => a.earned).length, achievements: g.achievements, last: now - 3 * day }));
    // same game on Steam: two extra unlocks there
    const steamH = mk([0, 4, 11], 1).map((a) => ({ ...a }));
    L.push({ key: 'steam:1145360', source: 'steam', gid: '1145360', appId: '1145360', name: 'Hollow Depths', total: 13, earned: 3, achievements: steamH, last: now - day });
    L.push({ key: 'steam:620', source: 'steam', gid: '620', appId: '620', name: 'Portal Puzzles', total: 13, earned: 11, achievements: mk([0,1,2,3,4,5,6,7,8,9,10], 40), last: now - 30 * day });
    L.push({ key: 'ra:7', source: 'ra', gid: '7', name: 'Sonic the Hedgehog', total: 23, earned: 20, achievements: null, last: now - 60 * day });
    return L;
  };
  window.__prefs = { accent: 'gold', compact: false, motion: 'system', notifyStyle: 'overlay', sound: 'chime', volume: 0.7, overlayPos: 'bottom-right', favs: ['local:D:/Games/Neon Drift'], hiddenGames: [], sidebarSort: 'name', showHidden: false,
    chase: { 'local:D:/Games/Hollow Depths|A11': { chase: true, note: 'Need the Nightmare difficulty unlocked first. Grind chapter 4.', id: 'A11', gk: 'local:D:/Games/Hollow Depths', src: 'local', gid: 'D:/Games/Hollow Depths', game: 'Hollow Depths', name: 'Legend' } },
    mergeSteam: true, notify: true, closeToTray: true, startup: false, startIn: window.__startIn || 'achievements' };
  let cb = null; window.__calls = [];
  const ok = (data) => Promise.resolve({ ok: true, data });
  window.api = {
    look: window.__look || null,
    pickFolder: async () => [], scan: async () => JSON.parse(JSON.stringify(window.__games)), seen: () => ok(JSON.parse(JSON.stringify(window.__seen || []))), setDirs: async () => {}, watch: async () => {},
    play: async () => ok(true), rename: async () => ok(true), openExternal: async (u) => { window.__calls.push(['ext', u]); }, copyText: async () => ok(true), scanReport: async () => ok('report'),
    sgdbStatus: () => ok({ connected: window.__sgdbOn !== false, progress: window.__prog || null }), sgdbConnect: () => { window.__sgdbOn = true; return ok(true); }, sgdbDisconnect: () => { window.__sgdbOn = false; return ok(true); },
    provStatus: () => ok({ connected: false }), provGames: () => ok([]), provGame: () => ok(null), provConnect: () => ok({}), provDisconnect: () => ok(true),
    library: () => ok({ games: libFor(), playing: ['D:/Games/Hollow Depths'], playtime: { 'D:/Games/Hollow Depths': { secs: 45300, last: now - 600 } }, sync: window.__sync || null, steamSyncAt: Date.now() - 7200e3, away: window.__away || [] }),
    goneGames: () => ok([]), localForget: () => ok(true), foundLook: () => ok(true), foundBack: () => ok(true), openFolder: () => ok(true),
    gamePlace: (gid) => ok({ root: 'E:\\Games\\New', exe: 'E:\\Games\\New\\a.exe' }), achTexts: () => ok({}), shots: () => ok([]), shotSmall: () => ok(''), shotShow: () => ok(true), shotCopy: () => ok(true), space: () => ok({ games: [], drives: [], busy: null }), spaceMeasure: () => ok(true), steamUninstall: () => ok(true), steamWishes: () => ok([]), foundGames: () => ok({ games: [], state: { on: true, busy: false, step: '', done: 0, total: 0, failed: false, at: Date.now(), whole: true, games: 0, away: [], removed: [] } }), listSync: () => ok(true), steamSync: () => ok(true), prefsGet: () => ok(JSON.parse(JSON.stringify(window.__prefs))), prefsSet: (p) => { Object.assign(window.__prefs, p); window.__calls.push(['prefs', Object.keys(p)]); return ok(true); },
    pickSound: () => ok(null), testOverlay: () => { window.__calls.push(['test']); return ok(true); }, imageData: (u) => ok(u === 'hero.jpg' ? window.__heroData : null),
    savePng: (d, n) => { window.__png = d; window.__calls.push(['png', n]); return ok({ copied: true, path: 'C:/Users/me/Pictures/' + n + '.png' }); },
    exportData: (f) => ok('C:/Users/me/Documents/achievements.' + f),
    emuScan: () => ok({ games: window.__emuGames || [], dirs: ['D:/Emulators/RPCS3'], roots: ['D:/Emulators/RPCS3', 'C:/Users/me/AppData/Roaming/shadPS4'] }),
    emuAdd: () => { window.__calls.push(['emuAdd']); return ok([]); }, emuRemove: () => ok([]),
    artList: () => ok(window.__artRows || []), artFetch: (o) => { window.__calls.push(['artFetch', o]); return ok({ queued: 3 }); },
    artSearch: (t) => { window.__calls.push(['artSearch', t]); return ok([{ id: 77, name: 'Hollow Depths', year: 2020, thumb: null }, { id: 78, name: 'Hollow Depths II', year: 2024, thumb: null }]); },
    artSet: (gk, id) => { window.__calls.push(['artSet', gk, id]); return ok(true); }, artMap: () => ok({}), epicWindow: () => ok(true),
    onChanged: (f) => { cb = f; },
    onNav: (f) => { window.__nav = f; },
    pathForFile: (f) => (f && f.name ? 'D:/Games/' + f.name : ''),
  };
  window.__fire = (s, data) => cb && cb({ source: s, data });
  window.__artRows = [
    { gk: 'local:D:/Games/Hollow Depths', source: 'local', gid: 'D:/Games/Hollow Depths', name: 'Hollow Depths', status: 'ok', exact: true, override: null, art: { thumb: null, sgdbName: 'Hollow Depths', sgdbId: 77 } },
    { gk: 'steam:620', source: 'steam', gid: '620', name: 'Portal Puzzles', status: 'ok', exact: true, override: null, art: { thumb: null, sgdbName: 'Portal Puzzles', sgdbId: 5 } },
    { gk: 'ra:7', source: 'ra', gid: '7', name: 'Sonic the Hedgehog', status: 'none', exact: false, override: null, art: null },
    { gk: 'local:D:/Games/Neon Drift', source: 'local', gid: 'D:/Games/Neon Drift', name: 'Neon Drift', status: 'missing', exact: false, override: null, art: null },
  ];
  const tro = [['Platinum','Every trophy','Platinum'],['Tutorial','Finish the tutorial','Bronze'],['Old Monk','Defeat the Old Monk','Gold'],['Maiden in Black','Meet her','Silver'],['Secret End','See the end','Gold']];
  window.__emuGames = [
    { gid: 'rpcs3:NPWR00123_00', emulator: 'RPCS3', system: 'PS3', name: "Demon's Souls", idText: 'NPWR00123_00', meta: 'PS3 on RPCS3. Progress from D:/Emulators/RPCS3/dev_hdd0/home/00000001/trophy/NPWR00123_00/TROPUSR.DAT', thumb: null,
      achievements: tro.map((t, i) => ({ id: String(i), name: t[0], desc: t[1] + ' (' + t[2] + ')', hidden: i === 4, earned: [1, 3].includes(i), time: [1, 3].includes(i) ? now - i * day : 0, icon: null })) },
    { gid: 'xenia:4D5307E6:abc', emulator: 'Xenia', system: 'Xbox 360', name: 'Halo 3', meta: 'Xbox 360 on Xenia. Progress from D:/Emulators/Xenia/content/…/4D5307E6.gpd', thumb: null,
      achievements: [{ id: '1', name: 'Landfall', desc: 'Finish Sierra 117 (10 G)', earned: true, time: now - 2 * day }, { id: '2', name: 'Vidmaster', desc: 'Something secret (50 G)', hidden: true, earned: false, time: 0 }] },
  ];
  localStorage.setItem('dirs', JSON.stringify(['D:/Games']));
  if (!localStorage.getItem('mode')) localStorage.setItem('mode', 'home');
})();

// Pretend Steam games adder (adder/ipc.js): two Steam accounts, a SteamGridDB key, a games folder
// with three games, and an add that runs through its steps. Calls are recorded in __adder.calls.
(() => {
  const ok = (data) => new Promise((r) => setTimeout(() => r({ ok: true, data }), 5));
  const now = () => Date.now() / 1000;
  const poster = (label, c1, c2) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs><rect width="200" height="300" fill="url(#g)"/><circle cx="150" cy="70" r="34" fill="#ffffff22"/><text x="100" y="250" fill="#fff" font-family="Segoe UI, sans-serif" font-size="22" font-weight="700" text-anchor="middle">${label}</text></svg>`);
  const LIB = [['Hollow Knight', '#36477d', '#0e1430'], ['Celeste', '#c0466b', '#3a1030'], ['Hades', '#b8432a', '#2a0d08'], ['Outer Wilds', '#2f7f8f', '#0b2630'], ['Stardew Valley', '#6e9a3b', '#1d2e10']];
  const M = window.__adder = {
    calls: [], seq: 1, jobs: 0, cb: null, accountId: '2039000011', steamRunning: false, openGames: [], folder: null, games: [], job: null,
    key: { status: 'ok', hint: '••••a1b2' },
    undo: { count: 12, time: now() - 2 * 86400, names: ['Hollow Knight', 'Celeste', 'Hades', 'Outer Wilds', 'Stardew Valley', 'Tunic'] },
    summary: { steamFound: true, accounts: 2, accountName: 'Nova', count: 368, covers: LIB.map(([n, a, b]) => ({ name: n, url: poster(n, a, b) })), lastAdd: { count: 12, time: now() - 2 * 86400, names: ['Hollow Knight'] }, error: null },
  };
  const accounts = () => [
    { id: '2039000011', name: 'Nova', active: true, lastUsed: now() - 3600, hasAvatar: false },
    { id: '22202', name: 'Couch Co-op', active: false, lastUsed: now() - 40 * 86400, hasAvatar: false },
  ];
  const state = () => {
    const accs = accounts();
    return {
      version: '3.0.0', steamFound: true, steamAway: M.steamAway || null, steamRunning: M.steamRunning, accounts: accs, accountId: M.accountId,
      accountName: (accs.find((a) => a.id === M.accountId) || {}).name || null, key: { ...M.key },
      keyPage: 'https://www.steamgriddb.com/profile/preferences/api', folder: M.folder, recent: ['D:/Games'], scanning: false,
      games: M.games.map((g) => ({ ...g })), libraryError: null, job: M.job ? JSON.parse(JSON.stringify(M.job)) : null, undo: M.undo, seq: M.seq,
    };
  };
  const emit = (ev) => { ev.seq = ++M.seq; if (M.cb) M.cb(ev); };
  const art = (n, a, b) => ({ id: 1, url: poster(n, a, b), thumb: poster(n, a, b), width: 600, height: 900 });
  const makeGame = (i, [name, a, b]) => ({
    id: 'g' + i, name, exe: `D:\\Games\\${name}\\${name.replace(/ /g, '')}.exe`, exes: [`D:\\Games\\${name}\\${name.replace(/ /g, '')}.exe`], folder: `D:\\Games\\${name}`,
    loose: false, include: true, existing: null, status: 'matched', message: '', query: name,
    match: { id: 100 + i, name, year: 2017 + i, verified: true }, candidates: [{ id: 100 + i, name, year: 2017 + i, verified: true }],
    art: { cover: art(name, a, b), hero: null, logo: null, wide: null, icon: null }, artMissing: [], artErrors: {}, artOff: [], artState: 'ready',
  });
  const runJob = (kind, ids) => {
    const items = ids.map((id) => { const g = M.games.find((x) => x.id === id) || { id, name: id }; return { id, name: g.name, cover: g.art && g.art.cover ? g.art.cover.thumb : null, state: 'waiting', mode: null, art: { got: [], missing: [], failed: {} } }; });
    M.job = { id: ++M.jobs, kind, phase: 'artwork', message: kind === 'undo' ? 'Taking games out of Steam' : 'Getting artwork', progress: 0.1, detail: '', items, error: null, retry: false, result: null, running: true, steamWasRunning: false, steamStarted: false, touched: false };
    emit({ type: 'job', job: JSON.parse(JSON.stringify(M.job)) });
    const step = (p, phase, msg) => setTimeout(() => { if (!M.job) return; Object.assign(M.job, { progress: p, phase, message: msg }); emit({ type: 'job', job: JSON.parse(JSON.stringify(M.job)) }); }, p * 600);
    step(0.45, 'artwork', 'Getting artwork'); step(0.8, 'saving', 'Saving to Steam');
    setTimeout(() => {
      for (const it of M.job.items) { it.state = 'done'; it.mode = 'added'; it.art.got = ['cover', 'hero', 'logo']; }
      Object.assign(M.job, { running: false, phase: 'done', progress: 1, message: 'Done', result: kind === 'undo' ? { removed: M.undo ? M.undo.count : 0, backup: 'x', steamStarted: false } : { added: ids.length, updated: 0, problems: window.__problems || [], backup: 'x', steamStarted: false, steamWasRunning: false } });
      if (kind === 'add') { M.undo = { count: ids.length, time: now(), names: items.map((x) => x.name) }; M.summary.count += ids.length; M.summary.lastAdd = { count: ids.length, time: now(), names: [] }; for (const g of M.games) if (ids.includes(g.id)) { g.existing = { appid: 3000000000, name: g.name }; g.include = false; } }
      else { M.undo = null; }
      emit({ type: 'job', job: JSON.parse(JSON.stringify(M.job)) });
      emit({ type: 'games', games: M.games.map((g) => ({ ...g })), folder: M.folder });
      emit({ type: 'state', state: state() });
    }, 700);
  };
  const rec = (name, ...a) => M.calls.push([name, ...a]);
  // the same rule as the real one (restartQuestion in adder/service.js)
  const question = (confirm, okGames) => (!M.steamRunning || (confirm && M.openGames.every((g) => (okGames || []).includes(g.id))) ? null : { needsConfirm: true, openGames: M.openGames });
  window.api.adder = {
    state: () => { rec('state'); return ok(state()); },
    poll: () => ok({ steamRunning: M.steamRunning }),
    refresh: () => { rec('refresh'); setTimeout(() => emit({ type: 'state', state: state() }), 5); return ok({ ok: true }); },
    summary: () => { rec('summary'); return ok(JSON.parse(JSON.stringify(M.summary))); },
    avatar: () => ok(null),
    account: (id) => { rec('account', id); M.accountId = id; M.summary.accountName = (accounts().find((a) => a.id === id) || {}).name; setTimeout(() => emit({ type: 'state', state: state() }), 5); return ok({ ok: true }); },
    key: (k) => { rec('key', k); M.key = k ? { status: 'ok', hint: '••••' + String(k).slice(-4) } : { status: 'missing', hint: '' }; setTimeout(() => emit({ type: 'state', state: state() }), 5); return ok({ ok: true }); },
    keyCheck: () => { rec('keyCheck'); return ok({ status: M.key.status }); },
    scan: (folder) => {
      rec('scan', folder);
      M.folder = folder;
      emit({ type: 'scan', state: 'start', folder });
      return new Promise((r) => setTimeout(() => {
        M.games = LIB.slice(0, 3).map((g, i) => makeGame(i + 1, g));
        emit({ type: 'games', games: M.games.map((g) => ({ ...g })), folder });
        emit({ type: 'scan', state: 'done', folder });
        r({ ok: true, data: { count: M.games.length } });
      }, 120));
    },
    addExe: (exe) => { rec('addExe', exe); const g = makeGame(9, ['Tunic', '#2d6e6a', '#0b2422']); M.games.push(g); emit({ type: 'games', games: M.games.map((x) => ({ ...x })), folder: M.folder }); return ok({ id: g.id }); },
    remove: (gid) => { M.games = M.games.filter((g) => g.id !== gid); emit({ type: 'games', games: M.games.map((g) => ({ ...g })), folder: M.folder }); return ok({ ok: true }); },
    update: (gid, patch) => { const g = M.games.find((x) => x.id === gid); if (g) { Object.assign(g, patch || {}); emit({ type: 'game', game: { ...g } }); } return ok({ ok: true }); },
    include: (ids, inc) => { for (const g of M.games) if (ids.includes(g.id)) g.include = !!inc; emit({ type: 'games', games: M.games.map((g) => ({ ...g })), folder: M.folder }); return ok({ ok: true }); },
    match: () => ok({ ok: true }), rematch: () => ok({ ok: true }), search: () => ok([]), cover: () => ok(null), artOptions: () => ok([]),
    add: (ids, confirm, okGames) => { rec('add', ids, confirm, okGames); const q = question(confirm, okGames); if (q) return ok(q); runJob('add', ids); return ok({ started: true }); },
    undo: (confirm, okGames) => { rec('undo', confirm, okGames); const q = question(confirm, okGames); if (q) return ok(q); runJob('undo', []); return ok({ started: true }); },
    dismiss: () => { rec('dismiss'); M.job = null; setTimeout(() => emit({ type: 'state', state: state() }), 5); return ok({ ok: true }); },
    openSteam: () => ok({ ok: true }), openUrl: (u) => { rec('openUrl', u); return ok({ ok: true }); }, showBackups: () => { rec('showBackups'); return ok({ ok: true }); },
    // X: is a drive that doesn't answer
    places: () => ok({
      places: [{ label: 'Desktop', path: 'C:\\Users\\me\\Desktop', kind: 'desktop' }, { label: 'C:', path: 'C:\\', kind: 'drive' }, { label: 'D:', path: 'D:\\', kind: 'drive' }, { label: 'X:', path: 'X:\\', kind: 'drive', silent: true },
        { label: 'D:\\Games', path: 'D:\\Games', kind: 'games' }],
      recent: ['D:\\Games'],
    }),
    list: (p) => {
      rec('list', p);
      if (/^x:/i.test(p)) return new Promise((r) => setTimeout(() => r({ ok: false, error: "X: isn't answering. Check its cable, or unplug it and plug it back in, then try again.", status: 400 }), 5));
      return ok({ path: p, parent: p.length > 3 ? p.slice(0, Math.max(3, p.lastIndexOf('\\'))) : null, dirs: LIB.map(([n]) => ({ name: n, path: p.replace(/\\$/, '') + '\\' + n })), files: [] });
    },
    pickFolder: () => ok('D:/Games'), pickExe: () => ok(null),
    onEvent: (f) => { M.cb = f; },
  };
  window.__adderEmit = emit;
  window.__adderState = state;
})();
