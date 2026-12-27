// Games Lodestar finds by itself, in the whole program: they're in the Local list and in the library without a folder being
// added, with their achievements when an emulator keeps some, and they stay what they are when things around them change.
const fs = require('fs'), path = require('path');
const { ok, eq, summary } = require('../adder/helpers'), { entry } = require('./pc');
const S = require('./stage')('found'), { D, w, exe, emu, saves, has, web, now, until, call, start, url, sleep } = S;

const list = async () => (await call('found-games')).games, one = async (n) => (await list()).find((g) => g.name === n);
const lib = async () => (await call('library')).games, inLib = async (n) => (await lib()).filter((e) => e.name === n), state = async () => (await call('found-games')).state;
const quiet = () => until(async () => { const s = await state(); return s.whole && !s.busy; });
const names = (l) => l.map((g) => g.name).sort(), rel = (p) => path.relative(S.tmp, p);
const done = (g) => g && g.achievements.filter((a) => a.earned).map((a) => a.id).join();
setInterval(() => {}, 1000);

(async () => {
  // ---- the first start: nobody has ever added a folder
  const day = 86400;
  exe(D('Games', 'Alpha', 'Alpha.exe')); emu(D('Games', 'Alpha'), 100); saves(100, { A1: now() - 5000, A2: 0, A3: 0 });
  exe(D('Games', 'Beta', 'beta.exe'));
  exe(D('Games', 'Gamma', 'gamma.exe')); w(D('Games', 'Gamma', 'UnityPlayer.dll'));
  exe(D('GOG', 'Delta', 'delta.exe'));
  exe(D('XboxGames', 'Epsilon', 'Content', 'game.exe'));
  const cuts = [{ name: 'Alpha', exe: D('Games', 'Alpha', 'Alpha.exe'), last: now() - 100 }, { name: 'Beta, the Game', exe: D('Games', 'Beta', 'beta.exe'), last: now() - 9 * day }, { name: 'Lost', exe: D('Games', 'Lost', 'lost.exe') }];
  const pc = { ...entry.gog('1234', 'Delta', D('GOG', 'Delta'), 'delta.exe'), ...entry.xbox('Studio.Epsilon_1.0.0.0_x64__8wekyb3d8bbwe', D('XboxGames', 'Epsilon', 'Content'), 777, 'Epsilon') };
  const pic = await has(cuts, pc, { Alpha: ['cover.jpg', 'hero.png'] });
  await start();
  await call('set-dirs', []);   // what the page does when it opens
  await until(async () => (await list()).length >= 5);
  await quiet();
  eq(names(await list()), ['Alpha', 'Beta, the Game', 'Delta', 'Epsilon', 'Gamma'], 'the games on this PC are in the Local list, and nobody added a folder');
  const alpha = await one('Alpha');
  eq([rel(alpha.root), alpha.appId, alpha.achievements.length, done(alpha), alpha.achievements[0].name], ['D\\Games\\Alpha', '100', 3, 'A1', 'The A1'], "one with an emulator comes with its achievements and what you've unlocked");
  eq((await list()).filter((g) => g.name !== 'Alpha').map((g) => g.achievements.length), [0, 0, 0, 0], 'the others have none');
  eq((await Promise.all(['Alpha', 'Gamma', 'Delta', 'Epsilon'].map(one))).map((g) => [g.found.how, g.found.on]), [['steam', ''], ['folder', ''], ['gog', 'gog'], ['xbox', 'xbox']], 'each says how it was found and what it comes from');
  await until(async () => (await lib()).length >= 5);
  eq((await lib()).map((e) => [e.source, e.name, e.found, e.on || '', e.twin || '', e.total, e.earned, !!e.achievements]).sort((a, b) => a[1].localeCompare(b[1])), [
    ['local', 'Alpha', 'steam', '', '', 3, 1, true], ['local', 'Beta, the Game', 'steam', '', '', 0, 0, false], ['local', 'Delta', 'gog', 'gog', 'gog:1234', 0, 0, false],
    ['local', 'Epsilon', 'xbox', 'xbox', 'xbox:777', 0, 0, false], ['local', 'Gamma', 'folder', '', '', 0, 0, false]], 'they are in the library as well, and say which entry of another platform is the same game');
  const beta = (await inLib('Beta, the Game'))[0];
  eq([beta.last, beta.played, (await inLib('Gamma'))[0].played], [cuts[1].last, true, undefined], 'Steam knows when you last played one');
  eq([alpha.art.cover, alpha.art.thumb, alpha.art.hero, (await inLib('Alpha'))[0].thumb], [url(pic('Alpha', 'cover')), url(pic('Alpha', 'cover')), url(pic('Alpha', 'hero', '.png')), url(pic('Alpha', 'cover'))], "its pictures are the ones it has in Steam");
  ok(['local', 'library', 'found'].every((x) => S.app().told.some((t) => t.source === x)), 'the window heard about it');
  const last = () => S.app().told.filter((t) => t.source === 'found').pop().data;
  await until(() => !last().busy, 2000); const told = last();
  eq([told.busy, told.games, told.away, 'out' in told], [false, 5, [], false], 'also how far the search is');
  const s = await state(); ok(s.whole && s.at > 0 && !s.failed && s.removed.length === 0, 'and so does whoever asks');
  for (let i = 0; i < 15; i++) { S.app().told.length = 0; await sleep(400); if (!S.app().told.length) break; }   // a slow PC may still be finishing something
  await sleep(400); ok(!S.app().told.length, 'nothing is reported over and over' + (S.app().told.length ? ': ' + S.app().told.map((t) => t.source) : ''));

  // ---- the next start: there before anything has been looked at
  await start({ AM_FOUND_DELAY: '999999' });
  let t0 = Date.now(); const first = await list();
  eq([names(first), done(first.find((g) => g.name === 'Alpha')), first.every((g) => g.seen)], [['Alpha', 'Beta, the Game', 'Delta', 'Epsilon', 'Gamma'], 'A1', true], 'the next time they are there at once');
  ok(Date.now() - t0 < 300, `in ${Date.now() - t0} ms`);
  await call('set-dirs', []); await sleep(300);
  eq([(await lib()).length, (await lib()).some((e) => e.gone)], [5, false], 'opening the page without folders takes none of them away');
  ok(await until(async () => (await list()).every((g) => !g.seen)), 'then their progress is read');

  // ---- unlocked while you play
  await call('prefs-set', { notifyStyle: 'windows' });
  S.running = ['explorer.exe', 'alpha.exe']; const root = alpha.root;
  ok(await until(async () => (await call('library')).playing.includes(root)), 'a found game that runs counts as being played');
  saves(100, { A1: now() - 5000, A2: now(), A3: 0 });
  ok(await until(() => S.app().notes.some((n) => /The A2/.test(n))), 'what you unlock in it is announced');
  ok(!S.app().notes.some((n) => /The A1/.test(n)), 'and not what you had before');
  ok(await until(async () => (await call('library')).playtime[root] && (await inLib('Alpha'))[0].earned === 2), 'your time and the unlock are kept');
  eq([done(await one('Alpha'))], ['A1,A2'], 'also in the list');
  S.running = []; ok(await until(async () => !(await call('library')).playing.length), 'until you close it');

  // ---- names
  web.art['app 100'] = 5; S.conn('sgdb', { key: 'k' });
  exe(D('Games', 'Zeta.v1.2-GROUP', 'zeta.exe')); emu(D('Games', 'Zeta.v1.2-GROUP'), 300); web.art['app 300'] = 6;
  exe(D('Games', 'Eta', 'eta.exe')); emu(D('Games', 'Eta'), 0); web.search.Eta = 400;
  await start({ AM_FOUND_DELAY: '10' }); await quiet();
  ok(await until(async () => (await one('Official Name')) && /Zeta/.test((await one('Official Name')).root)), 'a game that was named after its folder gets its real name');
  ok(await one('Alpha'), "one you named yourself in Steam keeps it");
  ok(await until(async () => (await one('Eta')) && (await one('Eta')).appId === '400'), 'without an App ID, the store is asked who it is');
  eq(S.web.asked.filter((u) => u.searchParams.get('term')).map((u) => u.searchParams.get('term')), ['Eta'], 'but only for a game with an emulator');
  eq([(await one('Alpha')).art.cover, (await one('Official Name')).art.cover], [url(pic('Alpha', 'cover')), 'https://cdn2.steamgriddb.com/grid/6.png'], 'pictures from the web are only for games without any in Steam');
  await call('rename', root, 'My Alpha'); ok(await until(async () => (await one('My Alpha')) && (await inLib('My Alpha')).length), 'you can give a found game a name');
  await call('rename', root, ''); ok(await until(async () => (await one('Alpha')) && (await inLib('Alpha')).length), 'and take it back');
  let err = ''; await call('rename', D('Other'), 'x').catch((e) => { err = e.message; }); ok(/not in one of your/.test(err), 'but not to a folder that is none of your games');

  // ---- progress that is still here from an earlier copy
  saves(200, { B1: now() - 400, B2: 0 }); web.names[200] = 'Theta'; w(S.at('appdata', 'GSE Saves', 'x.txt'));
  ok(await until(async () => (await inLib('Theta')).length === 1 && (await inLib('Theta'))[0].gone === 'left'), "progress of a game that isn't installed is listed as before");
  exe(D('Elsewhere', 'Theta', 'theta.exe')); cuts.push({ name: 'Theta', exe: D('Elsewhere', 'Theta', 'theta.exe') }); await has(cuts, pc);
  ok(await until(async () => { const e = await inLib('Theta'); return e.length === 1 && !e[0].gone && e[0].found === 'steam' && e[0].earned === 1; }), 'when you install it, the game takes over its progress');
  eq([done(await one('Theta')), (await one('Theta')).appId], ['B1', '200'], 'also in the Local list');
  exe(D('Elsewhere', 'Iota', 'iota.exe')); cuts.push({ name: 'Iota', exe: D('Elsewhere', 'Iota', 'iota.exe') }); await has(cuts, pc);
  ok(await until(async () => (await inLib('Iota')).length), 'the other way round: first the game');
  web.names[201] = 'Iota'; saves(201, { C1: now() - 300 });
  ok(await until(async () => { const e = await inLib('Iota'); return e.length === 1 && e[0].earned === 1 && e[0].appId === '201'; }), 'then its progress turns up');
  fs.rmSync(S.at('appdata', 'GSE Saves', '201'), { recursive: true }); await sleep(1500);
  eq((await inLib('Iota')).map((e) => [e.total, e.earned, e.gone]), [[1, 1, undefined]], 'what you unlocked stays, also when the file is deleted');

  // ---- the same game twice
  exe(D('Elsewhere', 'Alpha Two', 'alpha2.exe')); emu(D('Elsewhere', 'Alpha Two'), 100); cuts.push({ name: 'Alpha Two', exe: D('Elsewhere', 'Alpha Two', 'alpha2.exe') }); await has(cuts, pc, { Alpha: ['cover.jpg', 'hero.png'] });
  ok(await until(async () => (await inLib('Alpha Two')).length), 'a second copy is a game of its own');
  await quiet(); await sleep(300);
  eq([(await inLib('Alpha'))[0].total, (await inLib('Alpha Two'))[0].total], [3, 0], 'but its achievements count once');
  summary(); process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
