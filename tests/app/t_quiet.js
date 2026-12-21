// A game you marked as private in Steam doesn't show up in Lodestar. That goes for a copy of it that Lodestar finds on this
// PC, too: not in a list, not in a count, not by name in the report, and nobody hears that you're playing it.
const fs = require('fs'), path = require('path'), net = require('net');
const { ok, eq, summary } = require('../adder/helpers');
const pipe = `\\\\.\\pipe\\lodestar-quiet-${process.pid}-`, S = require('./stage')('quiet', { AM_SYNC_GAP: '1', AM_FAMILY_MS: '800', LODESTAR_DISCORD_PIPE: pipe, LODESTAR_DISCORD_ID: '1' });
const { D, w, exe, emu, saves, conn, played, has, web, now, until, call, start, data, sleep } = S;

const list = async () => (await call('found-games')).games, state = async () => (await call('found-games')).state, names = (l) => l.map((g) => g.name).sort();
const lib = async () => (await call('library')).games.filter((e) => e.source === 'local'), done = (g) => g && g.achievements.filter((a) => a.earned).map((a) => a.id).join();
const quiet = () => until(async () => { const s = await state(); return s.whole && !s.busy; }), memo = () => S.json('steam-apps.json').apps;
const sync = async () => { const from = Date.now(); await sleep(5); await call('steam-sync'); return until(async () => { const l = await call('library'); return l.steamSyncAt > from && !l.sync; }); };
const askedFor = (id) => web.asked.filter((u) => /GetPlayerAchievements/.test(u.pathname) && u.searchParams.get('appid') === String(id)).length;
setInterval(() => {}, 1000);

(async () => {
  // A pretend Discord writes down what it's told
  const status = []; net.createServer((c) => {
    c.on('error', () => {}); c.on('data', (d) => { for (let i = 0; i + 8 <= d.length;) { const n = d.readUInt32LE(i + 4), m = JSON.parse(d.slice(i + 8, i + 8 + n).toString()); i += 8 + n; if (m.v) { const j = Buffer.from(JSON.stringify({ evt: 'READY' })), h = Buffer.alloc(8); h.writeUInt32LE(1, 0); h.writeUInt32LE(j.length, 4); c.write(Buffer.concat([h, j])); } else if (m.cmd === 'SET_ACTIVITY') status.push((m.args.activity || {}).details || ''); } });
  }).listen(pipe + '0');

  // Hush: its emulator says which game it is. Murmur: only Steam's store can tell. Loud and Plain are like any other.
  const G = (...p) => D('Games', ...p), kept = () => ({ at: Date.now(), ok: false, kept: true });
  exe(G('Hush', 'hush.exe')); emu(G('Hush'), 900); saves(900, { A1: now() - 50, A2: now() - 40, A3: 0 });
  exe(G('Murmur', 'murmur.exe')); emu(G('Murmur'), null); web.search.Murmur = 901;
  exe(G('Loud', 'loud.exe')); emu(G('Loud'), 902); saves(902, { A1: now() - 30, A2: 0, A3: 0 });
  exe(G('Plain', 'plain.exe')); web.names[905] = 'Plain'; saves(905, { P1: now() - 60 }); web.schemas[901] = ['A1', 'A2', 'A3']; web.schemas[905] = ['P1'];   // Plain has progress from a copy that had an emulator
  exe(G('Still', 'still.exe')); emu(G('Still'), 903);   // Steam has no achievements for this one, and says "Internal server error" when asked
  exe(D('Mine', 'Own', 'own.exe')); emu(D('Mine', 'Own'), 904); saves(904, { A1: now() - 20, A2: 0, A3: 0 });
  await has([['Hush', 'hush.exe'], ['Murmur', 'murmur.exe'], ['Loud', 'loud.exe'], ['Plain', 'plain.exe'], ['Still', 'still.exe']].map(([name, p]) => ({ name, exe: G(name, p) })), {}, { Hush: ['cover.jpg'] });
  w(path.join(data, 'steam-apps.json'), { family: null, apps: { 900: kept(), 901: kept(), 903: kept(), 904: kept() } });
  conn('steam', { key: 'K', steamId: '76561197960265750' }); Object.assign(web.names, { 900: 'Hush', 901: 'Murmur', 902: 'Loud' });
  w(path.join(data, 'settings.json'), { prefs: { notifyStyle: 'windows' } });
  web.steam = { own: [], private: new Set(['900', '901', '903', '904']), got: { 902: ['A1'] }, down: new Set() }; played({ 900: 60, 901: 60, 903: 5 });
  // From the very first moment: until the store has said which game Murmur is, it could be a private one
  const early = new Set(), peek = async () => { try { for (const n of names(await list()).concat(names(await lib()), (await call('gone-games')).map((g) => g.name))) early.add(n); } catch { /* it isn't open yet */ } }, eye = setInterval(peek, 15);
  web.late = 900; await start(); const first = (await until(async () => { const r = await call('scan-report'); return /looked at/.test(r) && r; }, 3000)) || ''; await quiet(); await until(async () => names(await list()).join() === 'Loud,Plain', 4000); await sleep(1500); await peek(); clearInterval(eye); web.late = 0;
  eq([...early].sort(), ['Loud', 'Plain'], 'a game you marked as private in Steam does not show up for a moment, either');
  const open = first.split('\n').find((x) => /looked at/.test(x)) || ''; ok(/still being looked at.*private in Steam/.test(open) && !/Hush|Murmur/.test(first.replace(/.*achievements\.json.*/g, '')), 'until then the scan report says why something is missing, but not what: ' + open.trim());

  // ---- nowhere
  eq([names(await list()), (await state()).games], [['Loud', 'Plain'], 2], 'a copy of a game you marked as private in Steam is not in the Local tab, and not counted');
  eq(names(await lib()), ['Loud', 'Plain'], 'nor in the library, where the All tab and the export get it from');
  eq([(await call('gone-games')).length, names((await call('art-list')).filter((g) => g.source === 'local'))], [0, ['Loud', 'Plain']], 'nor among the ones that are gone, or in the Art manager');
  const rep = await call('scan-report'), said = rep.split('\n').find((x) => /private/.test(x)) || '';
  ok(!/Hush|Murmur/.test(rep.replace(/.*achievements\.json.*/g, '')) && /3 games you marked as private in Steam/.test(said), 'the scan report says that there are some, but not which: ' + said.trim());
  ok(!S.app().notes.length, 'nothing is announced');
  await call('prefs-set', { discordStatus: true }); S.running = ['hush.exe']; await sleep(500);
  const l = await call('library'); eq([l.playing.length, Object.keys(l.playtime).length, status.filter((x) => /Hush/.test(x)).length], [0, 0, 0], 'playing it is nobody’s business');
  await sleep(2100); saves(900, { A1: now() - 50, A2: now() - 40, A3: now() }); await sleep(700); ok(!S.app().notes.length, 'nor is what you unlock in it');
  saves(902, { A1: now() - 30, A2: now(), A3: 0 }); ok(await until(() => S.app().notes.some((n) => /The A2/.test(n))), 'unlike in another one'); S.app().notes.length = 0;
  S.running = ['loud.exe']; ok(await until(async () => (await call('library')).playing.length === 1 && status.includes('Loud')), 'unlike another one');
  S.running = []; await until(async () => !(await call('library')).playing.length);

  await call('set-dirs', [D('Mine')]); await until(async () => names(await lib()).includes('Own')); S.running = ['own.exe']; await until(async () => (await call('library')).playing.length === 1); await sleep(300);
  eq([names(await lib()), status.filter((x) => /Own/.test(x)).length], [['Loud', 'Own', 'Plain'], 0], 'one in a folder you added yourself is there, but Discord does not hear of it');
  S.running = []; await call('set-dirs', []); await until(async () => !names(await lib()).includes('Own'));

  // ---- you mark one as private later on
  ok(await until(async () => done((await list()).find((g) => g.name === 'Plain')) === 'P1', 5000), '(one that was known by its saved progress)');
  web.steam.private.add('902').add('905'); played({ 900: 60, 901: 60, 902: 30, 903: 5, 905: 3 }); S.app().told.length = 0; await sync();
  ok(await until(async () => names(await list()).join() === 'Plain', 4000), 'one you mark as private later on is gone after the next sync'); eq(names(await lib()), ['Plain'], 'without staying behind as a deleted one');
  ok(S.app().told.some((d) => d.source === 'local'), 'and the window hears of it');
  const plain = (await list()).find((g) => g.name === 'Plain'), kept905 = (await lib()).find((e) => e.name === 'Plain'); eq([plain.achievements.length, plain.appId, kept905.total, kept905.appId], [0, null, 0, null], 'one that only its saved progress was known for is simply installed then');
  ok(memo()[902] && memo()[902].kept && !/Loud|Hush|Murmur/.test(JSON.stringify(memo())), 'only its number is remembered');

  // ---- a month goes by
  const later = async (days) => { await sleep(1700); const f = path.join(data, 'steam-apps.json'), m = S.json('steam-apps.json'); for (const a of Object.values(m.apps)) a.at = Date.now() - days * 864e5; fs.writeFileSync(f, JSON.stringify(m)); };
  let seen = new Set(); const watch = setInterval(async () => { try { for (const n of names(await list()).concat(names(await lib()))) seen.add(n); } catch { /* between two starts */ } }, 25);
  await later(40); await start(); await quiet(); await sleep(300); eq([...seen], ['Plain'], 'after more than a month it still is not there, even before Steam has been asked again');
  web.asked.length = 0; await sync(); await sleep(300); eq([askedFor(900) > 0, askedFor(901) > 0, askedFor(902) > 0, [...seen]], [true, true, true, ['Plain']], 'then Steam is asked again, and nothing shows up meanwhile');
  ok(['900', '901', '902'].every((id) => Date.now() - memo()[id].at < 60000), 'it still says no: that holds for another month');
  web.asked.length = 0; await sync(); eq([900, 901, 902].map(askedFor), [0, 0, 0], 'so it is not asked all the time');

  // ---- not private any more
  await later(26); await start(); web.steam.private.clear(); web.steam.got[900] = ['A1']; for (const id of ['901', '903']) web.steam.down.add(id); await quiet(); await sync();
  ok(await until(async () => done((await list()).find((g) => g.name === 'Hush')) === 'A1,A2,A3', 5000), 'one you made visible again is back, with its progress'); clearInterval(watch);
  eq(names(await list()), ['Hush', 'Loud', 'Plain', 'Still'], 'a Steam that has trouble answering does not count as a yes, unless that is how it always answers for a game without achievements');
  eq((await call('library')).games.filter((e) => e.source === 'steam').map((e) => e.gid).sort(), ['900', '902', '905'], 'on the Steam side, too');   // 905 has achievements on Steam, and you played it
  ok(!S.app().notes.length, 'old progress is not announced as new');

  // ---- the store can't be asked
  web.offline = true; exe(G('Stray', 'stray.exe')); emu(G('Stray'), null, ['S1', 'S2', 'S3']); ok(Object.values(memo()).some((a) => a.kept), '(some are still private)');
  await has([['Hush', 'hush.exe'], ['Murmur', 'murmur.exe'], ['Loud', 'loud.exe'], ['Plain', 'plain.exe'], ['Still', 'still.exe'], ['Stray', 'stray.exe']].map(([name, p]) => ({ name, exe: G(name, p) })), {}, {}); await call('found-look');
  ok(await until(async () => names(await list()).includes('Stray'), 6000), 'when the store cannot be reached, a game that does not say which one it is is there all the same');
  summary(); process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
