// Light on the PC: the page cleans up when you pause, and nothing moves while another program is in front.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1360, height: 860 } }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = (n = 200) => p.waitForTimeout(n);
  p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript(() => { window.__gc = 0; window.__soon = 0; let moved = 0; window.gc = () => { window.__gc++; if (performance.now() - moved < 290) window.__soon++; }; addEventListener('wheel', () => { moved = performance.now(); window.__gc = 0; }, true); window.__raf = 0; const was = window.requestAnimationFrame; window.requestAnimationFrame = (f) => { window.__raf++; return was.call(window, f); }; });
  await p.goto(site('index.html')); await rest(1200);
  const gcs = () => $(() => window.__gc), frames = async () => { await $(() => { window.__raf = 0; }); await rest(700); return $(() => window.__raf); };
  await $(() => { Rest.wait = 300; window.__gc = 0; Rest.soon(); }); for (let i = 0; i < 4; i++) { await p.mouse.wheel(0, 100); await rest(120); } ok(await $(() => window.__soon) === 0, 'it never cleans up while you scroll');   // judged by when the scrolling arrived: on a busy PC, the steps can be a second apart
  await rest(600); ok(await gcs() === 2, 'but once you stop, twice (pictures go the second time)'); await rest(700); ok(await gcs() === 2, 'and then it leaves it at that'); await $(() => { Rest.wait = 60; Rest.soon(); }); await rest(1500); ok(await gcs() === 5, 'left open, it does it again now and then'); await $(() => { Rest.wait = 300; window.__gc = 2; });
  await p.keyboard.press('Shift'); await rest(700); ok(await gcs() === 4, 'the next time you did something, again');
  for (const th of ['galaxy', 'winter']) {
    await $((t) => { S.prefs.theme = t; S.prefs.motion = 'full'; applyPrefs(); }, th); await rest(400); const on = await frames();
    await $(() => Rest.front(false, 50)); await rest(200); const off = await frames(); ok(on > 10 && off === 0, `${th}: nothing is drawn while another program is in front (${on}, then ${off})`);
    ok(await $(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getTiming().iterations === Infinity).length) === 0, 'and nothing moves by itself');
    await $(() => Rest.front(true)); await rest(200); ok(await frames() > 10, 'it goes on when you are back');
  }
  await $(() => { Rest.front(false, 300); Rest.front(true); }); await rest(500); ok(await frames() > 10, 'a quick look at something else changes nothing');
  await $(() => { Rest.front(false, 50); }); await rest(150); await $(() => { S.prefs.theme = 'galaxy'; applyPrefs(); }); ok(await frames() === 0, 'a change of theme does not wake it'); await $(() => Rest.front(true));
  // may the page go?
  const may = () => $(() => window.mayRest()); await $(() => go('lib')); await rest(300); ok((await may()).view === 'lib', 'it says which page you were on'); await $(() => { const m = document.createElement('div'); m.className = 'modal'; document.body.append(m); }); ok(await may() === false, 'a window with something open in it stays'); await $(() => document.querySelector('.modal').remove());
  await $(() => { S.editing = true; }); ok(await may() === false, 'so does one where you are changing something'); await $(() => { S.editing = false; }); await $(() => go('settings')); await rest(200); ok((await may()).view !== 'settings', 'from the settings you come back to where you were before');
  ok(!errs.length, 'no page errors: ' + errs.join(' | ')); await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
