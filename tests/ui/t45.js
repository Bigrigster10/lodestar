// The Series page: what you have, what's installed, when you played, and covers nobody else has.
const { launch } = require('./pw'), path = require('path'), { pathToFileURL } = require('url');
const { SERIES } = require('../../vault/src/series'), { PLATFORMS } = require('../../vault/src/platforms');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const draw = (t, h) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="100%" height="100%" fill="hsl(${h} 60% 40%)"/><text x="40" y="480" font-size="60" fill="#fff">${t}</text></svg>`);
const day = (n) => new Date(Date.now() - n * 864e5).toISOString();
const state = { config: { folders: [], emulators: {}, platforms: {}, overrides: {}, manual: [], art: {}, preferred: {}, steamPath: '', lastPlayed: { 'fh/fh4': day(3) } }, unmatched: [], scannedAt: null,
  versions: [{ path: 'lodestar:local:x', gameId: 'fh/fh4', platform: 'pc', lode: { name: 'Forza Horizon 4', from: 'Local' }, status: { ok: true } }, { path: 'lodestar:local:g', gameId: 'gta/gta6', platform: 'pc', lode: { name: 'Grand Theft Auto VI', from: 'Local' }, status: { ok: true } }],
  owned: { 'fh/fh6': [{ from: 'Steam', name: 'Forza Horizon 6', platform: 'pc', path: 'lodestar:steam:1' }], 'fh/fh3': [{ from: 'Xbox', name: 'Forza Horizon 3', platform: 'xone' }] }, played: { 'fh/fh4': { last: 1, secs: 9000 } }, arts: { 'fh/fh6': { cover: draw('FH6', 200) } },
  catalog: { series: SERIES.map((x) => ({ id: x.id, name: x.name, tagline: x.tagline, hero: x.hero, eras: x.eras, apps: [], games: x.games.map((g) => ({ ...g, series: x.id, key: `${x.id}/${g.id}` })) })), platforms: PLATFORMS, emulators: {} } };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1360, height: 820 } }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = (n = 300) => p.waitForTimeout(n);
  p.on('pageerror', (e) => errs.push(e.message)); const pic = async (n) => { if (process.env.SAVE_PICS) { await rest(500); await p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }); } };
  const pretend = (a) => { window.__st = a.st; window.__ran = []; window.__asked = []; window.vault = { state: async () => JSON.parse(JSON.stringify(window.__st)), launch: async (v) => { window.__ran.push(v.path); return { ok: true, state: window.__st }; }, art: async (k) => { window.__asked.push(k); return k === 'fh/fh1' ? { cover: a.c, thumb: a.c } : null; }, fileUrl: (x) => x, onScanProgress() {}, setTitleBar() {} }; };
  await p.addInitScript(`(${pretend})(${JSON.stringify({ st: state, c: draw('FH1', 20) })})`);
  await p.goto(pathToFileURL(path.join(__dirname, '..', '..', 'vault', 'ui', 'index.html')).href, { waitUntil: 'domcontentloaded' });
  await $(async () => { setState(await vault.state()); render(); }); await rest();
  const t = (s) => p.locator(s).first().textContent().catch(() => '');
  ok(/You have 4, 2 of them on this PC/.test(await t('.hub-head p')) && !await p.locator('.welcome').count(), 'the start page counts what you have: ' + await t('.hub-head p'));
  await $(() => go('series', 'fh')); await rest(600);
  const card = (k) => p.locator(`.card[data-game="${k}"]`);
  ok(/Steam/.test(await card('fh/fh6').textContent()) && /not installed/.test(await card('fh/fh6').textContent()) && !await card('fh/fh6').evaluate((e) => e.classList.contains('missing')), 'a game you have but did not install says so, and is not greyed out like a missing one');
  ok(/PC/.test(await card('fh/fh4').textContent()), 'an installed one says where it is from: ' + (await card('fh/fh4').textContent()).replace(/\s+/g, ' ').trim().slice(-20));
  await $(() => pick('fh/fh4')); ok(/2\.5 h played/.test(await t('#now')) && /Last played 3 days ago/.test(await t('#now')) && /Play/.test(await t('#now .now-acts')), 'with how long and when you played');
  await $(() => pick('fh/fh6')); await pic('series-owned'); ok(/Yours on Steam, not installed/.test(await t('#now')) && /Install/.test(await t('#now .now-acts')), 'and an Install button');
  await p.click('#now [data-act=play]'); await rest(); ok(await $(() => window.__ran[0]) === 'lodestar:steam:1', 'that works');
  await $(() => pick('fh/fh3')); ok(/Played on Xbox, not installed/.test(await t('#now')) && !/Install/.test(await t('#now .now-acts')), 'on a console there is nothing to install');
  await p.waitForFunction(() => { const i = document.querySelector('.card[data-game="fh/fh1"] .art img'); return i && i.src.startsWith('data:'); }, null, { timeout: 15000 }).catch(() => {});
  ok(await $(() => { const i = document.querySelector('.card[data-game="fh/fh1"] .art img'); return !!i; }), 'a game without any cover gets one from SteamGridDB'); const n = await $(() => window.__asked.length); ok(!(await $(() => window.__asked)).includes('fh/fh6'), 'one the Library has a cover for is not looked up');
  const shown = async (f) => { await p.click(`[data-filter=${f}]`); await rest(); return p.locator('#line .card').count(); };
  ok(await shown('here') === 1 && await shown('found') === 3 && await shown('missing') > 1, 'the filters: installed, yours, missing'); await shown('all'); ok(await $(() => window.__asked.length === new Set(window.__asked).size), 'each cover is only looked up once ' + n);
  await $(() => go('series', 'gta')); await rest(); await $(() => pick('gta/gta6')); ok(/Play/.test(await t('#now .now-acts')) && !/Only on consoles/.test(await t('#now')), 'GTA VI on this PC can be played');
  await $(() => openDrawer('gta/gta6')); await rest(400); ok(!/Console exclusive/.test(await t('#drawer')) && await p.locator('#drawer .btn-play').count() === 1, 'and its page does not call it a console exclusive'); await $(() => closeDrawer());
  await $(() => { window.__st.versions = window.__st.versions.filter((v) => v.gameId !== 'gta/gta6'); return refresh(); }); await rest(); await $(() => openDrawer('gta/gta6')); await rest(400); ok(/fans got it running on PC/.test(await t('#drawer')) && /PC, unofficial/.test(await t('#drawer')) && !/Console exclusive/.test(await t('#drawer')), 'without it, it says that there is an unofficial way'); await $(() => closeDrawer());
  await $(() => { go('series', 'fh'); pick('fh/fh6'); window.__st.versions.push({ path: 'lodestar:steam:1', gameId: 'fh/fh6', platform: 'pc', lode: { name: 'Forza Horizon 6', from: 'Steam' }, status: { ok: true } }); delete window.__st.owned['fh/fh6']; return refresh(); }); await rest();
  ok(/Play/.test(await t('#now .now-acts')) && await $(() => document.querySelector('#line .card.on').dataset.game) === 'fh/fh6', 'once it is installed the page knows, without losing your place');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
