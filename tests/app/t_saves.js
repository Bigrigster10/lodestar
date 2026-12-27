// Save backups: finding saves, copying them, and putting them back. In folders of its own, with pretend games.
const fs = require('fs'), path = require('path');
const { tmpdir, sleep } = require('../adder/helpers');
process.env.LODESTAR_SAVES_MOST = '3000000';
const saves = require('../../disk/saves'), zip = require('../../disk/zip'), { parse, finder } = require('../../disk/savelist');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const tmp = tmpdir('lodestar-saves-'), at = (...p) => path.join(tmp, ...p), OLD = new Date(2025, 1, 3, 4, 5, 6);
const w = (p, c = 'x', old = true) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); if (old) fs.utimesSync(p, OLD, OLD); return p; };
const r = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
const fails = async (f) => { try { await f(); return ''; } catch (e) { return e.message; } };
const places = { Game: at('Games', 'Star'), Documents: at('home', 'Documents'), Roaming: at('home', 'AppData', 'Roaming'), Home: at('home') }, dest = at('backups');
const T = (find, more = {}) => ({ key: 'local:star', name: 'Star: The Game', places: { ...places }, find, ...more }), rels = async (t) => (await saves.look(t)).files.map((f) => f.rel).join();
(async () => {
  // the list
  const list = parse(`---\n"Star: The \\"Game\\"":\n  files:\n    "<base>/saves":\n      tags:\n        - save\n    "<base>/settings.ini":\n      tags:\n        - config\n    <home>/.star:\n      tags:\n        - save\n      when:\n        - os: linux\n    <winDocuments>/Star:\n      tags:\n        - config\n        - save\n      when:\n        - os: mac\n        - os: windows\n          store: steam\n  id:\n    gogExtra:\n      - 77\n    steamExtra:\n      - 12\n  installDir:\n    Star: {}\n  registry:\n    HKEY_CURRENT_USER/Software/Star:\n      tags:\n        - save\n  steam:\n    id: 11\nOld Star:\n  alias: "Star: The \\"Game\\""\nIt's Nothing:\n  steam:\n    id: 13\nMoon:\n  files:\n    <winAppData>/Moon: {}\n  steam:\n    id: 14\n`), of = finder(list);
  ok(list.games.length === 2 && JSON.stringify(of('11')) === '{"name":"Star: The \\"Game\\"","files":["<base>/saves","<winDocuments>/Star"],"reg":["HKEY_CURRENT_USER/Software/Star"]}', 'the list: only places with saves, and only those on Windows');
  ok(of('12') && !of('77') && of('', 'old star') && of('', 'Star - the game™') && !of('', 'Sta') && !of('99', 'Moon') && of(null, 'moon'), 'a game is found by its Steam numbers, its name or an older name. Never by the name alone when the number says otherwise');

  // zips
  const big = Buffer.alloc(2500000, 'abcdefgh'), zf = at('t.zip'), z = await zip.create(zf); await z.add('a/é ü.txt', Buffer.from('hello')); await z.add('empty', Buffer.alloc(0)); await z.add('big', big); await z.end();
  const back = await zip.open(zf); ok(back.names.join() === 'a/é ü.txt,empty,big' && (await back.read('a/é ü.txt')).toString() === 'hello' && (await back.read('empty')).length === 0 && (await back.read('big')).equals(big), 'zips hold what was put in'); await back.close();
  fs.mkdirSync(at('win')); require('child_process').execFileSync('C:\\Windows\\System32\\tar.exe', ['-xf', zf, '-C', at('win')]); ok(r(at('win', 'big')) === big.toString() && fs.readdirSync(at('win', 'a')).length === 1, 'and Windows can open them without Lodestar');
  const hurt = fs.readFileSync(zf); hurt[60] ^= 255; hurt[2000] ^= 255; w(at('hurt.zip'), hurt); ok(await fails(async () => { const b = await zip.open(at('hurt.zip')); try { for (const n of b.names) await b.check(n); } finally { await b.close(); } }) === 'This backup is damaged.', 'a damaged one is noticed');

  // finding
  w(at('Games', 'Star', 'saves', 'one.sav'), 'ONE'); w(at('Games', 'Star', 'saves', 'deep', 'two.sav'), 'TWO'); w(at('Games', 'Star', 'saves', 'Player.log'), 'noise'); w(at('Games', 'Star', 'saves', 'Cache', 'c.bin')); w(at('Games', 'Star', 'star.exe'), 'PROGRAM');
  w(at('home', 'Documents', 'My Games', 'Star', '123', 'p.sav'), 'P'); w(at('home', 'Documents', 'My Games', 'Star', '123', 'p.cfg'), 'C'); w(at('home', 'Documents', 'letter.txt'), 'PRIVATE');
  ok(await rels(T(['<Game>/saves', '<Documents>/My Games/Star/*/*.SAV'])) === 'Documents/My Games/Star/123/p.sav,Game/saves/deep/two.sav,Game/saves/one.sav', 'folders, files and wildcards, without logs and caches');
  ok(await rels(T(['<Documents>/**/*.cfg'])) === 'Documents/My Games/Star/123/p.cfg', 'and any number of folders between');
  ok(await rels(T(['<Documents>', '<Documents>/*', '<Documents>/My Games', '<Home>/Documents', '<Home>/AppData', '<Game>/../..', '<Game>/saves/../../..', '<Nowhere>/x', '<Game>'])) === 'Documents/letter.txt' === false && !(await rels(T(['<Documents>', '<Documents>/My Games', '<Home>/Documents', '<Home>/AppData', '<Game>/../..', '<Game>/saves/../../..', '<Nowhere>/x', '<Game>']))), "a whole Documents folder is never one game's saves");
  w(at('lib', 'steamapps', 'appmanifest_5.acf'), '"AppState"{ "installdir" "Five" }'); w(at('lib', 'steamapps', 'common', 'Five', 'save', 'f')); ok(await rels({ ...T(['<Game>/save']), places: {}, steam: { lib: at('lib'), app: '5' } }) === 'Game/save/f', "a Steam game's folder is asked from Steam's own note");

  // backing up
  const t = T(['<Game>/saves', '<Documents>/My Games/Star/*/*.sav']), one = await saves.backup(dest, t), names = () => fs.readdirSync(path.join(dest, saves.folderOf(t))).filter((n) => /zip$/.test(n)).sort();
  ok(one.made && one.made.n === 3 && one.made.bytes === 7 && names().length === 1 && /^Star The Game \[[0-9a-f]{6}\]$/.test(saves.folderOf(t)), 'a backup is made, in a folder with the name of the game');
  ok((await saves.backup(dest, t)).same && names().length === 1, 'nothing changed: no second one');
  fs.utimesSync(at('Games', 'Star', 'saves', 'one.sav'), new Date(), new Date(Date.now() - 5000)); ok((await saves.backup(dest, t)).same && names().length === 1 && !fs.readdirSync(path.join(dest, saves.folderOf(t))).some((n) => /part/.test(n)), 'saved again with the same content: no second one either');
  await sleep(1100); w(at('Games', 'Star', 'saves', 'one.sav'), 'ONE, LATER'); w(at('Games', 'Star', 'saves', 'three.sav'), 'THREE'); fs.unlinkSync(at('Games', 'Star', 'saves', 'deep', 'two.sav')); w(at('Games', 'Star', 'saves', 'achievements.json'), 'NEW');
  const two = await saves.backup(dest, t); ok(two.made && names().length === 2, 'something changed: another one');
  ok((await saves.backup(dest, { ...t, key: 'local:x', find: ['<Game>/nothing'] })).none && fs.readdirSync(dest).length === 1, 'a game without saves leaves no trace');
  w(at('Games', 'Star', 'huge', 'h'), Buffer.alloc(3100000)); ok((await saves.backup(dest, { ...t, key: 'local:h', find: ['<Game>/huge'] })).big && fs.readdirSync(dest).length === 1, 'one with far too much is left out as a whole, and says so');
  const gate = at('Games', 'Star', 'live', 'l.sav'); w(gate, 'a'); const writer = setInterval(() => fs.appendFileSync(gate, 'more'), 20); await sleep(80); const live = await saves.backup(dest, { ...t, key: 'local:l', find: ['<Game>/live'] }); clearInterval(writer);
  ok(live.busy === 'l.sav' && !(await saves.list(dest)).some((s) => s.key === 'local:l'), 'a file that is being written makes no half backup');

  // A file written this very moment can carry a time just ahead of the clock. It has to settle too.
  const ahead = at('Games', 'Star', 'ahead', 'a.sav'); w(ahead, 'a'); const push = () => { fs.appendFileSync(ahead, 'more'); const d = new Date(Date.now() + 60); fs.utimesSync(ahead, d, d); }; push(); const pusher = setInterval(push, 40); const early = await saves.backup(dest, { ...t, key: 'local:a', find: ['<Game>/ahead'] }); clearInterval(pusher);
  ok(early.busy === 'a.sav' && !(await saves.list(dest)).some((s) => s.key === 'local:a'), 'nor one whose time is a little ahead of the clock');
  const far = at('Games', 'Star', 'far', 'f.sav'); w(far, 'f'); fs.utimesSync(far, new Date(Date.now() + 9e7), new Date(Date.now() + 9e7)); const fr = await saves.backup(path.join(dest, '..', 'dest-far'), { ...t, key: 'local:f', find: ['<Game>/far'] }); ok(fr.made && fr.made.n === 1, 'a file dated tomorrow is still backed up');

  // putting back
  const [s] = await saves.list(dest), from = { dir: s.dir, file: s.versions[0].file }; ok(s.key === 'local:star' && s.name === 'Star: The Game' && s.versions.length === 2 && s.versions[1].n === 4, 'what there is can be listed');
  await sleep(1100); w(at('Games', 'Star', 'saves', 'one.sav'), 'ONE, UNSAVED');
  const res = await saves.restore(dest, t, from);
  ok(r(at('Games', 'Star', 'saves', 'one.sav')) === 'ONE' && r(at('Games', 'Star', 'saves', 'deep', 'two.sav')) === 'TWO' && r(at('Games', 'Star', 'saves', 'three.sav')) === null, 'going back brings back what was there, and takes away what came later');
  ok(r(at('Games', 'Star', 'saves', 'achievements.json')) === 'NEW' && r(at('Games', 'Star', 'saves', 'Player.log')) === 'noise' && r(at('home', 'Documents', 'letter.txt')) === 'PRIVATE' && r(at('Games', 'Star', 'star.exe')) === 'PROGRAM', 'unlocked achievements and everything else stay as they are');
  ok(Math.abs(fs.statSync(at('Games', 'Star', 'saves', 'deep', 'two.sav')).mtimeMs - OLD) < 2000 && !fs.readdirSync(at('Games', 'Star', 'saves')).some((n) => /lodestar/.test(n)), 'with their dates, and nothing left lying around');
  const after = (await saves.list(dest))[0], before = after.versions.find((v) => v.file === res.before); ok(before && before.why === 'before' && before.keep, 'what you had was backed up first, and stays');
  await saves.restore(dest, t, { dir: s.dir, file: res.before }); ok(r(at('Games', 'Star', 'saves', 'one.sav')) === 'ONE, UNSAVED' && r(at('Games', 'Star', 'saves', 'three.sav')) === 'THREE' && r(at('Games', 'Star', 'saves', 'deep', 'two.sav')) === null, 'so going back can be undone');

  // nothing is touched when it can't work
  const zfile = path.join(dest, s.dir, from.file), good = fs.readFileSync(zfile), broken = Buffer.from(good); broken[66] ^= 255; fs.writeFileSync(zfile, broken); const state = () => JSON.stringify(fs.readdirSync(at('Games', 'Star', 'saves'), { recursive: true }).sort()) + r(at('Games', 'Star', 'saves', 'one.sav')), st = state();
  ok(await fails(() => saves.restore(dest, t, from)) === 'This backup is damaged.' && state() === st, 'a damaged backup changes nothing'); fs.writeFileSync(zfile, good);
  ok(/Install the game first/.test(await fails(() => saves.restore(dest, { ...t, places: { ...places, Game: null } }, from))) && state() === st, 'a game that is gone has to be installed first');
  const moved = { ...t, places: { ...places, Game: at('Elsewhere'), Documents: at('home2', 'Docs') } }; await saves.restore(dest, moved, from); ok(r(at('Elsewhere', 'saves', 'one.sav')) === 'ONE' && r(at('home2', 'Docs', 'My Games', 'Star', '123', 'p.sav')) === 'P', 'on another PC everything goes where it belongs there');
  for (const bad of ['Game/../../x', 'Game/a:b', 'Other/x', 'Roaming/Microsoft/Windows/Start Menu/Programs/Startup/x.lnk', 'Game', 'Game//x', 'Game/x\\..\\y']) if (saves.unfiled(places, bad)) ok(false, 'leads out: ' + bad);
  ok(await fails(() => saves.restore(dest, t, { dir: '..', file: from.file })) === 'No such backup.', 'and nothing leads out of the folders of a game');

  // one emulated game among many
  const ra = { key: 'emu:retroarch', name: 'RetroArch', places: { Emulator: at('RA') }, find: ['<Emulator>/saves'] }; w(at('RA', 'saves', 'snes', 'Star (USA).srm'), 'S1'); w(at('RA', 'saves', 'Moon.srm'), 'M1'); const e1 = await saves.backup(dest, ra); await sleep(1100);
  w(at('RA', 'saves', 'snes', 'Star (USA).srm'), 'S22'); w(at('RA', 'saves', 'snes', 'Star (USA).state'), 'late'); w(at('RA', 'saves', 'Moon.srm'), 'M22');
  await saves.restore(dest, ra, { dir: saves.folderOf(ra), file: e1.made.file }, { only: 'Star (USA)' }); ok(r(at('RA', 'saves', 'snes', 'Star (USA).srm')) === 'S1' && r(at('RA', 'saves', 'snes', 'Star (USA).state')) === null && r(at('RA', 'saves', 'Moon.srm')) === 'M22', 'one emulated game goes back without the others');

  // a game that saves in the registry
  const reg = (...a) => { try { return require('child_process').execFileSync('reg', a, { stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return ''; } }, K = 'HKCU\\Software\\LodestarTest' + process.pid, rt = { key: 'local:r', name: 'Reg', places, find: [], reg: [K.replace('HKCU', 'HKEY_CURRENT_USER').replace(/\\/g, '/'), 'HKEY_CURRENT_USER/Software/Microsoft/Windows', 'HKEY_LOCAL_MACHINE/Software/X'] };
  try {
    reg('add', K, '/v', 'Level', '/d', 'one', '/f'); const g1 = await saves.backup(dest, rt); reg('add', K, '/v', 'Level', '/d', 'two', '/f'); await sleep(1100);
    await saves.restore(dest, rt, { dir: saves.folderOf(rt), file: g1.made.file }); ok(g1.made.n === 1 && /one/.test(reg('query', K, '/v', 'Level')), "saves in the registry come back, too, and never Windows' own keys");
    ok(/isn't this game's/.test(await fails(() => saves.restore(dest, { ...rt, reg: ['HKEY_CURRENT_USER/Software/Other'] }, { dir: saves.folderOf(rt), file: g1.made.file }))), 'but only where that game keeps them');
  } finally { reg('delete', K, '/f'); }

  // housekeeping
  const day = 864e5, base = new Date(2026, 5, 20, 12).getTime(), many = [...Array(10)].map((_, i) => ({ at: base - i * 60e3 })).concat([...Array(40)].map((_, i) => ({ at: base - (i + 1) * day }))), gone = saves.thin(many), left = many.filter((v) => !gone.includes(v));
  ok(left.length === 12 && left.includes(many[4]) && !left.includes(many[5]) && left.some((v) => v.at < base - 19 * day), 'of many versions the newest five stay, one a day for a week and one a month: ' + left.length); ok(!saves.thin([{ at: 1, keep: true }, ...many])[0].keep, 'and those you keep');
  const heavy = [...Array(6)].map((_, i) => ({ at: base - i * day, zip: 4e8 })); ok(saves.thin(heavy).length === 3, 'fewer of a game with huge saves');
  const full = (await saves.list(dest)).find((x) => x.key === 'local:star'); fs.unlinkSync(path.join(dest, s.dir, 'lodestar.json')); const again = (await saves.list(dest)).find((x) => x.key === 'local:star'); ok(again && again.versions.length === full.versions.length && again.versions[0].bytes === 7, 'without its notes the folder can be read all the same');
  await saves.keep(dest, s.dir, from.file, true); const n = await saves.move(dest, at('new place')); const there = await saves.list(at('new place')); ok(n >= 5 && there.length === 3 && there.find((x) => x.key === 'local:star').versions[0].keep && (await saves.list(dest)).length === 3, 'another folder gets a copy of all of it, and the old one keeps its own');
  const many2 = await saves.run(dest, [{ key: 'bad', name: 'Bad', places: null, find: ['<A>/b'] }, t], 'all'); ok(many2.length === 2 && many2[0][1].error && !many2[1][1].error, "one that goes wrong doesn't stop the rest");
  process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
