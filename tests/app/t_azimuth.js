// Azimuth runs Forza games made for the Xbox One. Lodestar lists what was added to it, starts each game by itself, and counts the right one's time.
const fs = require('fs'), path = require('path');
const S = require('./stage')('azimuth', { AM_ROMS_DELAY: '999999' }), { call, D, Q, w, until } = S;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
process.env.LODESTAR_VAULT_NO_XBOX = '1';
const FF = 'Forza Horizon 2 Presents Fast & Furious';
const game = (dir) => { w(path.join(dir, 'era.vbi')); fs.mkdirSync(path.join(dir, 'Mount'), { recursive: true }); return dir; };
const ini = (l) => Buffer.from('\ufeff[launcher]\r\ngame=1a96545b\r\n' + l.map(([id, name, folder]) => `[title-${id}]\r\nfolder=${folder}\r\ncontent=\r\nname=${name}\r\nhdr=off\r\n`).join(''), 'utf16le');
(async () => {
  const home = D('Tools', 'azimuth-windows'), az = S.exe(home, 'azimuth.exe'), log = path.join(home, 'data', 'logs', 'azimuth.log');
  const fh2 = game(Q('kill me', '(Forza Horizon 2) Anthem_1.0.0.64', 'Anthem_1.0.0.64_x64__8wekyb3d8bbwe')), ff = game(Q('kill me', '(FH2 F_F) Spire_1.0.0.6', 'Spire_1.0.0.6_x64__8wekyb3d8bbwe'));
  const fm5 = game(D('Games', '(Forza Motorsport 5) Forza_1.0.0.20', 'Forza_1.0.0.20_x64__8wekyb3d8bbwe')), more = game(D('Games', 'New Title')), lost = D('Games', 'Deleted');
  w(log, ''); fs.writeFileSync(path.join(home, 'data', 'azimuth.ini'), ini([['1a96545b', 'Forza Horizon 2', fh2], ['5a9771a4', FF, ff], ['7b35d917', 'Forza Motorsport 5', fm5], ['0badf00d', 'Forza Something New', more], ['e6a362a2', 'Forza Horizon 3', lost]]));
  await S.has([{ name: 'Azimuth', exe: az, dir: home }, { name: 'Forza Horizon 2', exe: az, dir: home }, { name: 'Forza Motorsport 5', exe: az, dir: home, last: 1700000000 }], {}, { 'Forza Motorsport 5': ['cover.jpg'] }); await S.start();
  const games = async () => (await call('found-games')).games, one = (n) => until(async () => (await games()).find((x) => x.name === n), 6000);
  const a = await one(FF), b = await one('Forza Motorsport 5'), c = await one('Forza Something New'), all = await games();
  ok(a && b && c, 'the games in Azimuth are found: ' + all.map((x) => x.name).join(' | '));
  ok(all.filter((x) => x.name === 'Forza Horizon 2').length === 1 && all.find((x) => x.name === 'Forza Horizon 2').root === home, 'one you added to Steam yourself stays that one, not a second card');
  ok(b.root !== home && b.last === 1700000000, 'several shortcuts to one Azimuth are a game each, and keep what Steam knows'); ok(!all.some((x) => x.name === 'Azimuth'), 'Azimuth itself is no game');
  ok(!all.some((x) => /Horizon 3/.test(x.name)), 'one whose folder is gone is not listed');
  const play = (x) => call('play', { type: 'local', root: x.root }).then(() => '', (e) => e.message), last = () => S.launched.pop() || {};
  ok(await play(a) === '', 'Play works'); let l = last(); ok(l.cmd === az && String(l.args) === '--skip-launcher --game=fh2-ff' && l.cwd === home, 'and goes straight into the game: ' + l.args);
  await play(b); ok(String(last().args) === '--skip-launcher --game=fm5', 'each into its own'); await play(c); l = last(); ok(l.cmd === az && !String(l.args || ''), 'one Lodestar has no short name for opens Azimuth itself');
  await play(all.find((x) => x.name === 'Forza Horizon 2')); ok(String(last().args) === '--skip-launcher --game=fh2', 'so does the one from Steam, whose shortcut only opens the menu');
  // which one is being played
  const says = (t) => fs.appendFileSync(log, `100 tid=1 ${t}\n`), on = async () => (await call('library')).playing.sort(), mine = all.find((x) => x.name === 'Forza Horizon 2');
  S.running.push('azimuth.exe'); S.where = { 'azimuth.exe': az }; says('session A began: Azimuth 1.0.4'); await S.sleep(500);
  ok(!(await on()).length, "while Azimuth only shows its menu, nothing counts as played");
  says(`settings: v-sync on, HDR off; game folder ${ff}, from its title's section in ${home}\\data\\azimuth.ini`);
  ok(await until(async () => (await on()).join() === a.root), 'then the game that runs does, and no other: ' + (await on()).map((x) => path.basename(x)));
  says('session ended: the game window was closed, after 9 frames'); ok(await until(async () => !(await on()).length), 'until it ends');
  says('session B began: Azimuth 1.0.4'); says(`settings: v-sync on; game folder ${fh2}`); ok(await until(async () => (await on()).join() === mine.root), 'the one from Steam counts, too');
  S.running.length = 0; ok(await until(async () => !(await on()).length), 'and stops when Azimuth is gone, even without a word in its log');
  const t = S.json('settings.json').playtime || {}; ok(t[a.root] && t[mine.root] && !t[b.root], 'the time went to the right games');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
