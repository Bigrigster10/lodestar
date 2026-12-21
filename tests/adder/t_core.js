// Steam games adder, building blocks: Steam's file formats, name cleanup, folder scanning, accounts,
// the shortcuts file, artwork files, SteamGridDB and the settings import.
const fs = require('fs');
const path = require('path');
const H = require('./helpers');
const { ok, eq, throws } = H;
const vdf = require('../../adder/vdf');
const textvdf = require('../../adder/textvdf');
const names = require('../../adder/names');
const scan = require('../../adder/scan');
const steam = require('../../adder/steam');
const { SteamGridDB, ImageCache, SGDBError, sniffImage } = require('../../adder/sgdb');
const { AdderConfig, importLegacy } = require('../../adder/config');

const b = (s) => vdf.bytes(s);

async function vdfTests() {
  const data = new Map([['shortcuts', new Map([['0', new Map([
    ['appid', -123], ['AppName', b('Ünïcode ✓')], ['tags', new Map()], ['x', new vdf.Raw(7, Buffer.alloc(8, 1))],
  ])]])]]);
  const raw = vdf.dumps(data);
  const back = vdf.loads(raw);
  ok(vdf.dumps(back).equals(raw), 'vdf: dump -> load -> dump is identical');
  eq(vdf.text(back.get('shortcuts').get('0').get('AppName')), 'Ünïcode ✓', 'vdf: text comes back as the same text');
  eq(back.get('shortcuts').get('0').get('appid'), -123, 'vdf: numbers come back');

  const good = vdf.dumps(new Map([['shortcuts', new Map()]]));
  await throws(() => vdf.loads(Buffer.concat([good, Buffer.from('junk')])), (e) => e instanceof vdf.VDFError, 'vdf: junk after the end is refused');
  await throws(() => vdf.loads(good.subarray(0, -1)), (e) => e instanceof vdf.VDFError, 'vdf: a cut-off file is refused');
  await throws(() => vdf.loads(Buffer.from('\x00shortcuts\x00\x01a\x00x\x00\x01a\x00y\x00\x08\x08', 'latin1')), (e) => e instanceof vdf.VDFError, 'vdf: duplicate keys are refused');
  await throws(() => vdf.loads(Buffer.from('\x00shortcuts\x00\x09bad\x00\x08\x08', 'latin1')), (e) => e instanceof vdf.VDFError, 'vdf: unknown value types are refused');

  const badUtf8 = Buffer.from('\x00shortcuts\x00\x000\x00\x01AppName\x00caf\xe9\x00\x08\x08\x08', 'latin1');
  ok(vdf.dumps(vdf.loads(badUtf8)).equals(badUtf8), 'vdf: invalid UTF-8 is preserved byte for byte');

  // Keys like "0", "1", "10", "2" keep their order (plain objects would sort them).
  const order = new Map([['shortcuts', new Map([['1', new Map()], ['0', new Map()], ['10', new Map()], ['2', new Map()]])]]);
  eq([...vdf.loads(vdf.dumps(order)).get('shortcuts').keys()], ['1', '0', '10', '2'], 'vdf: number-like keys keep their order');

  await throws(() => vdf.dumps(new Map([['a', true]])), (e) => e instanceof vdf.VDFError, 'vdf: true/false is refused (Steam uses 0/1)');
  await throws(() => vdf.dumps(new Map([['a', 2 ** 31]])), (e) => e instanceof vdf.VDFError, 'vdf: numbers that do not fit are refused');
  await throws(() => vdf.dumps(new Map([['a', 'x\0y']])), (e) => e instanceof vdf.VDFError, 'vdf: NUL inside text is refused');
  let deep = new Map();
  for (let i = 0; i < 40; i++) deep = new Map([['d', deep]]);
  await throws(() => vdf.dumps(deep), (e) => e instanceof vdf.VDFError, 'vdf: very deep nesting is refused');

  const root = 'C:/Program Files (x86)/Steam/userdata';
  let checked = 0;
  if (fs.existsSync(root)) {
    for (const acc of fs.readdirSync(root)) {
      const f = path.join(root, acc, 'config', 'shortcuts.vdf');
      if (!fs.existsSync(f)) continue;
      const rawReal = fs.readFileSync(f);
      if (!vdf.dumps(vdf.loads(rawReal)).equals(rawReal)) { ok(false, 'vdf: a real Steam file round-trips exactly'); return; }
      checked++;
    }
  }
  ok(true, `vdf: real Steam shortcut files round-trip exactly (${checked} checked, read-only)`);

  const text = '"users"\n{\n\t"7656"\n\t{\n\t\t"PersonaName"\t\t"Me \\"Q\\""\n\t\t[$WIN32] "x" "y"\n\t}\n\t// comment\n}\n';
  const parsed = textvdf.parse(text);
  eq(textvdf.getCI(parsed, 'USERS')['7656'].PersonaName, 'Me "Q"', 'text vdf: quotes, comments and conditionals');
  eq(textvdf.findPersonaName(text), 'Me "Q"', 'text vdf: persona name found');
  ok(textvdf.parse('"constructor" "x"').constructor === 'x', 'text vdf: odd key names are just keys');
}

function nameTests() {
  const cases = {
    'Just-Volleyball-AnkerGames': 'Just Volleyball', 'just volleyball': 'Just Volleyball', 'Hollow_Knight_v1.5.78.11833': 'Hollow Knight',
    'Celeste [GOG]': 'Celeste', 'Some Game (2019)': 'Some Game', 'AmericasLauncher-v2.4.5-win-x64': 'Americas Launcher',
    'Elden.Ring-RUNE': 'Elden Ring', 'Cyberpunk 2077 FitGirl Repack': 'Cyberpunk 2077', HollowKnight: 'Hollow Knight',
    Fallout4: 'Fallout 4', XCOM2: 'XCOM 2', 'Half-Life 2': 'Half-Life 2', 'Crash Bandicoot N. Sane Trilogy': 'Crash Bandicoot N. Sane Trilogy',
    'Rune Factory 4': 'Rune Factory 4', 'Portal 2 Build 12345': 'Portal 2', 'final fantasy vii': 'Final Fantasy VII',
  };
  let bad = 0;
  for (const [raw, want] of Object.entries(cases)) if (names.cleanName(raw) !== want) { bad++; console.log(`      ${raw} -> ${names.cleanName(raw)} (want ${want})`); }
  ok(!bad, `names: ${Object.keys(cases).length} folder names cleaned up`);

  const res = [{ id: 1, name: 'Celeste' }, { id: 2, name: 'Celeste Classic' }];
  eq(names.chooseMatch('Celeste', res).id, 1, 'names: exact name wins');
  eq(names.chooseMatch('Just Volleyball', [{ id: 9, name: 'just volleyball' }]).id, 9, 'names: case does not matter');
  eq(names.chooseMatch('Witcher 3', [{ id: 3, name: 'The Witcher 3: Wild Hunt', verified: true }, { id: 4, name: 'The Witcher 2' }]).id, 3, 'names: "The" and subtitles are ignored');
  eq(names.chooseMatch('Doom', [{ id: 5, name: 'DOOM', verified: true }, { id: 6, name: 'DOOM', verified: true }]), null, 'names: two equal matches -> ask the user');
  eq(names.chooseMatch('Hollow', [{ id: 7, name: 'Hollow Knight' }]), null, 'names: a partial name is not a match');
  eq(names.chooseMatch('Mega Man 5', [{ id: 1, name: 'Mega Man V' }, { id: 2, name: 'Mega Man 5' }]).id, 2, 'names: exact digits beat roman numerals');
  eq(names.chooseMatch('Final Fantasy 7', [{ id: 3, name: 'Final Fantasy VII' }, { id: 4, name: 'Final Fantasy VIII' }]).id, 3, 'names: roman numerals match digits');
  eq(names.chooseMatch('Civilization VI', [{ id: 8, name: "Sid Meier's Civilization VI" }, { id: 9, name: 'Civilization 6' }]).id, 9, 'names: VI matches 6');
  eq(names.displayName('just volleyball', 'x'), 'Just Volleyball', 'names: lowercase official names get capitals');
  eq(names.displayName('DOOM Eternal', 'x'), 'DOOM Eternal', 'names: official capitals are kept');
}

async function scanTests() {
  const tmp = H.tmpdir();
  const lib = path.join(tmp, 'Games');
  const g = (rel, size) => H.makeGame(lib, rel, size);
  g('Celeste/Celeste.exe'); g('Celeste/unins000.exe');
  g('Hollow Knight/hollow_knight.exe'); g('Hollow Knight/UnityCrashHandler64.exe'); fs.mkdirSync(path.join(lib, 'Hollow Knight/hollow_knight_Data'));
  g('Some Game/SomeGame.exe', 300000); g('Some Game/SomeGame/Binaries/Win64/SomeGame-Win64-Shipping.exe', 9000000); g('Some Game/Engine/Binaries/Win64/CrashReportClient.exe');
  g('Crash Bandicoot/CrashBandicootNSaneTrilogy.exe');
  g('Shooter/Launcher.exe', 2000000); g('Shooter/bin/x64/Shooter.exe', 4000000); g('Shooter/bin/x64/ShooterConfig.exe', 4000000);
  g('_CommonRedist/vcredist_x64.exe');
  fs.mkdirSync(path.join(lib, '$RECYCLE.BIN', 'S-1-5-21'), { recursive: true });
  g('$RECYCLE.BIN/S-1-5-21/$R123.exe');
  const games = Object.fromEntries((await scan.scanFolder(lib)).map((x) => [x.name, x]));
  eq(Object.keys(games).sort(), ['Celeste', 'Crash Bandicoot', 'Hollow Knight', 'Shooter', 'Some Game'], 'scan: one game per folder; redist and Recycle Bin skipped');
  eq(path.basename(games.Celeste.exes[0]), 'Celeste.exe', 'scan: uninstaller is not the game');
  eq(path.basename(games['Hollow Knight'].exes[0]), 'hollow_knight.exe', 'scan: Unity game picks its main program');
  eq(path.basename(games['Some Game'].exes[0]), 'SomeGame.exe', 'scan: Unreal game picks the launcher stub at the top');
  eq(path.basename(games['Crash Bandicoot'].exes[0]), 'CrashBandicootNSaneTrilogy.exe', 'scan: single program found');
  eq(path.basename(games.Shooter.exes[0]), 'Shooter.exe', 'scan: config tools and launchers rank lower');

  const jv = path.join(tmp, 'Just-Volleyball-AnkerGames');
  H.makeGame(jv, 'just volleyball/volleyball.exe'); H.makeGame(jv, 'just volleyball/UnityCrashHandler64.exe'); fs.mkdirSync(path.join(jv, 'just volleyball/volleyball_Data'));
  const one = await scan.scanFolder(jv);
  eq([one.length, path.basename(one[0].exes[0]), one[0].name], [1, 'volleyball.exe', 'Just Volleyball'], 'scan: a single game folder is one game');

  const cool = path.join(tmp, 'Cool Game');
  H.makeGame(cool, 'bin/CoolGame.exe'); H.makeGame(cool, 'tools/Editor.exe');
  const c = await scan.scanFolder(cool);
  eq([c.map((x) => x.name), path.basename(c[0].exes[0])], [['Cool Game'], 'CoolGame.exe'], 'scan: generic sub-folders belong to one game');

  const dl = path.join(tmp, 'Downloads');
  H.makeGame(dl, 'rufus-4.5.exe'); H.makeGame(dl, 'Just-Volleyball-AnkerGames/just volleyball/volleyball.exe');
  const by = Object.fromEntries((await scan.scanFolder(dl)).map((x) => [x.name, x]));
  ok(by['Just Volleyball'] && by.Rufus && by.Rufus.loose, 'scan: loose programs in a Downloads-like folder are marked loose');

  await throws(() => scan.scanFolder(path.join(tmp, 'nope')), (e) => e instanceof scan.ScanError, 'scan: a missing folder is explained');

  const picked = await scan.gameFromExe(path.join(lib, 'Some Game/SomeGame/Binaries/Win64/SomeGame-Win64-Shipping.exe'));
  eq(picked.name, 'Some Game', 'scan: a hand-picked program is named after the game, not "Win64"');
  await throws(() => scan.gameFromExe(path.join(lib, 'Celeste')), (e) => e instanceof scan.ScanError, 'scan: picking a folder as a program is explained');
}

async function accountTests() {
  const tmp = H.tmpdir();
  const login = '"users"\n{\n\t"76561199999265739"\n\t{\n\t\t"AccountName"\t\t"main"\n\t\t"PersonaName"\t\t"Main Person"\n\t\t"timestamp"\t\t"1796875940"\n\t}\n}\n';
  const s = H.makeSteam(tmp, { 2039000011: 'Main Person', 1148313622: 'Old Alt', 674756577: 'Zed', 1842663402: 'Another' }, login);
  const old = 1740000000;
  for (const acc of ['1148313622', '674756577', '1842663402']) fs.utimesSync(path.join(s, 'userdata', acc, 'config', 'localconfig.vdf'), old, old);
  let accounts = await steam.listAccounts(s, new H.FakeRegistry(2039000011));
  eq([accounts[0].id, accounts[0].active], ['2039000011', true], 'accounts: the signed-in account comes first');
  eq(accounts.map((a) => a.name).sort(), ['Another', 'Main Person', 'Old Alt', 'Zed'], 'accounts: names from Steam');
  accounts = await steam.listAccounts(s, new H.FakeRegistry(0, 'MAIN'));
  eq(accounts[0].id, '2039000011', 'accounts: Steam closed -> the auto-login account comes first');
  accounts = await steam.listAccounts(s, new H.FakeRegistry());
  eq(accounts[0].id, '2039000011', 'accounts: no hints -> the most recently used comes first');
  ok(accounts.every((a) => a.id !== '0'), 'accounts: the anonymous "0" folder is skipped');

  // Where Steam is, the way it's found on a real PC: from what Windows knows, without the pretend folder the other tests use
  const pretend = process.env.LODESTAR_STEAM_DIR, knows = (...paths) => Object.assign(new H.FakeRegistry(), { steamPaths: async () => paths });
  delete process.env.LODESTAR_STEAM_DIR;
  try {
    eq(await steam.findSteam(knows(path.join(tmp, 'moved away'), s.replace(/\\/g, '/'))), fs.realpathSync.native(s), 'steam: found through Windows, skipping a place where it no longer is');
    const bare = path.join(tmp, 'Fresh'); fs.mkdirSync(bare); fs.writeFileSync(path.join(bare, 'steam.exe'), '');
    eq(await steam.findSteam(knows(bare)), fs.realpathSync.native(bare), 'steam: also right after installing it, before anyone signed in');
  } finally { if (pretend !== undefined) process.env.LODESTAR_STEAM_DIR = pretend; }
}

// The real registry tool on a key of our own (made and removed here), laid out like Steam's.
async function registryTests() {
  if (process.platform !== 'win32') return;
  const { execFileSync } = require('child_process');
  const key = `HKCU\\Software\\LodestarTest-${process.pid}`, reg = (...a) => execFileSync('reg', a, { windowsHide: true, stdio: 'ignore' });
  const set = (sub, name, value, type = 'REG_SZ') => reg('add', key + sub, '/v', name, '/t', type, '/d', String(value), '/f');
  const r = new steam.Registry(key);
  try {
    eq([await r.openGames(), await r.autoLoginUser(), await r.activeUser()], [[], '', 0], 'registry: no Steam at all is fine');
    set('', 'SteamPath', 'd:/Игры/Café™/Steam'); set('', 'AutoLoginUser', 'main'); set('\\ActiveProcess', 'ActiveUser', 2039000011, 'REG_DWORD');
    set('\\Apps\\1659040', 'Name', 'HITMAN™ World of Assassination'); set('\\Apps\\1659040', 'Running', 1, 'REG_DWORD');
    set('\\Apps\\400', 'Name', 'Portal'); set('\\Apps\\400', 'Running', 0, 'REG_DWORD');
    set('\\Apps\\999', 'Installed', 1, 'REG_DWORD'); set('\\Apps\\999', 'Running', 1, 'REG_DWORD');
    set('', 'RunningAppID', 0, 'REG_DWORD');
    eq((await r.steamPaths())[0], 'd:/Игры/Café™/Steam', "registry: a Steam folder with letters from any language is read right");
    eq([await r.autoLoginUser(), await r.activeUser()], ['main', 2039000011], 'registry: who is signed in');
    eq(await r.openGames(), [], "registry: marks left over from a crash don't count when Steam says nothing is open");
    set('', 'RunningAppID', 4000000001, 'REG_DWORD');   // a game added as a shortcut has no entry of its own
    const open = (await r.openGames()).sort((a, b) => a.id - b.id);
    eq(open, [{ id: 999, name: '' }, { id: 1659040, name: 'HITMAN™ World of Assassination' }, { id: 4000000001, name: '' }], 'registry: every open game, by its real name');
  } finally {
    try { reg('delete', key, '/f'); } catch { /* never made */ }
  }
  ok(!(await r.autoLoginUser()), 'registry: the test key is gone again');
}

async function shortcutTests() {
  const tmp = H.tmpdir();
  const file = path.join(tmp, 'config', 'shortcuts.vdf');
  let sf = await steam.ShortcutFile.load(file);
  const appid = sf.add('Just Volleyball', 'C:\\Games\\JV\\volleyball.exe');
  eq(await sf.save(path.join(tmp, 'bk')), null, 'shortcuts: first save of a new file needs no backup');
  const again = await steam.ShortcutFile.load(file);
  const entry = again.entries.get('0');
  eq([...entry.keys()], ['appid', 'AppName', 'Exe', 'StartDir', 'icon', 'ShortcutPath', 'LaunchOptions', 'IsHidden', 'AllowDesktopConfig', 'AllowOverlay', 'openvr', 'Devkit', 'DevkitGameID', 'DevkitOverrideAppID', 'LastPlayTime', 'FlatpakAppID', 'sortas', 'tags'], 'shortcuts: new entries are laid out like Steam\'s own');
  eq(steam.ShortcutFile.text(entry, 'Exe'), '"C:\\Games\\JV\\volleyball.exe"', 'shortcuts: program path is quoted');
  eq(steam.ShortcutFile.text(entry, 'StartDir'), 'C:\\Games\\JV\\', 'shortcuts: start folder ends with a backslash');
  eq(entry.get('appid') >>> 0, appid, 'shortcuts: stored id matches');
  ok(again.findByExe('c:/games/jv/VOLLEYBALL.exe') === entry, 'shortcuts: found by program path regardless of case and slashes');
  again.add('Other', 'C:\\Games\\Other\\o.exe');
  const backup = await again.save(path.join(tmp, 'bk'));
  ok(backup && fs.existsSync(backup), 'shortcuts: saving again backs up the previous file');

  sf = await steam.ShortcutFile.load(file);
  sf.add('B', 'C:\\b.exe');
  fs.writeFileSync(file, vdf.dumps(new Map([['shortcuts', new Map()]])));   // "Steam" rewrites it meanwhile
  await throws(() => sf.save(), (e) => e instanceof steam.SteamError, 'shortcuts: refuses to save if Steam changed the file meanwhile');

  fs.writeFileSync(file, Buffer.from('\x00shortcuts\x00garbage', 'latin1'));
  await throws(() => steam.ShortcutFile.load(file), (e) => e instanceof steam.SteamError, 'shortcuts: a damaged file is refused');
  ok(fs.readFileSync(file, 'latin1') === '\x00shortcuts\x00garbage', 'shortcuts: ...and left exactly as it was');

  const f2 = path.join(tmp, 'c2', 'shortcuts.vdf');
  sf = await steam.ShortcutFile.load(f2);
  const a = sf.add('Same', 'C:\\x.exe'), bb = sf.add('Same', 'C:\\x.exe');
  ok(a !== bb, 'shortcuts: ids never collide');
  sf.add('Keep', 'C:\\k.exe');
  eq(sf.remove(new Set([a, bb])), 2, 'shortcuts: remove by id');
  eq([[...sf.entries.keys()], steam.ShortcutFile.text(sf.entries.get('0'), 'AppName')], [['0'], 'Keep'], 'shortcuts: the rest are renumbered');

  eq(steam.shortcutAppid('"C:\\Games\\Hollow Knight\\hollow_knight.exe"', 'Hollow Knight'), 3133969299, 'shortcuts: id formula matches the earlier adder');
  eq(steam.crc32(Buffer.from('123456789')), 0xcbf43926, 'shortcuts: CRC32 check value');

  const grid = path.join(tmp, 'grid'), srcPng = path.join(tmp, 'a.png'), srcJpg = path.join(tmp, 'b.jpg');
  fs.writeFileSync(srcPng, H.PNG); fs.writeFileSync(srcJpg, H.JPG);
  await steam.installArt(grid, 123, 'cover', srcJpg, path.join(tmp, 'old'));
  const dest = await steam.installArt(grid, 123, 'cover', srcPng, path.join(tmp, 'old'));
  eq(path.basename(dest), '123p.png', 'art: cover saved under the name Steam looks for');
  eq(fs.readdirSync(grid).sort(), ['123p.png'], 'art: the older cover is gone from the grid folder');
  ok(fs.existsSync(path.join(tmp, 'old', '123p.jpg')), 'art: ...and kept in the backup folder');
  eq(await steam.removeArt(grid, 123, path.join(tmp, 'undone')), 1, 'art: removed for undo');

  const bk = path.join(tmp, 'many');
  for (let i = 0; i < 18; i++) await steam.writeBackup(bk, Buffer.from(String(i)));
  eq(fs.readdirSync(bk).length, 15, 'backups: only the 15 newest are kept');
}

async function sgdbTests() {
  const cdn = new H.FakeCDN();
  const cache = new ImageCache(H.tmpdir(), { fetchImpl: cdn.fetch, retryScale: 0.001 });
  const file = await cache.get('https://cdn2.steamgriddb.com/grid/x.png');
  ok(fs.existsSync(file) && file.endsWith('.png'), 'sgdb: images download without the API key (the image server refuses it)');
  const again = await cache.get('https://cdn2.steamgriddb.com/grid/x.png');
  ok(again === file && cdn.calls.length === 1, 'sgdb: an image is downloaded once');

  const gone = 'https://cdn2.steamgriddb.com/grid/gone.png';
  const failing = new ImageCache(H.tmpdir(), { fetchImpl: new H.FakeCDN({ fail: new Set([gone]) }).fetch, retryScale: 0.001 });
  await throws(() => failing.get(gone), (e) => e instanceof SGDBError && e.message.includes('404'), 'sgdb: download errors are explained');
  await throws(() => failing.get('https://evil.example.com/x.png'), (e) => e instanceof SGDBError, 'sgdb: images from other sites are refused');
  const gif = new ImageCache(H.tmpdir(), { fetchImpl: async () => H.response(200, Buffer.from('GIF89a......')), retryScale: 0.001 });
  await throws(() => gif.get('https://cdn2.steamgriddb.com/x.gif'), (e) => e instanceof SGDBError && e.kind === 'format', 'sgdb: formats Steam cannot show are refused');

  const seq = (list) => { const calls = []; const fn = async (url, opts) => { calls.push([url, opts]); return list.shift(); }; fn.calls = calls; return fn; };
  const okBody = JSON.stringify({ success: true, data: [{ id: 1, name: 'X', release_date: 1487959200 }] });
  let f = seq([H.response(429, '', { 'Retry-After': '0' }), H.response(503), H.response(200, okBody)]);
  let api = new SteamGridDB('k'.repeat(32), { fetchImpl: f, retryScale: 0.001 });
  eq(await api.search('x'), [{ id: 1, name: 'X', year: 2017, verified: false }], 'sgdb: busy and server errors are retried');
  ok(f.calls.every(([, o]) => o.headers.Authorization === `Bearer ${'k'.repeat(32)}`), 'sgdb: API calls carry the key');
  api = new SteamGridDB('k'.repeat(32), { fetchImpl: seq([H.response(401)]), retryScale: 0.001 });
  await throws(() => api.search('y'), (e) => e instanceof SGDBError && e.kind === 'auth', 'sgdb: a refused key is reported as such');
  api = new SteamGridDB('k'.repeat(32), { fetchImpl: seq([H.response(404, JSON.stringify({ success: false }))]), retryScale: 0.001 });
  eq(await api.art('logo', 5), [], 'sgdb: "not found" means no artwork');
  f = seq([H.response(200, JSON.stringify({ success: true, data: [{ id: 1, url: 'https://evil.example.com/a.png' }, { id: 2, url: 'https://cdn2.steamgriddb.com/b.png' }] }))]);
  api = new SteamGridDB('k'.repeat(32), { fetchImpl: f, retryScale: 0.001 });
  eq((await api.art('hero', 5)).map((o) => o.id), [2], 'sgdb: artwork from other sites is dropped');
  f = seq([H.response(200, okBody)]);
  api = new SteamGridDB('k'.repeat(32), { fetchImpl: f, retryScale: 0.001 });
  await api.search('Same'); await api.search('Same');
  eq(f.calls.length, 1, 'sgdb: the same search is asked once');

  eq([sniffImage(H.PNG), sniffImage(H.JPG), sniffImage(H.ICO), sniffImage(Buffer.from('GIF89a')), sniffImage(Buffer.from('RIFF\0\0\0\0WEBP', 'latin1'))], ['.png', '.jpg', '.ico', null, null], 'sgdb: image types recognised');
}

function configTests() {
  const tmp = H.tmpdir();
  const legacy = path.join(tmp, '.steam_shortcut_adder.json');
  fs.writeFileSync(legacy, JSON.stringify({ api_key: 'a'.repeat(32), recent_folders: ['D:\\Games', 'E:\\More'], last_op: { kind: 'add', account: '123', appids: [3133969299], time: 1765000000, names: ['Hollow Knight'] }, motion: false }));
  let saved = null;
  const cfg = new AdderConfig(path.join(tmp, 'adder.json'));
  const got = importLegacy(cfg, legacy, { hasKey: () => false, saveKey: (k) => { saved = k; } });
  eq(got, { key: true, recent: 2, undo: true }, 'import: key, recent folders and the last change are taken over');
  eq(saved, 'a'.repeat(32), 'import: the key goes to the shared (encrypted) store');
  eq(cfg.recentFolders, ['D:\\Games', 'E:\\More'], 'import: recent folders keep their order');
  const reloaded = new AdderConfig(path.join(tmp, 'adder.json'));
  eq([reloaded.lastOp.appids, reloaded.imported], [[3133969299], true], 'import: saved, so Undo works after the upgrade');
  ok(!JSON.stringify(reloaded).includes('a'.repeat(32)), 'import: the key is not stored in the adder settings file');
  eq(importLegacy(reloaded, legacy, { hasKey: () => false, saveKey: () => { throw new Error('again'); } }), null, 'import: happens only once');
  const cfg2 = new AdderConfig(path.join(tmp, 'adder2.json'));
  let saved2 = null;
  importLegacy(cfg2, legacy, { hasKey: () => true, saveKey: (k) => { saved2 = k; } });
  eq(saved2, null, 'import: an existing Lodestar key is never replaced');
  const cfg3 = new AdderConfig(path.join(tmp, 'adder3.json'));
  eq(importLegacy(cfg3, path.join(tmp, 'missing.json'), { hasKey: () => false, saveKey: () => {} }), { key: false, recent: 0, undo: false }, 'import: no old settings is fine');
  cfg3.addRecent('C:\\A'); cfg3.addRecent('C:\\B'); cfg3.addRecent('c:\\a\\');
  eq(cfg3.recentFolders, ['c:\\a\\', 'C:\\B'], 'config: recent folders have no duplicates, newest first');
}

(async () => {
  await vdfTests();
  nameTests();
  await scanTests();
  await accountTests();
  await registryTests();
  await shortcutTests();
  await sgdbTests();
  configTests();
  H.summary();
})().catch((e) => { console.log('FAIL crashed:', e && e.stack); process.exitCode = 1; });
