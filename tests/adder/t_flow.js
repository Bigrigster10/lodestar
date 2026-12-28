// Steam games adder, end to end against a pretend Steam: scan -> match -> pick -> add -> add again -> undo.
const fs = require('fs');
const path = require('path');
const H = require('./helpers');
const { ok, eq, throws, waitFor } = H;
const steam = require('../../adder/steam');
const { AdderService, ApiError } = require('../../adder/service');
const { AdderConfig } = require('../../adder/config');
const { ImageCache } = require('../../adder/sgdb');

const MAIN = '2039000011';

async function setup({ sgdb = {}, running = true, closes = true, more = {} } = {}) {
  const tmp = H.tmpdir();
  const steamDir = H.makeSteam(tmp, { [MAIN]: 'Main', 1148313622: 'Alt' });
  const old = 1740000000;
  fs.utimesSync(path.join(steamDir, 'userdata/1148313622/config/localconfig.vdf'), old, old);
  const lib = path.join(tmp, 'Games');
  H.makeGame(lib, 'Hollow Knight/hollow_knight.exe');
  H.makeGame(lib, 'Celeste/Celeste.exe');
  H.makeGame(lib, 'Doom/DOOM.exe');
  H.makeGame(lib, 'Mystery Thing/thing.exe');
  const proc = new steam.FakeSteamProcess({ running, closes, delay: 50 });
  const config = new AdderConfig(path.join(tmp, 'adder.json'));
  const fake = new H.FakeSGDB(sgdb);
  const cdn = new H.FakeCDN();
  const events = [];
  let key = 'k'.repeat(32), opened = [], watched = true;
  const svc = new AdderService({
    config, dataDir: path.join(tmp, 'data'), version: '3.0.0', steamDir, registry: new H.FakeRegistry(Number(MAIN)), process: proc,
    sgdbFactory: (k) => { fake.key = k; return fake; }, images: new ImageCache(path.join(tmp, 'data', 'image-cache'), { fetchImpl: cdn.fetch, retryScale: 0.001 }),
    getKey: () => key, saveKey: (k) => { key = k; }, emit: (e) => events.push(e), openUrl: async (u) => { opened.push(u); }, openPath: async () => '',
    isWatched: () => watched, ...more,
  });
  await svc.ready;
  const paths = new steam.AccountPaths(steamDir, MAIN);
  const T = {
    tmp, steamDir, lib, proc, config, fake, cdn, events, svc, paths, opened,
    get key() { return key; }, set key(v) { key = v; }, set watched(v) { watched = v; },
    settled: () => [...svc.games.values()].every((g) => g.status !== 'matching' && g.artState !== 'loading'),
    byName: () => Object.fromEntries([...svc.games.values()].map((g) => [g.name, g])),
    async runAdd(ids, confirm = true, okGames = []) {
      const res = await svc.startAdd(ids, confirm, okGames);
      if (res.started) await waitFor(() => !svc.job.running);
      return res;
    },
    async scanned() { await svc.scan(lib); await waitFor(T.settled); },
  };
  return T;
}

const shortcutNames = async (T) => [...(await steam.ShortcutFile.load(T.paths.shortcuts)).each()].map((e) => steam.ShortcutFile.text(e, 'AppName')).sort();

async function fullFlow() {
  const T = await setup();
  const { svc } = T;
  eq(svc.accountId, MAIN, 'flow: the signed-in Steam account is picked');
  eq(svc.keyStatus, 'ok', 'flow: the shared SteamGridDB key is checked');
  await T.scanned();
  let g = T.byName();
  eq([g['Hollow Knight'].status, g.Celeste.status], ['matched', 'matched'], 'flow: clear names are matched on their own');
  eq([g.Doom.status, g.Doom.candidates.length], ['choose', 2], 'flow: two DOOMs -> the user is asked');
  eq(g['Mystery Thing'].status, 'notfound', 'flow: unknown games are reported');
  svc.setMatch(g.Doom.id, 1002);
  await waitFor(T.settled);
  eq(T.byName().DOOM.match.id, 1002, 'flow: the user\'s choice is used (and the official name)');

  const ids = [...svc.games.keys()];
  eq(await svc.startAdd(ids, false), { needsConfirm: true, openGames: [] }, 'flow: asks before closing a running Steam');
  // On a slow disk: an add doesn't count as finished before the list knows its games are in Steam (checked further down).
  const quick = svc.checkSteamDrive;
  svc.checkSteamDrive = async function () { await new Promise((r) => setTimeout(r, 60)); return quick.call(this); };
  await T.runAdd(ids);
  svc.checkSteamDrive = quick;
  const job = svc.job;
  eq(job.phase, 'done', `flow: adding finished${job.error ? ` (${job.error})` : ''}`);
  eq(job.result.added, 4, 'flow: four games added');
  ok(job.toJSON().touched, 'flow: the job says Steam\'s files changed');
  eq([T.proc.shutdowns, T.proc.starts, T.proc.running], [1, 1, true], 'flow: Steam was closed once and started again');

  eq(await shortcutNames(T), ['Celeste', 'DOOM', 'Hollow Knight', 'Mystery Thing'], 'flow: shortcuts saved with the right names');
  ok(!fs.existsSync(path.join(T.steamDir, 'userdata/1148313622/config/shortcuts.vdf')), 'flow: the other account is untouched');
  const sf = await steam.ShortcutFile.load(T.paths.shortcuts);
  const hk = [...sf.each()].find((e) => steam.ShortcutFile.text(e, 'AppName') === 'Hollow Knight');
  const appid = hk.get('appid') >>> 0;
  const grid = fs.readdirSync(T.paths.grid).filter((n) => n.startsWith(String(appid))).sort();
  eq(grid, [`${appid}.png`, `${appid}_hero.png`, `${appid}_icon.png`, `${appid}_logo.png`, `${appid}p.png`], 'flow: all five kinds of artwork installed');
  eq(steam.ShortcutFile.text(hk, 'icon'), path.join(T.paths.grid, `${appid}_icon.png`), 'flow: the icon is set on the shortcut');
  const problems = job.result.problems;
  ok(problems.length === 1 && problems[0].text.includes("SteamGridDB doesn't know this game"), 'flow: the one game without artwork is explained');
  ok(problems[0].many === "Added without artwork, because SteamGridDB doesn't know these games.", 'flow: and it has wording for when several games share that reason');
  ok(T.cdn.calls.length > 0, 'flow: images came from the image server without the API key');
  ok([...svc.games.values()].every((x) => x.existing && !x.include), 'flow: added games now show as in Steam and unticked');

  await T.runAdd(ids);
  eq([svc.job.result.updated, (await steam.ShortcutFile.load(T.paths.shortcuts)).entries.size], [4, 4], 'flow: adding again never duplicates (it refreshes artwork)');

  eq(await svc.startUndo(false), { needsConfirm: true, openGames: [] }, 'flow: undo asks before closing Steam too');
  await svc.startUndo(true);
  await waitFor(() => !svc.job.running);
  eq(svc.job.phase, 'done', `flow: undo finished${svc.job.error ? ` (${svc.job.error})` : ''}`);
  eq((await steam.ShortcutFile.load(T.paths.shortcuts)).entries.size, 0, 'flow: undo removed the added games');
  ok(!fs.readdirSync(T.paths.grid).some((n) => n.startsWith(String(appid))), 'flow: ...and their artwork');
  ok(fs.readdirSync(T.paths.backups).some((n) => n.startsWith('undone-art-')), 'flow: removed artwork is kept in the backups folder');
  eq(T.config.lastOp, null, 'flow: nothing left to undo');
  await throws(() => svc.startUndo(true), (e) => e instanceof ApiError, 'flow: undo twice is explained');

  const seqs = T.events.map((e) => e.seq);
  ok(seqs.every((s, i) => i === 0 || s === seqs[i - 1] + 1), `flow: ${seqs.length} events, numbered in order`);
  ok(T.events.some((e) => e.type === 'scan' && e.state === 'done') && T.events.some((e) => e.type === 'job'), 'flow: scan and job events sent');
  ok(svc.state().seq === T.events[T.events.length - 1].seq, 'flow: state carries the latest event number');
}

async function waitsForLookups() {
  const T = await setup();
  const slow = T.fake.art.bind(T.fake);
  T.fake.art = async (kind, gid) => { await H.sleep(150); return slow(kind, gid); };
  await T.svc.scan(T.lib);
  const hk = T.byName()['Hollow Knight'];
  await T.runAdd([hk.id]);   // clicked immediately, while artwork lists are still loading
  eq(T.svc.job.phase, 'done', 'add waits: finished');
  eq([...T.svc.job.items[hk.id].art.got].sort(), ['cover', 'hero', 'icon', 'logo', 'wide'], 'add waits: all artwork came along');
}

async function fallsBack() {
  const T = await setup();
  await T.scanned();
  const hk = T.byName()['Hollow Knight'];
  T.cdn.fail = new Set([hk.art.cover.url]);
  await T.runAdd([hk.id]);
  const item = T.svc.job.items[hk.id];
  ok(item.art.got.includes('cover') && !Object.keys(item.art.failed).length, 'fallback: a failed image falls back to the next option');
}

async function userChoices() {
  const T = await setup();
  await T.scanned();
  const hk = T.byName()['Hollow Knight'];
  await T.svc.artOptions(hk.id, 'hero');
  const second = hk.options.hero[1].url;
  await T.svc.updateGame(hk.id, { name: 'HK!', art: { hero: second, logo: null } });
  T.cdn.fail = new Set([second]);   // hand-picked and broken: no silent swap for another image
  await T.runAdd([hk.id]);
  const item = T.svc.job.items[hk.id];
  ok(!item.art.got.includes('logo'), 'choices: artwork the user turned off is skipped');
  ok(item.art.failed.hero && !item.art.got.includes('hero'), 'choices: a hand-picked image is never swapped for another');
  eq(await shortcutNames(T), ['HK!'], 'choices: the user\'s name is used');
  await throws(() => T.svc.updateGame(hk.id, { name: '   ' }), (e) => e instanceof ApiError, 'choices: an empty name is refused');
  await throws(() => T.svc.updateGame(hk.id, { name: 'Changed', art: { cover: 'https://cdn2.steamgriddb.com/nope.png' } }), (e) => e instanceof ApiError, 'choices: an unknown image is refused');
  eq(T.svc.games.get(hk.id).name, 'HK!', 'choices: a refused change changes nothing at all');
  const exe2 = H.makeGame(T.lib, 'Hollow Knight/  two  spaces.exe');
  await T.svc.updateGame(hk.id, { exe: exe2 });
  eq(T.svc.games.get(hk.id).exe, exe2, 'choices: program paths keep double spaces exactly');
}

async function noArtByChoice() {
  const T = await setup();
  await T.scanned();
  const g = T.byName();
  T.svc.setMatch(g.Doom.id, null);   // "Add it without artwork"
  await T.svc.updateGame(g.Celeste.id, { art: Object.fromEntries(['cover', 'hero', 'logo', 'wide', 'icon'].map((k) => [k, null])) });
  await T.runAdd([g.Doom.id, g.Celeste.id]);
  eq([T.svc.job.phase, T.svc.job.result.added, T.svc.job.result.problems], ['done', 2, []], 'no art by choice: not reported as a problem');
}

async function smallActions() {
  const T = await setup();
  await T.svc.openSteam();
  T.proc.running = false;
  await T.svc.openSteam();
  eq([T.proc.libraryOpens, T.proc.running], [2, true], 'actions: Open Steam goes through the Steam controller');
  await throws(() => T.svc.openUrl('steam://rungameid/12345'), (e) => e instanceof ApiError, 'actions: steam:// links are refused');
  await throws(() => T.svc.openUrl('https://example.com/'), (e) => e instanceof ApiError, 'actions: other sites are refused');
  await T.svc.openUrl('https://www.steamgriddb.com/profile/preferences/api');
  eq(T.opened, ['https://www.steamgriddb.com/profile/preferences/api'], 'actions: SteamGridDB links open');

  T.proc.running = false;
  await T.scanned();
  const res = await T.runAdd([T.byName().Celeste.id], false);
  ok(res.started && T.proc.starts === 0 && !T.svc.job.result.steamStarted, 'actions: a closed Steam is not started');

  const listing = await T.svc.listDir(T.lib, 'folder');
  eq(listing.dirs.map((d) => d.name), ['Celeste', 'Doom', 'Hollow Knight', 'Mystery Thing'], 'actions: folder listing');
  const exes = await T.svc.listDir(path.join(T.lib, 'Celeste'), 'exe');
  eq(exes.files.map((f) => f.name), ['Celeste.exe'], 'actions: program listing');
  await throws(() => T.svc.listDir(path.join(T.tmp, 'nope'), 'folder'), (e) => e instanceof ApiError && e.status === 404, 'actions: a missing folder is explained');
  const places = await T.svc.places();
  ok(places.places.some((p) => p.kind === 'drive') && places.recent[0] === T.lib, 'actions: places list drives and recent folders');

  const before = T.svc.games.size;
  const added = await T.svc.addExe(path.join(T.lib, 'Celeste', 'Celeste.exe'));
  eq(T.svc.games.size, before, 'actions: picking a program that is already listed does not duplicate it');
  ok(added.id === T.byName().Celeste.id, 'actions: ...it points at the existing entry');
  T.svc.removeGame(added.id);
  ok(!T.svc.games.has(added.id), 'actions: a game can be removed from the list');
  await throws(() => T.svc.removeGame(added.id), (e) => e instanceof ApiError && e.status === 404, 'actions: removing twice is explained');

  await throws(() => T.svc.setAccount('999'), (e) => e instanceof ApiError, 'accounts: unknown accounts are refused');
  await T.svc.setAccount('1148313622');
  eq(T.svc.accountId, '1148313622', 'accounts: switching account works');
  await T.svc.poll();
  eq(T.svc.accountId, '1148313622', 'accounts: a chosen account sticks through polling');
}

async function keyHandling() {
  const T = await setup();
  eq(T.svc.state().key, { status: 'ok', hint: '••••kkkk' }, 'key: only the last 4 characters are shown');
  await throws(() => T.svc.setApiKey('short'), (e) => e instanceof ApiError, 'key: obviously wrong keys are refused');
  await throws(() => T.svc.setApiKey('bad' + 'x'.repeat(30)), (e) => e instanceof ApiError && /isn't valid/.test(e.message), 'key: a key SteamGridDB refuses is explained');
  eq(T.key, 'k'.repeat(32), 'key: a refused key is not saved');
  await T.svc.setApiKey('');
  eq([T.key, T.svc.keyStatus], ['', 'missing'], 'key: removing it clears the shared store');
  await T.scanned();
  ok([...T.svc.games.values()].every((g) => g.status === 'nokey'), 'key: without a key games wait for one');
  T.key = 'n'.repeat(32);   // connected from the achievements side
  T.svc.keyChanged();
  await waitFor(T.settled);
  ok(T.byName()['Hollow Knight'].status === 'matched', 'key: a key added elsewhere in Lodestar starts the lookups');
  await waitFor(() => T.svc.keyStatus === 'ok');
  ok(true, 'key: and is checked');
}

async function missingArt() {
  const T = await setup({ sgdb: { missingKinds: ['logo', 'icon'] } });
  await T.scanned();
  await T.runAdd([T.byName().Celeste.id]);
  eq(T.svc.job.result.problems.map((p) => p.text), ['SteamGridDB has no logo or icon for this game.'], 'missing art: explained in one line');
}

async function offline() {
  const T = await setup({ sgdb: { broken: true } });
  await T.scanned();
  ok([...T.svc.games.values()].every((g) => g.status === 'error' && g.message.includes('internet')), 'offline: lookup errors are shown');
}

async function stuckSteam() {
  const T = await setup({ closes: false });
  await T.scanned();
  await T.runAdd([T.byName().Celeste.id]);
  const job = T.svc.job;
  eq([job.phase, job.retry], ['failed', true], 'stuck Steam: the job fails with Try again');
  ok(job.error.includes("didn't close"), 'stuck Steam: explained');
  ok(!job.toJSON().touched && !fs.existsSync(T.paths.shortcuts) && T.proc.running, 'stuck Steam: nothing was changed');
}

// Closing Steam can close what's open in it, so that is never done without asking about exactly those games.
async function gameOpenInSteam() {
  const CAT = { id: 3419430, name: 'Bongo Cat' }, HADES = { id: 1145360, name: 'Hades' };
  const T = await setup();
  await T.scanned();
  const ids = [T.byName().Celeste.id];
  T.proc.games = [CAT];
  eq(await T.svc.startAdd(ids, false), { needsConfirm: true, openGames: [CAT] }, 'game open: asking first says which one');
  eq(await T.svc.startAdd(ids, true), { needsConfirm: true, openGames: [CAT] }, 'game open: a yes to restarting Steam is not a yes to closing a game');
  T.proc.games = [CAT, HADES];
  eq((await T.svc.startAdd(ids, true, [CAT.id])).openGames, [CAT, HADES], 'game open: a game opened since then is asked about too');
  eq([T.proc.shutdowns, T.svc.job], [0, null], 'game open: Steam is left alone meanwhile');

  // Hades is opened while the artwork is still downloading
  T.proc.games = [CAT];
  const before = fs.existsSync(T.paths.shortcuts);
  ok((await T.svc.startAdd(ids, true, [CAT.id])).started, 'game open: with a yes for that game it starts');
  T.proc.games = [HADES, CAT];
  await waitFor(() => !T.svc.job.running);
  eq([T.svc.job.phase, T.svc.job.retry, T.proc.shutdowns], ['failed', true, 0], 'game opened meanwhile: Steam is not closed, and it can be tried again');
  eq(T.svc.job.error, "Hades is open in Steam, so I didn't close Steam. Quit it when you're ready, then press Try again.", 'game opened meanwhile: says which game');
  ok(!T.svc.job.touched && fs.existsSync(T.paths.shortcuts) === before && !T.svc.job.steamStarted, 'game opened meanwhile: nothing was changed');

  T.proc.games = [];
  await T.runAdd(ids);
  eq([T.svc.job.phase, T.svc.job.result.added, T.proc.shutdowns], ['done', 1, 1], 'game open: once it is closed, adding works');

  T.proc.games = [HADES];
  eq(await T.svc.startUndo(true), { needsConfirm: true, openGames: [HADES] }, 'game open: undo asks about it too');
  ok((await T.svc.startUndo(true, [HADES.id])).started, 'game open: and undoes after a yes');
  await waitFor(() => !T.svc.job.running);
  eq([T.svc.job.phase, T.svc.job.result.removed], ['done', 1], 'game open: undo finished');

  // a game Lodestar added, started from Steam: the name is in Steam's shortcuts
  await T.runAdd(ids, true, [HADES.id]);
  const appid = [...(await steam.ShortcutFile.load(T.paths.shortcuts)).appids()][0];
  T.proc.games = [{ id: appid, name: '' }];
  eq((await T.svc.startAdd(ids, false)).openGames, [{ id: appid, name: 'Celeste' }], "game open: a non-Steam game's name comes from Steam's shortcuts");
  T.proc.games = [{ id: 12345, name: '' }];
  ok((await T.svc.startAdd(ids, true, [12345])).started, 'game open: an unknown app can be confirmed as well');
  T.proc.games = [{ id: 777, name: '' }];
  await waitFor(() => !T.svc.job.running);
  eq(T.svc.job.error, "A game is open in Steam, so I didn't close Steam. Quit it when you're ready, then press Try again.", 'game open: without a name it still makes sense');
  T.proc.openGames = async () => { throw new Error('registry is locked'); };
  await T.runAdd(ids);
  eq(T.svc.job.phase, 'done', "game open: not being able to tell doesn't get in the way");
}

// Steam's window must not pop up over whatever you've moved on to.
async function quietRestart() {
  const T = await setup();
  await T.scanned();
  const ids = [T.byName().Celeste.id];
  await T.runAdd(ids);
  eq([T.proc.starts, T.proc.quiet], [1, false], 'restart: while you watch, Steam opens like normal');
  T.watched = false;
  await T.runAdd(ids);
  eq([T.proc.starts, T.proc.quiet], [2, true], 'restart: when you are doing something else, Steam starts in the tray');
  await T.svc.startUndo(true);
  await waitFor(() => !T.svc.job.running);
  eq([T.proc.starts, T.proc.quiet], [3, true], 'restart: the same after an undo');
  const load = steam.ShortcutFile.load;
  steam.ShortcutFile.load = async () => { throw new steam.SteamError('broken'); };
  try { await T.runAdd(ids); } finally { steam.ShortcutFile.load = load; }
  eq([T.svc.job.phase, T.proc.starts, T.proc.quiet], ['failed', 4, true], 'restart: and after a problem');
}

async function steamChangedMeanwhile() {
  const T = await setup({ running: false });
  await T.scanned();
  const sfBefore = await steam.ShortcutFile.load(T.paths.shortcuts);
  sfBefore.add('Steam Added This', 'C:\\Other\\other.exe');
  await sfBefore.save();
  const origLoad = steam.ShortcutFile.load;
  let n = 0;
  steam.ShortcutFile.load = async (...a) => {
    const sf = await origLoad(...a);
    if (++n === 1) fs.writeFileSync(T.paths.shortcuts, Buffer.concat([fs.readFileSync(T.paths.shortcuts)]).subarray(0));   // same bytes: allowed
    return sf;
  };
  try { await T.runAdd([T.byName().Celeste.id]); } finally { steam.ShortcutFile.load = origLoad; }
  eq(T.svc.job.phase, 'done', 'existing shortcuts: adding keeps working with shortcuts Steam made');
  eq(await shortcutNames(T), ['Celeste', 'Steam Added This'], 'existing shortcuts: other shortcuts are kept');
}

// Apps from Microsoft's store can't be started by their program, only through Windows. And SteamGridDB often doesn't have them.
async function storeApps() {
  const MS = 'https://store-images.s-microsoft.com/image/', installed = new Set(['Big.Apex_8wekyb3d8bbwe', 'Big.Celeste_8wekyb3d8bbwe']), asked = [];
  const T = await setup({ more: { appFolder: async (s) => (installed.has(s.split('!')[0]) ? 'C:\\x' : ''), listing: async (f) => { asked.push(f); return f === 'Big.Apex_8wekyb3d8bbwe' ? { name: 'Celeste 6: Apex', cover: MS + 'c?w=720', thumb: MS + 'c?w=400', hero: MS + 'h', wide: MS + 'w', release: 1457100000 } : null; } } });
  const app = (folder, exe, id, title) => { H.makeGame(T.lib, `${folder}/${exe}`); fs.writeFileSync(path.join(T.lib, folder, 'AppxManifest.xml'), `<Package><Identity Name="${id}" Publisher="CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US"/><Properties><DisplayName>${title}</DisplayName></Properties><Applications><Application Id="App" Executable="${exe}"/></Applications></Package>`); };
  app('Celeste 6 Apex Premium Edition', 'game.exe', 'Big.Apex', 'Celeste 6: Apex'); H.makeGame(T.lib, 'Celeste 6 Apex Premium Edition/Celeste 6 Tool.exe'); app('Only Files', 'only.exe', 'Big.Files', 'Only Files'); app('Boxed', 'boxed.exe', 'Big.Celeste', 'Celeste');
  fs.rmSync(path.join(T.lib, 'Celeste'), { recursive: true });
  const sf0 = await steam.ShortcutFile.load(T.paths.shortcuts); sf0.add('Some Other App', 'C:\\Windows\\explorer.exe', 'shell:AppsFolder\\Not.This_8wekyb3d8bbwe!App'); sf0.add('Typed In By Hand', path.join(T.lib, 'Boxed', 'boxed.exe')); await sf0.save();
  await T.scanned();
  const g = T.byName(), apex = g['Celeste 6: Apex'];
  ok(!!apex && path.basename(apex.exe) === 'game.exe', 'store apps: named after their manifest, with the program it names');
  eq([apex.status, apex.match.name, apex.match.year, apex.art.cover.url, apex.art.cover.thumb, apex.art.hero.url, apex.art.wide.url, apex.art.logo], ['matched', 'Celeste 6: Apex', 2016, MS + 'c?w=720', MS + 'c?w=400', MS + 'h', MS + 'w', null], "store apps: Microsoft's own pictures, rather than those of a similar name");
  ok(!apex.existing && apex.include, 'store apps: another app in Steam is not this one');
  ok(/steamgriddb/.test(g.Celeste.art.cover.url), 'store apps: one that SteamGridDB has by exactly its name gets its pictures from there');
  eq([await T.svc.artOptions(apex.id, 'logo'), (await T.svc.artOptions(apex.id, 'cover')).options.length], [{ options: [] }, 1], 'store apps: what there is can be looked at');
  await throws(() => T.svc.startAdd([g['Only Files'].id], true), (e) => e instanceof ApiError && /Only Files isn't installed in Windows/.test(e.message), "store apps: one that isn't installed is explained");
  await T.runAdd([apex.id, g.Celeste.id]);
  eq([T.svc.job.phase, T.svc.job.result.added, T.svc.job.result.updated], ['done', 1, 1], `store apps: added${T.svc.job.error ? ` (${T.svc.job.error})` : ''}`);
  const all = [...(await steam.ShortcutFile.load(T.paths.shortcuts)).each()], get = (e, k) => steam.ShortcutFile.text(e, k), of = (n) => all.find((e) => get(e, 'AppName') === n), how = (e) => [path.basename(get(e, 'Exe').replace(/"/g, '')).toLowerCase(), get(e, 'LaunchOptions')];
  eq(how(of('Celeste 6: Apex')), ['explorer.exe', 'shell:AppsFolder\\Big.Apex_8wekyb3d8bbwe!App'], 'store apps: Steam starts it through Windows');
  ok(/game\.exe$/.test(get(of('Celeste 6: Apex'), 'icon')), 'store apps: without an icon it gets the one of its program');
  eq([how(of('Typed In By Hand')), all.length], [['explorer.exe', 'shell:AppsFolder\\Big.Celeste_8wekyb3d8bbwe!App'], 3], "store apps: a shortcut to the program itself, which can't work, is put right");
  ok(!!apex.existing && !!g.Celeste.existing && !g['Only Files'].existing, 'store apps: they are known to be in Steam now');
  await T.runAdd([apex.id]); eq([...(await steam.ShortcutFile.load(T.paths.shortcuts)).each()].length, 3, 'store apps: adding again never duplicates');
  const one = await T.svc.addExe(path.join(T.lib, 'Celeste 6 Apex Premium Edition', 'game.exe')); eq(one.id, apex.id, 'store apps: picking its program finds the same game');
  await T.svc.updateGame(apex.id, { exe: path.join(T.lib, 'Celeste 6 Apex Premium Edition', 'Celeste 6 Tool.exe') }); ok(!T.svc.games.get(apex.id).existing, 'store apps: another program you pick is just a program');
  eq(asked.filter((f) => f === 'Big.Apex_8wekyb3d8bbwe').length, 1, 'store apps: Microsoft is asked once');
}

(async () => {
  for (const t of [fullFlow, storeApps, waitsForLookups, fallsBack, userChoices, noArtByChoice, smallActions, keyHandling, missingArt, offline, stuckSteam, gameOpenInSteam, quietRestart, steamChangedMeanwhile]) {
    try { await t(); } catch (e) { ok(false, `${t.name} crashed: ${e && e.stack}`); }
  }
  H.summary();
  process.exit(process.exitCode || 0);
})();
