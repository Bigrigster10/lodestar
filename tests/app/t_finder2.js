// The finder (disk/found.js) when things get in its way: a second look while the first is still reading, games that move to
// another folder, shortcuts and lists that are out of date, a drive that only answers later, and hundreds of games.
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
const kids = [], fork = cp.fork; cp.fork = (...a) => { const c = fork(...a); kids.push(c); return c; };   // before drives.js takes it
const { ok, eq, tmpdir, makeGame, makeSteam, waitFor, sleep, summary } = require('../adder/helpers'), { writePc, entry, writeShortcuts } = require('./pc');
const tmp = tmpdir('lodestar-finder2-'), D = (...p) => path.join(tmp, 'D', ...p), Q = (...p) => path.join(tmp, 'Q', ...p), pc = path.join(tmp, 'pc.json'), flag = path.join(tmp, 'silent');
for (const d of [D(), Q()]) fs.mkdirSync(d, { recursive: true });
const steamDir = makeSteam(tmp, { 22: 'Me' });
Object.assign(process.env, { LODESTAR_STEAM_DIR: steamDir, LODESTAR_FAKE_ACTIVE_USER: '22', LODESTAR_PC_LISTS: pc, PROGRAMDATA: path.join(tmp, 'pd'), LOCALAPPDATA: path.join(tmp, 'local'), USERPROFILE: path.join(tmp, 'home'),
  LODESTAR_FAKE_DRIVE: `${Q()}|${flag}`, AM_DRIVE_LATE_MS: '1500', AM_DRIVE_FRESH_MS: '1', AM_DRIVE_PAUSE_MS: '60', AM_DRIVE_STALL_MS: '2500', AM_FOUND_WATCH_MS: '60', AM_FOUND_WAIT_MS: '40', AM_FOUND_REST_MS: '1' });
const w = (p, c = 'x') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof c === 'string' ? c : JSON.stringify(c)); };
const exe = (p, size = 60000) => makeGame(path.dirname(p), path.basename(p), size);
const drives = require('../../disk/drives'), { finder } = require('../../disk/found');
let files = 0, cuts = [], registry = {}, roots = [D(), Q()], f = null, news = [], states = [], off = {};
const jobs = [], answered = [], real = drives.outside; let before = async () => {};
const spy = async (job, args, p) => { jobs.push([job, args]); await before(job, args); const got = await real(job, args, p); answered.push(job); return got; };
drives.outside = spy;
const inspected = () => jobs.filter(([j]) => j === 'inspect').flatMap(([, [, list]]) => list.map((g) => path.basename(g.dir)));
const names = () => f.games().map((g) => g.name).sort(), game = (n) => f.games().find((g) => g.name === n), root = (n) => (game(n) || {}).root;
const set = async () => { await writeShortcuts(steamDir, '22', cuts); writePc(pc, { drives: roots, registry }); };
const fresh = async (file = path.join(tmp, `found${++files}.json`)) => {
  if (f) await f.stop();
  jobs.length = answered.length = 0; news = []; states = []; before = async () => {};
  f = finder({ file, off: () => off, onNews: () => news.push(names()), onState: (s) => states.push(s) });
  return file;
};
setInterval(() => {}, 1000);

(async () => {
  // ---- a second look while the first is still reading
  for (const n of ['One', 'Two', 'Three']) { exe(D('Games', n, n + '.exe')); cuts.push({ name: n, exe: D('Games', n, n + '.exe') }); }
  for (const n of ['Four', 'Five']) { exe(D('Games', n, n + '.exe')); w(D('Games', n, 'UnityPlayer.dll')); }
  await set(); await fresh();
  let slow = true; before = async (job) => { if (slow && job === 'inspect') await sleep(400); };
  const first = f.look(); await waitFor(() => jobs.some(([j]) => j === 'inspect'));
  cuts.push({ name: 'Six', exe: exe(D('Games', 'Six', 'six.exe')) }); await set();
  await Promise.all([first, f.look(), f.look()]); slow = false;
  eq([names(), inspected().sort()], [['Five', 'Four', 'One', 'Six', 'Three', 'Two'], ['Five', 'Four', 'One', 'Six', 'Three', 'Two']], 'a look while another one is reading adds what is new, and nothing is read twice');
  ok(news.every((n, i) => !i || news[i - 1].every((x) => n.includes(x))), `no game disappears on the way ${JSON.stringify(news.map((n) => n.length))}`);
  ok(jobs.filter(([j]) => j === 'check').length <= 4, `two that come at the same time are one (${jobs.filter(([j]) => j === 'check').length})`);

  // ---- what is learned while a look is comparing
  await fresh(); let checks = 0; before = async (job) => { if (job === 'check' && ++checks === 2) { await waitFor(() => answered.includes('inspect')); await sleep(60); } else if (job === 'inspect') await sleep(250); };
  const reading = f.look(); await waitFor(() => jobs.some(([j]) => j === 'inspect')); const second = f.look(); await Promise.all([reading, second]);
  eq([names(), inspected().sort()], [['Five', 'Four', 'One', 'Six', 'Three', 'Two'], ['Five', 'Four', 'One', 'Six', 'Three', 'Two']], 'what was read while a look was comparing is not lost or read again');
  ok(news.every((n, i) => !i || news[i - 1].every((x) => n.includes(x))), `and nothing disappears ${JSON.stringify(news.map((n) => n.length))}`);

  // ---- moved
  const file = await fresh(); await f.look(); const went = (n) => ((game(n) || {}).was || []).map((p) => path.relative(tmp, p));
  fs.renameSync(D('Games', 'One'), Q('One')); cuts[0].exe = Q('One', 'One.exe'); await set(); await f.look();
  eq([root('One'), went('One')], [Q('One'), ['D\\Games\\One']], 'a game you moved, and whose shortcut you changed, is known to be the old one');
  fs.renameSync(D('Games', 'Four'), Q('Four')); await f.look();
  ok(!game('Four'), 'one that moved somewhere else is gone for now');
  fs.mkdirSync(Q('Games'), { recursive: true }); fs.renameSync(Q('Four'), Q('Games', 'Four')); await fresh(file); await f.look();
  eq([root('Four'), went('Four')], [Q('Games', 'Four'), ['D\\Games\\Four']], 'when it turns up, also later, it is known again');
  fs.cpSync(D('Games', 'Five'), Q('Games', 'Five'), { recursive: true }); await f.look();
  eq(f.games().filter((g) => g.name === 'Five').map((g) => g.was.length), [0, 0], 'a copy is a second one');
  fs.rmSync(D('Games', 'Five'), { recursive: true }); await f.look();
  eq([f.games().filter((g) => g.name === 'Five').length, went('Five')], [1, ['D\\Games\\Five']], 'until you delete the first');

  // ---- what your data is filed under
  cuts = [{ name: 'Two', exe: D('Games', 'Two', 'Two.exe') }]; await set(); await fresh(); await f.look();
  exe(D('Games', 'Two', 'other.exe')); cuts[0].exe = D('Games', 'Two', 'other.exe').toLowerCase(); await set(); await f.look();
  eq([root('Two'), game('Two').exe === cuts[0].exe], [D('Games', 'Two'), true], 'a folder keeps the spelling it was found with, however the next list writes it');

  // ---- has it ever been through everything? Until then a game that's missing may just not have been found yet
  const kept = await fresh(), sofar = []; before = async () => { sofar.push(f.state().whole); }; await f.look();
  eq([sofar.length > 1 && sofar.every((x) => x === false), f.state().whole], [true, true], 'it says when it has been through everything for the first time');
  await fresh(kept); ok(f.state().whole === true, 'and remembers it');
  await fresh(); before = async (job) => { if (job === 'inspect') await sleep(300); }; const cut = f.look(); await waitFor(() => jobs.some(([j]) => j === 'inspect')); await f.stop(); await cut;
  ok(f.state().whole === false, 'a look that was cut short does not count');

  // ---- lists that are out of date
  for (const d of [D(), Q()]) { fs.rmSync(d, { recursive: true }); fs.mkdirSync(d, { recursive: true }); }
  exe(D('Stuff', 'Renamed', 'new name.exe')); w(D('Stuff', 'Renamed', 'data.pak'));
  exe(D('Stuff', 'Leftovers', 'some helper.exe')); exe(D('Play', 'Right', 'right.exe')); exe(D('lone.exe'));
  cuts = [{ name: 'My Name', exe: D('Stuff', 'Renamed', 'old name.exe'), last: 5 }, { name: 'Deleted Game', exe: D('Stuff', 'Leftovers', 'game.exe') }, { name: 'Nowhere', exe: D('Stuff', 'Nowhere', 'x.exe') }, { name: 'Lone', exe: D('lone.exe') }];
  registry = { ...entry.gog('7', 'Right Game', D('Play', 'Right'), 'wrong.exe') };
  await set(); await fresh(); await f.look();
  eq(names(), ['Lone', 'My Name', 'Right Game'], 'a shortcut with a program that has a new name still names the game, if the folder has one');
  eq([game('My Name').exe, game('My Name').last, game('Right Game').exe], [D('Stuff', 'Renamed', 'new name.exe'), 5, D('Play', 'Right', 'right.exe')], 'and the program is the one that is there');
  eq(f.state().out.map((o) => [o.name, o.why]).sort(), [['Deleted Game', 'gone'], ['Nowhere', 'gone']], 'only what is really gone counts as gone');
  jobs.length = 0; await f.look(); ok(!inspected().length, `that is settled ${JSON.stringify(inspected())}`);
  fs.unlinkSync(D('lone.exe')); await f.look(); ok(!game('Lone'), 'a program on its own goes with its file');

  // ---- names from the game's own files
  const full = 'Maker.AbcGame_1.2.0.0_x64__abcdefghjkmnp', at = D('XboxGames', 'Abc', 'Content');
  exe(path.join(at, 'abc.exe')); w(path.join(at, 'MicrosoftGame.config'), '<Game><TitleId>0000ABCD</TitleId><ShellVisuals DefaultDisplayName="ABC: The Game"/></Game>');
  registry = entry.xbox(full, at, 0xabcd, 'ms-resource:Name', 'Game'); cuts = []; await set(); await fresh(); await f.look();
  eq([game('ABC: The Game') && game('ABC: The Game').id, f.games().some((g) => /ms-resource/.test(g.name))], [String(0xabcd), false], "a name nobody told comes from the game's files");
  news = []; await f.look(); ok(!news.length && game('ABC: The Game'), 'and stays');

  // ---- a folder somebody found by its looks gets a shortcut deeper inside, and the other way round
  exe(D('Games', 'Deep', 'Deep Inside', 'bin', 'deep.exe')); w(D('Games', 'Deep', 'Deep Inside', 'bin', 'steam_api64.dll')); registry = {};
  await set(); await fresh(); await f.look(); const found = names();
  cuts = [{ name: 'The Deep', exe: D('Games', 'Deep', 'Deep Inside', 'bin', 'deep.exe') }]; await set(); await f.look();
  ok(found.includes('Deep Inside') && names().filter((n) => /Deep/.test(n)).join() === 'The Deep', `it is one game, not two (${found} -> ${names()})`);

  // ---- a search that hangs
  fs.mkdirSync(Q('Games', 'Odd'), { recursive: true }); exe(Q('Games', 'Fine', 'fine.exe')); w(Q('Games', 'Fine', 'x.pak')); cuts.push({ name: 'Fine Too', exe: exe(Q('Other', 'fine2.exe')) });
  await set(); await fresh();
  before = async (job, [p]) => { if (job === 'shelves' && String(p).startsWith(Q())) throw Object.assign(new Error('stopped'), { silent: true }); };
  for (let i = 0; i < 4; i++) await f.look();
  const tries = jobs.filter(([j, [p]]) => j === 'shelves' && String(p).startsWith(Q())).length;
  ok(tries === 2 && game('Fine Too') && game('The Deep'), `a folder full of games that a drive hangs on is tried twice, then left alone for the day (${tries})`);
  before = async () => {}; await f.look({ force: true }); ok(game('Fine'), 'unless you ask for it');

  // ---- the lists can't be read at all
  fs.writeFileSync(pc, '{ broken'); news = []; await f.look();
  ok(f.state().failed === true && game('Fine') && !news.length, 'when a look fails it says so, and your games stay');
  await set(); await f.look(); ok(!f.state().failed, 'until one works');

  // ---- a drive that is silent at first
  fs.writeFileSync(flag, ''); await sleep(30); await fresh(); await f.look();
  ok(!game('Fine Too') && f.state().out.some((o) => o.name === 'Fine Too' && o.why === 'away') && f.state().away.some((a) => a.drive === 'Q:' && a.why === 'silent'), 'a game nobody could check is not there yet, but it says why');
  f.start({ first: 1e9, every: 1e9 }); fs.unlinkSync(flag);
  await waitFor(() => game('Fine Too') && game('Fine'), 8000).catch(() => {});
  ok(game('Fine Too') && game('Fine') && !f.state().away.length, 'it turns up by itself when the drive answers');

  // ---- switched off and on again
  await f.stop(); const looks = () => jobs.filter(([j]) => j === 'check').length, before0 = looks();
  fs.writeFileSync(flag, ''); await sleep(100); fs.unlinkSync(flag); await f.look(); await sleep(300);
  eq([looks() - before0, f.games().length > 0], [0, true], 'switched off it looks at nothing, and still knows your games');
  f.start({ first: 20, every: 1e9 }); f.start({ first: 20, every: 1e9 }); await waitFor(() => looks() > before0, 3000).catch(() => {}); await sleep(300);
  ok(looks() > before0 && looks() - before0 <= 2, `switched on it looks again, once (${looks() - before0})`);

  await f.stop(); const usually = looks(); f.start({ first: 1e9, every: 400 }); await waitFor(() => looks() >= usually + 4, 8000).catch(() => {});
  ok(looks() >= usually + 4, 'and then every now and then, without being asked'); await f.stop(); f.start({ first: 1e9, every: 1e9 });

  // ---- unplugged, and plugged in again. Nobody presses "Look again" here
  const plug = (p, q) => waitFor(() => { try { fs.renameSync(p, q); return true; } catch { return false; } }, 4000), idle = () => waitFor(() => f.state().at && !f.state().busy, 8000);
  await idle(); await plug(Q(), Q() + 'x'); await f.look(); const alone = looks(); await sleep(500);
  eq([f.away(game('Fine Too')), looks() - alone], ['gone', 0], 'a drive you unplugged is left alone');
  await plug(Q() + 'x', Q()); await waitFor(() => !f.state().away.length, 5000).catch(() => {});
  ok(game('Fine Too') && !f.away(game('Fine Too')), 'plugged in again, it is noticed');
  await idle(); await plug(Q(), Q() + 'x'); await fresh(); f.start({ first: 1, every: 1e9 }); await idle();
  ok(!game('Fine Too') && f.state().away.some((a) => a.drive === 'Q:' && a.why === 'gone'), 'a game on a drive that was never there is not listed');
  await plug(Q() + 'x', Q()); await waitFor(() => game('Fine Too'), 5000).catch(() => {});
  ok(game('Fine Too'), 'and is as soon as the drive is there');

  // ---- added to Steam right after a look, before anybody had a chance to see the list change
  process.env.AM_FOUND_WATCH_MS = '1200'; await idle(); await fresh(); f.start({ first: 1, every: 1e9 }); await waitFor(() => f.state().at, 5000);
  cuts.push({ name: 'Just Now', exe: exe(D('Elsewhere', 'now.exe')) }); await set(); await waitFor(() => game('Just Now'), 5000).catch(() => {});
  ok(game('Just Now'), 'a game you add to Steam right after a look is noticed, too');
  process.env.AM_FOUND_WATCH_MS = '60'; cuts.pop(); await set(); await idle();

  // ---- how soon
  const soon = async (ms) => { f.start({ every: 1e9 }); await sleep(ms); return f.state().at > 0 && looks() > 0; };
  const usual = await fresh(); ok(await soon(2600), 'on a PC it has never seen, it looks right after the start');
  await waitFor(() => !f.state().busy); await fresh(usual); ok(!(await soon(2600)), 'later on the rest of Lodestar goes first');

  // ---- what's new goes first
  cuts = []; for (let i = 0; i < 12; i++) { exe(D('Games', 'Old ' + i, 'o.exe')); cuts.push({ name: 'Old ' + i, exe: D('Games', 'Old ' + i, 'o.exe'), last: 1000 + i }); }
  await set(); const order = await fresh(); await f.look(); await fresh(order);
  exe(D('Games', 'New One', 'n.exe')); cuts.push({ name: 'New One', exe: D('Games', 'New One', 'n.exe') }); await set(); await f.look({ force: true });
  ok(inspected().indexOf('New One') < 10 && inspected().length > 12, `a game that was never read goes before those that are read again (${inspected().indexOf('New One') + 1} of ${inspected().length})`);

  // ---- Steam's pictures
  cuts = [['Painted', D('Games', 'Painted', 'p.exe')], ['Bare', D('Games', 'Bare', 'b.exe')]].map(([name, p]) => ({ name, exe: exe(p) })); w(D('Games', 'Painted', 'UnityPlayer.dll'));
  const ids = await writeShortcuts(steamDir, '22', cuts), grid = (i, kind) => path.join(steamDir, 'userdata', '22', 'config', 'grid', ids[i] + kind), art = (n) => Object.entries((game(n) || {}).art || {}).filter(([, p]) => p).map(([k, p]) => k + ' ' + path.basename(p)).join();
  w(grid(0, 'p.jpg')); w(grid(0, '_hero.png')); w(grid(1, 'p.png')); await set(); const painted = await fresh(); await f.look();
  eq([art('Painted'), art('Bare')], [`cover ${ids[0]}p.jpg,hero ${ids[0]}_hero.png`, `cover ${ids[1]}p.png`], 'a game has the pictures Steam has for it');
  fs.unlinkSync(grid(1, 'p.png')); await f.look(); eq(art('Bare'), '', 'without the picture when you remove it there');
  cuts.shift(); await set(); await f.look(); eq([art('Painted'), (game('Painted') || {}).how], [`cover ${ids[0]}p.jpg,hero ${ids[0]}_hero.png`, 'steam'], 'taken out of Steam, a game keeps its pictures');
  fs.unlinkSync(grid(0, 'p.jpg')); await fresh(painted); await f.look(); eq(art('Painted'), `hero ${ids[0]}_hero.png`, 'as long as they are there');

  // ---- nowhere to look: no shortcut, no launcher, no drive
  const had = [roots, registry]; roots = []; registry = {}; cuts = []; await set(); await fresh(); eq(f.state().at, 0, 'before the first look, nobody has looked');
  await f.look(); const none = f.state(); ok(none.at > 0 && !none.busy && !none.failed, 'with nowhere to look, it still counts as having looked'); ok(!none.whole, 'but not as having been everywhere');
  [roots, registry] = had; await set();

  // ---- polite
  await fresh(); let nice = []; before = async (job) => { if (job === 'inspect') setTimeout(() => {   // it lowers itself as soon as it runs, which takes longer while the PC is busy
    const { pid } = kids[kids.length - 1], at = nice.push(0) - 1, t = setInterval(() => { try { nice[at] = os.getPriority(pid); if (nice[at]) clearInterval(t); } catch { clearInterval(t); } }, 5); }, 5); };
  for (let i = 0; i < 30; i++) exe(D('Games', 'Big', 'part' + i, 'a.exe')); w(D('Games', 'Big', 'x.pak')); for (let i = 0; i < 3000; i++) w(D('Games', 'Big', 'part' + (i % 30), 'sub' + (i % 200), i + '.bin'));
  await f.look(); await sleep(100);
  ok(nice.length && nice.every((p) => p === os.constants.priority.PRIORITY_BELOW_NORMAL), `the searches let everything else go first (${nice})`);

  // ---- hundreds of games
  cuts = []; for (let i = 0; i < 400; i++) { const p = D('Games', 'Game ' + i, 'bin', 'g' + i + '.exe'); exe(p, 5000); if (i % 3 === 0) { w(D('Games', 'Game ' + i, 'bin', 'steam_settings', 'achievements.json'), Array.from({ length: 40 }, (_, n) => ({ name: 'A' + n, displayName: 'Name ' + n, description: 'Something to do, number ' + n }))); w(D('Games', 'Game ' + i, 'bin', 'steam_settings', 'steam_appid.txt'), String(1000 + i)); } cuts.push({ name: 'Game ' + i, exe: p }); }
  await set(); const big = await fresh(); let stall = 0, t = Date.now(); const beat = setInterval(() => { const n = Date.now(); stall = Math.max(stall, n - t - 10); t = n; }, 10);
  let start = Date.now(), listedAt = 0; const looking = f.look(); await waitFor(() => f.games().length >= 400, 30000).then(() => { listedAt = Date.now() - start; }); await looking; const all = Date.now() - start;
  ok(f.games().filter((g) => g.emu && g.emu.defs.length === 40).length === 134 && stall < 250, `400 games: there after ${listedAt} ms, all read after ${all} ms, never busy for longer than ${stall} ms`);
  start = Date.now(); await f.look(); const again = Date.now() - start; ok(again < 2500, `another look takes ${again} ms`);
  await fresh(big); start = Date.now(); const n = f.games().length; clearInterval(beat);
  ok(n >= 400 && Date.now() - start < 250, `after a restart they are there in ${Date.now() - start} ms (${Math.round(fs.statSync(big).size / 1024)} KB)`);
  summary(); process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
