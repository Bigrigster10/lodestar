// Many games whose files don't say which they are, and many files of progress with names that could be anybody's. Each of these
// games is searched for anew in every round, and that must not hold the program up.
const fs = require('fs'), path = require('path');
const { ok, eq, summary } = require('../adder/helpers');
const S = require('./stage')('many'), { D, w, exe, emu, saves, has, web, now, until, call, start, at, sleep } = S;

// How often is a file asked about? And a way to lock some of them, like a game does that is just writing.
const asked = new Map(), locked = new Set();
for (const k of ['statSync', 'readFileSync', 'openSync']) {
  const real = fs[k];
  fs[k] = function (p, ...a) {
    if (typeof p === 'string' && p.endsWith('achievements.json')) {
      if (k === 'statSync') asked.set(p, (asked.get(p) || 0) + 1);
      if (locked.has(p)) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    }
    return real.call(this, p, ...a);
  };
}
const list = async () => (await call('found-games')).games, done = (g) => (g ? g.achievements.filter((a) => a.earned).length : -1);
const quiet = () => until(async () => { const { state } = await call('found-games'); return state.whole && !state.busy; }, 30000);
setInterval(() => {}, 1000);

(async () => {
  const names = Array.from({ length: 20 }, (_, i) => 'ACH_' + i), cuts = [], got = (n, t) => Object.fromEntries(names.map((x, i) => [x, i < n ? t : 0])), files = [];
  const game = (n, id, list) => { const f = exe(D('Games', n, n.toLowerCase().replace(/ /g, '') + '.exe')); emu(path.dirname(f), id, list); cuts.push({ name: n, exe: f }); };
  for (let i = 0; i < 90; i++) game('Nameless ' + i, null, names);
  for (let i = 0; i < 40; i++) files.push(saves(5000 + i, got(3, now() - 9000)));   // of games that are long gone
  game('Known', 4000, names); saves(4000, got(2, now() - 8000)); game('Unplayed', 4001, names);
  // Five that can be told by their names, each with a file that doesn't say whose it is
  const words = [['OAK', 'ELM', 'ASH'], ['IRON', 'GOLD', 'TIN'], ['LION', 'BEAR', 'WOLF'], ['RAIN', 'SNOW', 'HAIL'], ['NORTH', 'SOUTH', 'WEST']], five = [];
  words.forEach((l, i) => { game('Told ' + i, null, l); five.push(w(at('local', 'Emu ' + i, 'achievements.json'), Object.fromEntries(l.map((n, k) => [n, { earned: k < 2, earned_time: now() - 7000 }])))); });
  await has(cuts); await start(); await quiet();
  ok(await until(async () => { const l = await list(); return l.length === cuts.length && done(l.find((g) => g.name === 'Known')) === 2 && l.filter((g) => /^Told/.test(g.name) && done(g) === 2).length === 5; }, 20000), 'all of them are listed, and those whose progress can be told have it');
  eq((await list()).filter((g) => /^Nameless/.test(g.name) && done(g) > 0).length, 0, 'the others have none');

  // ---- how much work is a round? In each, it looks once whether there is any progress of the one that nobody has played.
  asked.clear(); await sleep(2500);
  const rounds = asked.get(at('appdata', 'GSE Saves', '4001', 'achievements.json')) || 0, most = Math.max(...files.map((f) => asked.get(f) || 0));
  ok(rounds > 1 && most <= rounds * 4, `a file that could be anybody's is asked about a few times in a round, not once for each game: ${most} times in ${rounds} rounds`);

  // ---- the files are locked, just when it has to look for them anew
  five.forEach((f) => locked.add(f)); saves(6000, got(1, now() - 5000)); await sleep(2000);
  eq((await list()).filter((g) => /^Told/.test(g.name)).map(done), [2, 2, 2, 2, 2], 'while files cannot be read, no game loses what it had');
  locked.clear(); await sleep(600); eq((await list()).filter((g) => /^Told/.test(g.name)).map(done), [2, 2, 2, 2, 2], 'nor afterwards');

  // ---- and what's new is still noticed at once
  w(five[0], Object.fromEntries(words[0].map((n) => [n, { earned: true, earned_time: now() }]))); ok(await until(async () => done((await list()).find((g) => g.name === 'Told 0')) === 3, 4000), 'a new unlock is noticed');
  game('Told 5', null, ['RUBY', 'PEARL', 'JADE']); w(at('local', 'Emu 5', 'achievements.json'), { RUBY: { earned: true, earned_time: now() - 6000 }, PEARL: { earned: false }, JADE: { earned: false } });
  await has(cuts); await call('found-look'); ok(await until(async () => done((await list()).find((g) => g.name === 'Told 5')) === 1, 8000), 'and so is the progress of a game that was just installed');
  summary(); process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
