// The lists get small copies of the covers that Steam keeps on this PC: a full-size one takes 2 MB of memory once it's drawn, and there can be hundreds.
const fs = require('fs'), path = require('path'), { fileURLToPath } = require('url');
const { ok, eq, summary } = require('../adder/helpers'), S = require('./stage')('small'), { D, exe, has, until, call, start, url, sleep } = S;
(async () => {
  const cuts = ['Alpha', 'Beta', 'Gamma'].map((name) => { exe(D('Games', name, name + '.exe')); return { name, exe: D('Games', name, name + '.exe') }; });
  const pic = await has(cuts, {}, { Alpha: ['cover.jpg'], Beta: ['cover.jpg'], Gamma: ['cover.jpg'] });
  const list = async () => (await call('found-games')).games, one = async (n) => (await list()).find((g) => g.name === n), lib = async (n) => (await call('library')).games.find((e) => e.name === n);
  let made = [], none = new Set([pic('Gamma', 'cover')]);
  S.shrink = async (p, size) => { made.push(p); if (none.has(p)) throw new Error('no thumbnail'); return { isEmpty: () => false, getSize: () => size, toJPEG: () => Buffer.from('SMALL ' + fs.readFileSync(p, 'utf8')) }; };
  await start();
  const small = (u) => /\/thumbs\/[0-9a-f]+\.jpg$/.test(u || '');
  ok(await until(async () => small(((await one('Alpha') || {}).art || {}).thumb) && small(((await one('Beta') || {}).art || {}).thumb)), 'the list has small copies');
  ok(await until(async () => small((await lib('Alpha') || {}).thumb)), 'and so has the library');
  eq((await one('Alpha')).art.cover, url(pic('Alpha', 'cover')), "the game's own page keeps the big one");
  eq((await one('Gamma')).art.thumb, url(pic('Gamma', 'cover')), "one Windows can't make smaller stays as it is");
  const at = fileURLToPath((await one('Alpha')).art.thumb); ok(fs.readFileSync(at, 'utf8').startsWith('SMALL'), 'the copy is kept in Lodestar\'s folder');
  await until(() => made.length >= 3); const n = made.length; await sleep(400); await list(); await sleep(400); eq([n, made.length], [3, 3], 'each is made once');
  made = []; await start(); await until(async () => small(((await one('Alpha') || {}).art || {}).thumb)); await sleep(300);
  eq(made.filter((p) => p !== pic('Gamma', 'cover')), [], 'and not again at the next start');
  fs.writeFileSync(pic('Alpha', 'cover'), 'another picture, longer than before'); made = []; await start();
  ok(await until(async () => { const t = ((await one('Alpha') || {}).art || {}).thumb; return small(t) && fileURLToPath(t) !== at; }), 'another cover gets a new copy');
  ok(!fs.existsSync(at), 'and the old one goes');
  summary(); process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
