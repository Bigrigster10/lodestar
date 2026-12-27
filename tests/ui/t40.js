// The Plan page: any game can be dragged to any section, and a search finds all of them.
const { launch, site } = require('./pw'), shelf = require('./shelf'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), errs = [], p = await b.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' }); p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(5000);
  const $ = (f, a) => p.evaluate(f, a), rest = (n = 200) => p.waitForTimeout(n), pic = (n) => (process.env.SAVE_PICS ? p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }) : 0);
  const state = (k) => $((k) => (Plan.of(lFind1(k)) || {}).s || '', k), next = () => $(() => Plan.list('next').map((g) => g.key).join()), docked = () => $(() => { const d = document.querySelector('.pldock'); return !!d && d.getClientRects().length > 0; });
  const at = async (s, y = 0.5) => { const l = p.locator(s).first(); await l.scrollIntoViewIfNeeded(); const r = await l.boundingBox(); return [r.x + r.width / 2, r.y + r.height * y]; };
  /** Picks something up, and lets go of it over something else. The place is looked up while dragging: the bar only shows then. */
  const drag = async (from, to, y, mid) => { const a = await at(from); await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(a[0] + 12, a[1] + 6, { steps: 3 }); await rest(120); const z = to.startsWith('.pldock') ? await p.locator(to).first().boundingBox().then((r) => [r.x + r.width / 2, r.y + r.height / 2]) : await at(to, y); await p.mouse.move(...z, { steps: 5 }); await p.mouse.move(z[0] + 1, z[1]); await rest(60); if (mid) await mid(); await p.mouse.up(); await rest(); };
  const K = (n) => 'steam:' + n, row = (s, k) => `${s} .plrow[data-k="${k}"]`;
  await p.goto(site('index.html')); await rest(700); await shelf(p);
  const fresh = (plan) => $((plan) => { S.prefs.plan = plan; S.prefs.gameNotes = {}; L.page = 'plan'; go('lib'); lOpen(null); renderLib(); document.getElementById('lmain').scrollTo(0, 0); }, plan);
  const base = { [K(1)]: { s: 'now', at: 50 }, [K(2)]: { s: 'next', at: 40, o: 1 }, [K(3)]: { s: 'next', at: 40, o: 2 }, [K(4)]: { s: 'done', at: 30 }, [K(5)]: { s: 'stop', at: 20 } };
  // sections are there to drop on, even with nothing in them
  await fresh({}); await rest(); ok(await $(() => ['now', 'next', 'done', 'stop'].every((s) => document.querySelector(`#lhome [data-drop="${s}"]`))), 'all four sections are there, empty ones too');
  // straight onto a section
  await fresh(base); await rest(); ok(!(await docked()), 'no bar while nothing is dragged');
  await drag(row('.plnow', K(1)), '.plnext h2', 0.5, async () => { ok(await docked(), 'the bar with all sections shows while dragging'); ok(await $(() => !!document.querySelector('.plnext.over')), 'the section under it lights up'); await pic('drag-section'); });
  ok(await state(K(1)) === 'next' && await next() === [2, 3, 1].map(K).join(), 'playing now to up next: at the end ' + await next()); ok(!(await docked()) && !(await $(() => document.querySelector('.over,.held'))), 'the bar goes away and nothing stays lit');
  await drag(row('.plnext', K(3)), '.plnow h2'); ok(await state(K(3)) === 'now', 'up next to playing now');
  // between two of up next
  await fresh(base); await rest(); await drag(row('.plnow', K(1)), row('.plnext', K(3)), 0.2); ok(await next() === [2, 1, 3].map(K).join(), 'dropped on the top half of a game: before it ' + await next());
  await fresh(base); await rest(); await drag(row('.plnow', K(1)), row('.plnext', K(2)), 0.85); ok(await next() === [2, 1, 3].map(K).join(), 'on the bottom half: after it ' + await next());
  await drag(row('.plnext', K(3)), row('.plnext', K(2)), 0.3); ok(await next() === [3, 2, 1].map(K).join(), 'the order still changes by dragging ' + await next());
  // the bar
  await fresh(base); await rest(); for (const [s, k] of [['done', 1], ['stop', 2], ['now', 3]]) { await drag(row(k === 1 ? '.plnow' : '.plnext', K(k)), `.pldock [data-drop=${s}]`, 0.5, s === 'done' ? async () => { ok(await $(() => !!document.querySelector('.pldock .over')), 'the bar lights up'); await pic('drag-dock'); } : null); ok(await state(K(k)) === s, 'the bar: to ' + s); }
  await drag('.pldone .lcard[data-k="steam:4"]', '.pldock [data-drop=next]'); ok(await state(K(4)) === 'next', 'a finished game can go back up next');
  await drag('.plstop .lcard[data-k="steam:5"]', '.pldock [data-drop=now]'); ok(await state(K(5)) === 'now', 'and one that was not for you, too');
  await drag(row('.plnow', K(5)), '.pldock [data-drop=""]'); ok(await state(K(5)) === '', 'or off the plan');
  // where games come from
  await fresh(base); await rest(); await drag('.plgives .lcard[data-k="steam:6"]', '.pldock [data-drop=done]'); ok(await state(K(6)) === 'done', 'a suggestion can be dragged');
  await $(() => Plan.set(lFind1('steam:6'), '')); await rest(); await drag('#lside .lrow[data-k="steam:6"], .lrow[data-k="steam:6"]', '.plnow h2'); ok(await state(K(6)) === 'now' && await $(() => !L.sel), 'and one from the list on the left, without opening it');
  // nothing happens
  await fresh(base); await rest(); const was = await $(() => JSON.stringify(S.prefs.plan)); await drag(row('.plnow', K(1)), '.plnow h2'); ok(await $(() => JSON.stringify(S.prefs.plan)) === was, 'back where it was: nothing changes');
  await drag(row('.plnow', K(1)), '#lsearch'); ok(await $(() => JSON.stringify(S.prefs.plan)) === was && !(await docked()), 'let go somewhere else: nothing changes');
  await $(() => { L.page = 'home'; renderLib(); }); await rest(); ok(await $(() => { const c = document.querySelector('#lhome .lcard'); c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return !c.draggable; }), 'on other pages games are not dragged');
  // search
  await fresh(base); await rest(); const found = () => $(() => [...document.querySelectorAll('.plfound .plrow .plname')].map((x) => x.innerText)), say = () => $(() => document.querySelector('.plcount').textContent);
  await p.fill('#plq', 'game 6'); await rest(); ok((await found()).join() === 'Steam game 6', 'search finds a game ' + (await found()).join()); ok(await $(() => document.activeElement.id === 'plq'), 'and you can keep typing'); ok(/1 game/.test(await say()), 'it says how many');
  await p.fill('#plq', '6 steam'); await rest(); ok((await found()).join() === 'Steam game 6', 'the words can be in any order');
  await p.fill('#plq', 'steam'); await rest(); ok((await found()).length === 6, 'games on the plan are in it, too'); ok(await $(() => document.querySelector('.plfound .plrow[data-k="steam:4"] [data-put=done]').getAttribute('aria-pressed')) === 'true', 'and it shows where they are'); await pic('plan-search');
  await p.fill('#plq', 'star quest'); await rest(); ok((await found()).length > 0, 'console games are in it'); await p.fill('#plq', 'a'); await rest(); const n = (await found()).length; ok(n === 8 && await $(() => !!document.querySelector('[data-more]')), 'a long list starts short'); await p.click('[data-more]'); await rest(); ok((await found()).length > 8, 'and can show all');
  await p.fill('#plq', 'zzzz'); await rest(); ok(/No game/.test(await say()) && !(await found()).length, 'nothing found is said');
  await p.fill('#plq', 'game 6'); await rest(); await p.click('.plfound [data-put=next]'); await rest(); ok(await state(K(6)) === 'next', 'a click puts it in a section'); ok(await $(() => document.activeElement.dataset.put === 'next'), 'the keyboard stays there'); await p.click('.plfound [data-put=next]'); await rest(); ok(await state(K(6)) === '', 'and again takes it off');
  await drag('.plfound .plrow', '.plnow h2'); ok(await state(K(6)) === 'now', 'a found game can be dragged to a section');
  await $((k) => { S.prefs.hiddenGames = [k]; renderLib(); }, K(6)); await p.fill('#plq', 'game 6x'); await p.fill('#plq', 'game 6'); await rest(); ok(!(await found()).length, 'hidden games stay hidden'); await $(() => { S.prefs.hiddenGames = []; });
  await p.focus('#plq'); await p.keyboard.press('Escape'); await rest(); ok(await p.inputValue('#plq') === '' && await $(() => !document.querySelector('.plfound') && L.page === 'plan'), 'Esc empties it and you stay here');
  await p.fill('#plq', 'game 2'); await rest(); await p.click('.ltabs [data-tab=home]'); await rest(); await p.click('.ltabs [data-tab=plan]'); await rest(); ok(await p.inputValue('#plq') === '' && !(await found()).length, 'coming back starts fresh');
  // looks
  const fits = () => $(() => { const m = document.querySelector('#lmain'); return m.scrollWidth <= m.clientWidth + 1; });
  await p.fill('#plq', 'steam'); await p.setViewportSize({ width: 820, height: 600 }); await $(() => { S.prefs.theme = 'paper'; applyPrefs(); }); await rest(300); ok(await fits(), 'a small window works'); await pic('plan-search-small');
  await drag(row('.plfound', K(1)), '.pldock [data-drop=done]', 0.5, async () => { ok(await $(() => { const r = document.querySelector('.pldock').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }), 'the bar fits, too'); await pic('drag-small'); });
  ok(!errs.length, 'no errors ' + JSON.stringify(errs)); await b.close();
})().catch((e) => { ok(false, 'crashed: ' + e.stack); process.exit(1); });
