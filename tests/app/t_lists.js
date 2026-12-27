// Which games this PC says are installed: your non-Steam shortcuts, and the lists of GOG, Ubisoft Connect, the EA app, Epic,
// the Xbox app, Amazon Games, Riot and Battle.net (disk/lists.js). Everything is read from a pretend PC (see pc.js).
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('../adder/helpers'), { writePc, entry, writeShortcuts } = require('./pc');
const { ok, eq, tmpdir, makeSteam } = H;

const tmp = tmpdir('lodestar-lists-'), at = (...p) => path.join(tmp, ...p), lists = at('pc.json'), flag = at('silent');
fs.mkdirSync(at('drive'), { recursive: true });
const steamDir = makeSteam(tmp, { 11: 'Second', 22: 'Me', 33: 'Broken', 44: 'None' });
Object.assign(process.env, { LODESTAR_STEAM_DIR: steamDir, LODESTAR_FAKE_ACTIVE_USER: '22', PROGRAMDATA: at('pd'), APPDATA: at('roaming'), LOCALAPPDATA: at('local'), USERPROFILE: at('home'),
  LODESTAR_FAKE_DRIVE: `${at('drive')}|${flag}`, AM_DRIVE_LATE_MS: '200', AM_DRIVE_FRESH_MS: '1' });
const w = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof c === 'string' ? c : JSON.stringify(c)); };
const { pcGames } = require('../../disk/lists');

(async () => {
  // ---- a pretend Steam without a pretend PC: the real one is none of its business
  const ids = await writeShortcuts(steamDir, '22', [
    { name: 'Alpha Quest', exe: 'D:\\Games\\Alpha Quest\\bin\\alpha.exe', options: ' -full ', dir: '"D:\\Games\\Alpha Quest"', last: 1700000000 },
    { name: 'Sound™ Über Spiel', exe: 'D:\\Spiele\\Über\\über.exe' },
    { name: 'With Arguments', exe: '"D:\\Games\\Args Inside\\run me.exe" -windowed', options: '-x' },
    { name: 'No Quotes', exe: 'D:\\Games\\No Quotes\\my game.exe -dx11', bare: true },
    { name: 'Store Game', exe: 'C:\\Tools\\UWPHook\\UWPHook.exe', options: 'Studio.StoreGame_abcdefgh12345!App Game.exe' },
    { name: 'Explorer Game', exe: 'C:\\Windows\\explorer.exe', options: 'shell:AppsFolder\\Other.Thing_zyxwvuts98765!Main' },
    { name: 'Store Game That Left', exe: 'C:\\Tools\\UWPHook\\UWPHook.exe', options: 'Old.Gone_0123456789abc!App old.exe' },
    { name: 'Tucked Away', exe: 'D:\\Games\\Tucked Away\\t.exe', hidden: true },
    { name: 'Tucked Away Lately', exe: 'D:\\Games\\Tucked Away Lately\\t.exe' },
    { name: 'Runs With Command', exe: 'D:\\Games\\Cmd\\c.exe', options: 'FOO=1 %command% -novid' },
  ]);
  eq(await pcGames(), { games: [], files: [], roots: [] }, 'a pretend Steam on its own: nothing is read from this PC');

  process.env.LODESTAR_PC_LISTS = lists;
  writePc(lists, { drives: [at('drive')] });
  await writeShortcuts(steamDir, '11', [{ name: 'From The Other Account', exe: 'E:\\Stuff\\other.exe' }]);
  w(path.join(steamDir, 'userdata', '33', 'config', 'shortcuts.vdf'), 'not a shortcuts file');
  const grid = path.join(steamDir, 'userdata', '22', 'config', 'grid');
  w(path.join(grid, `${ids[0]}p.jpg`), 'x'); w(path.join(grid, `${ids[0]}_hero.png`), 'x'); w(path.join(grid, `${ids[1]}p.png`), 'x'); w(path.join(grid, `${ids[1]}.png`), 'x');
  w(path.join(steamDir, 'userdata', '22', 'config', 'cloudstorage', 'cloud-storage-namespace-1.json'), [['user-collections.hidden', { key: 'user-collections.hidden', timestamp: 1, value: JSON.stringify({ id: 'hidden', name: 'Hidden', added: [570, ids[8]], removed: [] }), version: '1' }]]);
  w(path.join(steamDir, 'userdata', '11', 'config', 'cloudstorage', 'cloud-storage-namespace-1.json'), 'broken [');
  writePc(lists, { drives: [at('drive')], registry: {
    ...entry.store('Studio.StoreGame_1.2.0.0_x64__abcdefgh12345', 'C:\\Program Files\\WindowsApps\\Studio.StoreGame_1.2.0.0_x64__abcdefgh12345'),
    ...entry.store('Studio.StoreGame_1.2.0.0_neutral_split.scale-100_abcdefgh12345', 'C:\\Program Files\\WindowsApps\\Studio.StoreGame_split'),
    ...entry.store('Other.Thing_3.0.0.0_x64__zyxwvuts98765', 'D:\\WindowsApps\\Other.Thing_3.0.0.0_x64__zyxwvuts98765'),
  } });
  let r = await pcGames();
  const by = (n) => r.games.find((g) => g.name === n), names = () => r.games.map((g) => g.name);
  eq(names(), ['Alpha Quest', 'Sound™ Über Spiel', 'With Arguments', 'No Quotes', 'Store Game', 'Explorer Game', 'Store Game That Left', 'Tucked Away', 'Tucked Away Lately', 'Runs With Command', 'From The Other Account'], "your shortcuts are there, the account you use first, and a broken file doesn't get in the way");
  eq(by('Alpha Quest'), { how: 'steam', name: 'Alpha Quest', exe: 'D:\\Games\\Alpha Quest\\bin\\alpha.exe', args: '-full', cwd: 'D:\\Games\\Alpha Quest', last: 1700000000,
    art: { cover: path.join(grid, `${ids[0]}p.jpg`), hero: path.join(grid, `${ids[0]}_hero.png`) } }, 'with the program, its options, the start folder, when you last played, and the pictures Steam has');
  const uber = by('Sound™ Über Spiel');
  ok(uber.exe === 'D:\\Spiele\\Über\\über.exe' && uber.art.cover === path.join(grid, `${ids[1]}p.png`) && !uber.art.hero && uber.last === 0, 'special letters survive, and a missing picture is no problem');
  ok(by('With Arguments').exe === 'D:\\Games\\Args Inside\\run me.exe' && by('With Arguments').args === '-windowed -x', `options next to the program count, too (${by('With Arguments').args})`);
  ok(by('No Quotes').exe === 'D:\\Games\\No Quotes\\my game.exe' && by('No Quotes').args === '-dx11', `also without quotes (${by('No Quotes').exe})`);
  ok(by('Runs With Command').args === '-novid', `what Steam would replace with the program isn't passed on (${by('Runs With Command').args})`);
  ok(by('Tucked Away').hidden === true && by('Tucked Away Lately').hidden === true && !by('Alpha Quest').hidden, 'a shortcut you hid in Steam is marked, whichever way that Steam noted it down');
  const s = by('Store Game');
  ok(s.store === 'Studio.StoreGame_abcdefgh12345!App' && s.dir === 'C:\\Program Files\\WindowsApps\\Studio.StoreGame_1.2.0.0_x64__abcdefgh12345' && !s.exe && !s.args && s.on === 'store', `a Store game is found through its link ${JSON.stringify(s)}`);
  ok(by('Explorer Game').store === 'Other.Thing_zyxwvuts98765!Main' && /^D:\\WindowsApps\\Other/.test(by('Explorer Game').dir), 'of either kind');
  ok(by('Store Game That Left').store && by('Store Game That Left').dir === '', "one that isn't installed any more has no folder");
  eq([...r.files].sort(), ['22', '11', '33', '44'].map((a) => path.join(steamDir, 'userdata', a, 'config', 'shortcuts.vdf')).sort(), 'and it says which files to keep an eye on');
  eq(r.roots, [at('drive')], 'and which drives there are');

  // ---- the launchers
  await writeShortcuts(steamDir, '22', []); await writeShortcuts(steamDir, '11', []);
  const manifest = (n, o) => w(at('pd', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests', n + '.item'), { FormatVersion: 0, bIsIncompleteInstall: false, AppCategories: ['public', 'games', 'applications'], ...o });
  manifest('A', { DisplayName: 'Sail Away', InstallLocation: 'D:\\Epic Games\\SailAway', LaunchExecutable: 'Sail/Sail.exe', LaunchCommand: '-epic', CatalogNamespace: 'a'.repeat(32), CatalogItemId: 'b'.repeat(32), AppName: 'sail', MainGameAppName: 'sail' });
  manifest('B', { DisplayName: 'Sail Away Extra Boats', InstallLocation: 'D:\\Epic Games\\SailAway', LaunchExecutable: '', CatalogNamespace: 'a'.repeat(32), AppName: 'boats', MainGameAppName: 'sail' });
  manifest('C', { DisplayName: 'Unreal Engine', InstallLocation: 'D:\\Epic Games\\UE_5.3', LaunchExecutable: 'x.exe', CatalogNamespace: 'ue', AppCategories: ['public', 'engines'], AppName: 'UE_5.3' });
  manifest('D', { DisplayName: 'Half Downloaded', InstallLocation: 'D:\\Epic Games\\Half', LaunchExecutable: 'h.exe', CatalogNamespace: 'c'.repeat(32), AppName: 'half', MainGameAppName: 'half', bIsIncompleteInstall: true });
  w(at('pd', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests', 'E.item'), 'broken {');
  writePc(lists, { drives: [], registry: {
    ...entry.gog('1001', 'Gog Saga™', 'D:\\GOG Games\\Gog Saga', 'saga.exe', { launchParam: '-conf x' }), ...entry.gog('1002', 'Gog Saga Soundtrack', 'D:\\GOG Games\\Gog Saga', '', { dependsOn: '1001' }),
    ...entry.ubisoft('635', 'D:\\Besieged Towers', "Tom's Besieged Towers®"), ...entry.ubisoft('720', 'D:\\Far Shore'),
    ...entry.ea('Street Racer', 'D:\\EA\\Street Racer'), ...entry.ea('Old Title', 'D:\\EA\\Old Title', 'Electronic Arts'),
    ...entry.amazon('Space & Time', 'D:\\Amazon Games\\Library\\Space & Time'), ...entry.riot('Valor', 'C:\\Riot Games\\Valor\\live'), ...entry.blizzard('Over There', 'C:\\Program Files (x86)\\Over There'),
    ...entry.program('Paint Program', 'C:\\Program Files\\Paint'),
    ...entry.xbox('Big.Fish_1.0.9.0_x64__8wekyb3d8bbwe', 'D:\\XboxGames\\Big Fish\\Content', 0x7f1d2c3b, 'Big Fish'),
  } });
  r = await pcGames();
  eq(by('Gog Saga™'), { how: 'gog', on: 'gog', id: '1001', name: 'Gog Saga™', dir: 'D:\\GOG Games\\Gog Saga', exe: 'D:\\GOG Games\\Gog Saga\\saga.exe', args: '-conf x', cwd: 'D:\\GOG Games\\Gog Saga' }, 'GOG: with its number, folder and program');
  ok(!by('Gog Saga Soundtrack'), 'without its extras');
  ok(by("Tom's Besieged Towers®") && by("Tom's Besieged Towers®").dir === 'D:\\Besieged Towers' && by("Tom's Besieged Towers®").on === 'ubisoft', `Ubisoft: its name is in another list (${JSON.stringify(names())})`);
  const far = r.games.find((g) => g.dir === 'D:\\Far Shore');
  ok(far && far.how === 'ubisoft' && !far.name, 'without one, the folder has to do');
  ok(by('Street Racer').dir === 'D:\\EA\\Street Racer' && by('Old Title').on === 'ea' && names().filter((n) => n === 'Street Racer').length === 1, 'EA: once each');
  ok(by('Space & Time').dir === 'D:\\Amazon Games\\Library\\Space & Time' && by('Space & Time').on === 'amazon', 'Amazon');
  ok(by('Valor').dir === 'C:\\Riot Games\\Valor\\live' && by('Valor').on === 'riot' && by('Over There').on === 'battlenet', 'Riot and Battle.net');
  ok(!by('Paint Program'), "programs that don't come from a games launcher stay out");
  eq(by('Sail Away'), { how: 'epic', on: 'epic', id: 'a'.repeat(32), name: 'Sail Away', dir: 'D:\\Epic Games\\SailAway', exe: 'D:\\Epic Games\\SailAway\\Sail\\Sail.exe', args: '-epic', cwd: '', run: `${'a'.repeat(32)}:${'b'.repeat(32)}:sail` }, 'Epic: with the id its library uses, and what its launcher starts it by');
  ok(!by('Sail Away Extra Boats') && !by('Unreal Engine') && !by('Half Downloaded'), 'without extras, engines and downloads that are still running');
  eq(by('Big Fish'), { how: 'xbox', on: 'xbox', id: String(0x7f1d2c3b), name: 'Big Fish', dir: 'D:\\XboxGames\\Big Fish\\Content', store: 'Big.Fish_8wekyb3d8bbwe!Game' }, "Xbox: with the number your profile uses, and what starts it");

  // ---- Epic's new launcher keeps another list: one line for whatever happened, and the last one about a game counts
  const v2 = at('la', 'com.epicgames.eglv2'), N = 'c'.repeat(32), line = (id, o) => JSON.stringify({ installationId: id, complete: true, namespace: N, itemId: 'i' + id, artifactId: 'app' + id, version: '1', launchCommand: '', launchExecutable: 'bin/g.exe', ...o });
  process.env.LOCALAPPDATA = at('la');
  const item = (title, cats = ['games', 'applications'], main = null) => ({ item: { title, categories: cats.map((p) => ({ path: p })), mainGameItem: main } });
  w(path.join(v2, 'cache', 'prod', 'catalog-cache.json'), { items: { i1: item('Ball Cars'), i2: item('Ball Cars Hats', ['addons']), i3: item('Paint Tool', ['software']), i4: item('Never Finished'), i5: item('Being Updated'), i6: item('Taken Off'), i8: item('Still In The Old List') } });
  const journal = path.join(v2, 'installations.jsonl');
  fs.writeFileSync(journal, [JSON.stringify({ version: 1, entries: 3 }), line('1', { dir: 'C:\\Epic\\ballcars' }), line('2', { dir: 'C:\\Epic\\ballcars', parentInstallationId: '1', launchExecutable: '' }), line('3', { dir: 'C:\\Epic\\paint' }),
    line('4', { dir: 'C:\\Epic\\never', complete: false, pendingVersion: '1' }), line('5', { dir: 'C:\\Epic\\updating', complete: false, pendingVersion: '2', launchCommand: '-x' }), line('6', { dir: 'C:\\Epic\\off' }), line('7', { dir: 'C:\\Epic\\No Title Known' }),
    line('8', { dir: 'C:\\Epic\\Sail', artifactId: 'sail' }), line('1', { dir: 'E:\\Games\\ballcars' }), JSON.stringify({ installationId: '6', deleted: true }), '{"installationId":"1","dir":"half a li'].join('\n'));
  r = await pcGames();
  eq(by('Ball Cars'), { how: 'epic', on: 'epic', id: N, name: 'Ball Cars', dir: 'E:\\Games\\ballcars', exe: 'E:\\Games\\ballcars\\bin\\g.exe', args: '', cwd: '', run: `${N}:i1:app1` }, "Epic's new launcher: a game you moved is where it is now");
  ok(!by('Ball Cars Hats') && !by('Paint Tool') && !by('Never Finished') && !by('Taken Off'), 'without extras, programs, what never finished downloading and what you took off');
  ok(by('Being Updated') && by('Being Updated').args === '-x', 'a game stays while it is being updated');
  ok(r.games.some((g) => g.dir === 'C:\\Epic\\No Title Known' && !g.name), 'one without a known title goes by its folder');
  ok(!by('Sail Away') && by('Still In The Old List'), 'and what both lists have is taken from the new one');
  ok(r.files.includes(journal), 'and Lodestar notices when it changes');

  // ---- Steam on a drive that isn't answering
  const there = at('drive', 'Steam');
  fs.cpSync(steamDir, there, { recursive: true });
  process.env.LODESTAR_STEAM_DIR = there;
  await writeShortcuts(there, '22', [{ name: 'Over There Too', exe: 'D:\\Games\\x.exe' }]);
  ok((await pcGames()).games.some((g) => g.name === 'Over There Too'), 'Steam can be on another drive');
  fs.writeFileSync(flag, ''); await H.sleep(20);
  const touched = [], open = fs.promises.readFile;
  fs.promises.readFile = (p, ...a) => { if (String(p).startsWith(there)) touched.push(p); return open.call(fs.promises, p, ...a); };
  const t0 = Date.now();
  r = await pcGames();
  ok(!by('Over There Too') && by('Gog Saga™') && !touched.length && Date.now() - t0 < 2500, `and when it isn't answering it's left alone, the rest is read all the same (${Date.now() - t0} ms)`);
  fs.promises.readFile = open;
  fs.unlinkSync(flag); await H.sleep(150);
  H.summary();
  process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
