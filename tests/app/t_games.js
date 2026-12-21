// What is in a game's folder (disk/gamefiles.js, disk/games.js): its programs, the emulator's files with the App ID, the
// achievements and the place for saves, and the marks of a platform. These searches run in the helper process.
const fs = require('fs'), path = require('path');
const { ok, eq, tmpdir, makeGame, summary } = require('../adder/helpers');
const tmp = tmpdir('lodestar-games-'), at = (...p) => path.join(tmp, ...p);
const w = (p, c = '') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.isBuffer(c) || typeof c === 'string' ? c : JSON.stringify(c)); };
const exe = (...p) => makeGame(tmp, path.join(...p), 60000), small = (...p) => makeGame(tmp, path.join(...p), 9000);

(async () => {
  // ---------------------------------------------------------------- the emulator's files
  const missed = [], files = require('../../disk/gamefiles')((e) => missed.push(e.code));
  const id = (name, all) => { for (const [f, c] of Object.entries(all)) w(at('ids', name, f), c); const r = files.appIdIn(at('ids', name)); return r && [r.appId, r.from]; };
  eq(id('plain', { 'steam_appid.txt': '1234\r\n' }), ['1234', 'steam_appid.txt'], 'the App ID is in steam_appid.txt');
  eq(id('inside', { 'steam_settings/steam_appid.txt': '55', 'steam_appid.txt': '66' }), ['55', 'steam_settings/steam_appid.txt'], "the emulator's own counts first");
  eq(id('nul', { 'steam_appid.txt': '4321\n\0' }), ['4321', 'steam_appid.txt'], 'also with a zero byte behind it, like some programs write it');
  eq(id('shortcut', { 'steam_appid.txt': '-1234567890' }), null, "a shortcut's own number isn't one");
  eq(id('shortcut2', { 'steam_appid.txt': '3456789012' }), null, 'in neither spelling');
  eq(id('borrowed', { 'steam_appid.txt': '480' }), null, "480 is Steam's test app, which other games borrow");
  eq(id('online', { 'steam_appid.txt': '480', 'OnlineFix.ini': '[Main]\r\nFakeAppId=480\r\nRealAppId=777001\r\n' }), ['777001', 'OnlineFix.ini'], 'and the real one can be next to it');
  eq(id('emu', { 'steam_emu.ini': '[Settings]\r\nAppId = 888002\r\nLanguage=english' }), ['888002', 'steam_emu.ini'], "or in the emulator's settings");
  eq(id('emu480', { 'steam_emu.ini': '[Settings]\nAppId=480\n' }), null, 'not there either, when it is borrowed');
  eq(id('none', { 'readme.txt': 'x' }), null, 'no file, no App ID');

  w(at('defs', 'steam_settings', 'achievements.json'), [
    { name: 'A', displayName: 'First', description: 'Do it', hidden: 0, icon: 'images/a.jpg', icongray: 'images/a_gray.jpg', stats: 'x' },
    { name: 'B', displayName: { german: 'Zweiter', english: 'Second', token: 'NEW_B' }, description: { english: 'Do it again', token: 'NEW_B_D' }, hidden: '1', icon: 'b.jpg', icon_gray: 'b_gray.jpg' },
    { name: 'C', displayName: { token: 'NEW_C', french: 'Troisième' }, hidden: true }, { displayName: 'nameless' }, 'x',
  ]);
  eq(files.definitions(at('defs')), [
    { name: 'A', displayName: 'First', description: 'Do it', hidden: false, icon: 'images/a.jpg', icongray: 'images/a_gray.jpg' },
    { name: 'B', displayName: 'Second', description: 'Do it again', hidden: true, icon: 'b.jpg', icongray: 'b_gray.jpg' },
    { name: 'C', displayName: 'Troisième', description: '', hidden: true, icon: null, icongray: null },
  ], 'the achievements, with names in one language');
  w(at('empty', 'steam_settings', 'achievements.json'), '');
  ok(files.definitions(at('empty')) === null && files.definitions(at('nowhere')) === null, 'an empty file is like none');

  w(at('saves', 'local_save.txt'), './here'); w(at('saves', 'steam_settings', 'configs.user.ini'), '[user::general]\naccount_name=x\n[user::saves]\nlocal_save_path=.\\over there/x\n');
  eq(files.saveFolders(at('saves')), [at('saves', 'here'), at('saves', 'over there', 'x')], 'where the game keeps its saves, from both places');
  eq(files.saveFolders(at('empty')), [], 'or nowhere special');
  eq(missed, [], 'files that just are not there are nothing to worry about');

  // ---------------------------------------------------------------- what's there
  const { jobs } = require('../../disk/walk');
  const alpha = exe('lib', 'Alpha Quest', 'bin', 'alpha.exe');
  const ue = exe('odd', 'Big World', 'World', 'Binaries', 'Win64', 'World-Win64-Shipping.exe'); fs.mkdirSync(at('odd', 'Big World', 'Engine'), { recursive: true });
  const ue3 = exe('odd', 'Old World', 'Binaries', 'Win64', 'Old.exe');
  const there = await jobs.check([tmp, [alpha, at('lib', 'Alpha Quest', 'gone.exe'), at('lib', 'Alpha Quest', 'bin'), ue, ue3], [at('lib'), at('nope'), alpha]]);
  ok(there.files[0].size === 60000 && there.files[0].at === Math.floor(fs.statSync(alpha).mtimeMs) && there.files[0].around === Math.floor(fs.statSync(path.dirname(alpha)).mtimeMs), 'a program that is there: its size, when it changed, and when something next to it did');
  ok(there.files[1] === null && there.files[2] === null, "one that isn't, or isn't a program");
  ok(there.files[3].engine === true && !there.files[4].engine && !there.files[0].engine, 'an Unreal game is one folder further up');
  eq(there.dirs, [Math.floor(fs.statSync(at('lib')).mtimeMs), false, false], 'folders, too');

  // ---------------------------------------------------------------- one game
  const look = async (folder, more = {}) => (await jobs.inspect([tmp, [{ dir: folder, ...more }]]))[0];
  const G = at('lib', 'Alpha Quest');
  small('lib', 'Alpha Quest', 'unins000.exe'); small('lib', 'Alpha Quest', 'bin', 'alpha_config.exe'); small('lib', 'Alpha Quest', '_CommonRedist', 'vc.exe');
  w(path.join(G, 'bin', 'steam_api64.dll'), 'x');
  let r = await look(G);
  eq([r.exe, r.exes], [alpha, ['alpha.exe', 'alpha_config.exe']], 'its programs, the likeliest first, without installers');
  ok(r.marks && !r.emu, 'it looks like a game, and there is no emulator');
  w(path.join(G, 'bin', 'steam_settings', 'steam_appid.txt'), '4455'); w(path.join(G, 'bin', 'local_save.txt'), './sv');
  w(path.join(G, 'bin', 'steam_settings', 'achievements.json'), [{ name: 'A', displayName: 'First', icon: 'img/a.jpg', icongray: 'img/no.jpg' }, { name: 'B', displayName: 'Second', icon: 'https://cdn.example/x.jpg' }]);
  w(path.join(G, 'bin', 'steam_settings', 'img', 'a.jpg'), 'x');
  r = await look(G);
  eq(r.emu, { dir: path.join(G, 'bin'), appId: '4455', from: 'steam_settings/steam_appid.txt', defs: [
    { name: 'A', displayName: 'First', description: '', hidden: false, icon: path.join(G, 'bin', 'steam_settings', 'img', 'a.jpg'), icongray: null },
    { name: 'B', displayName: 'Second', description: '', hidden: false, icon: 'https://cdn.example/x.jpg', icongray: null },
  ], saves: [path.join(G, 'bin', 'sv')] }, "the emulator's files: App ID, achievements with the pictures that are there, and the saves");

  // the App ID can be in a folder further up, or further down next to another copy of the emulator
  const B = at('lib', 'Beta Run'); exe('lib', 'Beta Run', 'beta.exe');
  w(path.join(B, 'steam_appid.txt'), '9001'); w(path.join(B, 'Engine', 'Binaries', 'ThirdParty', 'Steamworks', 'Steamv153', 'Win64', 'steam_api64.dll'), 'x');
  w(path.join(B, 'Engine', 'Binaries', 'ThirdParty', 'Steamworks', 'Steamv153', 'Win64', 'steam_settings', 'configs.user.ini'), '[user::saves]\nlocal_save_path=./s');
  r = await look(B);
  ok(r.emu.appId === '9001' && r.emu.defs === null && r.emu.saves[0].endsWith(path.join('Win64', 's')), `put together from all of its folders ${JSON.stringify(r.emu)}`);
  // a folder with a Steam file only isn't an emulator
  exe('lib', 'Plain Copy', 'plain.exe'); w(at('lib', 'Plain Copy', 'steam_api64.dll'), 'x'); w(at('lib', 'Plain Copy', 'steam_appid.txt'), '31337');
  r = await look(at('lib', 'Plain Copy'));
  eq(r.emu, { dir: null, appId: '31337', from: 'steam_appid.txt', defs: null, saves: [] }, "Steam's files alone tell which game it is, and nothing more");
  // two games in one folder: the emulator next to the program counts
  exe('lib', 'Both Parts', 'One', 'one.exe'); exe('lib', 'Both Parts', 'Two', 'two.exe');
  for (const [n, i] of [['One', '111'], ['Two', '222']]) { w(at('lib', 'Both Parts', n, 'steam_settings', 'steam_appid.txt'), i); }
  ok((await look(at('lib', 'Both Parts'), { exe: at('lib', 'Both Parts', 'Two', 'two.exe') })).emu.appId === '222', 'with several, the one next to the program counts');
  {   // what it looks like, the same way `check` would say it later
    const exe2 = at('lib', 'Both Parts', 'Two', 'two.exe'), c = await jobs.check([tmp, [exe2], [at('lib', 'Both Parts', 'Two', 'steam_settings')]]), g = await look(at('lib', 'Both Parts'), { exe: exe2 });
    eq(g.looks, [c.files[0].size, c.files[0].at, c.files[0].around, c.dirs[0] || 0], 'it says what the game looked like when it was read');
    fs.mkdirSync(at('lib', 'Hollow'), { recursive: true });
    eq([(await look(at('lib', 'Hollow'))).looks, (await look(at('lib', 'Never There'))).looks], [[(await jobs.check([tmp, [], [at('lib', 'Hollow')]])).dirs[0]], [0]], 'also when there is no program in it, or no folder');
  }
  r = await look(at('lib', 'Both Parts'), { skip: [at('lib', 'Both Parts', 'One').toLowerCase()] });
  eq([r.exes, r.emu.appId], [['two.exe'], '222'], 'a part that is a game of its own is left out');
  eq([(await look(at('lib', 'Both Parts'), { like: 'TWO.exe' })).exe, (await look(at('lib', 'Both Parts'), { like: 'gone.exe' })).found], [at('lib', 'Both Parts', 'Two', 'two.exe'), undefined], 'a program that moved within its folder is found by its name');

  // ---------------------------------------------------------------- the marks of a platform
  const mark = async (name, all, more) => { exe('marks', name, name.toLowerCase().replace(/\W/g, '') + '.exe'); for (const [f, c] of Object.entries(all)) w(at('marks', name, f), c); return look(at('marks', name), more); };
  r = await mark('Sail', { '.egstore/AB12.mancpn': { FormatVersion: 0, CatalogNamespace: 'a'.repeat(32), CatalogItemId: 'b'.repeat(32), AppName: 'sail' }, 'steam_settings/steam_appid.txt': '5' });
  eq([r.on, r.id, !!r.emu], ['epic', 'a'.repeat(32), false], "from Epic, with the number its library uses. There's no need to look for an emulator in there");
  r = await mark('Saga', { 'goggame-1001.info': { gameId: '1001', rootGameId: '1000', name: 'Gog Saga™', playTasks: [{ type: 'FileTask', isPrimary: true, path: 'bin\\real.exe', arguments: '-x', workingDir: 'bin' }, { type: 'URLTask', link: 'x' }] }, 'bin/real.exe': Buffer.alloc(9000) });
  eq([r.on, r.id, r.name, r.exe, r.args, r.cwd], ['gog', '1000', 'Gog Saga™', at('marks', 'Saga', 'bin', 'real.exe'), '-x', at('marks', 'Saga', 'bin')], 'from GOG, with its name and how it starts');
  r = await mark('Space & Time', { 'fuel.json': { SchemaVersion: '2', Main: { Command: 'spacetime.exe', Args: ['-a', '-b'] } } });
  eq([r.on, r.exe, r.args], ['amazon', at('marks', 'Space & Time', 'spacetime.exe'), '-a -b'], 'from Amazon');
  r = await mark('Fish', { 'MicrosoftGame.config': '<?xml version="1.0"?><Game configVersion="1"><Identity Name="Big.Fish"/><ExecutableList><Executable Name="fish.exe" Id="Game"/></ExecutableList><TitleId>7F1D2C3B</TitleId><ShellVisuals DefaultDisplayName="Big Fish &amp; Co"/></Game>' });
  eq([r.on, r.id, r.name], ['xbox', String(0x7f1d2c3b), 'Big Fish & Co'], 'from the Xbox app');
  r = await mark('Broken', { '.egstore/x.mancpn': '{', 'goggame-5.info': 'nope', 'fuel.json': '', 'MicrosoftGame.config': '' });
  ok(!r.id && r.exe && r.marks, "broken files don't get in the way");
  fs.mkdirSync(at('marks', 'Nothing', 'deep'), { recursive: true }); small('marks', 'Nothing', 'uninstall.exe'); w(at('marks', 'Nothing', 'save.dat'), 'x');
  r = await look(at('marks', 'Nothing'));
  ok(!r.exe && !r.exes.length && !r.marks, 'what is left after uninstalling is not a game');
  ok((await look(at('marks', 'Not There'))).gone === true, 'nor is a folder that is not there');
  eq((await jobs.inspect([tmp, [{ dir: G, exe: alpha, only: true }]]))[0], { exe: alpha, exes: ['alpha.exe'], marks: false }, 'of a program on its own, nothing around it is read');

  // ---------------------------------------------------------------- a folder full of games
  const S = (...p) => at('shelf', ...p);
  exe('shelf', 'Known One', 'k.exe'); exe('shelf', 'Unity Thing', 'Unity Thing.exe'); w(S('Unity Thing', 'UnityPlayer.dll')); w(S('Unity Thing', 'Unity Thing_Data', 'x'));
  exe('shelf', 'Named Like It', 'bin', 'NamedLikeIt.exe'); exe('shelf', 'Some Tool', 'whatever.exe'); w(S('Documents', 'notes.txt')); exe('shelf', 'UE_5.3', 'Engine', 'x.exe'); w(S('UE_5.3', '.egstore', 'x.mancpn'), { CatalogNamespace: 'ue' });
  exe('shelf', 'Cool-Game-SteamRIP.com', 'Cool Game', 'cool.exe'); w(S('Cool-Game-SteamRIP.com', 'Cool Game', 'steam_api64.dll'));
  for (const n of ['Part One', 'Part Two']) { exe('shelf', 'The Trilogy', n, 'p.exe'); w(S('The Trilogy', n, 'steam_api64.dll')); }
  w(S('Amazing Find', 'fuel.json'), { Main: { Command: 'af.exe' } }); exe('shelf', 'Amazing Find', 'af.exe');
  exe('shelf', '$RECYCLE.BIN', 'x', 'steam_api64.exe'); exe('shelf', 'Launcher', 'launcher.exe'); w(S('Launcher', 'steam_api64.dll'));
  exe('shelf', 'Group', 'Known Two', 'k2.exe');
  const shelf = await jobs.shelf([S(), [S('Known One'), S('Group', 'Known Two')].map((x) => x.toLowerCase()), {}]);
  eq(shelf.games.map((g) => [path.relative(S(), g.dir), g.name || '']), [['Amazing Find', ''], ['Cool-Game-SteamRIP.com', 'Cool Game'], ['Named Like It', ''], ['The Trilogy\\Part One', ''], ['The Trilogy\\Part Two', ''], ['Unity Thing', '']],
    'the games nobody has told of: with clear signs of one, or a program that is called like the folder');
  eq(Object.keys(shelf.others).map((d) => path.relative(S().toLowerCase(), d)).sort(), ['documents', 'some tool'], 'the rest is remembered');
  const touched = [], real = fs.promises.readdir;
  fs.promises.readdir = (p, ...a) => { touched.push(path.relative(S(), String(p))); return real.call(fs.promises, p, ...a); };
  const old = Object.fromEntries(Object.entries(shelf.others).map(([d]) => [d, 1]));
  for (const d of ['Documents', 'Some Tool']) fs.utimesSync(S(d), 1600000000, 1600000000);
  const seen = Object.fromEntries(Object.keys(old).map((d) => [d, 1600000000000]));
  const again = await jobs.shelf([S(), [S('Known One')].map((x) => x.toLowerCase()), seen]);
  fs.promises.readdir = real;
  ok(!touched.includes('Documents') && !touched.includes('Some Tool') && touched.includes('Unity Thing') && again.games.length >= 6, `and not read again until something changes there (${touched.length})`);
  eq(await jobs.shelf([at('no such shelf'), [], {}]), { games: [], others: {}, gone: true }, 'a folder that is not there has none');

  // ---------------------------------------------------------------- a whole drive: the folders whose names say it
  const V = (...p) => at('drive', ...p);
  for (const [dir, n] of [['Games', 'One'], ['Spiele', 'Zwei'], ['Amazon Games\\Library', 'Three'], ['Program Files\\Epic Games', 'Four'], ['Work', 'Not One'], ['Backup\\Games', 'Too Deep']]) { exe('drive', dir, n, 'x.exe'); w(V(dir, n, 'UnityPlayer.dll')); }
  exe('drive', 'Mix', 'Five', 'x.exe'); w(V('Mix', 'Five', 'UnityPlayer.dll')); w(V('Games', 'Notes', 'x.txt'));
  const whole = await jobs.shelves([V(), { roots: [V()], dirs: [V('Mix'), V('games')] }, [], {}]);
  eq(whole.games.map((g) => [path.basename(g.dir), path.relative(V(), g.from)]).sort(), [['Five', 'Mix'], ['Four', 'Program Files\\Epic Games'], ['One', 'Games'], ['Three', 'Amazon Games\\Library'], ['Zwei', 'Spiele']].sort(), 'on a drive, in the folders whose names say that games are in there');
  ok(Object.keys(whole.others).length === 1, 'each of them once');
  summary();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
