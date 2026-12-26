// The emulated games of ES-DE: read from its folder, with their art, and started in the emulator it would use. Its files are only read.
const fs = require('fs'), path = require('path');
const S = require('./stage')('roms', { AM_ROMS_DELAY: '10', AM_ROMS_MS: '999999' }), { w, until, sleep, call } = S;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const es = (...p) => S.at('home', 'ES-DE', ...p), rom = (...p) => es('ROMs_ALL', ...p), same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const sys = (id, name, ext, cmds) => `<system><name>${id}</name><fullname>${name}</fullname><path>%ROMPATH%\\${id}</path><extension>${ext}</extension>${cmds.map(([l, c]) => `<command label="${l}">${c}</command>`).join('')}<platform>${id}</platform></system>`;
const RA = '%EMULATOR_RETROARCH% -L %CORE_RETROARCH%\\', rule = (n, ...at) => `<emulator name="${n}"><rule type="systempath"><entry>${n.toLowerCase()}-nowhere.exe</entry></rule><rule type="staticpath">${at.map((a) => `<entry>${a}</entry>`).join('')}</rule></emulator>`;
const list = (id, inner, head = '') => w(es('gamelists', id, 'gamelist.xml'), `<?xml version="1.0"?>\n${head}<gameList>${inner}</gameList>`);
const game = (p, name, more = '') => `<game><path>./${p}</path><name>${name}</name>${more}</game>`;
(async () => {
  w(es('settings', 'es_settings.xml'), `<?xml version="1.0"?><string name="ROMDirectory" value="${es('ROMs_ALL')}" /><string name="MediaDirectory" value="" />`);
  w(es('resources', 'systems', 'windows', 'es_systems.xml'), `<systemList>${[
    sys('snes', 'Nintendo SNES (Super Nintendo)', '.sfc .SFC .zip .ZIP', [['Snes9x - Current', RA + 'snes9x_libretro.dll %ROM%'], ['bsnes', RA + 'bsnes_libretro.dll %ROM%'], ['Gone (Standalone)', '%EMULATOR_GONE% %ROM%']]),
    sys('psx', 'Sony PlayStation', '.bin .chd .cue .m3u', [['DuckStation (Standalone)', '%EMULATOR_DUCK% -batch %ROM%']]),
    sys('xbox360', 'Microsoft Xbox 360', '. .iso .xex', [['xenia (Standalone)', '%STARTDIR%=%EMUDIR% %EMULATOR_XENIA% %ROM%']]),
    sys('ps3', 'Sony PlayStation 3', '.lnk .ps3', [['RPCS3 Shortcut (Standalone)', '%HIDEWINDOW% %ESCAPESPECIALS% %EMULATOR_OS-SHELL% /C %ROM%'], ['RPCS3 Game Serial (Standalone)', '%EMULATOR_RPCS3% --no-gui %RPCS3_GAMEID%:%INJECT%=%BASENAME%.ps3'], ['RPCS3 Directory (Standalone)', '%EMULATOR_RPCS3% --no-gui %ROM%']]),
    sys('arcade', 'Arcade', '.zip', [['MAME (Standalone)', '%HIDEWINDOW% %STARTDIR%=%EMUDIR% %EMULATOR_GONE% -rompath %GAMEDIR%\\;%ROMPATH%\\arcade %BASENAME%']]),
    sys('nds', 'Nintendo DS', '.nds', [['melonDS', RA + 'melonds_libretro.dll %ROM%']]),
  ].join('')}</systemList>`);
  w(es('resources', 'systems', 'windows', 'es_find_rules.xml'), `<ruleList>${rule('RETROARCH', 'C:\\nowhere\\retroarch.exe', '%ESPATH%\\Emulators\\RetroArch-Win64\\retroarch.exe')}<core name="RETROARCH"><rule type="corepath"><entry>%EMUPATH%\\cores</entry></rule></core>${rule('DUCK', '%ESPATH%\\Emulators\\duck\\duckstation*.exe')}${rule('XENIA', '%ESPATH%\\Emulators\\xenia\\xenia.exe')}${rule('RPCS3', '%ESPATH%\\Emulators\\RPCS3\\rpcs3.exe')}${rule('GONE', '%ESPATH%\\Emulators\\gone.exe')}</ruleList>`);
  const ra = w(es('Emulators', 'RetroArch-Win64', 'retroarch.exe')), xenia = w(es('Emulators', 'xenia', 'xenia.exe')), duck = w(es('Emulators', 'duck', 'duckstation-qt-x64.exe')), rpcs3 = w(es('Emulators', 'RPCS3', 'rpcs3.exe'));
  for (const c of ['snes9x', 'bsnes']) w(es('Emulators', 'RetroArch-Win64', 'cores', c + '_libretro.dll'));
  // Super Nintendo: with art and texts, one nobody scraped, a hidden one, one that's gone, and things that aren't games
  for (const f of ['Star & Moon (USA).zip', 'Unscraped Quest (Europe) [!].sfc', 'Secret.zip', 'metadata.txt', '[BIOS] Super Thing (World).sfc', 'RPGs/Deep One.zip', 'media/Not a game.zip']) w(rom('snes', f));
  list('snes', game('Star &amp; Moon (USA).zip', 'Star &amp; Moon', '<desc>Fly to the &quot;moon&quot;.</desc><rating>0.8</rating><releasedate>19940320T000000</releasedate><developer>Dev Co</developer><publisher>Pub Co</publisher><genre>Platform, Role-Playing</genre><players>1-2</players><playcount>3</playcount><lastplayed>20250402T214418</lastplayed><favorite>true</favorite>')
    + game('Secret.zip', 'Secret', '<hidden>true</hidden>') + game('Gone.zip', 'Gone') + game('RPGs/Deep One.zip', 'Deep One', '<altemulator>bsnes</altemulator>'));
  for (const [k, e] of [['covers', 'png'], ['fanart', 'jpg'], ['marquees', 'png'], ['screenshots', 'png'], ['videos', 'mp4'], ['manuals', 'pdf']]) w(es('downloaded_media', 'snes', k, 'Star & Moon (USA).' + e));
  w(es('downloaded_media', 'snes', 'covers', 'RPGs', 'Deep One.jpg'));
  // discs, extracted games, folders that are games, shortcuts
  for (const f of ['Racer.cue', 'Racer.bin', 'Epic (Disc 1).chd', 'Epic (Disc 2).chd', 'Epic.m3u']) w(rom('psx', f));
  w(rom('xbox360', 'Big Game (USA)', 'Big.xex')); w(rom('xbox360', 'Big Game (USA)', 'data', 'junk.iso')); w(rom('xbox360', 'Other Game', 'default.xex')); w(rom('xbox360', 'Other Game', 'extra.xex')); w(rom('xbox360', 'Other Game', 'nothing')); w(es('downloaded_media', 'xbox360', 'covers', 'Big Game (USA).png'));
  list('xbox360', '<folder><path>./Big Game (USA)</path><name>Big Game</name><folderlink>Big.xex</folderlink></folder>');
  w(rom('ps3', 'Dir Game.ps3', 'PS3_GAME', 'x')); w(rom('ps3', 'Short.lnk')); w(rom('ps3', 'Serial.ps3'), 'BLUS30001\r\n');
  list('ps3', game('Serial.ps3', 'Serial', '<altemulator>RPCS3 Game Serial (Standalone)</altemulator>') + game('Dir Game.ps3', 'Dir Game'), '<alternativeEmulator><label>RPCS3 Directory (Standalone)</label></alternativeEmulator>\n');
  w(rom('arcade', 'pac.zip')); w(rom('nds', 'Touch.nds')); w(rom('snes2', 'x.zip')); fs.mkdirSync(rom('gba'), { recursive: true });
  const before = JSON.stringify(fs.readdirSync(es(), { recursive: true }).sort());

  await S.start();
  ok(S.switches.includes('disable-accelerated-video-encode'), 'videos: the encoder that crashes some graphics drivers is off');
  let R = {}; const get = async () => (R = await call('roms')), one = (n) => R.games.find((g) => g.name === n) || {};
  await until(async () => (await get()).games.length);
  ok(R.on && same(R.dir, es()), 'ES-DE is found by itself');
  ok(R.systems.map((s) => `${s.id}:${s.n}`).sort().join() === 'arcade:1,nds:1,ps3:3,psx:2,snes:3,xbox360:2', 'its consoles, only those with games: ' + R.systems.map((s) => `${s.id}:${s.n}`).join());
  const star = one('Star & Moon');
  ok(star.id === 'snes/Star & Moon (USA).zip' && star.sys === 'snes', 'a game with the name ES-DE gives it');
  ok(JSON.stringify(star.tags) === '["Platformer","RPG"]' && JSON.stringify(star.can) === '["single","couch"]' && star.year === 1994 && star.last === Math.floor(new Date(2025, 3, 2, 21, 44, 18) / 1000), 'genres in the words of the filters, players, year and when you played it there: ' + JSON.stringify([star.tags, star.can, star.year]));
  ok(['cover', 'hero', 'logo', 'shot', 'video'].every((k) => star.pic[k]) && /snes\/covers\/Star%20&%20Moon%20\(USA\)\.png$/.test(R.media + star.pic.cover), 'its pictures: ' + R.media.slice(-20) + star.pic.cover);
  ok(one('Unscraped Quest').id && !one('Unscraped Quest').pic, 'one ES-DE knows nothing about is there by the name of its file');
  ok(!one('Secret').id && !one('Gone').id && !one('metadata').id && R.games.filter((g) => g.sys === 'snes').length === 3 && !one('Not a game').id, 'without hidden ones, deleted ones and files that are no games');
  ok(one('Deep One').pic && one('Deep One').id === 'snes/RPGs/Deep One.zip', 'folders within a console count, too');
  ok(one('Racer').id === 'psx/Racer.cue' && one('Epic').id === 'psx/Epic.m3u', 'a game of several files is one game');
  ok(one('Big Game').id === 'xbox360/Big Game (USA)/Big.xex' && one('Big Game').pic.cover && one('Other Game').id === 'xbox360/Other Game/default.xex', 'and so is an extracted one');
  ok(one('Dir Game').id === 'ps3/Dir Game.ps3', 'a folder can be a game');

  const more = await call('rom-more', star.id);
  ok(more.text === 'Fly to the "moon".' && more.dev === 'Dev Co' && more.pub === 'Pub Co' && more.manual === true, 'its page gets the description, who made it and that it has a manual');
  ok(more.runs === 'Snes9x - Current' && JSON.stringify(more.with) === '["Snes9x - Current","bsnes"]', 'what it runs in, and what else is installed: ' + JSON.stringify(more.with));
  ok((await call('rom-more', 'snes/../../settings/es_settings.xml')) === null, 'nothing outside of the list');

  const go = async (n, w2) => { S.launched.length = 0; await call('rom-play', one(n).id, w2); return S.launched[0] || {}; };
  let l = await go('Star & Moon');
  ok(same(l.cmd, ra) && l.args[0] === '-L' && same(l.args[1], es('Emulators', 'RetroArch-Win64', 'cores', 'snes9x_libretro.dll')) && same(l.args[2], rom('snes', 'Star & Moon (USA).zip')) && l.args.length === 3, 'it starts in RetroArch with the right core');
  l = await go('Deep One'); ok(/bsnes_libretro/.test(l.args[1]), 'or in the one you chose in ES-DE for this game');
  l = await go('Epic'); ok(same(l.cmd, duck) && l.args[0] === '-batch' && same(l.args[1], rom('psx', 'Epic.m3u')), "an emulator's name may differ from version to version");
  l = await go('Big Game'); ok(same(l.cmd, xenia) && same(l.cwd, es('Emulators', 'xenia')) && same(l.args[0], rom('xbox360', 'Big Game (USA)', 'Big.xex')) && l.args.length === 1, 'the folder it starts in');
  l = await go('Dir Game'); ok(same(l.cmd, rpcs3) && l.args[0] === '--no-gui' && same(l.args[1], rom('ps3', 'Dir Game.ps3')), 'or the one you chose for the console');
  l = await go('Serial'); ok(l.args[1] === '%RPCS3_GAMEID%:BLUS30001', 'what is in a file can be part of the command: ' + l.args[1]);
  S.launched.length = 0; S.app().opened.length = 0; await call('rom-play', one('Short').id); ok(!S.launched.length && same(S.app().opened[0], rom('ps3', 'Short.lnk')), 'a shortcut is simply opened');
  const err = async (n) => { try { await call('rom-play', one(n).id); return ''; } catch (e) { return e.message; } };
  const no = await err('pac'); ok(/Arcade/.test(no) && /MAME/.test(no), 'without an emulator it says which one is missing: ' + no);
  const core = await err('Touch'); ok(/melonDS/.test(core) && /RetroArch/.test(core), 'or which core: ' + core);
  l = await go('Star & Moon', 'bsnes'); ok(/bsnes/.test(l.args[1]), 'you can choose another one on its page'); l = await go('Star & Moon'); ok(/bsnes/.test(l.args[1]) && (await call('rom-more', star.id)).runs === 'bsnes', 'and it stays with that');

  // playtime
  await sleep(50); await get(); ok(R.playing.includes(star.id), 'it shows as playing now');
  for (const c of S.children) c.emit('exit', 0); await sleep(50); await get();
  ok(!R.playing.length && R.play[star.id].last >= S.now() - 60, 'until you close it, and Lodestar remembers when that was');
  await call('rom-open', star.id, 'manual'); ok(/manuals.*\.pdf$/.test(S.app().opened.pop()), 'its manual opens'); await call('rom-open', star.id); ok(same(S.app().shown.pop(), rom('snes', 'Star & Moon (USA).zip')), 'and its folder');
  const small = await call('roms', R.rev); ok(!small.games && small.rev === R.rev, "a list the window has already isn't sent again");
  ok(JSON.stringify(fs.readdirSync(es(), { recursive: true }).sort()) === before, "nothing in ES-DE's folder was changed");
  ok((await call('library')).games.every((g) => g.source !== 'rom'), "the achievements pages aren't filled with them");

  // later
  w(rom('snes', 'New One.zip')); await call('roms-look'); await get(); ok(one('New One').id, 'a new game is there after looking again');
  await S.start({ AM_ROMS_DELAY: '999999' }); await get(); ok(R.games.length > 10 && one('Star & Moon').pic && (await call('rom-more', star.id)).dev === 'Dev Co', 'the next start knows them at once');
  await call('prefs-set', { esde: false }); await get(); ok(!R.on && !R.games.length, 'it can be switched off'); await call('prefs-set', { esde: true }); await until(async () => (await get()).games.length); ok(R.games.length > 10, 'and on again');
  fs.renameSync(es(), S.at('elsewhere')); await call('roms-look'); await get(); ok(R.on && !R.games.length && !R.dir, 'with ES-DE gone, so are its games');
  const s = fs.readFileSync(S.at('elsewhere', 'settings', 'es_settings.xml'), 'utf8'); fs.writeFileSync(S.at('elsewhere', 'settings', 'es_settings.xml'), s.replace(es('ROMs_ALL'), S.at('elsewhere', 'ROMs_ALL')));
  S.picks = S.at('elsewhere'); await call('roms-pick'); await get(); ok(R.games.length > 10 && same(R.dir, S.at('elsewhere')), 'you can point to its folder yourself');
  S.picks = S.at('home'); let bad = ''; try { await call('roms-pick'); } catch (e) { bad = e.message; } await get(); ok(/ES-DE/.test(bad) && R.games.length > 10, 'one without ES-DE is turned down: ' + bad);
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
