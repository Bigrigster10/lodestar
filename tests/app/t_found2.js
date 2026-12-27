// Using the games Lodestar found by itself: playing them, taking one out of the list and bringing it back, switching the
// search off, uninstalling and moving a game, and adding a folder whose games were found already.
const fs = require('fs'), path = require('path');
const { ok, eq, summary } = require('../adder/helpers'), { entry } = require('./pc');
const S = require('./stage')('found2'), { D, w, exe, emu, saves, has, web, now, until, call, start, json, sleep } = S;

const list = async () => (await call('found-games')).games, one = async (n) => (await list()).find((g) => g.name === n);
const lib = async () => (await call('library')).games, inLib = async (n) => (await lib()).filter((e) => e.name === n), state = async () => (await call('found-games')).state;
const quiet = () => until(async () => { const s = await state(); return s.whole && !s.busy; });
const names = (l) => l.map((g) => g.name).sort(), rel = (p) => path.relative(S.tmp, p), done = (g) => g && g.achievements.filter((a) => a.earned).map((a) => a.id).join();
const fails = async (...a) => { try { await call(...a); return ''; } catch (e) { return e.message; } };
setInterval(() => {}, 1000);

(async () => {
  const G = (...p) => D('Games', ...p), day = 86400;
  exe(G('Alpha', 'Alpha.exe')); emu(G('Alpha'), 100); saves(100, { A1: now() - 5000, A2: 0, A3: 0 }); web.names[100] = 'Alpha';
  exe(G('Beta', 'beta.exe')); fs.mkdirSync(G('Beta', 'data'));
  w(G('Batch', 'run it.bat'), '@echo off'); exe(G('Admin', 'admin.exe')); S.refuses.add(G('Admin', 'admin.exe'));
  exe(G('Gamma', 'gamma.exe')); exe(D('XboxGames', 'Epsilon', 'Content', 'game.exe'));
  exe(G('Echo', 'echo.exe')); emu(G('Echo', 'bin', 'x64'), 300); saves(300, { A1: now() - 900, A2: 0, A3: 0 });
  let cuts = [{ name: 'Alpha', exe: G('Alpha', 'Alpha.exe'), last: now() - 100 }, { name: 'Beta', exe: G('Beta', 'beta.exe'), options: '-windowed -path "two words"', dir: `"${G('Beta', 'data')}"` }, { name: 'Batch', exe: G('Batch', 'run it.bat') },
    { name: 'Admin', exe: G('Admin', 'admin.exe'), options: '-x' }, { name: 'Gamma', exe: G('Gamma', 'gamma.exe'), last: now() - day }, { name: 'Echo', exe: G('Echo', 'echo.exe') }];
  const pc = entry.xbox('Studio.Epsilon_1.0.0.0_x64__8wekyb3d8bbwe', D('XboxGames', 'Epsilon', 'Content'), 777, 'Epsilon');
  await has(cuts, pc); await start(); eq((await call('prefs-get')).firstConnect, true, 'on the first start the window offers to connect your accounts'); await call('prefs-set', { notifyStyle: 'windows' });
  await until(async () => (await list()).length >= 7); await quiet();
  eq(names(await list()), ['Admin', 'Alpha', 'Batch', 'Beta', 'Echo', 'Epsilon', 'Gamma'], 'seven games were found');
  const play = async (n, ...more) => { S.launched.length = 0; Object.assign(S.app(), { opened: [], links: {} }); return fails('play', { type: 'local', root: (await one(n)).root }, ...more); };

  // ---- playing
  eq([await play('Beta'), S.launched], ['', [{ cmd: G('Beta', 'beta.exe'), args: ['-windowed -path "two words"'], cwd: G('Beta', 'data') }]], 'a game starts like Steam starts it: with its options, in its folder');
  await play('Gamma'); eq(S.launched, [{ cmd: G('Gamma', 'gamma.exe'), args: [], cwd: G('Gamma') }], 'without any, its own folder it is');
  const link = () => { const [[p, o] = []] = Object.entries(S.app().links); return [p && path.relative(S.data, p), S.app().opened.map((x) => path.relative(S.data, x)), o]; };
  eq([await play('Batch'), S.app().opened], ['', [G('Batch', 'run it.bat')]], 'a batch file runs through Windows');
  eq([await play('Admin'), link()], ['', ['play.lnk', ['play.lnk'], { target: G('Admin', 'admin.exe'), args: '-x', cwd: G('Admin') }]], 'and so does a game that asks for admin rights, with its options');
  eq([await play('Epsilon'), S.launched.map((l) => [path.basename(l.cmd), l.args])], ['', [['explorer.exe', ['shell:AppsFolder\\Studio.Epsilon_8wekyb3d8bbwe!Game']]]], "a game from Microsoft's store starts as an app");
  await sleep(50); eq(json('settings.json').exes, {}, "none of that counts as a choice of yours");
  S.picks = exe(G('Gamma', 'other.exe'));
  eq([await play('Gamma', true), S.launched, S.app().dialogs.length], ['', [{ cmd: G('Gamma', 'other.exe'), args: [], cwd: G('Gamma') }], 1], 'you can pick another program');
  await play('Gamma'); eq([S.launched[0].cmd, S.app().dialogs.length], [G('Gamma', 'other.exe'), 1], 'and it remembers that');
  ok(/not one of your/.test(await fails('play', { type: 'local', root: D('Other') })), "what isn't one of your games is not started");
  // For real once: a program in a folder with spaces, told to write down how it was called.
  const real = G('My Real Game', 'the game.exe'), out = D('called.json'); fs.mkdirSync(path.dirname(real)); try { fs.linkSync(process.execPath, real); } catch { fs.copyFileSync(process.execPath, real); }
  w(G('My Real Game', 'say.js'), "require('fs').writeFileSync(process.argv[2] + '~', JSON.stringify({ name: process.argv0, args: process.argv.slice(2), at: process.cwd() })); require('fs').renameSync(process.argv[2] + '~', process.argv[2]);");
  cuts.push({ name: 'My Real Game', exe: real, options: `say.js "${out}" -a "b c" --d=e` }); await has(cuts, pc); S.really.add(real);
  await until(() => one('My Real Game')); await quiet(); await play('My Real Game');
  const called = await until(() => fs.existsSync(out) && JSON.parse(fs.readFileSync(out, 'utf8')));
  eq(called, { name: real, args: [out, '-a', 'b c', '--d=e'], at: path.dirname(real) }, 'a real program gets its name, its options and its folder right');
  await sleep(300); try { fs.rmSync(path.dirname(real), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* still closing */ }
  cuts.pop(); await has(cuts, pc);
  ok(await until(async () => !(await one('My Real Game'))), 'deleted again');

  // ---- where it is
  await call('open-folder', (await one('Beta')).root); await call('open-folder', (await one('Epsilon')).root);
  eq([S.app().opened.slice(-2).map(rel)], [['D\\Games\\Beta', 'D\\XboxGames\\Epsilon\\Content']], 'it can show you the folder of a game');
  ok(/not one of your/.test(await fails('open-folder', D('Other'))), 'but no other folder');

  // ---- out of the list, and back
  const alpha = (await one('Alpha')).root; await call('rename', alpha, 'My Alpha');
  ok(await call('local-forget', alpha), 'a found game can be taken out of the list');
  ok(!(await one('My Alpha')) && !(await inLib('My Alpha')).length, 'and is gone at once');
  eq((await state()).removed, [{ root: alpha, name: 'My Alpha' }], 'Lodestar knows which ones those are');
  await call('found-look'); await until(async () => (await state()).busy, 1000); await quiet(); await sleep(400);
  await start(); await quiet(); await sleep(400);
  eq([(await list()).length, (await lib()).filter((e) => /Alpha/.test(e.name) || e.appId === '100')], [6, []], 'it stays away, also when everything is read again and after a restart. Its progress does not take its place either');
  ok(await call('found-back', alpha), 'it can be brought back');
  ok(await until(async () => done(await one('My Alpha')) === 'A1' && (await inLib('My Alpha')).length === 1), 'with its name and its progress');
  eq((await state()).removed, [], 'and is off that list');
  await call('rename', alpha, '');

  // ---- the switch
  await until(async () => (await inLib('Alpha')).length); await call('prefs-set', { foundGames: false });
  ok(await until(async () => !(await lib()).some((e) => e.found)), 'switched off, the found games leave the library');
  eq([(await list()).length, (await state()).on, (await lib()).filter((e) => e.gone === 'deleted').length], [0, false, 0], 'the list as well, and none of them counts as deleted');
  await start(); await sleep(500); eq([(await list()).length, (await state()).on], [0, false], 'also the next time');
  await call('prefs-set', { foundGames: true });
  ok(await until(async () => (await list()).length === 7 && (await lib()).filter((e) => e.found).length === 7), 'switched on, they are back');
  eq([(await inLib('Alpha'))[0].earned, (await lib()).filter((e) => e.gone).length], [1, 0], 'with what you unlocked');

  // ---- uninstalled
  fs.rmSync(G('Alpha'), { recursive: true }); fs.rmSync(G('Admin'), { recursive: true }); cuts = cuts.filter((c) => !/Alpha|Admin/.test(c.name)); await has(cuts, pc);
  ok(await until(async () => (await inLib('Alpha')).some((e) => e.gone === 'deleted') && !(await inLib('Admin')).length), 'a game you uninstalled goes. With something unlocked it stays in the library');
  const gone = (await call('gone-games')).find((g) => g.name === 'Alpha');
  ok(/isn't on this PC any more/.test(gone.meta) && done(gone) === 'A1' && !(await one('Alpha')), 'and says what happened');
  exe(G('Alpha', 'Alpha.exe')); emu(G('Alpha'), 100); cuts.push({ name: 'Alpha', exe: G('Alpha', 'Alpha.exe') }); await has(cuts, pc);
  ok(await until(async () => { const e = await inLib('Alpha'); return e.length === 1 && !e[0].gone && e[0].earned === 1; }), 'installed again, it is one game as before');

  // ---- moved
  const gamma = (await one('Gamma')).root, key = 'local:' + gamma;
  await call('rename', gamma, 'My Gamma'); await call('art-set', key, '77');
  await call('prefs-set', { favs: ['steam:1', key], hiddenGames: [key], chase: { [key + '|A1']: { chase: true, gk: key, src: 'local', gid: gamma, id: 'A1' } } });
  S.running = ['other.exe']; ok(await until(async () => ((await call('library')).playtime[gamma] || {}).secs > 0.1), 'the program you picked tells that it is being played'); S.running = []; await until(async () => !(await call('library')).playing.length);
  const time = (await call('library')).playtime[gamma]; S.app().told.length = 0;
  fs.renameSync(G('Gamma'), D('Elsewhere')); cuts.find((c) => c.name === 'Gamma').exe = D('Elsewhere', 'gamma.exe'); await has(cuts, pc);
  ok(await until(async () => (await one('My Gamma')) && (await one('My Gamma')).root === D('Elsewhere')), 'a game you moved keeps its name');
  const to = 'local:' + D('Elsewhere'), set = json('settings.json'), P = await call('prefs-get');
  eq([set.exes, set.playtime, set.artOverride], [{ [D('Elsewhere')]: D('Elsewhere', 'other.exe') }, { [D('Elsewhere')]: time }, { [to]: '77' }], 'its program, your time and your picture for it');
  eq([P.favs, P.hiddenGames, P.chase], [['steam:1', to], [to], { [to + '|A1']: { chase: true, gk: to, src: 'local', gid: D('Elsewhere'), id: 'A1' } }], 'and whether you like it, hide it or chase something in it');
  await call('prefs-set', { connectSeen: true }); eq((await call('prefs-get')).firstConnect, false, 'once');
  ok(S.app().told.some((t) => t.source === 'prefs'), 'the window, which has those as well, is told');
  await quiet(); eq((await inLib('My Gamma')).map((e) => [e.gid, e.gone]), [[D('Elsewhere'), undefined]], 'it is in the library once');

  // ---- Epic's launcher: it starts its games, so an update comes first, and it says where one is when you move it there
  const v2 = (...p) => S.at('local', 'com.epicgames.eglv2', ...p), line = (dir) => JSON.stringify({ installationId: 'X1', complete: true, namespace: 'ns1', itemId: 'it1', artifactId: 'app1', version: '1', launchCommand: '', launchExecutable: 'cars.exe', dir }) + '\n';
  exe(D('Epic Games', 'ballcars', 'cars.exe')); w(v2('cache', 'prod', 'catalog-cache.json'), { items: { it1: { item: { title: 'Ball Cars', categories: [{ path: 'games' }] } } } }); w(v2('installations.jsonl'), line(D('Epic Games', 'ballcars'))); await call('found-look');
  ok(await until(async () => one('Ball Cars')), "a game from Epic's new launcher is found"); await quiet();
  eq([await play('Ball Cars'), S.launched, S.app().opened], ['', [], ['com.epicgames.launcher://apps/ns1%3Ait1%3Aapp1?action=launch&silent=true']], 'its launcher starts it');
  eq(await call('play', { type: 'local', root: (await one('Ball Cars')).root }), 'epic', 'and the window hears that');
  const shell = S.app().electron.shell, really = shell.openExternal; shell.openExternal = async () => { throw new Error('no such program'); };
  eq([await play('Ball Cars'), S.launched.map((l) => l.cmd)], ['', [D('Epic Games', 'ballcars', 'cars.exe')]], "without the launcher the game's own program has a go"); shell.openExternal = really;
  S.running = ['cars.exe']; const at1 = (await one('Ball Cars')).root; ok(await until(async () => ((await call('library')).playtime[at1] || {}).secs > 0.1), 'your time in it counts'); S.running = []; await until(async () => !(await call('library')).playing.length);
  const mine = (await call('library')).playtime[at1]; await call('rename', at1, 'My Cars'); await quiet();
  exe(D('Moved', 'ballcars', 'cars.exe')); fs.rmSync(D('Epic Games', 'ballcars', 'cars.exe')); w(D('Epic Games', 'ballcars', 'left behind.log'), 'x'); fs.appendFileSync(v2('installations.jsonl'), line(D('Moved', 'ballcars')));
  ok(await until(async () => ((await one('My Cars')) || {}).root === D('Moved', 'ballcars')), 'moved to another place, it is found there by itself, also when something stays behind'); await quiet();
  eq([(await call('library')).playtime[D('Moved', 'ballcars')], (await inLib('My Cars')).map((e) => [e.gid, e.gone])], [mine, [[D('Moved', 'ballcars'), undefined]]], 'with your time in it, and once');
  fs.rmSync(D('Moved'), { recursive: true }); fs.rmSync(v2(), { recursive: true }); await call('found-look'); await until(async () => !(await one('My Cars'))); await quiet(); { const set2 = (await call('library')).playtime; delete set2[D('Moved', 'ballcars')]; }

  // ---- you add the folder they are in
  const echo = (await one('Echo')).root; eq(rel(echo), 'D\\Games\\Echo', 'a game with its emulator further inside');
  await call('rename', echo, 'My Echo'); await call('prefs-set', { favs: ['local:' + echo] }); S.running = ['echo.exe']; await until(async () => ((await call('library')).playtime[echo] || {}).secs > 0.1); S.running = []; await until(async () => !(await call('library')).playing.length);
  const before = (await call('library')).playtime[echo];
  await call('set-dirs', [D('Games')]); const scanned = await call('scan', D('Games')), others = await list();
  eq([scanned.map((g) => rel(g.root)).sort(), names(others)], [['D\\Games\\Alpha', 'D\\Games\\Echo\\bin\\x64'], ['Batch', 'Beta', 'Epsilon', 'My Gamma']], 'every game is listed once, right away');
  ok(await until(async () => { const l = await lib(); return l.length === 6 && l.filter((e) => e.found).length === 4; }), 'in the library as well');
  const inner = G('Echo', 'bin', 'x64');
  ok(await until(async () => (await inLib('My Echo')).some((e) => e.gid === inner && e.earned === 1)), 'it has the name you gave it');
  eq([(await call('library')).playtime, (await call('prefs-get')).favs], [{ [D('Elsewhere')]: time, [inner]: before }, ['local:' + inner]], 'your time and your star');
  eq([await fails('play', { type: 'local', root: inner }), S.launched.pop().cmd], ['', G('Echo', 'echo.exe')], 'and starts with the program that was found');
  S.running = ['echo.exe']; ok(await until(async () => (await call('library')).playing.includes(inner)), 'which also tells that it is being played'); S.running = [];
  await until(async () => !(await call('library')).playing.length); await sleep(300); eq((await lib()).filter((e) => e.gone).length, 0, 'nothing counts as deleted');
  await call('set-dirs', []);
  ok(await until(async () => { const l = await lib(); return l.length === 6 && l.every((e) => e.found && !e.gone); }), 'take the folder out again, and they are found games as before');
  eq([rel((await one('My Echo')).root), done(await one('My Echo')), (await call('prefs-get')).favs, Object.keys((await call('library')).playtime).map(rel).sort()], ['D\\Games\\Echo', 'A1', ['local:' + echo], ['D\\Elsewhere', 'D\\Games\\Echo']], 'with everything you told Lodestar about them');

  // ---- you open the list, and something is different by now
  await start({ AM_FOUND_SOON_MS: '3000' }); await quiet(); fs.rmSync(G('Beta'), { recursive: true }); await sleep(3100);   // long enough that quiet()'s own questions never make it look, also on a busy PC
  ok(await one('Beta'), 'a game you just deleted by hand is still in the list when you open it');
  await sleep(1200); ok(!(await one('Beta')), 'but opening it made Lodestar look');
  await start({ AM_FOUND_READ_MS: '999999', AM_FOUND_FRESH_MS: '250', AM_SAVES_MS: '999999', AM_SAVES_SOON_MS: '999999', AM_FOUND_SOON_MS: '999999' }); await quiet(); await until(async () => done(await one('Alpha')) === 'A1'); await sleep(3300);   // after the start everything is read once
  saves(100, { A1: now() - 5000, A2: now(), A3: 0 }); await sleep(400);
  ok(await until(async () => done(await one('Alpha')) === 'A1,A2'), 'it also looks for new progress then, without waiting for its usual round');
  await call('prefs-set', { localShow: 'ach' }); eq((await call('prefs-get')).localShow, 'ach', 'what you want to see in the list is remembered');
  S.conn('gog', { token: 'x' }); eq((await call('library')).connected, ['gog'], 'the window hears which platforms are connected');
  summary(); process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
