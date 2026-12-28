// The Vault (the Series tab): its engine in vault/src and its page in vault/ui, as they came, with this as their go-between.
// Adapted from The Vault's own main.js. What's different here: its files live in Lodestar's data folder (vault\), it uses
// Lodestar's Steam folder, Play only starts what a scan found or what you added yourself, and links only open web pages.
const fs = require('fs'), path = require('path');
const { EMULATORS, PLATFORMS } = require('./src/platforms');
const { SERIES, GAME_BY_ID } = require('./src/series');
const scanner = require('./src/scanner');
const launcher = require('./src/launcher');

const bare = (t) => t.replace(/\s*\([^)]*\)\s*$/, '');   // "Doom (1993)"

module.exports = function registerVault({ app, ipcMain, dialog, shell, getWin, steamDir, start, cover, program }) {
  const dir = path.join(app.getPath('userData'), 'vault'), have = require('./have')(path.join(dir, 'have.json')), hidden = (p) => !!(config.overrides[p] && config.overrides[p].ignore), configFile = path.join(dir, 'config.json'), libraryFile = path.join(dir, 'library.json');
  const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
  const writeJson = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(d, null, 2)); };
  let config = { folders: [], emulatorFolder: '', emulators: {}, platforms: {}, steamPath: '', overrides: {}, manual: [], art: {}, lastPlayed: {}, preferred: {}, ...readJson(configFile, {}) };
  let library = readJson(libraryFile, { matched: [], unmatched: [], scannedAt: null });
  library.matched = [...scanner.corrected(library.matched.filter((v) => !(config.overrides[v.path] || {}).gameId)), ...library.matched.filter((v) => (config.overrides[v.path] || {}).gameId)];   // one you assigned yourself stays
  const saveConfig = () => writeJson(configFile, config);
  let steamAsked = null;
  const steam = async () => { if (!config.steamPath && !steamAsked) steamAsked = Promise.resolve(steamDir()).then((d) => { if (d && !config.steamPath) config.steamPath = d; }, () => {}); await steamAsked; };

  /** A program Steam could start as well: not one from another store, and nothing for an emulator */
  const canAdd = (v) => { if (v.platform !== 'pc' || v.steam || v.xbox || v.hostedBy || v.app) return false; if (!v.lode) return /\.exe$/i.test(v.path); const p = have.playOf(v.path); return !!p && p.type === 'local' && !/steam|epic|xbox/i.test(v.lode.from); };
  function versions() {
    const manual = config.manual.map((m) => ({ ...m, manual: true })), apps = [], hosted = [], found = have.join(library.matched, hidden);
    for (const s of SERIES) for (const a of (s.apps || [])) { const exe = config.emulators[a.emu]; if (exe && fs.existsSync(exe)) apps.push({ path: exe, gameId: `${s.id}/${a.gameId}`, platform: 'pc', label: a.label, app: true }); }
    for (const v of found) { const g = GAME_BY_ID[v.gameId]; for (const h of (g && g.hosts) || []) hosted.push({ ...v, gameId: `${g.series}/${h}`, label: v.steam || (v.lode && /steam/i.test(v.lode.from)) ? `Steam (${g.title})` : g.title, hostedBy: v.gameId }); }
    const all = [...found, ...hosted, ...manual, ...apps];
    return all.map((v) => ({ ...v, steamable: canAdd(v), status: v.lode ? { ok: true } : launcher.checkVersion(v, config, all) }));
  }
  /** The games you have but didn't install, also the ones inside of a collection you have */
  function owned() {
    const out = have.owned();
    for (const [k, l] of Object.entries(out)) for (const h of GAME_BY_ID[k].hosts || []) { const id = `${GAME_BY_ID[k].series}/${h}`; out[id] = [...(out[id] || []), ...l.map((o) => ({ ...o, in: GAME_BY_ID[k].title }))]; }
    return out;
  }
  /** When you played last: from here, or any other way */
  function lastPlayed(played) { const out = { ...config.lastPlayed }; for (const [k, p] of Object.entries(played)) if (p.last) { const at = new Date(p.last * 1000).toISOString(); if (!out[k] || out[k] < at) out[k] = at; } return out; }
  const state = async () => {
    await steam(); const played = have.played();
    return { config: { ...config, lastPlayed: lastPlayed(played) }, versions: versions(), owned: owned(), played, arts: have.arts(), unmatched: library.unmatched, scannedAt: library.scannedAt, catalog: {
      series: SERIES.map((x) => ({ id: x.id, name: x.name, tagline: x.tagline, hero: x.hero, eras: x.eras, apps: x.apps || [], games: x.games })),
      platforms: PLATFORMS, emulators: Object.fromEntries(Object.entries(EMULATORS).map(([k, e]) => [k, { name: e.name, args: e.args, url: e.url, app: !!e.app }])) } };
  };
  // What the page asks to start or show is looked up again here: it can only pick from what's known.
  const known = (v) => v && (versions().find((x) => x.path === v.path && x.gameId === v.gameId && x.platform === v.platform) || (Object.prototype.hasOwnProperty.call(owned(), String(v.gameId)) && owned()[v.gameId].filter((x) => x.path && x.path === v.path).map((x) => ({ ...x, gameId: v.gameId, lode: x }))[0]));
  const web = (url) => { if (!/^https:\/\//i.test(String(url))) throw new Error('Only web links open from here.'); return shell.openExternal(String(url)); };
  const on = (name, fn) => ipcMain.handle('vault:' + name, (e, arg) => fn(arg, e));

  on('state', () => state());
  on('pick-folder', async (title) => { const r = await dialog.showOpenDialog(getWin(), { title, properties: ['openDirectory'] }); return r.canceled ? null : r.filePaths[0]; });
  on('pick-file', async (o) => { const r = await dialog.showOpenDialog(getWin(), { title: o && o.title, properties: ['openFile'], filters: o && o.filters }); return r.canceled ? null : r.filePaths[0]; });
  on('update-config', (patch) => {
    for (const [k, v] of Object.entries(patch || {})) {
      if (!(k in config)) continue;
      if (v && typeof v === 'object' && !Array.isArray(v) && config[k] && typeof config[k] === 'object' && !Array.isArray(config[k])) {
        config[k] = { ...config[k], ...v };
        for (const [kk, vv] of Object.entries(v)) if (vv === null) delete config[k][kk];
      } else config[k] = v;
    }
    saveConfig(); return state();
  });
  on('detect-emulators', async (folder) => { const found = await scanner.findEmulators(folder || config.emulatorFolder); config.emulators = { ...config.emulators, ...found }; saveConfig(); return { found: Object.keys(found), state: await state() }; });
  on('scan', async (_, e) => {
    await steam();
    const send = (n) => { try { if (e && e.senderFrame) e.senderFrame.send('vault:scan-progress', n); } catch {} };
    if (config.emulatorFolder) {
      const found = await scanner.findEmulators(config.emulatorFolder);
      for (const [k, v] of Object.entries(found)) if (!config.emulators[k] || !fs.existsSync(config.emulators[k])) config.emulators[k] = v;
      saveConfig();
    }
    const r = await scanner.scanLibrary({ folders: config.folders, steamPath: config.steamPath, overrides: config.overrides, onProgress: send, xbox: !process.env.LODESTAR_VAULT_NO_XBOX });
    library = { ...r, scannedAt: new Date().toISOString() }; writeJson(libraryFile, library);
    return state();
  });
  on('assign', ({ file, gameId, platform, ignore }) => {
    config.overrides[file] = ignore ? { ignore: true } : { gameId, platform }; saveConfig();
    const u = library.unmatched.find((x) => x.path === file);
    library.unmatched = library.unmatched.filter((x) => x.path !== file); library.matched = library.matched.filter((x) => x.path !== file);
    if (!ignore) library.matched.push({ path: file, gameId, platform, guess: false, manual: true, ...(u && u.romdir ? { romdir: u.romdir } : {}) });
    writeJson(libraryFile, library); return state();
  });
  on('add-manual', ({ gameId, platform, file }) => { config.manual.push({ gameId, platform, path: file }); saveConfig(); return state(); });
  on('remove-version', (file) => {
    config.manual = config.manual.filter((m) => m.path !== file);
    if (library.matched.some((m) => m.path === file)) { config.overrides[file] = { ignore: true }; library.matched = library.matched.filter((m) => m.path !== file); writeJson(libraryFile, library); }
    if (String(file).startsWith('lodestar:')) config.overrides[file] = { ignore: true };   // the Library keeps it, this tab doesn't show it
    saveConfig(); return state();
  });
  on('launch', async (asked) => {
    const v = known(asked);
    if (!v) return { ok: false, problem: "Lodestar doesn't know this game. Scan again.", state: await state() };
    let r;
    if (v.lode) { try { await start(have.playOf(v.path)); r = { ok: true }; } catch (e) { r = { ok: false, problem: e.message }; } if (!v.status) return { ...r, state: await state() }; }   // Steam asks where to install it: it isn't played yet
    else r = await launcher.launch(v, config, versions(), (url) => shell.openExternal(url));
    if (r.ok) { config.lastPlayed[v.gameId] = new Date().toISOString(); config.preferred[v.gameId] = v.path; saveConfig(); }
    return { ...r, state: await state() };
  });
  on('steam-program', async (list) => {
    const paths = [], no = [];
    for (const asked of (Array.isArray(list) ? list : []).slice(0, 20)) {
      const v = known(asked); if (!v || !v.steamable) continue;
      let exe = null; try { exe = v.lode ? await program(have.playOf(v.path).root) : v.path; } catch { /* its drive doesn't answer */ }
      if (exe) paths.push(exe); else no.push(GAME_BY_ID[v.gameId].title);
    }
    return { paths, problem: no.length ? `${no.join(', ')} can't be added: ${no.length === 1 ? 'it needs' : 'they need'} another program to start.` : paths.length ? '' : "There's nothing to add to Steam here." };
  });
  on('command-preview', (asked) => {
    const v = known(asked); if (!v) return '';
    if (v.steam) return v.path; if (v.lode) return v.lode.name;
    let c; try { c = launcher.buildCommand(v, config, versions()); } catch { c = {}; }
    return c.exe ? [c.exe, ...c.args].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ') : '(no emulator set)';
  });
  const NAMES = {}; for (const g of Object.values(GAME_BY_ID)) { const n = bare(g.title); NAMES[n] = (NAMES[n] || 0) + 1; }
  // Which app of Microsoft's store a game is. Those in the series are all Microsoft's own.
  const APPS = Object.fromEntries(SERIES.flatMap((s) => Object.entries(s.store || {}).map(([pkg, id]) => [`${s.id}/${id}`, `${pkg}_8wekyb3d8bbwe`])));
  on('art', (key) => { const g = typeof key === 'string' && Object.prototype.hasOwnProperty.call(GAME_BY_ID, key) && GAME_BY_ID[key]; return g ? cover({ key, name: bare(g.title), year: g.year, steam: (g.steam || [])[0], twin: NAMES[bare(g.title)] > 1, app: APPS[key] }) : null; });
  on('title-bar', () => {});   // Lodestar keeps its own title bar
  on('open-external', (url) => web(url));
  on('show-in-folder', (p) => { if (p && fs.existsSync(p)) shell.showItemInFolder(p); });
  return { take: have.take, emulator: (id) => { const e = config.emulators && config.emulators[id]; return typeof e === 'string' ? e : (e && e.path) || ''; } };
};
