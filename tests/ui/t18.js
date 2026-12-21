// The library page: a game page laid out like Steam's library (big picture, then a bar with Play, the numbers and achievements).
// On by default with the Steam theme, a switch in Settings for every theme.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(site('index.html')); await p.waitForTimeout(1500);
  const lib = () => p.evaluate(() => document.body.classList.contains('libpage'));
  const box = (s) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(), c = getComputedStyle(e); return { x: r.x, y: r.y, w: r.width, h: r.height, shown: c.display !== 'none' && r.width > 0 }; }, s);
  ok(!(await lib()), 'Galaxy keeps the usual game page');
  await p.locator('#games .game').first().click(); await p.waitForTimeout(700);
  ok((await box('#ring')).shown && !(await box('.stat.lach')).shown, 'the usual page: the ring, and no achievement bar in the numbers');
  await p.evaluate(() => setPref({ theme: 'steam' })); await p.waitForTimeout(400);
  ok(await lib(), 'the Steam theme turns the library page on');
  const head = await box('.head'), main = await box('main'), play = await box('#play'), ach = await box('.stat.lach'), title = await box('#titlerow');
  ok(!(await box('#ring')).shown, 'no ring on the library page');
  ok(head.w >= main.w - 20, 'the picture runs the whole width: ' + head.w + ' of ' + main.w);
  ok(title.y > head.y + 90, 'the title sits low in the header (this game has no picture, so less): ' + Math.round(title.y - head.y));
  ok(ach.shown && Math.abs((ach.y + ach.h / 2) - (play.y + play.h / 2)) < 30 && ach.x > play.x, 'Play, then the achievements on the same bar');
  ok(/1\s*\/\s*13/.test(await p.textContent('.stat.lach')) && /Achievements/i.test(await p.textContent('.stat.lach')), 'achievements as unlocked of total: ' + (await p.textContent('.stat.lach')).trim());
  ok(await p.evaluate(() => { const i = document.querySelector('.stat.lach .lprog i'); return !!i && Math.abs(parseFloat(i.style.width) - 8) < 1; }), 'with a bar showing how far: 8%');
  ok(await p.evaluate(() => !!document.querySelector('#play') && !!document.querySelector('#share') && !!document.querySelector('#openfolder')), 'all the buttons are still there');
  // the switch in Settings, for every theme
  await p.evaluate(() => document.getElementById('gear').click()); await p.waitForTimeout(400);
  ok(await p.getAttribute('[data-sw=libPage]', 'aria-checked') === 'true', 'Settings show it on');
  await p.click('[data-sw=libPage]'); await p.waitForTimeout(200);
  ok(!(await lib()) && await p.evaluate(() => window.__prefs.libPage) === false, 'it can be turned off with the Steam theme');
  await p.click('[data-themepick=galaxy]'); await p.waitForTimeout(200); await p.click('[data-sw=libPage]'); await p.waitForTimeout(200);
  ok(await lib() && await p.evaluate(() => window.__prefs.libPage) === true, 'and on with any other theme');
  await p.click('#s_done'); await p.waitForTimeout(500);
  ok((await box('.stat.lach')).shown && !(await box('#ring')).shown, 'Galaxy with the library page');
  await p.screenshot({ path: 'r18_galaxy_lib.png' });
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
