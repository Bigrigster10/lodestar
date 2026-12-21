// The Steam games adder and a drive that stops answering, on a pretend drive (LODESTAR_FAKE_DRIVE, see disk/drives.js).
// The rule under test is the same as in tests/app/t_drives.js: a silent drive is never touched from inside Lodestar.
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const H = require('./helpers');
const { ok, eq, throws, waitFor, sleep } = H;

const tmp = H.tmpdir(), drive = path.join(tmp, 'drive'), flag = path.join(tmp, 'silent');
fs.mkdirSync(drive);
Object.assign(process.env, { LODESTAR_FAKE_DRIVE: `${drive}|${flag}`, AM_DRIVE_LATE_MS: '400', AM_DRIVE_FRESH_MS: '120', AM_DRIVE_STALL_MS: '900', AM_DRIVE_PAUSE_MS: '250' });
const silent = async (on) => { if (on) fs.writeFileSync(flag, ''); else fs.rmSync(flag, { force: true }); await sleep(160); };   // past the last answer

// Every look this program itself takes at the drive, and every process it starts for one.
let touched = [], started = [], hangNext = false;
const onDrive = (p) => typeof p === 'string' && (path.resolve(p) + path.sep).toLowerCase().startsWith(drive.toLowerCase() + path.sep);
const CALLS = ['access', 'stat', 'lstat', 'readdir', 'readFile', 'open', 'opendir', 'realpath', 'readlink', 'writeFile', 'copyFile'];
const spy = (o, names) => { for (const n of names) { const real = o[n]; if (typeof real === 'function') o[n] = function (p, ...a) { if (onDrive(p)) touched.push(`${n} ${path.relative(drive, p)}`); return real.call(this, p, ...a); }; } };
spy(fs.promises, CALLS);
spy(fs, [...CALLS, 'exists', 'existsSync', ...CALLS.map((n) => n + 'Sync')]);
fs.writeFileSync(path.join(tmp, 'hang.js'), 'process.on("message", () => {}); setInterval(() => {}, 1000);');
for (const n of ['spawn', 'fork']) {
  const real = cp[n];
  cp[n] = (file, args, opts) => {
    started.push(n === 'fork' ? 'search' : 'helper');
    if (n === 'fork' && hangNext) { hangNext = false; return real(path.join(tmp, 'hang.js'), [], opts); }
    return real(file, args, opts);
  };
}
const quiet = () => { touched = []; started = []; };

const steam = require('../../adder/steam');
const { AdderService } = require('../../adder/service');
const { AdderConfig } = require('../../adder/config');
const { ImageCache } = require('../../adder/sgdb');
const MAIN = '2039000011';
const SILENT = "Q: isn't answering. Check its cable, or unplug it and plug it back in, then try again.";
const says = (text) => (e) => e.message === text;

function service(root, steamDir, config) {
  const events = [], proc = new steam.FakeSteamProcess({ running: false, closes: true, delay: 20 });
  const svc = new AdderService({
    config: config || new AdderConfig(path.join(root, 'adder.json')), dataDir: path.join(root, 'data'), version: '3.0.0', steamDir, registry: new H.FakeRegistry(Number(MAIN)), process: proc,
    sgdbFactory: () => new H.FakeSGDB(), images: new ImageCache(path.join(root, 'data', 'image-cache'), { fetchImpl: new H.FakeCDN().fetch, retryScale: 0.001 }),
    getKey: () => '', saveKey: () => {}, emit: (e) => events.push(e), openUrl: async () => {}, openPath: async () => '', isWatched: () => true,
  });
  return { svc, proc, events };
}

async function gamesOnTheDrive() {
  const steamDir = H.makeSteam(tmp, { [MAIN]: 'Main' });
  const lib = path.join(drive, 'Games'), celeste = H.makeGame(lib, 'Celeste/Celeste.exe');
  H.makeGame(lib, 'Doom/Doom.exe');
  const { svc } = service(tmp, steamDir);
  await svc.ready;
  quiet();
  await svc.scan(lib);
  eq([...svc.games.values()].map((g) => g.name).sort(), ['Celeste', 'Doom'], 'drives: games on another drive are found');
  ok(started.filter((x) => x === 'search').length === 1 && !touched.some((t) => t.startsWith('readdir')), 'drives: by a process of their own');
  ok(svc.state().recent.includes(lib) || (await svc.places()).recent.includes(lib), 'drives: the folder is listed as a recent one');
  let places = (await svc.places()).places;
  ok(places.some((p) => p.path === 'Q:\\' && p.kind === 'drive' && p.silent) === false, 'drives: nothing is marked while it answers');

  await silent(true);
  H.makeGame(path.join(tmp, 'Here'), 'Solo/Solo.exe');
  quiet();
  let t0 = Date.now();
  for (let i = 0; i < 5; i++) { await svc.poll(); await sleep(60); }
  ok(!touched.length && started.length <= 1, `drives: while it's silent, the regular checks leave it alone (${touched.length} looks, ${started.length} helpers)`);
  eq(svc.state().recent, [], "drives: its folder isn't offered meanwhile");
  await throws(() => svc.scan(lib), says(SILENT), 'drives: searching it says what is wrong');
  ok(!svc.scanning, 'drives: and the next search can start');
  await throws(() => svc.listDir(lib, 'folder'), says(SILENT), 'drives: so does opening it');
  await throws(() => svc.addExe(celeste), says(SILENT), 'drives: adding a program from it');
  await throws(() => svc.startAdd([...svc.games.keys()], true), says(SILENT), 'drives: and adding its games to Steam');
  const id = [...svc.games.keys()][0];
  await throws(() => svc.updateGame(id, { exe: celeste }), says(SILENT), 'drives: and choosing a program on it');
  ok(Date.now() - t0 < 2500, `drives: without any waiting (${Date.now() - t0} ms for all of it)`);
  t0 = Date.now();
  places = (await svc.places()).places;
  ok(places.some((p) => p.label === 'Q:' && p.silent) && places.some((p) => p.label === 'C:' && !p.silent), `drives: the folder chooser lists it as silent, next to the others (${Date.now() - t0} ms)`);
  // A link on C: to that drive stays in the list, and opening it explains.
  fs.symlinkSync(lib, path.join(tmp, 'Here', 'Linked'), 'junction');
  const here = await svc.listDir(path.join(tmp, 'Here'), 'folder');
  eq(here.dirs.map((d) => d.name), ['Linked', 'Solo'], 'drives: a link to it stays in the folder list');
  await throws(() => svc.listDir(here.dirs[0].path, 'folder'), says(SILENT), 'drives: and says why it cannot be opened');
  await svc.scan(path.join(tmp, 'Here'));
  eq([...svc.games.values()].map((g) => g.name), ['Solo'], 'drives: a search of a folder with such a link finds the rest');
  ok(!touched.length, `drives: nothing touched the drive in all that${touched.length ? ': ' + touched.join(', ') : ''}`);

  await silent(false);
  await waitFor(async () => { await svc.poll(); return svc.state().recent.includes(lib); }, 4000);
  ok(true, 'drives: when it answers again, its folder is offered again');
  await svc.scan(lib);
  eq(svc.games.size, 2, 'drives: and can be searched');

  hangNext = true;
  await throws(() => svc.scan(lib), says('Q: stopped answering. Check its cable, or unplug it and plug it back in, then try again.'), 'drives: a search that hangs halfway ends with a message');
  ok(!svc.scanning, 'drives: and the adder is ready for the next one');
  fs.renameSync(drive, drive + '-unplugged');
  await sleep(400);
  await throws(() => svc.scan(lib), says("Q: isn't connected. Plug it in, then try again."), 'drives: an unplugged drive is told apart');
  fs.renameSync(drive + '-unplugged', drive);
}

async function steamOnTheDrive() {
  const root = path.join(tmp, 'two');
  fs.mkdirSync(root);
  const steamDir = H.makeSteam(drive, { [MAIN]: 'Main' });
  const { svc, events, proc } = service(root, steamDir);
  await svc.ready;
  H.makeGame(path.join(root, 'Games'), 'Solo/Solo.exe');
  await svc.scan(path.join(root, 'Games'));
  eq([svc.state().steamAway, svc.state().accountId], [null, MAIN], 'steam drive: all is well while it answers');
  await silent(true);
  quiet();
  events.length = 0;
  await svc.poll();
  const st = svc.state();
  eq([st.steamFound, st.steamAway, st.accountId, st.accounts.length], [true, 'Q:', MAIN, 1], "steam drive: it says where Steam is, and keeps the account it knows");
  ok(events.some((e) => e.type === 'state'), 'steam drive: the window hears about it');
  const said = says("Steam is on Q:, and that drive isn't answering. Check its cable, or unplug it and plug it back in, then try again.");
  await throws(() => svc.startAdd([...svc.games.keys()], true), said, 'steam drive: games cannot be added meanwhile');
  await throws(() => svc.openSteam(), said, "steam drive: Steam isn't started from there");
  await throws(() => svc.showBackups(), said, 'steam drive: nor is the backup folder opened');
  eq(await svc.avatar(MAIN), null, 'steam drive: no picture for the account');
  const sum = await svc.homeSummary();
  eq([sum.steamAway, sum.count, sum.error], ['Q:', 0, null], 'steam drive: the home menu hears about it');
  for (let i = 0; i < 4; i++) await svc.poll();
  ok(!touched.length && started.filter((x) => x === 'helper').length <= 1 && proc.starts === 0, `steam drive: nothing touched it${touched.length ? ': ' + touched.join(', ') : ''}`);

  // Started while the drive is silent already
  const later = service(path.join(root, 'b'), steamDir);
  await later.svc.ready;
  eq([later.svc.state().steamFound, later.svc.state().steamAway, later.svc.state().accounts], [true, 'Q:', []], 'steam drive: the same when it was silent from the start');
  await silent(false);
  await waitFor(async () => { await later.svc.poll(); return later.svc.state().accountId === MAIN; }, 4000);
  eq(later.svc.state().steamAway, null, 'steam drive: once it answers, the account turns up by itself');
  await waitFor(async () => { await svc.poll(); return !svc.state().steamAway; }, 4000);
  const res = await svc.startAdd([...svc.games.keys()], true);
  await waitFor(() => !svc.job.running);
  ok(res.started && svc.job.phase === 'done', 'steam drive: and games can be added again');
}

async function steamInstalledLater() {
  const root = path.join(tmp, 'three');
  process.env.LODESTAR_STEAM_DIR = path.join(root, 'Steam');   // nothing there yet
  const { svc } = service(root, undefined);
  await svc.ready;
  eq([svc.state().steamFound, svc.state().accounts.length], [false, 0], 'no Steam: it says so');
  H.makeSteam(root, { [MAIN]: 'Main' });
  await svc.poll();
  eq([svc.state().steamFound, svc.state().accountId], [true, MAIN], 'no Steam: when it gets installed, it is found without starting Lodestar again');
}

(async () => {
  await gamesOnTheDrive();
  await steamOnTheDrive();
  await steamInstalledLater();
  fs.rmSync(tmp, { recursive: true, force: true });
  H.summary();
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL crashed:', e && e.stack); process.exit(1); });
