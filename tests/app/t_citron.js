// The Switch games of Citron and the emulators like it: read from the emulator's own settings, with its play time, and started in it.
const fs = require('fs'), path = require('path');
const S = require('./stage')('citron', { AM_ROMS_DELAY: '10', AM_ROMS_MS: '999999' }), { w, until, sleep, call } = S;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const same = (a, b) => path.resolve(String(a)).toLowerCase() === path.resolve(String(b)).toLowerCase(), C = (...p) => S.at('home', 'Desktop', 'Apps', 'Citron 0.6', ...p);
const A = '0100000000010000', B = '0100AAAA00002000', X = '0100BBBB00004000', T = '0100CCCC00006000';
const ini = (dirs) => '[UI]\r\nPaths\\gamedirs\\size=' + dirs.length + '\r\n' + dirs.map(([p, deep], i) => `Paths\\gamedirs\\${i + 1}\\path=${p}\r\nPaths\\gamedirs\\${i + 1}\\deep_scan\\default=${!deep}\r\nPaths\\gamedirs\\${i + 1}\\deep_scan=${deep}\r\n`).join('');
/** An .nsp with nothing in it but its list of files, one of them the ticket with the game's number. */
const nsp = (names) => { const t = Buffer.from(names.join('\0') + '\0'), h = Buffer.alloc(16 + names.length * 24); h.write('PFS0', 0, 'latin1'); h.writeUInt32LE(names.length, 4); h.writeUInt32LE(t.length, 8); let at = 0; names.forEach((n, i) => { h.writeUInt32LE(at, 16 + i * 24 + 16); at += n.length + 1; }); return Buffer.concat([h, t]); };
const time = (l) => { const b = Buffer.alloc(l.length * 16); l.forEach(([id, s], i) => { b.writeBigUInt64LE(BigInt('0x' + id), i * 16); b.writeBigUInt64LE(BigInt(s), i * 16 + 8); }); return b; };
(async () => {
  const slash = (p) => p.replace(/\\/g, '/'), games = S.D('switch games'), exe = w(C('citron.exe'));
  w(C('user', 'config', 'qt-config.ini'), ini([['SDMC', false], ['UserNAND', false], ['SysNAND', false], [slash(games), false], [slash(S.Q('more')), true]]));
  w(path.join(games, `Star Racer [${A}][v0] (12.3 GB).nsp`)); w(path.join(games, `Moon_Castle [${B}].xci`)); w(path.join(games, `Star Racer [${A.slice(0, -4)}0800][v65536].nsp`)); w(path.join(games, `Star Racer DLC [${A.slice(0, -4)}1001].nsp`)); w(path.join(games, 'readme.txt'));
  w(path.join(games, 'DLC and Updates', `Hidden Thing [${X}].nsp`));
  fs.writeFileSync(path.join(games, 'Ticket.Game.nsp'), nsp(['a.nca', T.toLowerCase() + '0000000000000005.tik'])); fs.writeFileSync(path.join(games, 'Some patch.nsp'), nsp(['a.nca', T.slice(0, -4).toLowerCase() + '68000000000000000005.tik']));
  w(S.Q('more', 'deep', `Deep Sea [${X}].nsp`)); w(S.Q('more', `Star Racer copy [${A}].nsp`));
  fs.mkdirSync(C('user', 'play_time'), { recursive: true }); fs.writeFileSync(C('user', 'play_time', 'u.bin'), time([[A, 7200], [B, 30]]));
  // Citron isn't in a usual place: Windows remembers having started it
  S.registry = (key) => (/MuiCache$/.test(key) ? `\r\n${key}\r\n    ${S.at('gone', 'yuzu.exe')}.FriendlyAppName    REG_SZ    yuzu\r\n    ${exe}.FriendlyAppName    REG_SZ    Citron\r\n    C:\\x\\notepad.exe.ApplicationCompany    REG_SZ    M\r\n` : '');
  S.conn('sgdb', { key: 'k' }); S.web.art = { 'Star Racer': 11, 'Deep Sea': 12 };
  const before = JSON.stringify([games, C()].map((d) => fs.readdirSync(d, { recursive: true }).sort()));

  await S.start();
  let R = {}; const get = async () => (R = await call('roms')), one = (n) => (R.games || []).find((g) => g.name === n) || {}, names = () => (R.games || []).map((g) => g.name).sort().join();
  await until(async () => ((await get()).games || []).length);
  ok(R.on && names() === 'Deep Sea,Moon Castle,Star Racer,Ticket Game', 'the games of its folders, by name, without updates, extras and doubles: ' + names());
  ok(R.systems.length === 1 && R.systems[0].id === 'switch' && R.systems[0].name === 'Nintendo Switch' && R.systems[0].n === 4, 'on the Nintendo Switch');
  ok(!one('Hidden Thing').id, "a folder Citron doesn't look into is left alone");
  ok(R.sw && R.sw.name === 'Citron' && R.sw.n === 4 && same(R.sw.exe, exe), 'it says which emulator: ' + JSON.stringify(R.sw && [R.sw.name, R.sw.n]));
  const star = one('Star Racer'), id = star.id; ok(id === 'switch/' + A, 'a game goes by its number, so renaming its file loses nothing: ' + id);
  ok(R.play[id].secs === 7200 && star.played, 'with the time you played it in Citron');
  await until(async () => (await get()).art && R.art[id]); ok(/\/thumb\/11\.jpg$/.test(R.art[id].thumb) && /\/hero\/11\.png$/.test(R.art[id].hero), 'its cover comes from SteamGridDB: ' + JSON.stringify(R.art[id])); ok(!R.art[one('Moon Castle').id], 'one it does not know has none');
  ok(S.web.asked.filter((u) => /steamgriddb/.test(u.hostname)).every((u) => !/0100|\.nsp|D%3A/i.test(u.href)), 'only names are asked');

  let more = await call('rom-more', id); ok(more.runs === 'Citron' && same(more.where || S.D('switch games'), games), 'its page says what it runs in: ' + more.runs);
  await call('rom-play', id); const l = S.launched.pop() || {}; ok(same(l.cmd, exe) && l.args[0] === '-f' && l.args[1] === '-g' && same(l.args[2], path.join(games, `Star Racer [${A}][v0] (12.3 GB).nsp`)) && l.args.length === 3 && same(l.cwd, C()), 'Play starts it in Citron, full screen: ' + (l.args || []).slice(0, 2));
  await sleep(30); await get(); ok(R.playing.includes(id), 'it shows as playing');
  fs.writeFileSync(C('user', 'play_time', 'u.bin'), time([[A, 9000], [B, 30]])); for (const c of S.children) c.emit('exit', 0);
  await until(async () => (await get()).play[id].secs === 9000); ok(!R.playing.length && R.play[id].secs === 9000 && R.play[id].last >= S.now() - 60, "and Citron's own count is read again afterwards: " + R.play[id].secs);
  ok(JSON.stringify([games, C()].map((d) => fs.readdirSync(d, { recursive: true }).sort())) === before, 'nothing in those folders was changed');

  fs.writeFileSync(S.flag, '1'); await sleep(80); await call('roms-look'); await get(); ok(one('Deep Sea').id && one('Star Racer').id, "a drive that isn't answering doesn't lose its games"); fs.unlinkSync(S.flag); await sleep(80);
  const asks = S.registry; let n = 0; S.registry = (k) => { n++; return asks(k); }; await call('roms-look'); ok(!n, "once it's found, it isn't searched for again"); S.registry = asks;
  fs.unlinkSync(path.join(games, `Moon_Castle [${B}].xci`)); await call('roms-look'); await get(); ok(!one('Moon Castle').id && one('Deep Sea').id, 'a deleted game goes');
  await S.start({ AM_ROMS_DELAY: '999999' }); await get(); ok(R.games.length === 3 && R.play[id].secs === 9000, 'the next start knows them at once');

  // next to ES-DE
  const es = (...p) => S.at('home', 'ES-DE', ...p), rom = w(es('ROMs', 'switch', 'Es One.nsp')); w(es('ROMs', 'switch', `Star Racer [${A}].xci`)); w(es('ROMs', 'snes', 'Old.sfc'));
  w(es('settings', 'es_settings.xml'), `<string name="ROMDirectory" value="${es('ROMs')}" />`);
  w(es('resources', 'systems', 'windows', 'es_systems.xml'), `<systemList><system><name>snes</name><fullname>SNES</fullname><path>%ROMPATH%\\snes</path><extension>.sfc</extension><command label="x">%EMULATOR_NO% %ROM%</command></system><system><name>switch</name><fullname>Nintendo Switch</fullname><path>%ROMPATH%\\switch</path><extension>.nsp .xci</extension><command label="Ryujinx (Standalone)">%EMULATOR_RYUJINX% %ROM%</command></system></systemList>`);
  await call('roms-look'); await get(); ok(R.systems.map((s) => s.id + s.n).sort().join() === 'snes1,switch4' && R.games.filter((g) => /Star Racer/.test(g.name)).length === 1, 'together with ES-DE every game is there once: ' + R.systems.map((s) => s.id + s.n).join());
  more = await call('rom-more', one('Es One').id); ok(more.runs === 'Citron', "ES-DE's Switch games run in Citron, too, if the emulator it wants isn't there: " + more.runs);
  await call('rom-play', one('Es One').id); ok(same(S.launched.pop().args[2], rom), 'and start in it');
  await call('prefs-set', { esde: false }); await get(); ok(R.on && !one('Old').id && one('Deep Sea').id, "without ES-DE's games, the Switch ones stay"); await until(async () => (await get()).games.length === 3); ok(R.games.length === 3 && one('Star Racer').id, 'all of them');
  await call('prefs-set', { switchGames: false }); await get(); ok(!R.on && !R.games.length, 'and they can be switched off');
  await call('prefs-set', { esde: true }); await until(async () => (await get()).games.length); ok(one('Old').id && !one('Deep Sea').id, 'by themselves as well'); await call('prefs-set', { switchGames: true }); await until(async () => one('Deep Sea').id || !(await get()));

  // you can point to it yourself
  fs.rmSync(es(), { recursive: true }); S.registry = null; await S.start({ AM_ROMS_DELAY: '10' }); await until(async () => !(await get()).games.length, 4000); fs.renameSync(C(), S.D('Eden')); fs.renameSync(S.D('Eden', 'citron.exe'), S.D('Eden', 'eden.exe'));
  await call('roms-look'); await get(); ok(!R.games.length && !R.sw, "without it, there's nothing: " + names());
  const lists = process.env.LODESTAR_PC_LISTS; let peeked = 0; S.registry = () => { peeked++; return ''; }; delete process.env.LODESTAR_PC_LISTS; await call('roms-look'); process.env.LODESTAR_PC_LISTS = lists; S.registry = null; ok(!peeked, 'a test with a pretend Steam never searches the real PC');
  S.picks = w(S.D('other', 'thing.exe')); let bad = ''; try { await call('switch-pick'); } catch (e) { bad = e.message; } ok(/Citron/.test(bad), 'another program is turned down: ' + bad);
  S.picks = S.D('Eden', 'eden.exe'); await call('switch-pick'); await get(); ok(R.sw && R.sw.name === 'Eden' && R.games.length === 3, 'you can choose it yourself, and those like Citron work the same: ' + names());
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
