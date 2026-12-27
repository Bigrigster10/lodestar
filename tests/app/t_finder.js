// Lodestar finds the games on this PC by itself (disk/found.js): from your Steam shortcuts and the launchers' lists, after
// checking that they're there, and by looking through folders full of games. It remembers them, reads a game's folder only
// when there's a reason, stays away from a drive that isn't answering, and waits while you're playing.
const fs = require('fs'), path = require('path');
const { ok, eq, tmpdir, makeGame, makeSteam, waitFor, sleep, summary } = require('../adder/helpers'), { writePc, entry, writeShortcuts } = require('./pc');
const tmp = tmpdir('lodestar-finder-'), D = (...p) => path.join(tmp, 'D', ...p), Q = (...p) => path.join(tmp, 'Q', ...p), pc = path.join(tmp, 'pc.json'), file = path.join(tmp, 'found-games.json'), flag = path.join(tmp, 'silent');
for (const d of [D(), Q()]) fs.mkdirSync(d, { recursive: true });
const steamDir = makeSteam(tmp, { 22: 'Me' });
Object.assign(process.env, { LODESTAR_STEAM_DIR: steamDir, LODESTAR_FAKE_ACTIVE_USER: '22', LODESTAR_PC_LISTS: pc, PROGRAMDATA: path.join(tmp, 'pd'), LOCALAPPDATA: path.join(tmp, 'local'), USERPROFILE: path.join(tmp, 'home'),
  LODESTAR_FAKE_DRIVE: `${Q()}|${flag}`, AM_DRIVE_LATE_MS: '1500', AM_DRIVE_FRESH_MS: '1', AM_DRIVE_PAUSE_MS: '60', AM_DRIVE_STALL_MS: '2500', AM_FOUND_WATCH_MS: '60', AM_FOUND_WAIT_MS: '40', AM_FOUND_REST_MS: '1' });
const w = (p, c = 'x') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof c === 'string' ? c : JSON.stringify(c)); };
const exe = (p, size = 60000) => makeGame(path.dirname(p), path.basename(p), size);
const drives = require('../../disk/drives'), { finder } = require('../../disk/found');

// ---- a PC with games
const emu = (dir, id, names = ['A', 'B']) => { w(path.join(dir, 'steam_settings', 'steam_appid.txt'), id); w(path.join(dir, 'steam_settings', 'achievements.json'), names.map((n) => ({ name: n, displayName: 'Nice ' + n }))); w(path.join(dir, 'steam_api64.dll')); };
const alpha = exe(D('Games', 'Alpha Quest', 'bin', 'alpha.exe')), beta = exe(D('Games', 'Beta Run', 'beta.exe')), solo = exe(D('Stuff', 'Solo', 'solo.exe')), loose = exe(D('loose.exe')), far = exe(Q('Games', 'Far Away', 'far.exe'));
emu(path.dirname(alpha), '100'); emu(path.dirname(far), '300');
exe(D('Games', 'Unknown Find', 'uf.exe')); w(D('Games', 'Unknown Find', 'UnityPlayer.dll')); w(D('Games', 'Notes', 'todo.txt'));
exe(D('Epic Games', 'Sail', 'sail.exe')); w(D('Epic Games', 'Sail', '.egstore', 'x.mancpn'), { CatalogNamespace: 'e'.repeat(32) });
const saga = exe(D('GOG Games', 'Saga', 'saga.exe')); fs.mkdirSync(D('EA', 'Left Over', 'saves'), { recursive: true }); exe(D('EA', 'Racer', 'racer.exe'));
let cuts = [
  { name: 'Alpha Quest', exe: alpha, last: 1700000000 }, { name: 'Beta Run', exe: beta }, { name: 'Solo', exe: solo }, { name: 'Loose', exe: loose }, { name: 'Far Away', exe: far },
  { name: 'Gone Game', exe: D('Games', 'Gone', 'g.exe') }, { name: 'Web Thing', exe: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', options: '--app=x' },
];
const shortcuts = () => writeShortcuts(steamDir, '22', cuts);
const registry = { ...entry.gog('1', 'Saga™', path.dirname(saga), 'saga.exe'), ...entry.gog('2', 'Uninstalled Long Ago', D('GOG Games', 'Long Ago'), 'x.exe'), ...entry.ea('Left Over', D('EA', 'Left Over')), ...entry.ea('Street Racer', D('EA', 'Racer')) };
const lists = () => writePc(pc, { drives: [D(), Q()], registry });

const jobs = [], real = drives.outside;   // every search in the helper process
drives.outside = (job, args, p) => { jobs.push([job, args]); return real(job, args, p); };
const inspected = () => jobs.filter(([j]) => j === 'inspect').flatMap(([, [, list]]) => list.map((g) => path.basename(g.dir)));
let off = {}, busy = false, news = [], states = [], open = [];
const make = () => finder({ file, off: () => off, busy: () => busy, onNews: () => { news.push(f.games().map((g) => g.name)); open.push(f.games().filter((g) => g.unread).map((g) => g.name).sort()); }, onState: (s) => states.push({ ...s }) });
let f;
const names = () => f.games().map((g) => g.name).sort(), game = (n) => f.games().find((g) => g.name === n);

setInterval(() => {}, 1000);   // the finder doesn't keep a program open
(async () => {
  await shortcuts(); lists();
  f = make();
  eq(f.games(), [], 'nothing is known at first');
  await f.look();
  eq(names(), ['Alpha Quest', 'Beta Run', 'Far Away', 'Loose', 'Saga™', 'Sail', 'Solo', 'Street Racer', 'Unknown Find'], 'every game that is really there, also those without a shortcut');
  eq(news[0].sort(), ['Alpha Quest', 'Beta Run', 'Far Away', 'Loose', 'Saga™', 'Solo'], 'what you added to Steam is there right away, before any folder is read');
  eq([open[0], open[open.length - 1]], [['Alpha Quest', 'Beta Run', 'Far Away', 'Saga™', 'Solo'], []], 'and it says whose folder it has yet to look into. A program on its own has none');
  const a = game('Alpha Quest');
  ok(a.root === D('Games', 'Alpha Quest') && a.exe === alpha && a.emu.appId === '100' && a.emu.defs.length === 2 && a.last === 1700000000 && a.how === 'steam', 'with its folder, program, and what the emulator there knows');
  eq([game('Sail').on, game('Sail').id, game('Sail').how, game('Unknown Find').how, game('Street Racer').exe], ['epic', 'e'.repeat(32), 'folder', 'folder', D('EA', 'Racer', 'racer.exe')], 'whose game it is, and a program where nobody named one');
  eq(f.state().out.map((o) => [o.name, o.why]).sort(), [['Gone Game', 'gone'], ['Left Over', 'gone'], ['Uninstalled Long Ago', 'gone'], ['Web Thing', 'tool']], 'what was left out, and why');
  ok(states.some((s) => s.step === 'games' && s.total === 9 && s.done < 9) && f.state().busy === false, `it says how far it is ${JSON.stringify(states.map((s) => [s.step, s.done, s.total]))}`);
  ok(new Set(inspected()).size === 9 && inspected().length === 9, `each folder was read once ${JSON.stringify(inspected())}`);

  // ---- remembered
  jobs.length = 0; news = [];
  const old = f; f = make();
  eq(names().length, 9, 'after a restart they are there at once');
  ok(!jobs.length, 'without looking at a drive');
  await f.look();
  ok(!inspected().length && !news.length, `the next look only checks that they are there (${jobs.map((j) => j[0])})`);
  await old.stop();

  // ---- changes
  const before = fs.statSync(beta).mtimeMs; jobs.length = 0;
  fs.appendFileSync(beta, 'patched'); fs.utimesSync(beta, new Date(), new Date(before + 60000));
  await f.look();
  eq(inspected(), ['Beta Run'], 'a game that was updated is read again, and only that one');
  jobs.length = 0; emu(path.dirname(beta), '200');   // an emulator next to its program
  await f.look();
  ok(inspected().join() === 'Beta Run' && game('Beta Run').emu.appId === '200', 'so is one that got an emulator');
  cuts = cuts.filter((c) => c.name !== 'Solo'); cuts[0].name = 'Alpha Quest Remastered';
  exe(D('Games', 'New One', 'n.exe')); cuts.push({ name: 'New One', exe: D('Games', 'New One', 'n.exe') });
  jobs.length = 0; await shortcuts(); await f.look();
  ok(names().includes('Solo') && !names().includes('Alpha Quest') && game('Alpha Quest Remastered').root === a.root && game('Alpha Quest Remastered').emu, 'one without its shortcut stays, and one that was renamed in Steam has its new name');
  eq(inspected(), ['New One'], 'a new one is there, too');
  fs.rmSync(D('Stuff', 'Solo'), { recursive: true }); fs.rmSync(D('Games', 'Unknown Find'), { recursive: true }); fs.unlinkSync(saga);
  await f.look();
  ok(!['Solo', 'Unknown Find', 'Saga™'].some((n) => names().includes(n)), `deleted ones are gone ${JSON.stringify(names())}`);
  fs.renameSync(D('Games', 'Beta Run', 'beta.exe'), D('Games', 'Beta Run', 'beta2.exe'));
  await f.look();
  ok(game('Beta Run') && game('Beta Run').exe === D('Games', 'Beta Run', 'beta2.exe'), 'a game whose program has a new name is still that game');

  // ---- taken out, hidden
  off = { [a.root.toLowerCase()]: { name: 'x' } };
  ok(!game('Alpha Quest Remastered'), 'a game you take out is gone at once');
  await f.look();
  ok(!names().some((n) => /Alpha/.test(n)) && f.state().out.some((o) => o.why === 'removed'), 'and stays away, although its folder is full of signs');
  off = {}; await f.look();
  ok(game('Alpha Quest Remastered') && game('Alpha Quest Remastered').emu, 'it can come back');
  cuts.find((c) => c.name === 'New One').hidden = true; await shortcuts(); await f.look();
  ok(!names().includes('New One') && f.state().out.some((o) => o.name === 'New One' && o.why === 'hidden'), 'one you hide in Steam goes, and is not found again through its folder');

  // ---- a drive that isn't answering, or isn't connected
  const seen = [], touch = (name) => { const r = fs.promises[name]; fs.promises[name] = (p, ...x) => { if (String(p).startsWith(Q())) seen.push(p); return r.call(fs.promises, p, ...x); }; return () => { fs.promises[name] = r; }; };
  const restore = ['stat', 'readdir', 'readFile'].map(touch);
  fs.writeFileSync(flag, ''); await sleep(20); jobs.length = 0;
  await f.look({ force: true });
  ok(game('Far Away') && game('Far Away').emu && f.away(game('Far Away')) === 'silent', 'games on a drive that is not answering stay as they are');
  ok(!seen.length && !jobs.some(([, [at]]) => String(at).startsWith(Q())), 'and nobody goes near it');
  ok(inspected().includes('Beta Run'), '"look again" reads all the others anew');
  fs.unlinkSync(flag); await waitFor(() => drives.ok(Q())); restore.forEach((r) => r());
  await f.look(); ok(!f.away(game('Far Away')), 'until it is back');
  fs.renameSync(Q(), Q() + '-away'); await f.look();
  ok(game('Far Away') && f.away(game('Far Away')) === 'gone', 'the same for one that was unplugged');
  fs.renameSync(Q() + '-away', Q()); await f.look(); ok(game('Far Away') && !f.away(game('Far Away')), 'and plugged back in');

  // ---- a drive that hangs halfway through a game
  let hang = 'Far Away'; drives.outside = (job, args, p) => { jobs.push([job, args]); return job === 'inspect' && args[1].some((g) => path.basename(g.dir) === hang) ? Promise.reject(Object.assign(new Error('stopped'), { silent: true })) : real(job, args, p); };
  jobs.length = 0; await f.look({ force: true });
  ok(game('Far Away') && game('Beta Run').emu, 'a game the drive hangs on is left for later, the others are read');
  const tries = () => inspected().filter((n) => n === 'Far Away').length;
  await f.look(); await f.look(); await f.look();
  ok(tries() >= 2 && tries() <= 3, `and it is not tried over and over (${tries()})`);
  exe(Q('Games', 'Stuck', 'stuck.exe')); cuts.push({ name: 'Stuck', exe: Q('Games', 'Stuck', 'stuck.exe') }); await shortcuts(); hang = 'Stuck'; const still = [];
  for (let i = 0; i < 4; i++) { await f.look(); still.push(game('Stuck').unread); }
  ok(still[0] === true && still[3] === false, `a new one it hangs on counts as looked at once it is given up (${still})`);
  hang = ''; drives.outside = (job, args, p) => { jobs.push([job, args]); return real(job, args, p); };

  // ---- while you play
  busy = true; jobs.length = 0; const waiting = f.look({ force: true }); await sleep(700);
  ok(!inspected().length, 'no folder is read while you are playing');
  busy = false; await waiting;
  ok(inspected().length > 3, 'it goes on when you are done');

  // ---- it notices new shortcuts by itself
  f.start({ first: 1e9, every: 1e9 }); await sleep(200);
  exe(D('Games', 'Fresh', 'fresh.exe')); cuts.push({ name: 'Fresh', exe: D('Games', 'Fresh', 'fresh.exe') }); await shortcuts();
  await waitFor(() => names().includes('Fresh'), 8000).catch(() => {});
  ok(names().includes('Fresh'), 'a game you add to Steam turns up without a restart');

  // ---- broken and old files
  await f.stop(); fs.writeFileSync(file, '{ broken'); f = make(); eq(f.games(), [], 'a broken file is like none'); await f.look(); ok(names().length > 5, 'and everything is found anew');
  await f.stop(); const j = JSON.parse(fs.readFileSync(file, 'utf8')); fs.writeFileSync(file, JSON.stringify({ ...j, v: 0 })); f = make(); eq(f.games(), [], 'so is one from another version');
  await f.stop(); delete process.env.LODESTAR_PC_LISTS; fs.unlinkSync(file); jobs.length = 0; f = make(); await f.look();
  ok(!f.games().length && !jobs.length && !fs.existsSync(file), 'with a pretend Steam alone nothing is looked at');
  summary(); process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
