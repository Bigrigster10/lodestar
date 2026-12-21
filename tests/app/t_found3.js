// Found games when things are harder: a drive that goes silent or is unplugged, programs that several games share, copies of
// a game, pictures, the Art manager, the reports, and hundreds of games at once.
const fs = require('fs'), path = require('path');
const { ok, eq, summary } = require('../adder/helpers'), { entry } = require('./pc');
const S = require('./stage')('found3'), { D, Q, w, exe, emu, saves, has, web, now, until, call, start, url, sleep } = S;

// Every look this program itself takes at the pretend drive. What its helpers do there doesn't count.
let watching = false; const touched = [], onQ = (p) => typeof p === 'string' && path.resolve(p).toLowerCase().startsWith(Q().toLowerCase());
const spy = (o, kind) => { for (const n of Object.keys(o)) { const real = o[n]; if (typeof real !== 'function' || /^[A-Z]|Stream$|^close|^fstat|^read$|^write$/.test(n)) continue; o[n] = function (p, ...a) { if (watching && onQ(p)) touched.push(`${kind}.${n} ${path.relative(Q(), p)}`); return real.call(this, p, ...a); }; } };
spy(fs.promises, 'promises'); spy(fs, 'fs');

const list = async () => (await call('found-games')).games, one = async (n) => (await list()).find((g) => g.name === n);
const lib = async () => (await call('library')).games, inLib = async (n) => (await lib()).filter((e) => e.name === n), state = async () => (await call('found-games')).state;
const quiet = () => until(async () => { const s = await state(); return s.whole && !s.busy; });
const names = (l) => l.map((g) => g.name).sort(), done = (g) => g && g.achievements.filter((a) => a.earned).map((a) => a.id).join();
const fails = async (...a) => { try { await call(...a); return ''; } catch (e) { return e.message; } };
setInterval(() => {}, 1000);

(async () => {
  const G = (...p) => D('Games', ...p);
  exe(G('Alpha', 'Alpha.exe')); emu(G('Alpha'), 100); saves(100, { A1: now() - 5000, A2: 0, A3: 0 });
  w(G('Alpha', 'steam_settings', 'achievements.json'), ['A1', 'A2', 'A3'].map((n) => ({ name: n, displayName: 'The ' + n, icon: `img/${n}.png` }))); for (const n of ['A1', 'A2']) w(G('Alpha', 'steam_settings', 'img', n + '.png'), 'ICON');
  exe(G('Alpha Copy', 'alpha2.exe')); emu(G('Alpha Copy'), 100);
  exe(G('Native', 'native.exe')); w(G('Native', 'steam_appid.txt'), '700'); w(G('Native', 'steam_api64.dll'));
  exe(G('One', 'shared.exe')); exe(G('Two', 'shared.exe')); exe(G('Three', 'game.exe')); exe(D('Tools', 'Discord.exe'));
  exe(Q('Quark', 'quark.exe')); emu(Q('Quark'), 500); saves(500, { A1: now() - 900, A2: 0, A3: 0 });
  exe(Q('Quasar', 'quasar.exe')); emu(Q('Quasar'), 600); w(Q('Quasar', 'steam_settings', 'configs.user.ini'), '[user::saves]\nlocal_save_path=./mine\n'); saves(600, { A1: now() - 800, A2: 0, A3: 0 }, Q('Quasar', 'mine'));
  exe(Q('Quill', 'quill.exe'));
  const cuts = [['Alpha', G('Alpha', 'Alpha.exe')], ['Alpha Copy', G('Alpha Copy', 'alpha2.exe')], ['Native', G('Native', 'native.exe')], ['One', G('One', 'shared.exe')], ['Two', G('Two', 'shared.exe')], ['Three', G('Three', 'game.exe')], ['Discord', D('Tools', 'Discord.exe')],
    ['Quark', Q('Quark', 'quark.exe')], ['Quasar', Q('Quasar', 'quasar.exe')], ['Quill', Q('Quill', 'quill.exe')]].map(([name, p]) => ({ name, exe: p }));
  const pic = await has(cuts, {}, { Alpha: ['cover.jpg', 'hero.png'], Quill: ['cover.jpg'] });
  await start(); await call('prefs-set', { notifyStyle: 'windows' }); await until(async () => (await list()).length === 9); await quiet(); await until(async () => done(await one('Quark')) && done(await one('Quasar')));
  eq([done(await one('Quark')), done(await one('Quasar')), (await one('Quill')).achievements.length], ['A1', 'A1', 0], 'games on another drive are read as well, also one that saves next to itself');

  // ---- the drive goes silent
  const heard = (n) => S.app().notes.filter((x) => x.includes(n)).length;
  fs.writeFileSync(S.flag, ''); ok(await until(async () => (await state()).away.some((a) => a.drive === 'Q:' && a.why === 'silent')), 'a drive that goes silent is noticed');
  watching = true; const l = await list();
  eq(l.filter((g) => g.away).map((g) => g.name).sort(), ['Quark', 'Quasar', 'Quill'], 'its games stay, and are marked');
  ok(l.filter((g) => g.away).every((g) => /^Q: isn't answering, so this is what Lodestar saw last/.test(g.meta)) && done(l.find((g) => g.name === 'Quasar')) === 'A1', 'they say why, and keep their progress');
  saves(500, { A1: now() - 900, A2: now(), A3: 0 });
  ok(await until(async () => done(await one('Quark')) === 'A1,A2'), 'one that saves on C: is still followed');
  ok(/Q: isn't answering/.test(await fails('play', { type: 'local', root: (await one('Quark')).root })) && /Q: isn't answering/.test(await fails('open-folder', (await one('Quark')).root)) && !S.launched.length, 'playing one says what is wrong');
  eq(await call('image-data', url(Q('Quark', 'steam_settings', 'x.png'))), null, 'no picture is read from it');
  await sleep(500); eq(touched, [], 'nothing on that drive is touched in the meantime'); watching = false;
  saves(600, { A1: now() - 800, A2: 0, A3: now() }, Q('Quasar', 'mine')); fs.unlinkSync(S.flag);
  ok(await until(async () => !(await state()).away.length && !(await list()).some((g) => g.away)), 'when it answers again the marks go');
  ok(await until(async () => done(await one('Quasar')) === 'A1,A3') && heard('The A3') === 1, 'and what you unlocked in between turns up');

  // ---- unplugged, also over a restart
  await quiet(); fs.renameSync(Q(), Q() + 'x'); await call('found-look');
  ok(await until(async () => (await state()).away.some((a) => a.drive === 'Q:' && a.why === 'gone')), 'a drive you unplug is noticed, too');
  await start(); await until(async () => (await state()).away.length); await sleep(400);
  eq([(await list()).filter((g) => g.away).map((g) => [g.name, done(g)]), (await lib()).filter((e) => e.gone).length], [[['Quark', 'A1,A2'], ['Quasar', 'A1,A3'], ['Quill', '']], 0], 'its games are not taken for deleted');
  fs.renameSync(Q() + 'x', Q()); ok(await until(async () => !(await list()).some((g) => g.away)), 'plugged in, everything is as before, by itself');

  // ---- which game is running?
  S.running = ['shared.exe', 'game.exe', 'explorer.exe']; await sleep(400);
  eq((await call('library')).playing, [], "a program that two games have, or that's simply called game.exe, says nothing");
  S.running = ['native.exe']; ok(await until(async () => (await call('library')).playing.includes(G('Native'))), 'one of its own does'); S.running = [];

  // ---- copies
  eq([(await inLib('Alpha'))[0].total, (await inLib('Alpha Copy'))[0].total, (await one('Alpha Copy')).achievements.length], [3, 0, 0], 'of two copies, one has the achievements');
  await start({ AM_FOUND_READ_MS: '999999' }); await quiet(); await until(async () => (await list()).every((g) => !g.seen)); S.running = ['alpha2.exe']; await until(async () => (await call('library')).playing.length);
  saves(100, { A1: now() - 5000, A2: now(), A3: 0 }); ok(await until(() => heard('The A2') === 1), 'also when you play the other one, an unlock is announced'); S.running = [];
  await until(async () => !(await call('library')).playing.length); await start({ AM_FOUND_READ_MS: '60' }); await quiet();
  const native = await one('Native'); eq([native.appId, native.achievements.length], ['700', 0], "a game with Steam's own number but no emulator has no achievements here");

  // ---- pictures
  const data = (s) => 'data:image/png;base64,' + Buffer.from(s).toString('base64'), img = (p) => call('image-data', url(p));
  eq([await img(pic('Alpha', 'hero', '.png')), await img(G('Alpha', 'steam_settings', 'img', 'A1.png'))], [data('PICTURE hero.png'), data('ICON')], "the share image may use a found game's pictures");
  w(path.join(path.dirname(pic('Alpha', 'cover')), 'mine.png')); eq([await img(path.join(path.dirname(pic('Alpha', 'cover')), 'mine.png')), await img(G('Alpha', 'steam_api64.dll'))], [null, null], 'and no other file');
  S.conn('sgdb', { key: 'k' }); web.art['id 88'] = 88; web.art.Quill = 5; await start({ AM_FOUND_READ_MS: '999999' }); await quiet(); await until(async () => (await list()).every((g) => !g.seen));
  const row = async (n) => (await call('art-list')).find((r) => r.name === n), alpha = 'local:' + G('Alpha');
  eq([(await row('Alpha')).status, (await row('Alpha')).from, (await row('Alpha')).art.cover], ['ok', 'steam', url(pic('Alpha', 'cover'))], 'in the Art manager it has the pictures from Steam');
  eq(await call('art-fetch', { gks: [alpha], force: true }), { queued: 0 }, 'so nobody asks the web for them');
  await call('art-fetch', { force: true }); await until(async () => !(await call('sgdb-status')).progress);
  ok(web.asked.some((u) => /Quill$/.test(u.pathname)), 'half a set does not count');
  ok(await until(async () => { const a = (await one('Quill')).art; return a.cover === url(pic('Quill', 'cover')) && a.hero === 'https://cdn2.steamgriddb.com/hero/5.png'; }), 'the missing half comes from there');
  const cover = async (n) => ((await one(n)).art || {}).cover || null;
  await call('art-set', alpha, '99'); const first = [await cover('Alpha'), (await row('Alpha')).status]; await until(async () => (await row('Alpha')).status === 'none');
  eq([...first, await cover('Alpha')], [url(pic('Alpha', 'cover')), 'queued', url(pic('Alpha', 'cover'))], "a pick that isn't there yet, or can't be had, leaves the ones from Steam");
  await call('art-set', alpha, '88');
  ok(await until(async () => await cover('Alpha') === 'https://cdn2.steamgriddb.com/grid/88.png' && /thumb\/88/.test((await inLib('Alpha'))[0].thumb) && (await row('Alpha')).override === '88'), 'your own pick counts more');
  eq(await call('art-map', [{ gk: alpha, name: 'Alpha', appId: '100' }]).then((m) => m[alpha].cover), 'https://cdn2.steamgriddb.com/grid/88.png', 'everywhere');
  await call('art-set', alpha, null);
  ok(await until(async () => await cover('Alpha') === url(pic('Alpha', 'cover')) && (await inLib('Alpha'))[0].thumb === url(pic('Alpha', 'cover'))), 'until you take it back');
  fs.unlinkSync(pic('Quill', 'cover')); await has(cuts); await call('found-look');
  ok(await until(async () => await cover('Quill') === 'https://cdn2.steamgriddb.com/grid/5.png' && /thumb\/5/.test((await inLib('Quill'))[0].thumb)), 'a picture you remove in Steam makes way for the one from the web');
  fs.unlinkSync(pic('Alpha', 'cover')); await has(cuts); await call('found-look');
  ok(await until(async () => !(await cover('Alpha')) && (await inLib('Alpha'))[0].thumb === null), 'or for none');

  // ---- reports
  await start({ AM_FOUND_READ_MS: '60' }); await quiet(); await until(async () => (await list()).every((g) => !g.seen));
  await call('local-forget', (await one('Two')).root);
  const rep = await call('scan-report'), says = (re) => ok(re.test(rep), 'the scan report says ' + re);
  for (const re of [/Games Lodestar found by itself: 8/, /\* .*Games\\Alpha\r?\n.*name: Alpha .*App ID: 100/, /from your Steam shortcuts/, /Left out: 2/, /Discord.*a program, not a game/, /Two.*you took it out of the list/]) says(re);
  S.saveTo = S.at('out.csv'); await call('export', 'csv'); const csv = fs.readFileSync(S.at('out.csv'), 'utf8');
  ok(/Local,Quill,,,\(installed\)/.test(csv) && /Local,Alpha,100,A1,The A1/.test(csv), 'the export says which games are just installed');

  // ---- the Steam games adder is done
  const at = (await state()).at; await sleep(20); S.app().front = true; S.app().adder.onJobDone({ kind: 'add', phase: 'done', result: { added: 1 } });
  ok(await until(async () => (await state()).at > at), 'when the adder has added games, Lodestar looks at once'); S.app().front = false;

  // ---- hundreds
  const many = []; for (let i = 0; i < 350; i++) { const p = D('Many', 'Game ' + i, 'g' + i + '.exe'); exe(p); if (i % 3 === 0) { emu(D('Many', 'Game ' + i), 10000 + i, Array.from({ length: 40 }, (_, n) => 'N' + n)); saves(10000 + i, Object.fromEntries(Array.from({ length: 40 }, (_, n) => ['N' + n, n < 10 ? 1700000000 + n : 0]))); } many.push({ name: 'Game ' + i, exe: p, last: 1e9 + i }); }
  await has(many, {}, Object.fromEntries(many.map((c) => [c.name, ['cover.jpg', 'hero.jpg']])));
  await start({ AM_LOCAL_MS: '300', AM_FOUND_READ_MS: '300' });
  let stall = 0, t = Date.now(); const beat = setInterval(() => { const n = Date.now(); stall = Math.max(stall, n - t - 10); t = n; }, 10), from = Date.now();
  ok(await until(async () => (await lib()).filter((e) => /^Game/.test(e.name) && e.earned === 10).length === 117, 60000), `350 games are in the library after ${Date.now() - from} ms, with the progress of 117`);
  await quiet(); await sleep(1500); ok(stall < 250, `Lodestar is never busy for longer than ${stall} ms`);
  stall = 0; t = Date.now(); const t0 = Date.now(), all = await list(); const took = Date.now() - t0; await sleep(1500); clearInterval(beat);
  ok(all.length >= 350 && took < 150 && stall < 150, `the list takes ${took} ms, and going through all of them over and over keeps it busy for ${stall} ms at most`);
  await start(); const t1 = Date.now(), again = await list(); ok(again.length >= 350 && Date.now() - t1 < 400, `at the next start they are there after ${Date.now() - t1} ms`);
  summary(); process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
