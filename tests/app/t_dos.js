// Old games: a DOS program is found, named and started through DOSBox, a game that only has a .bat too, and the time counts.
const fs = require('fs'), path = require('path');
const S = require('./stage')('dos', { AM_ROMS_DELAY: '999999' }), { call, D, w, until } = S;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
process.env.LODESTAR_VAULT_NO_XBOX = '1';
const prog = (kind, ...p) => { const b = Buffer.alloc(60000); b.write('MZ'); b.writeUInt16LE(118, 4); b.writeUInt16LE(4, 8); b.writeUInt32LE(0x80, 0x3c); b.write(kind, 0x80, 'latin1'); const f = path.join(...p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, b); return f; };
(async () => {
  const root = D('Games', 'The_Need_for_Speed_DOS_RIP_EN'), g = path.join(root, 'Game Files'), tnfs = prog('LE\0\0', g, 'TNFS.EXE'); prog('LE\0\0', g, 'DOS4GW.EXE'); prog('LE\0\0', g, 'NFSSOUND.exe'); w(path.join(g, 'NFS.BAT'), 'TNFS\r\n');
  const bat = w(D('Games', 'Moon Sweepers', 'Run Me!.bat'), 'java -jar game.jar'); w(D('Games', 'Moon Sweepers', 'game.jar'));
  w(D('Games', 'Backup Scripts', 'install_all.bat'), 'x'); prog('PE\0\0', D('Games', 'Some Tool'), 'abc.exe');
  // a look before this version took the folder for no game
  const at = Math.floor(fs.statSync(root).mtimeMs / 1000) - 864000; fs.utimesSync(root, at, at);
  w(path.join(S.data, 'found-games.json'), { v: 1, at: Date.now() - 1e6, whole: true, games: [], others: { [path.parse(root).root.toLowerCase()]: { [root.toLowerCase()]: Math.floor(fs.statSync(root).mtimeMs) } }, stuck: {}, gone: [] });
  await S.has([]); await S.start();
  const games = async () => (await call('found-games')).games, one = (n) => until(async () => (await games()).find((x) => x.name === n), 6000);
  const t = await one('The Need for Speed'); ok(t && t.root === root, 'a DOS game is found, also when an earlier version passed it by, and has a clean name: ' + (await games()).map((x) => x.name).join(' | '));
  ok(await one('Moon Sweepers'), 'and one that only has a .bat to start it'); ok(!(await games()).some((x) => /Backup|Tool/.test(x.name)), 'but not any folder with a script or a program');
  const play = (r) => call('play', { type: 'local', root: r }).then(() => '', (e) => e.message);
  const no = await play(root); ok(/DOS/.test(no) && /DOSBox/.test(no) && !S.launched.length, 'without DOSBox it says what is missing: ' + no);
  const box = S.exe(process.env.LOCALAPPDATA, 'Programs', 'DOSBox Staging', 'dosbox.exe');
  ok(await play(root) === '', 'with it, it starts'); const l = S.launched.pop() || {}; ok(l.cmd === box && String(l.args).startsWith(`"${tnfs}"`) && l.cwd === g, 'through DOSBox, with its own program: ' + l.args);
  const secs = async () => ((S.json('settings.json').playtime || {})[root] || {}); ok(await until(async () => (await call('library')).playing.includes(root)), 'it counts as being played while DOSBox runs');
  S.children.at(-1).emit('exit', 0); ok(await until(async () => !(await call('library')).playing.includes(root)) && (await secs()).last > 0, 'and no longer once you close it');
  ok(await play(D('Games', 'Moon Sweepers')) === '' && S.app().opened.includes(bat), 'the .bat is started by Windows');
  S.picks = path.join(g, 'NFS.BAT'); await call('play', { type: 'local', root }, true); ok(String(S.launched.pop().args).startsWith(`"${S.picks}"`), 'you can choose a .bat yourself');
  const { isDos } = require('../../disk/dos'); ok(await isDos(path.join(g, 'NFS.BAT')) && await isDos(tnfs) && !(await isDos(bat)) && !(await isDos(D('Games', 'Some Tool', 'abc.exe'))) && !(await isDos(S.exe(D('Broken', 'x.exe')))), 'a .bat that starts a DOS program goes there too, a Windows one does not');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
