// Save backups in the whole program: which games have which saves, when they're copied, and what the window can ask for.
const fs = require('fs'), path = require('path');
const S = require('./stage')('keeper', { AM_ROMS_DELAY: '10', AM_ROMS_MS: '999999', AM_SAVES_AFTER_MS: '30', AM_SAVES_AGAIN_MS: '60', AM_SAVES_ROUND_MS: '999999', AM_SAVES_LEAST: '1', AM_STEAM_RUN_MS: '999999' }), { w, until, sleep, call, at } = S;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const fails = async (f) => { try { await f(); return ''; } catch (e) { return e.message; } }, r = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
const LIST = `---\n"Star Racer":\n  files:\n    "<base>/saves":\n      tags:\n        - save\n    <winDocuments>/Star Racer:\n      tags:\n        - save\n  steam:\n    id: 900\nSteam Thing:\n  files:\n    <winLocalAppData>Low/Thing/save.dat:\n      tags:\n        - save\n    <winAppData>/<osUserName>/thing:\n      tags:\n        - save\n  steam:\n    id: 22\n`;
const old = (p, c) => { w(p, c); fs.utimesSync(p, new Date(2025, 0, 1), new Date(2025, 0, 1)); return p; };
(async () => {
  let asked = [], etag = 'W/"1"'; const web = global.fetch;
  global.fetch = async (u, o) => { if (!/ludusavi/.test(String(u))) return web(u, o); asked.push(o.headers); return o.headers['if-none-match'] === etag ? { ok: false, status: 304, headers: { get: () => etag } } : { ok: true, status: 200, headers: { get: (n) => (n === 'etag' ? etag : null) }, text: async () => LIST }; };
  const game = S.D('Games', 'Star Racer'), exe = S.exe(game, 'StarRacer.exe'); S.emu(game, 900); S.saves(900, { A1: 5 });
  old(at('appdata', 'GSE Saves', '900', 'remote', 'cloud.sav'), 'CLOUD'); old(path.join(game, 'saves', 'a.sav'), 'A1'); old(at('home', 'Documents', 'Star Racer', 'b.sav'), 'B1');
  w(path.join(S.data, 'library.json'), { 'steam:22': { key: 'steam:22', source: 'steam', gid: '22', appId: '22', name: 'Steam Thing', total: 0, earned: 0, achievements: null, last: 0 } });
  old(at('home', 'AppData', 'LocalLow', 'Thing', 'save.dat'), 'T1');
  w(path.join(S.data, 'settings.json'), { dirs: [S.D('Games')], prefs: {} });
  // an emulator from ES-DE
  const es = (...p) => at('home', 'ES-DE', ...p);
  w(es('settings', 'es_settings.xml'), `<string name="ROMDirectory" value="${es('ROMs_ALL')}" /><string name="MediaDirectory" value="" />`);
  w(es('resources', 'systems', 'windows', 'es_systems.xml'), `<systemList><system><name>snes</name><fullname>SNES</fullname><path>%ROMPATH%\\snes</path><extension>.sfc</extension><command label="Snes9x">%EMULATOR_RETROARCH% -L %CORE_RETROARCH%\\snes9x_libretro.dll %ROM%</command><platform>snes</platform></system></systemList>`);
  w(es('resources', 'systems', 'windows', 'es_find_rules.xml'), `<ruleList><emulator name="RETROARCH"><rule type="staticpath"><entry>%ESPATH%\\Emulators\\RetroArch\\retroarch.exe</entry></rule></emulator><core name="RETROARCH"><rule type="corepath"><entry>%EMUPATH%\\cores</entry></rule></core></ruleList>`);
  const ra = w(es('Emulators', 'RetroArch', 'retroarch.exe')); w(es('Emulators', 'RetroArch', 'cores', 'snes9x_libretro.dll')); w(es('Emulators', 'RetroArch', 'retroarch.cfg'), `savefile_directory = ":\\mine"\nsavestate_directory = "default"\n`);
  w(es('ROMs_ALL', 'snes', 'Moon (USA).sfc')); w(es('ROMs_ALL', 'snes', 'Sun.sfc')); w(es('gamelists', 'snes', 'gamelist.xml'), '<gameList></gameList>'); w(es('ES-DE.exe'));
  old(es('Emulators', 'RetroArch', 'mine', 'Moon (USA).srm'), 'M1'); old(es('Emulators', 'RetroArch', 'states', 'Sun.state'), 'S1');

  await S.start();
  await until(async () => (await call('library')).games.some((g) => g.source === 'local')); const key = (await call('library')).games.find((g) => g.source === 'local').key; await until(async () => (await call('roms')).games.length === 2);
  const dest = at('home', 'Lodestar Backups'); let s = await call('saves');
  ok(!s.on && s.dir === dest && s.games === 0 && !fs.existsSync(dest) && !asked.length, 'off at first: nothing is copied, and nothing is downloaded');
  S.running.push('StarRacer.exe'); await until(async () => (await call('library')).playing.length); S.running.length = 0; await until(async () => !(await call('library')).playing.length); await sleep(150); ok(!fs.existsSync(dest) && !asked.length, 'also after playing');

  ok(await call('saves-now', key) === 'made' && asked.length === 1 && /^Lodestar\//.test(asked[0]['user-agent']) && Object.keys(asked[0]).length === 1, 'by hand it works all the same, and asks for the list with nothing but the version');
  let i = await call('saves', key); ok(i.can && i.versions.length === 1 && i.versions[0].n === 4 && i.versions[0].why === 'asked', "a local game: its folder, Documents, and what its emulator saved: " + (i.versions[0] || {}).n);
  ok(await call('saves-now', key) === 'same' && asked.length === 1, 'nothing new: no second copy, and the list is not fetched again');
  ok(await call('saves-now', 'steam:22') === 'made' && (await call('saves', 'steam:22')).versions[0].n === 1, 'a Steam game that is not installed any more, but left its saves');

  await call('saves-on', true); await until(async () => { s = await call('saves'); return s.swept && !s.running; });
  ok(s.on && s.games === 3 && s.versions === 3, 'turned on, everything is looked at once: ' + s.games + ' ' + JSON.stringify(s.problems));
  old(path.join(game, 'saves', 'a.sav'), 'A2, further on'); S.running.push('StarRacer.exe'); await until(async () => (await call('library')).playing.length); await sleep(80); S.running.length = 0;
  ok(await until(async () => (await call('saves', key)).versions.length === 2) && (await call('saves', key)).versions[0].why === 'played', 'after a game is closed, its saves are copied');

  // back
  const first = (await call('saves', key)).versions[1].file; S.running.push('StarRacer.exe'); await until(async () => (await call('library')).playing.length);
  ok(/running/.test(await fails(() => call('saves-back', key, first))) && r(path.join(game, 'saves', 'a.sav')) === 'A2, further on', "while the game runs, its saves aren't touched"); S.running.length = 0; await until(async () => !(await call('library')).playing.length); await sleep(1200);   // the copy after playing is made first
  old(path.join(game, 'saves', 'a.sav'), 'A3'); ok((await call('saves-back', key, first)).put === 4 && r(path.join(game, 'saves', 'a.sav')) === 'A1', 'going back');
  i = await call('saves', key); ok(i.versions[0].why === 'before' && i.versions[0].keep, 'with a copy of what was there before'); await call('saves-back', key, i.versions[0].file); ok(r(path.join(game, 'saves', 'a.sav')) === 'A3', 'and forward again');
  ok(await fails(() => call('saves-back', key, '../../x.zip')) && await fails(() => call('saves-now', 'local:C:\\nowhere')) && await fails(() => call('saves', 'x')), 'what the window makes up is refused');
  await call('saves-keep', key, first, true); ok((await call('saves', key)).versions.find((v) => v.file === first).keep, 'a version can be kept for good');

  // emulated games
  const moon = 'rom:snes/Moon (USA).sfc'; i = await call('saves', moon); ok(i.emu === 'RetroArch' && i.alone && i.versions.length === 1 && i.versions[0].n === 1, "an emulated game's saves are RetroArch's, wherever it was told to keep them: " + JSON.stringify(i));
  old(es('Emulators', 'RetroArch', 'mine', 'Moon (USA).srm'), 'M2, later'); old(es('Emulators', 'RetroArch', 'states', 'Sun.state'), 'S2, later'); await call('rom-play', 'snes/Moon (USA).sfc'); await sleep(30); S.children[S.children.length - 1].emit('exit', 0);
  ok(await until(async () => (await call('saves', moon)).versions.length === 2), 'and are copied when the emulator is closed');
  await call('saves-back', moon, (await call('saves', moon)).versions[1].file); ok(r(es('Emulators', 'RetroArch', 'mine', 'Moon (USA).srm')) === 'M1' && r(es('Emulators', 'RetroArch', 'states', 'Sun.state')) === 'S2, later', 'one goes back without the others');
  S.running.push('retroarch.exe'); ok(/^retroarch is running/.test(await fails(async () => call('saves-back', moon, (await call('saves', moon)).versions[0].file))), 'not while the emulator is open'); S.running.length = 0;

  // another folder, and another start
  S.picks = S.Q('Safe'); fs.mkdirSync(S.picks, { recursive: true }); const m = await call('saves-dir'); s = await call('saves'); ok(m.moved >= 5 && s.dir === S.Q('Safe', 'Lodestar Backups') && s.games === 3 && fs.readdirSync(dest).length === 3, 'another folder gets a copy of all of them: ' + m.moved);
  await S.start(); await until(async () => (await call('library')).games.some((g) => g.source === 'local')); s = await call('saves'); ok(s.on && s.games === 3 && asked.length === 1, 'after a new start all of it is still known');
  w(S.flag); await sleep(400); ok(/isn't answering/.test(await fails(() => call('saves-now', key))), "a backup drive that doesn't answer is said to: " + await fails(() => call('saves-now', key))); fs.unlinkSync(S.flag);
  process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
