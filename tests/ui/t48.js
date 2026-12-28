// The Series page: its start page (search, order, what's next), the controller, and Add to Steam.
const { launch, site } = require('./pw'), path = require('path'), { pathToFileURL } = require('url');
const { SERIES } = require('../../vault/src/series'), { PLATFORMS, EMULATORS } = require('../../vault/src/platforms');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const day = (n) => new Date(Date.now() - n * 864e5).toISOString(), pc = (id, name, from = 'Local', key = 'local:' + id) => ({ path: 'lodestar:' + key, gameId: id, platform: 'pc', lode: { name, from }, status: { ok: true } });
const state = { config: { folders: [], emulators: {}, platforms: {}, overrides: {}, manual: [], art: {}, preferred: {}, steamPath: '', lastPlayed: { 'fh/fh4': day(3), 'gta/gta5': day(9) } }, unmatched: [], scannedAt: null,
  versions: [{ ...pc('fh/fh4', 'Forza Horizon 4'), steamable: true }, { ...pc('fh/fh5', 'Forza Horizon 5'), steamable: true }, { ...pc('gta/gta5', 'Grand Theft Auto V', 'Steam', 'steam:271590') }, { ...pc('gta/gta6', 'Grand Theft Auto VI'), steamable: true }],
  owned: { 'fh/fh6': [{ from: 'Steam', name: 'Forza Horizon 6', platform: 'pc', path: 'lodestar:steam:1' }] }, played: { 'fh/fh4': { last: 1, secs: 9000 } }, arts: {},
  catalog: { series: SERIES.map((x) => ({ id: x.id, name: x.name, tagline: x.tagline, hero: x.hero, eras: x.eras, apps: [], games: x.games.map((g) => ({ ...g, series: x.id, key: `${x.id}/${g.id}` })) })), platforms: PLATFORMS, emulators: Object.fromEntries(Object.entries(EMULATORS).map(([k, e]) => [k, { name: e.name, args: e.args, url: e.url, app: !!e.app }])) } };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1440, height: 860 }, reducedMotion: 'reduce' }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = (n = 250) => p.waitForTimeout(n);
  p.on('pageerror', (e) => errs.push(e.message)); const pic = async (n) => { if (process.env.SAVE_PICS) { await rest(500); await p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }); } };
  const pretend = (st) => {
    window.__st = st; window.__ran = []; window.__sent = []; window.__pad = null; window.__front = true;
    window.vault = { state: async () => JSON.parse(JSON.stringify(window.__st)), launch: async (v) => { window.__ran.push(v.path); return { ok: true, state: window.__st }; }, art: async () => null, fileUrl: (x) => x, onScanProgress() {}, setTitleBar() {},
      steamProgram: async (l) => ({ paths: l.map((x) => 'C:\\Games\\' + x.gameId.split('/')[1] + '.exe'), problem: '' }) };
    navigator.getGamepads = () => [window.__pad]; document.hasFocus = () => window.__front;
  };
  await p.addInitScript(`(${pretend})(${JSON.stringify(state)})`);
  await p.goto(pathToFileURL(path.join(__dirname, '..', '..', 'vault', 'ui', 'index.html')).href, { waitUntil: 'domcontentloaded' }); await $(async () => { setState(await vault.state()); render(); addEventListener('message', (e) => { if (e.data.lodestarSteam) window.__sent.push(e.data); }); }); await rest();
  const t = (s) => p.locator(s).first().textContent().catch(() => ''), focus = () => $(() => { const a = document.activeElement; return a.dataset.game || a.dataset.series || a.dataset.filter || a.dataset.act || a.id || a.tagName; });

  // the start page
  ok(await $(() => [...document.querySelectorAll('.tile')].slice(0, 2).map((x) => x.dataset.series).join()) === 'fh,gta', 'the series you play come first');
  ok(await $(() => document.querySelectorAll('.tile').length === S.catalog.series.length), 'all the others follow');
  ok(/Forza Horizon 5/.test(await t('.nexts')) && !/Forza Horizon 6/.test(await t('.nexts')) && /After Forza Horizon 4/.test(await t('.nexts')), 'the next game you have in a series you play: ' + (await t('.nexts')).replace(/\s+/g, ' ').trim());
  ok(/Played 3 days ago/.test(await t('.recent')), 'recent games say when you played them');
  await p.fill('#find', 'fury road'); await rest(); await p.fill('#find', 'most wanted'); await rest();
  ok(await p.locator('#main .card').count() === 2 && !await p.locator('.tile').count(), 'search finds games in every series: ' + await p.locator('#main .card').count()); await pic('ser2-find');
  await p.fill('#find', 'resident evil 4'); await rest(); ok(await p.locator('#main .card').count() >= 1 && /Resident Evil/.test(await t('#main .card')), 'also by several words');
  await p.fill('#find', 'gta 5'); await rest(); ok(/Grand Theft Auto V/.test(await t('#main .card')), 'and by the names people use');
  await p.fill('#find', 'zzzz'); await rest(); ok(/No game/.test(await t('#main')), 'it says so when there is none'); await p.press('#find', 'Escape'); await rest(); ok(await p.locator('.tile').count() === 18 && await p.inputValue('#find') === '', 'Esc brings everything back');
  await pic('ser2-hub');

  await $(() => applyLook({ fonts: [], light: false, text: 'rgb(238, 241, 255)', dim: 'rgb(169, 178, 214)', faint: '#7f8ab5', line: '#333', line2: '#444', surface: '#111a3a', surface2: '#1a2550', ink: '#060a1f', accent: '#f6b545', display: 'sans-serif', body: 'sans-serif' }));
  await $(() => { window.__st.config.lastPlayed['ac/' + SER.ac.games[0].id] = new Date().toISOString(); return refresh(); }); await rest(); ok(await $(() => getComputedStyle(document.querySelector('.card[data-theme=ac] .card-title')).color) === 'rgb(238, 241, 255)', 'names can be read, also of a series with a light look');
  await $(() => { delete window.__st.config.lastPlayed['ac/' + SER.ac.games[0].id]; return refresh(); }); await rest();

  // the controller
  const press = async (i, ms = 60) => { await $((i) => { window.__pad = { index: 0, id: 'Xbox', connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, (_, k) => ({ pressed: k === i, value: k === i ? 1 : 0 })) }; }, i); await rest(ms); await $(() => { window.__pad.buttons = window.__pad.buttons.map(() => ({ pressed: false, value: 0 })); }); await rest(60); };
  await $(() => { document.activeElement.blur(); window.__pad = { index: 0, id: 'Xbox', connected: true, axes: [0, 0], buttons: [] }; dispatchEvent(new Event('gamepadconnected')); }); await rest(100);
  await $(() => { window.__front = false; }); await rest(300); await press(13); await press(0); ok(await focus() === 'BODY', "in a game its buttons aren't meant for Lodestar"); await $(() => { window.__front = true; }); await rest(400);
  await $(() => { window.__pad.buttons = Array.from({ length: 17 }, (_, k) => ({ pressed: k === 0, value: 0 })); window.__front = false; }); await rest(300); await $(() => { window.__front = true; }); await rest(400); ok(await focus() === 'BODY', "what's still held down when Lodestar comes back doesn't count"); await $(() => { window.__pad.buttons = []; }); await rest(100);
  await press(13); ok(await focus() === 'fh/fh4', 'down goes to the first game: ' + await focus()); await press(12); ok(['find', 'setupBtn', 'scanBtn', 'setup'].includes(await focus()), 'up to the bar: ' + await focus()); await press(13); await press(13); ok(/^(fh|gta|\w+)$/.test(await focus()), 'and down to the series: ' + await focus());
  await $(() => document.querySelector('.tile[data-series=fh]').focus()); await press(0); ok(await $(() => route.series) === 'fh' && await focus() === 'fh/fh4', 'A opens one, on the game you played last: ' + await focus());
  ok(/Play/.test(await t('.hint')) && /Details/.test(await t('.hint')) && !/Enter/.test(await t('.hint')), 'the hints show its buttons: ' + (await t('.hint')).replace(/\s+/g, ' ').trim()); await pic('ser2-line');
  await press(15); ok(await focus() === 'fh/fh5', 'right goes along the line'); await press(2); ok(await $(() => window.__ran.at(-1)) === 'lodestar:local:fh/fh5', 'X plays');
  await press(3); await rest(300); ok(await $(() => !!openGame), 'Y shows the details'); await pic('ser2-drawer'); await press(1); ok(await $(() => !openGame) && await focus() === 'fh/fh5', 'B closes them, back on the game');
  await press(12); ok(await $(() => !!document.activeElement.dataset.filter || !!document.activeElement.dataset.look), 'up to the filters'); await press(13); ok(await focus() === 'fh/fh5', 'and back'); await press(13); ok(await focus() === 'play', 'down to Play');
  const was = await $(() => route.series); await press(5); ok(await $(() => route.series) !== was && await $(() => document.querySelector('#line').contains(document.activeElement)), 'RB: the next series'); await press(4); ok(await $(() => route.series) === was, 'LB: back again');
  await press(14, 900); ok(await $(() => { const c = [...document.querySelectorAll('#line .card')]; return c.findIndex((x) => x.classList.contains('on')); }) <= 1, 'held down it keeps going');
  await press(1); ok(await $(() => route.view) === 'hub' && await focus() === 'fh', 'B goes back to all series, on the one you came from: ' + await focus());
  await p.mouse.move(300, 300); await p.mouse.move(400, 400); await $(() => go('series', 'fh')); await rest(); ok(/Enter/.test(await t('.hint')), 'with the mouse and keyboard the hints are for those');

  // Add to Steam
  ok(/Add 2 games to Steam/.test(await t('#steamAll')) && await p.locator('#steamAll').isVisible(), 'a series offers to add its games to Steam: ' + await t('#steamAll')); await p.click('#steamAll'); await rest();
  ok(JSON.stringify(await $(() => window.__sent.at(-1))) === JSON.stringify({ lodestarSteam: ['C:\\Games\\fh4.exe', 'C:\\Games\\fh5.exe'] }), 'they go to Add to Steam: ' + JSON.stringify(await $(() => window.__sent.at(-1))));
  await $(() => openDrawer('fh/fh4')); await rest(300); await p.click('#drawer [data-act=steam]'); await rest(); ok(JSON.stringify(await $(() => window.__sent.at(-1).lodestarSteam)) === '["C:\\\\Games\\\\fh4.exe"]', 'or one game from its details');
  await $(() => { closeDrawer(); go('series', 'gta'); openDrawer('gta/gta5'); }); await rest(300); ok(!await p.locator('#drawer [data-act=steam]').count() && !await p.locator('#steamAll').isVisible(), "not for one that's on Steam already, and a single game needs no button for the series");
  await $(() => { vault.steamProgram = async () => ({ paths: [], problem: 'It starts through another launcher.' }); closeDrawer(); openDrawer('gta/gta6'); }); await rest(300); const n = await $(() => window.__sent.length); await p.click('#drawer [data-act=steam]'); await rest(); ok(await $(() => window.__sent.length) === n && /another launcher/.test(await t('.toast.err')), 'it says why when that is not possible');
  await $(() => { closeDrawer(); go('setup'); }); await rest(); await pic('ser2-setup');
  for (const w of [1000, 760]) { await p.setViewportSize({ width: w, height: 600 }); for (const v of ['hub', 'series', 'setup']) { await $((v) => go(v, v === 'series' ? 'fh' : null), v); await rest(150); ok(await $(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.topbar').scrollWidth <= document.querySelector('.topbar').clientWidth), `${v} fits in ${w}`); } }
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));

  // inside of Lodestar
  const q = await b.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }); await q.goto(site('index.html')); await q.waitForTimeout(1200);
  await q.evaluate(() => { window.__drops = []; AdderUI.drop = (x) => window.__drops.push(x); go('series'); }); await q.waitForTimeout(500);
  ok(await q.evaluate(() => /gamepad/.test(document.querySelector('#seriesv iframe').allow)), 'the frame may use the controller');
  await q.evaluate(() => dispatchEvent(new MessageEvent('message', { source: document.querySelector('#seriesv iframe').contentWindow, data: { lodestarSteam: ['C:\\Games\\a.exe', 7, 'C:\\x.bat'] } }))); await q.waitForTimeout(700);
  ok(await q.evaluate(() => V.cur) === 'adder' && JSON.stringify(await q.evaluate(() => window.__drops)) === '[["C:\\\\Games\\\\a.exe"]]', 'Lodestar opens Add to Steam with them: ' + JSON.stringify(await q.evaluate(() => window.__drops)));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
