// The real Lodestar with a games folder on a drive that stops answering: it opens, shows what it saw last, and above all
// it can still be closed. The drive is a pretend one (LODESTAR_FAKE_DRIVE, see disk/drives.js), so on its own this can't
// show that Lodestar would get stuck on a real one. If you happen to have a drive that really hangs, give it a folder on
// there:   node tests/real/t_drive.js D:\Games
// Windows stay off screen and never take the focus. LODESTAR_EXE tests a built Lodestar.exe, like in t_app.js.
const fs = require('fs'), path = require('path'), os = require('os');
const { _electron } = require('playwright');
const packSource = require('./pack.js'), { quiet } = require('./quiet.js');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 12000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await f(); if (v) return v; await sleep(60); } return null; };
const open = new Set();   // the apps running right now, closed even when a check throws
const REAL = process.argv[2], PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

(async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-drive-')), drive = path.join(base, 'drive'), flag = path.join(base, 'silent'), data = path.join(base, 'data');
  const folder = REAL || path.join(drive, 'Games'), letter = REAL ? REAL.slice(0, 2).toUpperCase() : 'Q:';
  fs.mkdirSync(data);
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ galaxyDefault: true, adderMotion: true, toldTray: true, prefs: { connectSeen: true, startIn: 'achievements', motion: 'reduced' } }));
  if (!REAL) {
    const w = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, typeof c === 'object' && !Buffer.isBuffer(c) ? JSON.stringify(c) : c); };
    const g = path.join(folder, 'Alpha Quest');
    w(path.join(g, 'steam_settings', 'achievements.json'), [{ name: 'A1', displayName: 'First', description: 'd', icon: 'img/a1.png' }, { name: 'A2', displayName: 'Second', description: 'd' }]);
    w(path.join(g, 'steam_settings', 'img', 'a1.png'), Buffer.from(PNG, 'base64'));
    w(path.join(g, 'steam_appid.txt'), '100');
    w(path.join(g, 'local_save.txt'), './sv');
    w(path.join(g, 'sv', '100', 'achievements.json'), { A1: { earned: true, earned_time: 1700000000 } });
  }
  const env = { ...process.env, ...require('./home')(base), LODESTAR_DATA_DIR: data, LODESTAR_STEAM_DIR: path.join(base, 'no-steam'), LODESTAR_FAKE_STEAM: 'stopped', LODESTAR_LEGACY_ADDER_CONFIG: path.join(base, 'none.json'),
    AM_SYNC_DELAY: '999999999', LODESTAR_COMMUNITY: '', LODESTAR_DISCORD_ID: '', ...(REAL ? {} : { LODESTAR_FAKE_DRIVE: `${drive}|${flag}` }) };
  delete env.ELECTRON_RUN_AS_NODE;
  const exe = process.env.LODESTAR_EXE;
  delete env.LODESTAR_EXE;
  const packed = exe ? null : await packSource(base);

  const start = async () => {
    const t0 = Date.now();
    const app = await _electron.launch(exe ? { executablePath: path.resolve(exe), args: [], env, timeout: 60000 } : { executablePath: require('electron'), args: ['-r', path.join(__dirname, 'quiet.js'), packed], env, timeout: 60000 });
    if (exe) await app.evaluate(quiet);
    const proc = app.process(), page = await app.firstWindow(), errs = [];
    open.add(proc);
    proc.once('exit', () => open.delete(proc));
    page.on('pageerror', (e) => errs.push(e.message));
    await page.waitForFunction(() => document.body.dataset.view === 'ach' && typeof S === 'object', null, { timeout: 30000 });
    const shown = await until(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible())));
    return { app, page, proc, errs, shown, ms: Date.now() - t0,
      // Did a search end up inside Lodestar after all? It falls back to that when it can't start a process for it.
      inside: () => app.evaluate(() => Object.keys(process.getBuiltinModule('module')._cache).filter((k) => /disk.walk\.js$/.test(k)).length),
      look: () => page.evaluate(() => ({
        games: S.games.map((g) => ({ name: g.name, away: !!g.away, earned: g.achievements.filter((a) => a.earned).length })), note: (document.querySelector('#folders .fold small') || {}).textContent || '',
        meta: (document.querySelector('.headtxt .meta') || document.querySelector('#main') || {}).textContent.trim(), icon: [...document.querySelectorAll('.card .thumb img')].map((i) => i.naturalWidth), stand: document.querySelectorAll('.card.done .thumb svg').length })),
      // The way Windows and the tray close it. Answers how long it took, or null when it didn't end.
      async quit() {
        const t1 = Date.now(), gone = new Promise((r) => { if (proc.exitCode !== null) r(true); proc.once('exit', () => r(true)); });
        app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 50); }).catch(() => {});
        const done = await Promise.race([gone, sleep(15000).then(() => false)]);
        if (!done) { try { process.kill(proc.pid); } catch {} }
        return done ? Date.now() - t1 : null;
      } };
  };
  const add = (s) => s.page.evaluate(async (dir) => { S.dirs = [dir]; save(); await setMode('local'); await rescan(); }, folder);

  let s = await start();
  await add(s);
  let seen = await s.look();
  if (REAL) {
    seen = await until(async () => { const l = await s.look(); return l.note ? l : null; }) || seen;
    ok(seen.note === `${letter} isn't answering`, `a folder on the silent drive is marked: "${seen.note}"`);
  } else {
    ok(seen.games.length === 1 && seen.games[0].name === 'Alpha Quest' && !seen.games[0].away, 'a game on another drive is found ' + JSON.stringify(seen.games));
    ok(await s.inside() === 0, "its folder was searched by a process of its own, also from the app's archive");
    ok(await until(async () => { const l = await s.look(); return l.icon.length === 1 && l.icon[0] > 0; }), "its achievement icon loads from the game's folder");
    await sleep(2200);   // library.json is written a moment after a change
  }
  let ms = await s.quit();
  ok(ms !== null && ms < 6000, `it closes (${ms} ms)`);

  if (!REAL) fs.writeFileSync(flag, '');
  s = await start();
  ok(s.shown && s.ms < 12000, `with the drive silent from the start, the window opens as usual (${s.ms} ms, with the test tool attached)`);
  seen = await until(async () => { const l = await s.look(); return l.note && (REAL || (l.games.length && l.games[0].away)) ? l : null; }) || await s.look();
  ok(seen.note === `${letter} isn't answering`, `the folder says so: "${seen.note}"`);
  const says = async () => { const r = new RegExp(`^${letter} isn't answering`); seen = await until(async () => { const l = await s.look(); return r.test(l.meta) ? l : null; }, 5000) || await s.look(); return r.test(seen.meta); };
  if (REAL) ok(await says(), 'and so does the page: ' + seen.meta.slice(0, 80));
  else {
    ok(seen.games.length === 1 && seen.games[0].away && seen.games[0].earned === 1 && /so this is what Lodestar saw last/.test(seen.meta), 'its game is there, as last seen: ' + seen.meta);
    const l = await until(async () => { const x = await s.look(); return !x.icon.length && x.stand === 1 ? x : null; }, 3000);
    ok(l, "a trophy stands in for the icon that can't be loaded " + (l ? '' : JSON.stringify(await s.look())));
  }
  await sleep(5000);   // a few rounds of everything that runs in the background
  ok(await s.inside() === 0 && !s.errs.length, 'no search inside Lodestar, no errors ' + JSON.stringify(s.errs));
  ms = await s.quit();
  ok(ms !== null && ms < 6000, `and it can be closed while the drive still doesn't answer (${ms === null ? 'no, it had to be ended' : ms + ' ms'})`);

  if (!REAL) {   // the same when Lodestar has never read that folder
    fs.rmSync(path.join(data, 'library.json'), { force: true });
    s = await start();
    ok(await says() && !seen.games.length, 'a folder it never read before: the page explains: ' + seen.meta.slice(0, 80));
    fs.rmSync(flag, { force: true });
    seen = await until(async () => { const l = await s.look(); return l.games.length && !l.note ? l : null; }, 25000) || await s.look();
    ok(seen.games.length === 1 && !seen.games[0].away && seen.games[0].earned === 1 && !seen.note, 'and its games show up by themselves as soon as the drive answers ' + JSON.stringify(seen.games));
    ms = await s.quit();
    ok(ms !== null && ms < 6000 && !s.errs.length, `it closes (${ms} ms)`);
  }

  fs.rmSync(flag, { force: true });   // lets the helper that's waiting for the pretend drive go
  await sleep(400);
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
})().catch((e) => { console.log('FAIL crashed:', e && e.stack); process.exitCode = 1; for (const p of open) p.kill(); setTimeout(() => process.exit(1), 1000); });
