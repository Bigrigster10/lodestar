// The first start of someone with no games and no accounts: no screen may be a dead end.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1240, height: 840 }, reducedMotion: 'reduce' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { let api; Object.defineProperty(window, 'api', { configurable: true, get: () => api, set: (a) => { api = a; window.__games = [];
    a.library = () => Promise.resolve({ ok: true, data: { rev: 1, games: window.__games, playing: [], playtime: {}, sync: null, away: [] } });
    a.commStatus = () => Promise.resolve({ ok: true, data: { configured: false, signedIn: false, url: '' } }); } }); });
  await p.goto(site('index.html')); await p.waitForTimeout(1200);
  const text = (q) => p.evaluate((q) => document.querySelector(q).innerText, q);
  const lib = () => p.evaluate(async () => { S.lib.games = window.__games; go('lib'); L.q = ''; L.show = 'all'; renderLib(); });

  await p.evaluate(() => go('hub')); await p.waitForTimeout(400);
  const cut = await p.evaluate(() => [...document.querySelectorAll('#hub .door-text *')].filter((e) => !e.children.length && e.scrollWidth > e.clientWidth + 1 && e.clientWidth).map((e) => e.textContent));
  ok(!cut.length, 'no text on the home menu is cut off: ' + JSON.stringify(cut));
  await lib(); await p.waitForTimeout(300);
  ok(/Your library is empty/.test(await text('#lhome')) && !/No games match/.test(await text('#libv')), 'the empty Library says so, and not that nothing matches: ' + JSON.stringify(await text('#lhome')));
  ok(!(await p.$('#lsortsel')), 'with nothing to sort');
  ok(await p.evaluate(() => [...document.querySelectorAll('#lhome button')].map((x) => x.textContent).join() === 'Connect accounts,Add game folders'), 'and two ways on');
  if (await p.$('#l_local')) {
    await p.click('#l_local'); ok(await p.evaluate(() => document.body.dataset.view === 'ach' && S.mode === 'local'), 'Add game folders opens the Local tab');
    await lib(); await p.click('#l_steam'); await p.waitForTimeout(200); ok(await p.isVisible('.cnlist'), 'Connect accounts opens the list of them'); await p.keyboard.press('Escape');
  } else ok(false, 'the buttons work');
  await p.evaluate(() => { window.__st = S.found.state; S.found.state = { ...(S.found.state || {}), on: true, busy: true, step: 'folders', at: 0 }; }); await lib();
  ok(!(await p.evaluate(() => pcLooking())) || /Looking for the games on this PC/.test(await text('#lhome')), 'while it is still looking, it says that instead');
  await p.evaluate(() => { S.found.state = { ...S.found.state, busy: false, at: Date.now() }; renderPc(); }); ok(/Your library is empty/.test(await text('#lhome')), 'and when nothing was found, the message comes back by itself');
  await p.evaluate(() => { S.found.state = window.__st; window.__games = [{ key: 'steam:1', source: 'steam', gid: '1', appId: '1', name: 'Halo', thumb: null, total: 0, earned: 0, achievements: null, last: 0 }]; }); await lib();
  await p.waitForTimeout(200);   // covers are only drawn once they're in view
  ok(/Halo/.test(await text('#lhome')), 'the first game replaces the message');
  await p.evaluate(() => { L.q = 'zzz'; renderLib(); }); ok(/No games match/.test(await text('#lhome')) && !/empty/.test(await text('#lhome')), 'a search that finds nothing still says no games match');

  // no community server yet: no Social tab, and nobody who had it open last time ends up there
  await p.evaluate(() => { go('ach'); localStorage.setItem('mode', 'social'); }); await p.reload(); await p.waitForTimeout(1200); await p.evaluate(() => go('ach')); await p.waitForTimeout(400);
  const tabs = await p.evaluate(() => { const bs = [...document.querySelectorAll('#tabs button')].filter((b) => b.offsetWidth), on = document.querySelector('#tabs button.on'), l = document.querySelector('#tabs button[data-m=home]').getBoundingClientRect(), r = document.querySelector('#tabs button[data-m=epic]').getBoundingClientRect(), box = document.querySelector('#tabs').getBoundingClientRect(); return { names: bs.map((b) => b.dataset.m), on: on && on.dataset.m, mode: S.mode, pill: document.querySelector('#tabpill').offsetWidth, home: l.width, gap: Math.round(box.right - r.right) }; });
  ok(!tabs.names.includes('social') && tabs.names.length === 9, 'without a server there is no Social tab ' + JSON.stringify(tabs));
  ok(tabs.mode === 'home' && tabs.on === 'home' && Math.abs(tabs.pill - tabs.home) < 2, 'who had it open last time sees all their games');
  ok(tabs.gap < 12, 'and the tabs leave no hole');
  if (process.env.SAVE_PICS) await p.screenshot({ path: require('path').join(process.env.SAVE_PICS, 'nosocial.png') });
  await p.evaluate(async () => { go('ach'); await setMode('social'); }); await p.waitForTimeout(400);
  const s = await text('#main');
  ok(/Leaderboards aren't open yet/.test(s) && !/SETUP\.md/.test(s), 'Social says leaderboards are not open yet, without talking about server files: ' + JSON.stringify(s.slice(0, 200)));
  ok(!(await p.isVisible('#curl')), 'the server address is tucked away');
  if (await p.$('#main details summary')) { await p.click('#main details summary'); ok(await p.isVisible('#curl') && await p.isVisible('#curlgo'), 'and one click away for someone who runs a server'); } else ok(false, 'and one click away for someone who runs a server');
  ok(!/in this copy of Lodestar/.test(await text('#games')), 'the side list says the same in plain words');
  await p.click('#gear'); await p.waitForTimeout(300); await p.click('#s_report'); await p.waitForTimeout(400);
  ok(await p.isVisible('#rep') && await p.isVisible('#repcopy') && /Steam ID and keys are left out/.test(await text('#main')), 'Settings has Report a problem, which shows the report and says what is in it');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
