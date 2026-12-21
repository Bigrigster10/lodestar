// The Library tab: Steam's library layout (a list of every game on the left, shelves of covers on the right, a page per game).
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(site('index.html')); await p.waitForTimeout(1500);
  const shown = (s) => p.evaluate((s) => { const e = document.querySelector(s); return !!e && !e.closest('[hidden]') && e.getBoundingClientRect().width > 0; }, s);
  const tab = p.locator('#ab-tabs [data-view=lib]');
  ok(await tab.count() === 1 && /Library/i.test(await tab.textContent()), 'a Library tab in the top bar');
  await tab.click(); await p.waitForTimeout(500);
  ok(await shown('#libv') && !(await shown('#app')) && await p.evaluate(() => document.body.dataset.view) === 'lib', 'it opens its own screen');
  const n = await p.evaluate(() => libGames().length);
  ok(n > 0 && await p.locator('#lgames .lrow:not(.fav)').count() === n, `every game is in the list on the left (favorites also on top): ${await p.locator('#lgames .lrow:not(.fav)').count()} of ${n}`);
  ok(await p.locator('#lhome .lshelf.recent .lcard').count() >= 1, 'a shelf of recent games');
  ok(await p.locator('#lhome .lgrid .lcard').count() === n && new RegExp('All games \\(' + n + '\\)').test(await p.textContent('#lhome')), 'and all games as covers, with how many');
  const first = await p.evaluate(() => [...document.querySelectorAll('#lhome .lshelf.recent .lcard')].map((c) => c.dataset.k)[0]);
  ok(first === await p.evaluate(() => libGames().sort((a, b) => (b.last || 0) - (a.last || 0))[0].key), 'the most recent game comes first');
  // search
  await p.fill('#lsearch', 'portal'); await p.waitForTimeout(200);
  ok(await p.locator('#lgames .lrow:not(.fav)').count() === 1 && /Portal/.test(await p.textContent('#lgames')), 'search narrows the list');
  await p.fill('#lsearch', ''); await p.waitForTimeout(200);
  // a game's page
  await p.evaluate(() => { window.api.play = async (x) => { window.__played = x; return { ok: true, data: true }; }; });
  await p.locator('#lgames .lrow', { hasText: 'Portal Puzzles' }).click(); await p.waitForTimeout(400);
  ok(await shown('#lpage') && !(await shown('#lhome')) && /Portal Puzzles/.test(await p.textContent('#lpage h1')), 'clicking a game opens its page');
  ok(await p.evaluate(() => document.querySelector('#lgames .lrow.on') && /Portal/.test(document.querySelector('#lgames .lrow.on').textContent)), 'and marks it in the list');
  ok(/11\s*\/\s*13/.test(await p.textContent('#lpage .lach')), 'achievements on the bar: ' + (await p.textContent('#lpage .lach')).trim().replace(/\s+/g, ' '));
  await p.click('#lplay'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => JSON.stringify(window.__played)) === JSON.stringify({ type: 'steam', id: '620' }), 'Play starts it through Steam: ' + await p.evaluate(() => JSON.stringify(window.__played)));
  ok(await p.locator('#lpage .lrecent .lun').count() >= 1, 'recent unlocks are shown');
  await p.click('#lback'); await p.waitForTimeout(300);
  ok(await shown('#lhome') && !(await p.locator('#lgames .lrow.on').count()), 'Back goes to the shelves');
  await p.locator('#lhome .lgrid .lcard', { hasText: 'Portal Puzzles' }).click(); await p.waitForTimeout(300);
  ok(await shown('#lpage'), 'a cover opens the page too');
  await p.click('#lachv'); await p.waitForTimeout(900);
  ok(await p.evaluate(() => document.body.dataset.view) === 'ach' && await p.evaluate(() => S.mode) === 'steam' && /Portal Puzzles/.test(await p.textContent('#main')), 'Achievements opens the game in the Achievements tab (here: asks to connect Steam first)');
  await p.keyboard.press('Control+3'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.body.dataset.view) === 'lib', 'Ctrl+3 opens the Library');
  await p.evaluate(() => setPref({ theme: 'steam' })); await p.waitForTimeout(300);
  ok(await shown('#libv'), 'it works in the Steam theme');
  // the home menu has a Library choice, with key 3
  await p.keyboard.press('Control+0'); await p.waitForTimeout(400);
  ok(await p.locator('#hub .door').count() === 4 && await p.locator('#hub .door[data-go=lib]').count() === 1 && await p.locator('#hub .door[data-go=series]').count() === 1, 'the home menu has four choices, Library and Series among them');
  ok(/Series/.test(await p.textContent('#door-series')) && await p.locator('#door-series .door-art.series i').count() >= 4, 'the Series card has a name and a picture');
  await p.evaluate(() => go('hub')); await p.waitForTimeout(300); await p.keyboard.press('4'); await p.waitForTimeout(300); ok(await p.evaluate(() => document.body.dataset.view) === 'series', 'pressing 4 on the home menu opens Series'); await p.evaluate(() => go('hub')); await p.waitForTimeout(300);
  ok(/\d+ games?/.test(await p.textContent('#door-lib-sub')) && (await p.locator('#door-lib-art img, #door-lib-art .ph').count()) >= 3, 'it says how many games and shows covers: ' + await p.textContent('#door-lib-sub'));
  await p.click('#hub .door[data-go=lib]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.body.dataset.view) === 'lib', 'it opens the Library');
  await p.keyboard.press('Control+0'); await p.waitForTimeout(300); await p.keyboard.press('3'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.body.dataset.view) === 'lib', 'pressing 3 on the home menu opens it too');
  await p.keyboard.press('Control+0'); await p.waitForTimeout(300);
  const fit = await p.evaluate(() => { const d = [...document.querySelectorAll('#hub .door')].map((e) => e.getBoundingClientRect()); return d.every((r) => Math.abs(r.top - d[0].top) <= 6) && d.every((r) => r.right <= innerWidth); });
  ok(fit, 'the four sit side by side and fit the window');
  await p.screenshot({ path: 'r19_hub.png' });
  for (const [w, h] of [[1100, 720], [1240, 840]]) {
  await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(300);
  ok(await p.evaluate(() => { const h = document.getElementById('hub'), d = [...document.querySelectorAll('#hub .door')]; return h.scrollHeight - h.clientHeight <= 1 && d.every((e) => [...e.querySelectorAll('.door-art *')].every((a) => { const r = a.getBoundingClientRect(), b = e.getBoundingClientRect(); return !r.width || (r.left >= b.left - 1 && r.right <= b.right + 1); })); }), `at ${w}x${h} nothing sticks out of its card and nothing scrolls`);
  }
  ok(await p.evaluate(() => { const o = S.prefs.startIn; S.prefs.startIn = 'series'; const v = startView(); S.prefs.startIn = o; return v; }) === 'series', 'Lodestar can open on Series');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
