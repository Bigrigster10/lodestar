// Which folder is the game, what it's called, and what isn't a game at all (disk/homes.js). Only paths, nothing is read:
// `there` says what would be on the drives.
const { ok, eq, summary } = require('../adder/helpers');
const { decide } = require('../../disk/homes');
const U = 'C:\\Users\\me', GAMES = 'D:\\Games';
const steam = (name, exe, more = {}) => ({ how: 'steam', name, exe, args: '', cwd: '', last: 0, art: {}, ...more });
const store = (name, family, dir, more = {}) => ({ how: 'steam', on: 'store', name, store: family + '!App', dir, last: 0, art: {}, ...more });
const gone = new Set(), unreal = new Set();
const all = (claims, more = {}) => decide(claims, { roots: ['C:\\', 'D:\\', 'E:\\'], there: (p) => (gone.has(p) ? null : { engine: unreal.has(p) }), ...more });
const show = (r) => r.games.map((g) => [g.name, g.root]);
const out = (r) => r.out.map((o) => [o.name, o.why]);
const one = (claim, more) => { const r = all([].concat(claim), more); return r.games.length === 1 ? r.games[0] : { root: JSON.stringify(show(r)) + JSON.stringify(out(r)) }; };
const root = (exe, more) => one(steam('X', exe), more).root;

// ---------------------------------------------------------------- the folder
eq(root('D:\\Games\\Alpha\\alpha.exe'), 'D:\\Games\\Alpha', 'the folder of the program');
eq(root('D:\\Games\\Alpha\\Alpha Remake\\bin\\x64\\alpha.exe'), 'D:\\Games\\Alpha', 'in a folder full of games, the one right below it');
eq(root('E:\\Stuff\\Alpha\\bin\\x64\\alpha.exe'), 'E:\\Stuff\\Alpha', 'anywhere else it goes up past bin, x64 and the like');
eq(root('E:\\bin\\alpha.exe'), 'E:\\bin', 'but never further than a drive');
eq(root('E:\\alpha.exe'), 'E:\\alpha.exe', "a program lying around on a drive is on its own");
eq([root(U + '\\Desktop\\alpha.exe'), root(U + '\\Downloads\\Alpha\\alpha.exe'), root(U + '\\Desktop\\Games\\Alpha\\alpha.exe')], [U + '\\Desktop\\alpha.exe', U + '\\Downloads\\Alpha', U + '\\Desktop\\Games\\Alpha'], 'on the desktop or in your downloads, too');
eq([root(U + '\\AppData\\Local\\Pixel\\pixel.exe'), root(U + '\\AppData\\Local\\Programs\\Pixel\\pixel.exe'), root('C:\\Program Files (x86)\\Pixel\\pixel.exe'), root('C:\\Program Files\\Maker\\Pixel\\pixel.exe')],
  [U + '\\AppData\\Local\\Pixel', U + '\\AppData\\Local\\Programs\\Pixel', 'C:\\Program Files (x86)\\Pixel', 'C:\\Program Files\\Maker\\Pixel'], 'and where programs get installed');
eq(root(U + '\\AppData\\Local\\Blocks\\Versions\\version-0a1b2c3d\\BlocksPlayer.exe'), U + '\\AppData\\Local\\Blocks', 'a folder that is only named after a version is skipped');
eq([root('E:\\2048\\2048.exe'), root('E:\\Old\\1942\\game.exe')], ['E:\\2048', 'E:\\Old\\1942'], 'a number can be a game');
eq(['Apples4', 'Vampire2', 'Versioner', 'Application 13', 'Live A Live', 'Binary Domain', 'Bin Man', 'Windowsill'].map((n) => root(`E:\\Old\\${n}\\x.exe`)), ['Apples4', 'Vampire2', 'Versioner', 'Application 13', 'Live A Live', 'Binary Domain', 'Bin Man', 'Windowsill'].map((n) => 'E:\\Old\\' + n), 'and so can a word that only begins like one of those');
eq(['app-1.0.9045', 'v2', 'V1.2.3', '1.0.3', 'version 12', 'bin', 'Win64', 'Binaries', 'x64_dx12', 'WindowsNoEditor', 'Game', 'live'].map((n) => root(`E:\\Old\\Pixel\\${n}\\x.exe`)), Array(12).fill('E:\\Old\\Pixel'), 'unlike the real ones');
unreal.add('E:\\Stuff\\Big World\\World\\Binaries\\Win64\\World-Win64-Shipping.exe');
eq(root('E:\\Stuff\\Big World\\World\\Binaries\\Win64\\World-Win64-Shipping.exe'), 'E:\\Stuff\\Big World', 'an Unreal game is the folder around its project');
eq(root('E:\\Stuff\\Old World\\Binaries\\Win32\\old.exe'), 'E:\\Stuff\\Old World', 'an older one has none around it');
eq(root('\\\\nas\\games\\Alpha\\bin\\alpha.exe'), '\\\\nas\\games\\Alpha', 'a folder on another PC');

// three games side by side make a shelf, whatever it's called
const side = ['One', 'Two', 'Three'].map((n) => steam(n, `E:\\Mix\\${n}\\Inner\\${n}.exe`));
eq(show(all(side.slice(0, 2))), [['One', 'E:\\Mix\\One\\Inner'], ['Two', 'E:\\Mix\\Two\\Inner']], 'two folders next to each other can be anything');
eq(show(all(side)), [['One', 'E:\\Mix\\One'], ['Two', 'E:\\Mix\\Two'], ['Three', 'E:\\Mix\\Three']], 'with three games in it, it is a folder full of games');
eq(all(side).shelves, ['E:\\Mix'], 'which is worth looking through');
eq(all(['One', 'Two', 'Three', 'Four'].flatMap((n) => [steam(n, `E:\\${n}\\x.exe`), steam(n + ' 2', `${U}\\Downloads\\${n}\\y.exe`), steam(n + ' 3', `C:\\Program Files\\${n}\\z.exe`)])).shelves, [], 'a drive, your downloads or Program Files are not');
eq(all([steam('A', 'E:\\Games\\A\\a.exe'), steam('B', 'D:\\Epic Games\\B\\b.exe'), steam('C', 'C:\\XboxGames\\C\\Content\\c.exe')]).shelves, ['E:\\Games', 'D:\\Epic Games', 'C:\\XboxGames'], 'some names say it all');
eq(all([steam('Tool A', 'E:\\G\\Big\\Tools\\A\\a.exe'), steam('Tool B', 'E:\\G\\Big\\Tools\\B\\b.exe'), steam('Tool C', 'E:\\G\\Big\\Tools\\C\\c.exe')]).shelves, [], "a game's own folders aren't");

// ---------------------------------------------------------------- several entries in one folder
const both = [steam('Alpha', GAMES + '\\Alpha\\alpha.exe'), steam('Alpha Modded', GAMES + '\\Alpha\\modloader.exe')];
eq(show(all(both)), [['Alpha', GAMES + '\\Alpha'], ['Alpha Modded', GAMES + '\\Alpha\\modloader.exe']], 'two programs of one game: both are there, like in Steam');
eq(show(all([...both].reverse())), [['Alpha Modded', GAMES + '\\Alpha\\modloader.exe'], ['Alpha', GAMES + '\\Alpha']], 'and the folder belongs to the one it is named after');
eq(show(all([steam('One', GAMES + '\\Trilogy\\Part One\\1.exe'), steam('Two', GAMES + '\\Trilogy\\Part Two\\2.exe')])), [['One', GAMES + '\\Trilogy\\Part One'], ['Two', GAMES + '\\Trilogy\\Part Two']], 'two games in one folder each have a folder of their own');
eq(show(all([steam('Alpha', GAMES + '\\Alpha\\alpha.exe'), steam('Alpha', GAMES + '\\Alpha\\launcher.exe')])), [['Alpha', GAMES + '\\Alpha']], 'the same name twice is one game');
eq(show(all([steam('Alpha', GAMES + '\\Alpha\\alpha.exe'), steam('Alpha Again', GAMES + '\\Alpha\\alpha.exe'), steam('Alpha Once More', GAMES.toLowerCase() + '\\alpha\\ALPHA.EXE')])), [['Alpha', GAMES + '\\Alpha']], 'the same program, too');
eq(show(all([steam('Alpha', GAMES + '\\Alpha\\alpha.exe', { args: '-dx11' }), steam('Alpha DX12', GAMES + '\\Alpha\\alpha.exe', { args: '-dx12' })])), [['Alpha', GAMES + '\\Alpha']], 'and when only its options differ');
let r = all([steam('Space Race', 'E:\\Hub\\hub.exe', { args: '-run 1' }), steam('Farm Life', 'E:\\Hub\\hub.exe', { args: '-run 2' }), steam('The Hub', 'E:\\Hub\\hub.exe')]);
eq([show(r), out(r)], [[['The Hub', 'E:\\Hub']], [['Space Race', 'shared'], ['Farm Life', 'shared']]], 'one program that starts different games is not those games');

// ---------------------------------------------------------------- launchers and shortcuts together
const gog = { how: 'gog', on: 'gog', id: '1', name: 'Saga™', dir: 'D:\\Stuff\\Saga', exe: 'D:\\Stuff\\Saga\\dosbox\\dosbox.exe', args: '-conf x', cwd: 'D:\\Stuff\\Saga' };
r = all([steam('My Saga', 'D:\\Stuff\\Saga\\Extra Folder\\saga.exe', { art: { cover: 'c' } }), gog]);
eq([show(r), r.games[0].on, r.games[0].id, r.games[0].exe, r.games[0].how, r.games[0].art.cover], [[['My Saga', 'D:\\Stuff\\Saga']], 'gog', '1', 'D:\\Stuff\\Saga\\Extra Folder\\saga.exe', 'steam', 'c'], "a launcher knows the folder, and your shortcut the name and the program");
eq([one(gog).exe, one(gog).args, one(gog).cwd, one(gog).name], [gog.exe, '-conf x', gog.cwd, 'Saga™'], 'without a shortcut the launcher has to do');
eq([one({ how: 'ubisoft', on: 'ubisoft', name: '', dir: 'D:\\Far Shore-v1.2' }).name, one({ how: 'riot', on: 'riot', name: 'Valor', dir: 'C:\\Riot Games\\Valor\\live' }).root], ['Far Shore', 'C:\\Riot Games\\Valor'], 'without a name the folder has one');
r = all([{ how: 'ubisoft', on: 'ubisoft', name: 'Everywhere', dir: 'D:\\' }, { how: 'ea', on: 'ea', name: 'Shelf', dir: GAMES }]);
eq([show(r), out(r)], [[], [['Everywhere', 'place'], ['Shelf', 'place']]], "a launcher can't claim a whole drive or everything in a folder full of games");
eq(show(all([{ ...gog, name: 'Twice' }, { ...gog, how: 'ea', on: 'ea', name: 'Twice, too' }])), [['Twice', 'D:\\Stuff\\Saga']], 'two launchers with the same folder: one game');

// ---------------------------------------------------------------- the Microsoft Store: a new folder with every version
const APPS = 'C:\\Program Files\\WindowsApps';
r = all([store('Pinball', 'Maker.Pinball_abcdefgh12345', APPS + '\\Maker.Pinball_1.2.0.0_x64__abcdefgh12345')]);
eq([show(r), r.games[0].dir, r.games[0].store, r.games[0].on], [[['Pinball', APPS + '\\Maker.Pinball_abcdefgh12345']], APPS + '\\Maker.Pinball_1.2.0.0_x64__abcdefgh12345', 'Maker.Pinball_abcdefgh12345!App', 'store'], 'it keeps its place in your library when it is updated');
{ const e = { how: 'epic', on: 'epic', id: '5', name: 'Ball Cars', dir: 'E:\\Games\\ballcars', exe: 'E:\\Games\\ballcars\\g.exe', args: '', cwd: '', run: 'n:i:a' }, own = (o) => ({ how: 'steam', name: 'Ball Cars', exe: e.exe, args: '', cwd: '', last: 0, art: {}, ...o });
  const runs = (...l) => decide(l, { roots: ['C:\\', 'E:\\'] }).games.map((g) => g.run || '').join();
  ok(runs(e) === 'n:i:a' && runs(own(), e) === 'n:i:a', "Epic's launcher starts its games, also those you added to Steam");
  ok(runs(own({ args: '-mods' }), e) === '', 'unless you start it with options of your own'); }
const fish = { how: 'xbox', on: 'xbox', id: '77', name: 'Big Fish', dir: 'D:\\XboxGames\\Big Fish\\Content', store: 'Big.Fish_8wekyb3d8bbwe!Game' };
r = all([store('Fishy', 'big.fish_8wekyb3d8bbwe', APPS + '\\Big.Fish_1.0_x64__8wekyb3d8bbwe'), fish]);
eq([show(r), r.games[0].on, r.games[0].id, r.games[0].dir], [[['Fishy', 'D:\\XboxGames\\Big Fish']], 'xbox', '77', 'D:\\XboxGames\\Big Fish\\Content'], 'from the Xbox app and your shortcut: one game');
eq(out(all([store('Left', 'Old.Gone_0123456789abc', '')])), [['Left', 'gone']], 'one that is not installed any more');
eq(show(all([store('A', 'A.A_0123456789abc', APPS + '\\A.A_1_x64__0123456789abc'), store('B', 'B.B_0123456789abc', APPS + '\\B.B_1_x64__0123456789abc')])).length, 2, 'two Store games stay two, although the same helper starts them');

// ---------------------------------------------------------------- what isn't a game
const no = (name, exe, more) => { const x = all([steam(name, exe, more)]); return x.games.length ? 'a game' : x.out[0].why; };
eq([no('T', 'D:\\SteamLibrary\\steamapps\\common\\T\\t.exe'), no('T', 'C:\\Windows\\System32\\cmd.exe'), no('T', 'C:\\Windows\\explorer.exe'), no('T', 'E:\\T\\t.iso'), no('T', 'E:\\T\\t'), no('T', 'E:\\T\\t.exe', { hidden: true })], ['steam', 'windows', 'windows', 'file', 'file', 'hidden'], "Steam's own games, Windows' programs, discs, and what you hid");
eq(['Chrome\\chrome.exe', 'Edge\\msedge.exe', 'Epic Games\\Launcher\\Portal\\Binaries\\Win64\\EpicGamesLauncher.exe', 'GOG Galaxy\\GalaxyClient.exe', 'Battle.net\\Battle.net Launcher.exe', 'Discord\\Discord.exe', 'VLC\\vlc.exe', 'Playnite\\Playnite.DesktopApp.exe', 'UWPHook\\UWPHook.exe', 'Lodestar\\Lodestar.exe', 'OBS\\bin\\64bit\\obs64.exe', 'Parsec\\parsecd.exe'].map((p) => no('T', 'C:\\Program Files\\' + p)), Array(12).fill('tool'), 'launchers, browsers and tools');
eq(['Dolphin\\Dolphin.exe', 'RPCS3\\rpcs3.exe', 'PCSX2\\pcsx2-qt.exe', 'RetroArch\\retroarch.exe', 'Ryujinx\\Ryujinx.exe', 'duck\\duckstation-qt-x64-ReleaseLTCG.exe', 'ppsspp\\PPSSPPWindows64.exe', 'cemu\\Cemu.exe', 'mame\\mame64.exe'].map((p) => no('T', 'E:\\Emu\\' + p, { args: '"E:\\roms\\t.iso"' })), Array(9).fill('emulator'), 'emulators, also with a game in them');
eq(['E:\\Blocks\\RobloxPlayerBeta.exe', 'E:\\Mine\\MinecraftLauncher.exe', 'E:\\T\\start.bat', 'E:\\T\\run.cmd', 'E:\\Duck Hunt Emulator Story\\duck.exe', 'E:\\Launcher Simulator\\Launcher.exe'].map((p) => no('T', p)), Array(6).fill('a game'), 'and what only sounds like one is a game');
gone.add('D:\\Games\\Gone\\g.exe');
r = all([steam('Gone', 'D:\\Games\\Gone\\g.exe'), steam('Here', 'D:\\Games\\Here\\h.exe')]);
eq([show(r), out(r), r.lost], [[['Here', GAMES + '\\Here']], [['Gone', 'gone']], [{ name: 'Gone', exe: 'D:\\Games\\Gone\\g.exe', root: 'D:\\Games\\Gone', how: 'steam', last: 0, art: {} }]], "a program that isn't there is no game, but it's remembered what its folder was called");
eq(out(all([steam('Hid', 'E:\\H\\h.exe', { hidden: true }), { how: 'ea', on: 'ea', name: 'Hid', dir: 'E:\\H' }])), [['Hid', 'hidden']], 'a game you hid stays hidden, whoever else tells of it');
eq(show(all([steam('Seen', 'E:\\H\\h.exe'), steam('Hid', 'E:\\H\\h.exe', { hidden: true })])), [['Seen', 'E:\\H']], 'unless the account in use shows it');
r = all([steam('Alpha', GAMES + '\\Alpha\\alpha.exe'), steam('Beta', GAMES + '\\Beta\\beta.exe')], { off: { 'd:\\games\\alpha': 1 } });
eq([show(r), out(r)], [[['Beta', GAMES + '\\Beta']], [['Alpha', 'removed']]], 'what you took out stays out');

// ---------------------------------------------------------------- names
const called = (name, exe, more) => one(steam(name, exe, more)).name;
eq([called('World-Win64-Shipping', 'D:\\Games\\Big World\\World\\Binaries\\Win64\\World-Win64-Shipping.exe'), called('launcher', 'D:\\Games\\Moon.Base.v1.4-RUNE\\launcher.exe'), called('', 'D:\\Games\\SkyTower\\t.exe')], ['Big World', 'Moon Base', 'Sky Tower'], "a program's name isn't the game's, so then it is the folder's");
eq([called('Tiny Launcher', 'D:\\Games\\X\\launcher.exe'), called('doom', 'D:\\Games\\DOOM 2016\\doom.exe'), called('  Sound™  ', 'D:\\Games\\S\\s.exe')], ['Tiny Launcher', 'doom', 'Sound™'], 'anything else is how you called it');

// ---------------------------------------------------------------- it stays put
const had = [{ root: 'E:\\Mix\\One\\Inner', exe: 'E:\\Mix\\One\\Inner\\One.exe' }];
eq(show(all(side, { had }))[0], ['One', 'E:\\Mix\\One\\Inner'], 'a game keeps its folder, even if by now another one looks better');
eq(show(all([steam('One', 'E:\\Mix\\One\\One.exe')], { had }))[0], ['One', 'E:\\Mix\\One'], 'until its program is somewhere else');
summary();
