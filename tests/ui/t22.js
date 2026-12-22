// New versions: a small button in the top bar when one is out, and an Updates part in Settings to check and download.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { let api; Object.defineProperty(window, 'api', { configurable: true, get: () => api, set: (a) => { api = a;
    const ok = (data) => Promise.resolve({ ok: true, data });
    window.__upd = { current: '3.0.0', latest: null, url: '', notes: '', checked: Date.now() - 300e3, error: '' }; window.__opened = 0; window.__checks = 0;
    a.appInfo = () => ok({ site: '', discord: false, version: '3.0.0', updates: true });
    a.updateState = () => ok(window.__upd);
    a.updateCheck = () => { window.__checks++; return ok(window.__upd); };
    a.updateOpen = () => { window.__opened++; return ok(true); };
  } }); });
  await p.goto(site('index.html')); await p.waitForTimeout(1500);
  const shown = (s) => p.evaluate((s) => { const e = document.querySelector(s); return !!e && !e.closest('[hidden]') && e.getBoundingClientRect().width > 0; }, s);
  ok(!(await shown('#updpill')), 'no button in the top bar while you have the newest version');

  await p.evaluate(() => go('settings', { section: 'set-about' })); await p.waitForTimeout(600);
  ok(await p.locator('#set-nav, .set-nav').getByText('Updates').count() === 1 && await shown('#set-about'), 'Settings has an Updates part');
  const about = () => p.locator('#set-about').innerText();
  ok(/Lodestar 3\.0\.0/.test(await about()) && /newest version/i.test(await about()) && /5 min/.test(await about()), 'it says which version you have, that it is the newest, and when it last checked: ' + JSON.stringify(await about()));
  await p.click('#s_updcheck'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => window.__checks) === 1, 'Check now asks again');

  await p.evaluate(() => { window.__upd = { ...window.__upd, latest: '3.1.0', url: 'https://github.com/x/y/releases/tag/v3.1.0', notes: 'Series follows your theme.\n<b>Achievement bars.</b>', checked: Date.now() }; window.__fire('update', window.__upd); });
  await p.waitForTimeout(400);
  ok(/3\.1\.0 is out/i.test(await about()) && /Series follows your theme/.test(await about()) && /<b>Achievement bars\.<\/b>/.test(await about()), 'a new version shows what is new in it (as plain text) ' + JSON.stringify(await about()));
  await p.click('#s_updget'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => window.__opened) === 1 && /Download 3\.1\.0/.test(await p.locator('#s_updget').innerText()), 'Download 3.1.0 opens its page');

  await p.evaluate(() => go('hub')); await p.waitForTimeout(400);
  ok(await shown('#updpill') && /New version/i.test(await p.locator('#updpill').innerText()), 'the top bar now has a New version button');
  const box = await p.locator('#updpill').boundingBox(), gear = await p.locator('#gear').boundingBox();
  ok(box && gear && box.x + box.width <= gear.x && Math.abs((box.y + box.height / 2) - (gear.y + gear.height / 2)) < 4, 'next to the gear, in line with it');
  await p.click('#updpill'); await p.waitForTimeout(700);
  ok(await shown('#set-about') && await p.evaluate(() => { const r = document.getElementById('set-about').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'it opens Settings with the Updates part in full view');
  ok(await p.evaluate(() => document.querySelectorAll('.toast').length) === 1 && /3\.1\.0/.test(await p.locator('.toast').first().innerText()), 'and once, a short note says a new version is out');

  await p.evaluate(() => { window.__upd = { ...window.__upd, latest: null, error: 'Could not reach GitHub. Check your internet connection.' }; window.__fire('update', window.__upd); }); await p.waitForTimeout(400);
  ok(/Could not reach GitHub/.test(await about()) && !(await shown('#updpill')), 'offline: Settings says so, and the button goes away');

  // the switch for everything Lodestar looks up by itself
  await p.evaluate(() => { window.__upd = { ...window.__upd, error: '', checked: 0 }; window.__sw = []; const real = window.api.prefsSet; window.api.prefsSet = (x) => { window.__sw.push(x); return real(x); }; window.__ext = []; window.api.openExternal = (u) => { window.__ext.push(u); return Promise.resolve({ ok: true, data: true }); }; window.__fire('update', window.__upd); go('settings', { section: 'set-data' }); }); await p.waitForTimeout(600);
  const look = p.locator('#set-data [data-sw="lookups"]');
  ok(await look.count() === 1 && await look.getAttribute('aria-checked') === 'true' && /Look things up online/.test(await p.locator('#set-data').innerText()), 'Your data has a switch for looking things up online, and it is on');
  await p.screenshot({ path: 'lookups.png' });
  await look.click(); await p.waitForTimeout(300);
  ok(JSON.stringify(await p.evaluate(() => window.__sw)) === '[{"lookups":false}]' && await look.getAttribute('aria-checked') === 'false', 'it can be turned off');
  ok(/doesn't check by itself/.test(await about()) && await p.locator('#s_updcheck').count() === 1, 'then Updates says it does not check by itself, and Check now is still there: ' + JSON.stringify(await about()));
  await p.click('#s_priv'); ok(/PRIVACY\.md$/.test((await p.evaluate(() => window.__ext))[0] || ''), 'the privacy policy opens from there');

  await p.addInitScript(() => { window.__noRepo = 1; });
  await p.evaluate(() => { S.appInfo.updates = false; renderSettings(); }); await p.waitForTimeout(300);
  ok(/once Lodestar is published/i.test(await about()) && !(await p.locator('#s_updcheck').count()), 'a copy that does not know where to look says so, with no Check now button');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
