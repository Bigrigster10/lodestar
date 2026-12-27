// Your plan: what you're playing, what's next and in which order, what you finished, and notes per game.
const { launch, site } = require('./pw'), shelf = require('./shelf'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), errs = [], p = await b.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' }); p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(5000);
  const $ = (f, a) => p.evaluate(f, a), rest = (n = 250) => p.waitForTimeout(n), txt = (s) => $((s) => { const e = document.querySelector(s); return e ? e.innerText : null; }, s), pic = (n) => (process.env.SAVE_PICS ? p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }) : 0), fits = (s) => $((s) => { const x = document.querySelector(s); return !!x && x.scrollWidth <= x.clientWidth + 1; }, s);
  await p.goto(site('index.html')); await rest(700);
  await shelf(p); await $(() => { S.prefs.plan = {}; S.prefs.gameNotes = {}; go('lib'); renderLib(); }); await rest(400);
  const keys = await $(() => lEvery().filter((g) => !g.sys).slice(0, 6).map((g) => g.key)), names = await $((k) => k.map((x) => lFind1(x).name), keys), state = (k) => $((k) => (Plan.of(lFind1(k)) || {}).s || '', k), next = () => $(() => [...document.querySelectorAll('.plnext .plrow .plname')].map((x) => x.innerText));
  await p.click('.ltabs [data-tab=plan]'); await rest(); ok(/Nothing up next/.test(await txt('#lhome')), 'it starts empty and says what to do'); await pic('plan-empty');
  // from a game's page
  await $((k) => lOpen(k), keys[0]); await rest(); ok(/Add to your plan/.test(await txt('#lplan')), 'a game page has it'); await p.click('#lplan'); await rest();
  await p.fill('.plask textarea', 'Stopped at the bridge.\nBuy arrows <b>first</b>'); await p.click('.plask [data-s=now]'); await rest(); await pic('plan-ask'); await p.click('.plask #plok'); await rest();
  ok(await state(keys[0]) === 'now' && /Playing now/.test(await txt('#lplan')), 'marked as playing'); ok(/Stopped at the bridge/.test(await txt('.plnote')) && /<b>first<\/b>/.test(await txt('.plnote')), 'the note is on the page, as typed'); await pic('plan-page');
  await p.click('#lplan'); await rest(); ok(await p.inputValue('.plask textarea') === 'Stopped at the bridge.\nBuy arrows <b>first</b>', 'and can be changed'); await p.fill('.plask textarea', 'New words'); await p.keyboard.press('Escape'); await rest(); ok(/New words/.test(await txt('.plnote')), 'closing the window keeps what you typed');
  // the order
  await $((k) => { for (const x of k) Plan.set(lFind1(x), 'next'); lOpen(null); }, keys.slice(1, 4)); await rest(); ok((await next()).join() === names.slice(1, 4).join(), 'up next, in the order they were added ' + (await next()).join());
  await p.locator('.plnext .plrow').nth(2).locator('[data-up]').click(); await rest(); ok((await next()).join() === [names[1], names[3], names[2]].join(), 'one can go up'); ok(await $(() => document.activeElement && document.activeElement.matches('.plstep')), 'and the keyboard stays on it');
  await p.locator('.plnext .plrow').nth(0).dragTo(p.locator('.plnext .plrow').nth(2), { targetPosition: { x: 300, y: 80 } }); await rest(); ok((await next()).join() === [names[3], names[2], names[1]].join(), 'or be dragged ' + (await next()).join());
  await pic('plan-tab'); ok(await fits('#lmain'), 'nothing sticks out');
  await p.locator('.plnext .plrow').nth(0).locator('[data-to=now]').click(); await rest(); ok(await state(keys[3]) === 'now' && (await next()).length === 2, 'start one: it moves to playing now');
  await p.locator('.plnow .plrow').nth(0).locator('[data-to=done]').click(); await rest(); ok(await $(() => document.querySelectorAll('.pldone .lcard').length) === 1, 'finished ones are kept');
  // elsewhere
  await p.click('.ltabs [data-tab=home]'); await rest(); ok(await $(() => !!document.querySelector('.lshelf.upnext .lcard')), 'the home page shows what is up next');
  await $((k) => Plan.set(lFind1(k), 'stop'), keys[4]); ok(await $((k) => Plan.off().has(k), keys[4]) && await $((k) => !lTaste().picks.some((x) => x.g.key === k), keys[4]), 'not for me: never recommended');
  ok(await $((k) => { L.f = { plan: ['stop'] }; const l = lGames(); L.f = {}; return l.length === 1 && l[0].key === k; }, keys[4]), 'and there is a filter for it');
  await $((k) => lMenu(lFind1(k), 300, 200), keys[5]); await p.click('.lmenu button:has-text("Add to Up next")'); await rest(); ok(await state(keys[5]) === 'next', 'the right-click menu adds one, too');
  await $((k) => Plan.set(lFind1(k), ''), keys[5]); ok(await state(keys[5]) === '', 'and it can be taken off');
  // big picture mode
  await $(() => Big.open()); await rest(500); ok(/Up next/.test(await txt('#big')), 'big picture mode has the shelf'); await $((k) => { document.querySelector(`#big [data-k="${CSS.escape(k)}"]`).click(); }, keys[2]); await rest(400); await p.click('#big [data-act=opts]'); await rest(); await p.click('#big .bsheet >> text=Your plan'); await rest(); await p.click('#big .bsheet >> text=Finished'); await rest(); ok(await state(keys[2]) === 'done', 'and its options'); await $(() => Big.close());
  await $(() => { L.page = 'plan'; go('lib'); lOpen(null); renderLib(); }); await p.setViewportSize({ width: 820, height: 600 }); await $(() => { S.prefs.theme = 'paper'; applyPrefs(); }); await rest(400); ok(await fits('#lmain'), 'a small window works'); await pic('plan-small');
  ok(!errs.length, 'no errors ' + JSON.stringify(errs)); await b.close();
})().catch((e) => { ok(false, 'crashed: ' + e.stack); process.exit(1); });
