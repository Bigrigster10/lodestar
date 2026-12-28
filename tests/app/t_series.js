// The Series tab knows what the Library knows: installed games from anywhere, games you have but didn't install, when you played, and covers.
const fs = require('fs'), path = require('path');
const S = require('./stage')('series', { AM_ROMS_DELAY: '999999' }), { call } = S;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
process.env.LODESTAR_VAULT_NO_XBOX = '1';
const g = (keys, name, o = {}) => ({ keys: [].concat(keys), name, from: 'Steam', play: null, pc: false, last: 0, secs: 0, cover: '', hero: '', ...o });
(async () => {
  const folder = path.dirname(S.exe(S.D('Games', 'Forza Horizon 4', 'ForzaHorizon4.exe')));
  S.w(path.join(S.data, 'settings.json'), { dirs: [S.D('Games')], prefs: {} }); const launch = async (v) => { try { return await call('vault:launch', v); } catch (e) { return { ok: false, problem: e.message }; } };
  const pe = Buffer.alloc(70000); pe.write('MZ'); pe.writeUInt32LE(0x80, 0x3c); pe.write('PE\0\0', 0x80, 'latin1'); fs.writeFileSync(path.join(folder, 'ForzaHorizon4.exe'), pe);
  await S.start(); let R = {}; const get = async () => (R = await call('vault:state')), v = (id) => R.versions.filter((x) => x.gameId === id), own = (id) => (R.owned || {})[id];
  await get(); ok(!R.versions.length, 'nothing to begin with');
  const list = [
    g('local:' + folder, 'Forza Horizon 4', { from: 'Local', play: { type: 'local', root: folder }, pc: true, last: 1.75e9, secs: 7200, cover: 'https://x/fh4.jpg' }),
    g(['steam:1551360', 'xbox:9'], 'Forza Horizon 5', { play: { type: 'steam', id: '1551360' }, pc: true, last: 1.7e9 }),
    g('steam:2483190', 'Forza Horizon 6', { play: { type: 'steam', id: '2483190' }, last: 1.76e9, secs: 3600, cover: 'https://x/fh6.jpg', hero: 'https://x/fh6h.jpg' }),
    g('psn:CUSA1', 'Mortal Kombat 11', { from: 'PlayStation', source: 'psn' }), g('ra:5', 'Sonic the Hedgehog', { from: 'RetroAchievements', source: 'ra' }),
    g('rom:snes/Mortal Kombat II (USA).sfc', 'Mortal Kombat II', { from: 'Super Nintendo', sys: 'snes', play: { type: 'rom', id: 'snes/Mortal Kombat II (USA).sfc' }, pc: true }),
    g('rom:psx/Tekken 3 (USA).chd', 'Tekken 3', { from: 'PlayStation', sys: 'psx', play: { type: 'rom', id: 'psx/Tekken 3 (USA).chd' }, pc: true }),
    g('local:' + S.D('Games', 'GTA'), 'Grand Theft Auto VI', { from: 'Local', play: { type: 'local', root: S.D('Games', 'GTA') }, pc: true }), g('steam:98', 'Forza Motorsport 4 Soundtrack', {}),
    g('steam:99', 'Some Other Game', { play: { type: 'steam', id: '99' }, pc: true }),
  ];
  ok(await call('series-have', list) === true && await call('series-have', list) === false, 'it takes the list of the Library, and says if there was news'); await get();
  const fh4 = v('fh/fh4')[0] || {}; ok(fh4.platform === 'pc' && fh4.status.ok && fh4.lode, 'a game from anywhere on the PC is there, without adding its folder');
  ok(v('fh/fh5').length === 1 && v('fh/fh5')[0].status.ok, 'a Steam game too, without a scan');
  ok(v('mk/mk2')[0] && v('mk/mk2')[0].platform === 'snes' && v('tekken/' + ((R.versions.find((x) => /^tekken/.test(x.gameId)) || {}).gameId || '').slice(7)).length === 1, 'and those of the emulators: ' + R.versions.map((x) => x.gameId + ' ' + x.platform).join());
  ok(v('gta/gta6').length === 1 && v('gta/gta6')[0].platform === 'pc', "one that isn't out for the PC, but is on yours all the same"); ok(!own('fm/fm4'), "only if it's really here");
  ok(!v('fh/fh6').length && own('fh/fh6') && own('fh/fh6')[0].from === 'Steam', "one you have but didn't install says so");
  ok(own('mk/mk11') && own('mk/mk11')[0].from === 'PlayStation' && !own('mk/mk11')[0].path, 'also on a console, where there is nothing to start');
  ok(!Object.keys(R.owned).some((k) => /^sonic/.test(k)), "progress on RetroAchievements doesn't mean you have it");
  ok(R.played['fh/fh6'].secs === 3600 && R.config.lastPlayed['fh/fh6'] === new Date(1.76e12).toISOString() && !fs.readFileSync(path.join(S.data, 'vault', 'have.json'), 'utf8').includes('Some Other Game'), 'with when and how long you played; games of no series are left out');
  ok(R.arts['fh/fh6'].cover === 'https://x/fh6.jpg' && R.arts['fh/fh6'].hero === 'https://x/fh6h.jpg', "and the Library's pictures");

  let r = await launch({ path: fh4.path, gameId: 'fh/fh4', platform: 'pc' }); ok(r.ok && /ForzaHorizon4\.exe$/i.test((S.launched.pop() || {}).cmd || ''), 'Play starts it the way the Library does ' + (r.problem || ''));
  r = await launch({ path: own('fh/fh6')[0].path, gameId: 'fh/fh6', platform: 'pc' }); ok(r.ok && S.app().opened.pop() === 'steam://rungameid/2483190', 'and Install asks Steam');
  r = await launch({ path: 'lodestar:local:C:\\Windows', gameId: 'fh/fh4', platform: 'pc' }); ok(!r.ok, 'nothing else can be started');

  // Add to Steam
  const prog = (l) => call('vault:steam-program', l); await get();
  ok(v('fh/fh4')[0].steamable && !v('fh/fh5')[0].steamable && !v('mk/mk2')[0].steamable, 'a game from a folder can be added to Steam, one of Steam or an emulator needs no such thing');
  r = await prog([{ path: fh4.path, gameId: 'fh/fh4', platform: 'pc' }]); ok(r.paths.length === 1 && /ForzaHorizon4\.exe$/i.test(r.paths[0]), 'Lodestar knows its program ' + JSON.stringify(r.paths.map((x) => path.basename(x))));
  r = await prog([{ path: 'lodestar:local:C:\\Windows', gameId: 'fh/fh4', platform: 'pc' }, null, { path: v('mk/mk2')[0].path, gameId: 'mk/mk2', platform: 'snes' }]); ok(!r.paths.length && r.problem, 'and tells nobody about anything else: ' + r.problem);

  // next to its own scan
  S.w(path.join(S.steamDir, 'steamapps', 'appmanifest_1551360.acf'), '"AppState"\n{\n"appid" "1551360"\n"name" "Forza Horizon 5"\n}'); await call('vault:update-config', { folders: [S.D('Games')] });
  await call('vault:scan'); await get(); ok(v('fh/fh5').length === 1 && v('fh/fh5')[0].steam && v('fh/fh4').length === 1 && !v('fh/fh4')[0].lode, 'what a scan finds as well is there once: ' + R.versions.map((x) => x.gameId).join());
  list[1] = { ...list[1], pc: false }; await call('series-have', list); await get(); ok(!v('fh/fh5').length && own('fh/fh5'), "a game you uninstalled since the scan isn't installed any more");
  await call('vault:update-config', { folders: [] }); await call('vault:scan'); await get(); const p = v('mk/mk2')[0].path; await call('vault:remove-version', p); await get(); ok(!v('mk/mk2').length, 'one can be removed'); await call('series-have', [...list]); await get(); ok(!v('mk/mk2').length, 'for good');
  const lf = path.join(S.data, 'vault', 'library.json'), lib = JSON.parse(fs.readFileSync(lf, 'utf8')); lib.matched.push({ path: 'steam://rungameid/1262560', gameId: 'nfs/payback', platform: 'pc', steam: { appid: '1262560', name: 'Need for Speed Most Wanted' } }); S.w(lf, lib);
  await S.start(); await get(); ok(v('nfs/mw2012').length === 1 && !v('nfs/payback').length, 'a scan from before a correction is put right'); ok(v('fh/fh4').length === 1 && own('fh/fh6'), 'the next start knows them at once');

  // covers for the rest
  ok(await call('vault:art', 'fh/fh1') === null, 'no covers are looked up without SteamGridDB'); S.conn('sgdb', { key: 'k' }); await S.start();
  S.web.art = { 'id 8': 8, 'id 22': 22 }; const hits = { 'Forza Horizon': [{ id: 7, name: 'Forza Horizon 3', release_date: 1474329600 }, { id: 8, name: 'Forza Horizon', release_date: 1350950400 }], DOOM: [{ id: 21, name: 'DOOM', release_date: 1463097600 }, { id: 22, name: 'DOOM', release_date: 755395200 }], 'Forza Horizon 2': [{ id: 9, name: 'Completely Different', release_date: 1 }] }, was = global.fetch;
  global.fetch = async (u, o) => { const m = decodeURIComponent(String(u)).match(/autocomplete\/(.+)$/); if (!m) return was(u, o); S.web.asked.push(new URL(String(u))); return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ success: true, data: hits[m[1]] || [] }) }; };
  const a = await call('vault:art', 'fh/fh1'); ok(a && /grid\/8\.png/.test(a.cover) && /hero\/8\.png/.test(a.hero), 'the others get theirs from SteamGridDB, the game with exactly that name: ' + JSON.stringify(a));
  const st = await call('vault:state'), doom = st.catalog.series.find((s) => s.id === 'doom').games.find((x) => x.year === 1993 && /^doom$/i.test(x.title.replace(/\s*\(.*\)$/, ''))); ok(!doom || /grid\/22\./.test((await call('vault:art', 'doom/' + doom.id) || {}).cover), 'and of that year');
  ok(await call('vault:art', 'fh/fh2') === null, 'rather none than a wrong one'); const n = S.web.asked.length; await call('vault:art', 'fh/fh1'); await call('vault:art', 'fh/fh2'); ok(S.web.asked.length === n, "it isn't asked twice"); ok(await call('vault:art', 'x/../y') === null, 'only for games of the series');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
