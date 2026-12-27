// "Add ROMs": files go into the folder of the console you say, in whole games, never over something else, and can be taken back.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const S = require('./stage')('addroms', { AM_ROMS_DELAY: '10', AM_ROMS_MS: '999999' }), { w, until, call, D } = S;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const es = (...p) => S.at('home', 'ES-DE', ...p), rom = (...p) => es('ROMs', ...p), dl = (...p) => D('New', ...p), is = (p) => fs.existsSync(p), read = (p) => fs.readFileSync(p, 'latin1');
const sys = (id, name, ext) => `<system><name>${id}</name><fullname>${name}</fullname><path>%ROMPATH%\\${id}</path><extension>${ext}</extension><command label="Emu">%EMULATOR_EMU% %ROM%</command></system>`;
const TAR = path.join(process.env.SystemRoot, 'System32', 'tar.exe'), zip = (to, dir) => { fs.mkdirSync(path.dirname(to), { recursive: true }); execFileSync(TAR, ['-acf', to, '-C', dir, ...fs.readdirSync(dir)]); return to; };
const image = (at, text, size = 1100000) => { const b = Buffer.alloc(size); if (typeof text === 'number') b.writeUInt32BE(text, at); else b.write(text, at, 'latin1'); return b; };
const raw = (p, b) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, b); return p; };
(async () => {
  w(es('settings', 'es_settings.xml'), `<string name="ROMDirectory" value="${es('ROMs')}" />`);
  w(es('resources', 'systems', 'windows', 'es_systems.xml'), `<systemList>${[sys('snes', 'Super Nintendo', '.sfc .smc .zip .7z'), sys('sfc', 'Super Famicom', '.sfc .smc .zip'), sys('gba', 'Game Boy Advance', '.gba .zip'), sys('n64', 'Nintendo 64', '.z64'), sys('genesis', 'Sega Genesis', '.md .bin .zip'), sys('psx', 'Sony PlayStation', '.cue .bin .chd .iso .m3u .img'),
    sys('gc', 'Nintendo GameCube', '.iso .rvz .m3u'), sys('ps3', 'Sony PlayStation 3', '.ps3'), sys('xbox360', 'Microsoft Xbox 360', '. .iso .xex'), sys('arcade', 'Arcade', '.zip .chd'), sys('dos', 'DOS', '.exe .bat .zip'), sys('switch', 'Nintendo Switch', '.nsp .xci'), sys('desktop', 'Desktop', '.lnk')].join('')}</systemList>`);
  w(es('resources', 'systems', 'windows', 'es_find_rules.xml'), `<ruleList><emulator name="EMU"><rule type="staticpath"><entry>%ESPATH%\\Emulators\\emu.exe</entry></rule></emulator></ruleList>`);
  const emu = w(es('Emulators', 'emu.exe')); w(rom('snes', 'Old One.sfc'), 'OLD'); w(rom('snes', 'Clash.sfc'), 'MINE');
  S.really.add(TAR);
  await S.start(); await until(async () => (await call('roms')).games.length);
  const list = (await call('addroms')).consoles; ok(list.some((c) => c.id === 'gba' && c.n === 0) && list.find((c) => c.id === 'snes').n === 2 && !list.some((c) => c.id === 'desktop'), 'all consoles are offered, also empty ones, but not what is none');
  let L; const look = async (paths, id) => (L = await call('addroms-look', [].concat(paths), id)), it = (n) => L.items.find((x) => x.name === n) || {}, picks = () => L.items.filter((x) => x.state === 'ready').map((x) => x.i);
  const go = async (o = {}) => { await call('addroms-go', { nr: L.nr, picks: picks(), ...o }); return until(async () => { const s = await call('addroms-state'); return !s.busy && s.last; }, 15000); };
  const has = async (id) => (await call('roms')).games.some((g) => g.id === id);

  // simple files
  w(dl('a', 'Star.sfc'), 'STAR'); w(dl('a', 'Old One.sfc'), 'OLD'); w(dl('a', 'Clash.sfc'), 'YOURS'); w(dl('a', 'readme.txt')); w(dl('a', 'Star.srm')); w(dl('a', 'Pocket.gba')); w(dl('a', 'More', 'Moon.smc'), 'MOON'); w(dl('a', 'Old One.smc'), 'other');
  const pk = await call('addroms-peek', [dl('a')]); ok(pk.like[0] === 'snes' && pk.files === 8, 'it has an idea which console it is for, the folder you use first: ' + pk.like);
  await look(dl('a'), 'snes');
  ok(it('Star.sfc').state === 'ready' && it('Moon.smc').state === 'ready' && L.left === 2, 'a folder: its games, also deeper ones, without the rest');
  ok(it('Old One.sfc').state === 'there' && it('Clash.sfc').state === 'no' && /same name/.test(it('Clash.sfc').why), 'one you have is left out, and nothing gets overwritten');
  ok(it('Pocket.gba').state === 'no' && /Game Boy Advance/.test(it('Pocket.gba').why), 'the wrong console is noticed, and the right one named: ' + it('Pocket.gba').why);
  ok(it('Old One.smc').state === 'ask', 'the same game in another format is only a question: ' + it('Old One.smc').why);
  let r = await go(); ok(r.added === 2 && !r.failed.length && read(rom('snes', 'Star.sfc')) === 'STAR' && read(rom('snes', 'Clash.sfc')) === 'MINE' && is(dl('a', 'Star.sfc')), 'copied, and the originals stay');
  ok(await until(() => has('snes/Star.sfc')), 'they are in the Library at once'); ok(!is(rom('snes', '.lodestar-adding')), 'nothing is left behind');
  await call('addroms-undo', r.nr); ok(!is(rom('snes', 'Star.sfc')) && !is(rom('snes', 'Moon.smc')) && is(rom('snes', 'Old One.sfc')) && await until(async () => !(await has('snes/Star.sfc'))), 'Undo takes only those out again');
  await look(dl('a'), 'snes'); r = await go({ move: true }); ok(is(rom('snes', 'Star.sfc')) && !is(dl('a', 'Star.sfc')) && is(dl('a', 'Clash.sfc')), 'moving works, too'); await call('addroms-undo', r.nr); ok(is(dl('a', 'Star.sfc')) && !is(rom('snes', 'Star.sfc')), 'and Undo puts them back where they were');
  await look(dl('a', 'Star.sfc'), 'snes'); const nr = L.nr; await go(); ok(await call('addroms-go', { nr, picks: [0] }).then(() => false, () => true), 'an old list is not used twice');
  await look(rom('snes', 'Star.sfc'), 'snes'); ok(it('Star.sfc').state === 'there', 'one that is in the folder already'); await look(rom('snes', 'Star.sfc'), 'sfc'); ok(it('Star.sfc').state === 'ready', 'can go to another console, if it was in the wrong one');

  // discs
  const cue = (...n) => n.map((x) => `FILE "${x}" BINARY\r\n  TRACK 01 MODE2/2352\r\n`).join('');
  for (const d of [1, 2, 10]) { w(dl('ps', `Epic (Disc ${d}).cue`), cue(`Epic (Disc ${d}).bin`)); w(dl('ps', `Epic (Disc ${d}).bin`), 'D' + d); }
  w(dl('ps', 'Racer.cue'), cue('Racer (Track 1).bin', 'Racer (Track 2).bin')); w(dl('ps', 'Racer (Track 1).bin'), 'T1'); w(dl('ps', 'Racer (Track 2).bin'), 'T2'); w(dl('ps', 'Broken.cue'), cue('Broken.bin')); w(dl('ps', 'Sneaky.cue'), cue('..\\a\\Clash.sfc')); w(dl('ps', 'scph1001.bin'));
  await look(dl('ps'), 'psx');
  ok(it('Racer.cue').n === 3 && L.items.length === 5, 'a disc game is one game, whatever it is made of: ' + L.items.map((x) => x.name).join(' | '));
  ok(it('Broken.cue').state === 'no' && /Broken\.bin/.test(it('Broken.cue').why) && it('Sneaky.cue').state === 'no', 'one with a part missing is not added: ' + it('Broken.cue').why); ok(/BIOS/.test(it('scph1001.bin').why), 'and neither is a BIOS');
  r = await go(); const m3u = rom('psx', 'Epic.m3u', 'Epic.m3u'); ok(r.added === 2 && read(m3u) === 'Epic (Disc 1).cue\nEpic (Disc 2).cue\nEpic (Disc 10).cue\n' && read(rom('psx', 'Epic.m3u', 'Epic (Disc 2).bin')) === 'D2' && is(rom('psx', 'Racer (Track 2).bin')), 'the discs of a game become one, in the right order');
  ok(await until(() => has('psx/Epic.m3u')) && (await call('roms')).games.filter((g) => g.sys === 'psx').length === 2, 'and one card'); await call('rom-play', 'psx/Epic.m3u'); ok([].concat(S.launched.pop().args).includes(m3u), 'Play starts the list of its discs');
  fs.rmSync(rom('psx'), { recursive: true }); await look(dl('ps', 'Racer (Track 2).bin'), 'psx'); ok(L.items.length === 1 && it('Racer.cue').n === 3, 'choosing one part brings the others along');
  raw(dl('Cube.iso'), image(0x1c, 0xc2339f3d)); raw(dl('Station.iso'), image(0x8000, '\x01CD001\x01\0PLAYSTATION')); await look([dl('Cube.iso'), dl('Station.iso')], 'psx'); ok(it('Cube.iso').state === 'ask' && /GameCube/.test(it('Cube.iso').why) && it('Station.iso').state === 'ready', 'a disc for another console is noticed by what is in it: ' + it('Cube.iso').why);
  ok((await call('addroms-peek', [dl('Cube.iso')])).like[0] === 'gc', 'and it can say which one it is');

  // archives
  w(dl('z1', 'Zipped.z64'), 'Z64'); w(dl('z1', 'info.txt')); zip(dl('zips', 'Zipped.zip'), dl('z1')); zip(dl('zips', 'Wrong.zip'), D('New', 'a', 'More')); w(dl('zips', 'Bad.zip'), 'not a zip'); w(dl('zips', 'Big.part1.rar')); zip(dl('zips', 'Discs.7z'.replace('.7z', '.zip')), dl('ps'));
  await look(dl('zips'), 'n64'); ok(it('Zipped.zip').state === 'ready' && /unpacked/.test(it('Zipped.zip').why) && it('Wrong.zip').state === 'no' && it('Bad.zip').state === 'no' && /several parts/.test(it('Big.part1.rar').why), 'archives are looked into: ' + it('Bad.zip').why + ' ' + it('Wrong.zip').why);
  r = await go(); ok(read(rom('n64', 'Zipped.z64')) === 'Z64' && !is(rom('n64', 'Zipped.zip')) && !is(rom('n64', 'info.txt')) && is(dl('zips', 'Zipped.zip')), "and unpacked when the console's emulators can't read them");
  await look(dl('zips', 'Wrong.zip'), 'snes'); r = await go(); ok(is(rom('snes', 'Wrong.zip')), 'when they can, it stays zipped'); await look(dl('zips', 'Discs.zip'), 'psx'); r = await go(); ok(is(rom('psx', 'Epic.m3u', 'Epic (Disc 10).bin')) && is(rom('psx', 'Racer.cue')) && !is(rom('psx', 'scph1001.bin')), 'discs in an archive are put together the same way');
  await look(dl('zips', 'Bad.zip'), 'arcade'); ok(it('Bad.zip').state === 'ready', 'arcade games are zips, and stay as they are');
  w(dl('mame', 'fighter', 'fight.chd')); await look(dl('mame'), 'arcade'); await go(); ok(is(rom('arcade', 'fighter', 'fight.chd')), 'with their discs in folders of their own');

  // folders that are games
  w(dl('dirs', 'Third', 'PS3_GAME', 'USRDIR', 'EBOOT.BIN')); w(dl('dirs', 'Third', 'PS3_DISC.SFB')); w(dl('dirs', 'Box', 'default.xex')); w(dl('dirs', 'Box', 'data', 'a.bin'), 'A');
  await look(dl('dirs'), 'ps3'); ok(it('Third').state === 'ready' && it('Box').state === 'no' && /Xbox 360/.test(it('Box').why), 'a game that is a folder stays one, and is for its console only'); r = await go({ move: true });
  ok(is(rom('ps3', 'Third.ps3', 'PS3_GAME', 'USRDIR', 'EBOOT.BIN')) && !is(dl('dirs', 'Third')) && is(dl('dirs')), 'with the name ES-DE wants, and moved whole'); await call('addroms-undo', r.nr); ok(is(dl('dirs', 'Third', 'PS3_DISC.SFB')) && !is(rom('ps3', 'Third.ps3')), 'and back');
  await look(dl('dirs', 'Box'), 'xbox360'); await go(); ok(read(rom('xbox360', 'Box', 'data', 'a.bin')) === 'A' && await until(() => has('xbox360/Box/default.xex')), 'an Xbox 360 folder, too');
  w(dl('dos', 'Digger', 'DIG.EXE')); w(dl('dos', 'Digger', 'DATA', 'LEVEL.DAT')); await look(dl('dos'), 'dos'); await go(); ok(is(rom('dos', 'Digger', 'DIG.EXE')) && is(rom('dos', 'Digger', 'DATA', 'LEVEL.DAT')), 'a DOS game keeps everything in its folder');
  w(dl('sw', 'Hero [0100000000010000].nsp')); w(dl('sw', 'Hero [0100000000010800][v65536].nsp')); await look(dl('sw'), 'switch'); ok(L.items.filter((x) => x.state === 'ready').length === 1 && /update/.test(L.items.find((x) => x.state === 'no').why), 'a Switch update is no game');

  // stopping, and trouble
  raw(dl('Huge.md'), Buffer.alloc(150e6, 7)); await look(dl('Huge.md'), 'genesis'); await call('addroms-go', { nr: L.nr, picks: [0] }); ok((await call('addroms-state')).busy && await call('addroms-look', [dl('a')], 'snes').then(() => false, () => true), 'one at a time');
  await call('addroms-stop'); r = await until(async () => { const s = await call('addroms-state'); return !s.busy && s.last; }); ok(r.stopped && !r.added && !is(rom('genesis', 'Huge.md')) && !is(rom('genesis', '.lodestar-adding')) && is(dl('Huge.md')), 'stopping leaves no half game');
  w(dl('b', 'Late.sfc')); w(dl('b', 'Fine.sfc')); await look(dl('b'), 'snes'); fs.rmSync(dl('b', 'Late.sfc')); w(rom('snes', 'Other.sfc')); r = await go(); ok(r.added === 1 && r.failed.length === 1 && /isn't there/.test(r.failed[0].why), 'one that fails does not stop the others: ' + r.failed.map((f) => f.why));
  w(dl('b', 'Race.sfc'), 'NEW'); await look(dl('b', 'Race.sfc'), 'snes'); w(rom('snes', 'Race.sfc'), 'FIRST'); r = await go(); ok(!r.added && read(rom('snes', 'Race.sfc')) === 'FIRST', 'not even over a file that came in the meantime');
  await look(dl('b', 'Fine.sfc'), 'sfc'); r = await go(); fs.appendFileSync(rom('sfc', 'Fine.sfc'), 'changed'); const u = await call('addroms-undo', r.nr); ok(u.kept === 1 && is(rom('sfc', 'Fine.sfc')), 'Undo leaves a file that was changed since');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
