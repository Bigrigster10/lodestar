// A game that has no achievements on Steam, while its save file has an entry anyway (a copy's emulator wrote one): that entry isn't an
// achievement. A game Steam doesn't know a list for yet still shows what its save says, by the raw names.
const { ok, eq, summary } = require('../adder/helpers'), S = require('./stage')('none', { AM_DIP_MS: '300' }), { D, exe, emu, saves, conn, has, web, now, until, call, start, sleep } = S;
setInterval(() => {}, 1000);
(async () => {
  const G = (...p) => D('Games', ...p);
  exe(G('Racer', 'racer.exe')); emu(G('Racer'), 960, null); saves(960, { ACH_26: now() - 99 });
  exe(G('Named', 'named.exe')); emu(G('Named'), 961, null); saves(961, { A1: now() - 50, A2: 0 }); web.schemas[961] = ['A1', 'A2'];
  await has([['Racer', 'racer.exe'], ['Named', 'named.exe']].map(([name, p]) => ({ name, exe: G(name, p) })));
  const one = async (n) => (await call('found-games')).games.find((g) => g.name === n), lib = async (n) => (await call('library')).games.find((e) => e.name === n);
  await start(); await until(async () => { const g = await one('Racer'); return g && g.achievements.length; });
  eq((await one('Racer')).achievements.map((a) => a.name), ['26'], 'without Steam, what the save says is shown by its raw name');
  conn('steam', { key: 'K', steamId: '76561197960265750' }); await call('steam-status').catch(() => {}); web.steam = { own: [], private: new Set(), got: {}, down: new Set() };
  await start();
  ok(await until(async () => { const g = await one('Named'); return g && g.achievements.length && g.achievements[0].name === 'Official A1'; }), 'a game Steam knows gets the real names');
  ok(await until(async () => { const g = await one('Racer'); return g && !g.achievements.length; }, 6000), 'one that has none on Steam has none here: ' + JSON.stringify(((await one('Racer')) || {}).achievements));
  ok(await until(async () => { const e = await lib('Racer'); return e && e.total === 0 && e.earned === 0 && !(e.achievements || []).length; }, 6000), 'and the library counts it as a game without achievements: ' + JSON.stringify(await lib('Racer')));
  // ---- progress from games that aren't installed any more
  saves(963, { ACH_9: now() - 100 }); web.names[963] = 'Ghost Racer'; saves(964, { B1: now() - 100 }); web.names[964] = 'Kept'; web.schemas[964] = ['B1', 'B2'];
  S.w(S.at('appdata', 'GSE Saves', 'x.txt'));
  ok(await until(async () => { const e = await lib('Kept'); return e && e.gone === 'left' && e.earned === 1; }, 6000), 'one with achievements on Steam is listed with what you unlocked');
  await sleep(1500); eq(await lib('Ghost Racer'), undefined, 'one that has none on Steam is not listed');
  await sleep(300); ok(!S.app().notes.some((n) => /26/.test(n)), 'nothing was announced');
  summary(); process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
