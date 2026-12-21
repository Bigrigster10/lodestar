// Whose progress is it? An emulator files it under the game's App ID. Where a game's own files don't say what that is, only the
// names of its achievements can tell, and many games use the same ones ("ACH_1"). What one game unlocks must never be
// credited to another, let alone to several at once.
const fs = require('fs'), path = require('path');
const { ok, eq, summary } = require('../adder/helpers');
const S = require('./stage')('whose'), { D, w, exe, emu, saves, has, web, now, until, call, start, at, sleep } = S;

const list = async () => (await call('found-games')).games, one = async (n) => (await list()).find((g) => g.name === n), state = async () => (await call('found-games')).state;
const lib = async () => (await call('library')).games.filter((e) => e.source === 'local'), done = (g) => (g ? g.achievements.filter((a) => a.earned).map((a) => a.id).join() : 'not there');
const quiet = () => until(async () => { const s = await state(); return s.whole && !s.busy; }), settle = () => sleep(700);
const has1 = async (n, want) => until(async () => done(await one(n)) === want, 5000);
setInterval(() => {}, 1000);

(async () => {
  const G = (...p) => D('Games', ...p), common = Array.from({ length: 6 }, (_, i) => 'NEW_ACHIEVEMENT_1_' + i), short = ['ACH_1', 'ACH_2', 'ACH_3', 'ACH_4'], own = ['FIRST_BLOOD', 'BEAT_THE_KING', 'ALL_SWORDS', 'ACH_9'];
  const mine = [], game = (n, id, names) => { exe(G(n, n.toLowerCase() + '.exe')); emu(G(n), id, names); mine.push({ name: n, exe: G(n, n.toLowerCase() + '.exe') }); };
  game('Known', 100, common);            // says what it is, and has progress
  game('Blank', null, common); game('Empty', null, common); game('Short', null, short); game('Fresh', 150, common);
  game('Telling', null, own);            // its achievements have names of their own
  game('Filed', null, ['RED_DOOR', 'BLUE_DOOR', 'GREEN_DOOR']);
  const sample = ['ACH_WIN_ONE_GAME', 'ACH_WIN_100_GAMES', 'ACH_TRAVEL_FAR_ACCUM', 'ACH_TRAVEL_FAR_SINGLE'], stages = ['STAGE_1', 'STAGE_2', 'STAGE_3', 'STAGE_4'], levels = ['LEVEL_1', 'LEVEL_2', 'LEVEL_3', 'LEVEL_4'];
  const some = (names, ...t) => Object.fromEntries(names.map((n, i) => [n, { earned: !!t[i], earned_time: t[i] || 0 }]));
  game('Sample', null, sample); saves(778, Object.fromEntries(sample.map((n, i) => [n, i ? 0 : now() - 650])));   // the names in Steam's own example, which many copy
  game('Left', null, stages); game('Right', null, stages); w(at('local', 'Emu Two', 'achievements.json'), some(stages, now() - 450));   // two games, and a file that doesn't say whose it is
  game('Alone', null, levels); w(at('local', 'Emu Three', 'achievements.json'), some(levels, now() - 440));
  saves(100, { NEW_ACHIEVEMENT_1_0: now() - 900, NEW_ACHIEVEMENT_1_1: now() - 800, NEW_ACHIEVEMENT_1_2: 0, NEW_ACHIEVEMENT_1_3: 0, NEW_ACHIEVEMENT_1_4: 0, NEW_ACHIEVEMENT_1_5: 0 });
  saves(777, { ACH_1: now() - 700, ACH_2: now() - 600, ACH_3: 0, ACH_4: 0 }); web.names[777] = 'Long Gone';   // a game that isn't on this PC any more
  w(at('local', 'SomeEmu', 'data', 'achievements.json'), { FIRST_BLOOD: { earned: true, earned_time: now() - 500 }, BEAT_THE_KING: { earned: false }, ALL_SWORDS: { earned: false }, ACH_9: { earned: false } });
  saves(888, { RED_DOOR: now() - 400, BLUE_DOOR: 0, GREEN_DOOR: 0 });
  game('Borrower', null, ['QUEST_1', 'QUEST_2', 'QUEST_3']); saves(480, { QUEST_1: now() - 420, QUEST_2: 0, QUEST_3: 0 });   // 480 is Steam's test app, and says nothing
  game('Late', null, ['ACH_1', 'ACH_2', 'ACH_3']); web.search.Late = 950; saves(950, { ACH_1: now() - 410, ACH_2: now() - 400, ACH_3: 0 });   // only Steam's store knows which game it is, and it answers later on
  w(path.join(S.data, 'settings.json'), { prefs: { notifyStyle: 'windows' } });
  await has(mine); await start(); await quiet(); await has1('Known', 'NEW_ACHIEVEMENT_1_0,NEW_ACHIEVEMENT_1_1'); await settle();

  eq(await Promise.all(['Known', 'Blank', 'Empty', 'Fresh'].map(async (n) => done(await one(n)))), ['NEW_ACHIEVEMENT_1_0,NEW_ACHIEVEMENT_1_1', '', '', ''], 'progress filed under a game’s App ID is only that game’s, even when others have achievements of the same names');
  eq(done(await one('Short')), '', 'names that any game could have do not say whose progress it is');
  ok(await until(async () => (await lib()).some((e) => e.name === 'Long Gone' && e.earned === 2), 5000), 'so it stays what it is: the progress of a game that is not here any more');
  eq([done(await one('Telling')), done(await one('Filed'))], ['FIRST_BLOOD', 'RED_DOOR'], 'names that only one game has do');
  eq(done(await one('Sample')), '', 'the names in Steam’s own example are in many games');
  eq([done(await one('Left')), done(await one('Right'))], ['', ''], 'when it could be one game’s as well as another’s, neither gets it');
  eq(done(await one('Alone')), 'LEVEL_1', 'a file that is not filed under any App ID is the only game’s that has such achievements');

  eq(done(await one('Borrower')), 'QUEST_1', 'nor does a file under the App ID that other games borrow say whose it is');

  // ---- something is unlocked
  const heard = () => S.app().notes.length; await has1('Late', 'ACH_1,ACH_2'); await settle();
  eq([done(await one('Late')), heard()], ['ACH_1,ACH_2', 0], 'when it turns out later which game it is, what you had before is there, but is not announced');
  saves(150, { NEW_ACHIEVEMENT_1_0: now(), NEW_ACHIEVEMENT_1_1: 0, NEW_ACHIEVEMENT_1_2: 0, NEW_ACHIEVEMENT_1_3: 0, NEW_ACHIEVEMENT_1_4: 0, NEW_ACHIEVEMENT_1_5: 0 });
  ok(await has1('Fresh', 'NEW_ACHIEVEMENT_1_0') && await until(() => heard() === 1), 'the very first one in a game is'); const was = heard(); await sleep(2100);
  saves(100, { NEW_ACHIEVEMENT_1_0: now() - 900, NEW_ACHIEVEMENT_1_1: now() - 800, NEW_ACHIEVEMENT_1_2: now(), NEW_ACHIEVEMENT_1_3: 0, NEW_ACHIEVEMENT_1_4: 0, NEW_ACHIEVEMENT_1_5: 0 });
  ok(await has1('Known', 'NEW_ACHIEVEMENT_1_0,NEW_ACHIEVEMENT_1_1,NEW_ACHIEVEMENT_1_2'), 'a new one is noticed'); await settle();
  eq([heard() - was, done(await one('Blank'))], [1, ''], 'and announced once, for that game alone');

  // ---- two copies, and neither says what it is
  game('Telling Copy', null, own); await has(mine); await call('found-look'); await until(async () => !!(await one('Telling Copy'))); await quiet(); await settle();
  eq([done(await one('Telling')), done(await one('Telling Copy'))], ['FIRST_BLOOD', ''], 'of two copies, the one that had the progress keeps it');
  const n0 = heard(); await sleep(2100); w(at('local', 'SomeEmu', 'data', 'achievements.json'), { FIRST_BLOOD: { earned: true, earned_time: now() - 500 }, BEAT_THE_KING: { earned: true, earned_time: now() }, ALL_SWORDS: { earned: false }, ACH_9: { earned: false } });
  ok(await has1('Telling', 'FIRST_BLOOD,BEAT_THE_KING'), 'a new one is noticed there, too'); await settle(); eq(heard() - n0, 1, 'and announced once');

  // ---- you move a game
  const n1 = heard(); mine.find((c) => c.name === 'Telling').exe = D('Elsewhere', 'telling.exe'); await has(mine); await sleep(400); await quiet(); fs.renameSync(G('Telling'), D('Elsewhere')); await call('found-look');
  await until(async () => ((await one('Telling')) || {}).root === D('Elsewhere')); await quiet(); ok(await has1('Telling', 'FIRST_BLOOD,BEAT_THE_KING'), 'a game you move keeps its progress'); await settle();
  eq([heard() - n1, done(await one('Telling Copy')), (await call('gone-games')).filter((g) => g.name === 'Telling').length], [0, '', 0], 'nothing of it counts as new, as another one’s or as gone');

  // ---- you move one, and its shortcut only later: for a while it's nowhere
  const n2 = heard(), cut = (n, f) => { mine.find((c) => c.name === n).exe = f; return has(mine); }, gone = async () => (await call('gone-games')).filter((g) => /Telling|Alone/.test(g.name)).map((g) => g.name + ' ' + done(g));
  const moves = async (n, from, to, f) => { fs.renameSync(from, to); await call('found-look'); await until(async () => !(await one(n))); await quiet(); await settle(); const meanwhile = await gone(); await cut(n, path.join(to, f)); await call('found-look'); await until(async () => ((await one(n)) || {}).root === to); await quiet(); await settle(); return meanwhile; };
  eq(await moves('Alone', G('Alone'), D('Fourth'), 'alone.exe'), ['Alone LEVEL_1'], 'while nobody knows where it went, what you unlocked is kept');
  eq([done(await one('Alone')), await gone(), heard() - n2], ['LEVEL_1', [], 0], 'and once it is found again, it has that as before');
  await moves('Telling', D('Elsewhere'), D('Third'), 'telling.exe');
  eq([[done(await one('Telling')), done(await one('Telling Copy'))].sort(), await gone(), heard() - n2], [['', 'FIRST_BLOOD,BEAT_THE_KING'], [], 0], 'of two copies, the other one may have it by then. It is still there once, and none of it is announced again');

  // ---- the game it really belongs to turns up
  game('Real Doors', 888, ['RED_DOOR', 'BLUE_DOOR', 'GREEN_DOOR']); await has(mine); await call('found-look'); await has1('Real Doors', 'RED_DOOR');
  ok(await has1('Filed', ''), 'when the game it really belongs to turns up, it has the progress, and the other one does not any more'); eq(heard() - n1, 0, 'without a word about it');

  // ---- what you marked as private in Steam
  w(path.join(S.data, 'steam-apps.json'), { family: null, apps: { 999: { at: Date.now(), ok: false, kept: true } } });
  game('Secret', null, ['MOON_GATE', 'SUN_GATE', 'STAR_GATE']); saves(999, { MOON_GATE: now() - 300, SUN_GATE: 0, STAR_GATE: 0 }); await has(mine); await start(); await quiet();
  ok(await until(async () => !(await one('Secret')) && !(await lib()).some((e) => e.name === 'Secret'), 5000), 'a game whose progress is that of a private one is private, too');
  const seen = new Set(), look = setInterval(async () => { try { (await list()).forEach((g) => seen.add(g.name)); } catch { /* between two starts */ } }, 20);
  await start(); await quiet(); await settle(); clearInterval(look); ok(seen.has('Telling') && !seen.has('Secret'), 'and stays it, from the first moment of the next start');

  // ---- in a folder you added, as before
  exe(D('Mine', 'Plain', 'p.exe')); emu(D('Mine', 'Plain'), null, ['OWN_ONE', 'OWN_TWO', 'OWN_THREE']); w(at('local', 'OtherEmu', 'x', 'achievements.json'), { OWN_ONE: { earned: true, earned_time: 5 }, OWN_TWO: { earned: false }, OWN_THREE: { earned: false } });
  const parts = ['PART_1', 'PART_2', 'PART_3'], count = (l) => Object.fromEntries(l.map((g) => [g.name, g.achievements.filter((a) => a.earned).length]));
  for (const n of ['Heads', 'Tails']) { exe(D('Mine', n, 'p.exe')); emu(D('Mine', n), null, parts); } w(at('local', 'Emu Four', 'achievements.json'), some(parts, now() - 430)); await sleep(500);
  await call('set-dirs', [D('Mine')]); eq(count(await call('scan', D('Mine'))), { Heads: 0, Plain: 1, Tails: 0 }, 'the same goes for games in a folder you added, from the first look'); await sleep(400); ok(await until(async () => (await lib()).some((e) => e.name === 'Plain' && e.earned === 1), 8000), 'a game in a folder of yours still gets its progress by the names of its achievements');
  summary(); process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
