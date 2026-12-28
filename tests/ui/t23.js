// The Library's extras: spotlight, recommendations, filters, collections, the picker, quick search, right-click and stats.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = () => p.waitForTimeout(150);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => localStorage.setItem('libOpen', JSON.stringify(['state', 'here', 'time', 'play', 'tag', 'mood', 'from', 'sys']))); await p.goto(site('index.html')); await p.waitForTimeout(1200);
  await $(() => {
    const px = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', now = Date.now() / 1000, more = {};
    const mk = (id, name, tags, o = {}) => ({ key: 'steam:' + id, source: 'steam', gid: String(id), appId: String(id), name, total: 10, earned: 0, achievements: null, last: 0, thumb: px, pic: { hero: px }, about: { tags, can: ['single'], score: 90, votes: 5000, released: 1e9 + id, series: o.series }, ...o });
    const games = [
      mk(1, 'Star Shooter', ['FPS', 'Action', 'Sci-fi'], { last: now - 3600, earned: 9 }), mk(2, 'Farm Days', ['Simulation', 'Casual', 'Relaxing'], { last: now - 86400 * 200 }),
      mk(3, 'Mars Shooter', ['FPS', 'Action', 'Sci-fi']), mk(4, 'Mars Shooter Remastered', ['FPS', 'Action', 'Sci-fi']), mk(5, 'Turnip Tycoon', ['Simulation', 'Casual']), mk(6, 'Card Duel', ['Card Game', 'Strategy']),
      mk(7, 'Bad Shooter', ['FPS', 'Action', 'Sci-fi'], { about: { tags: ['FPS', 'Action', 'Sci-fi'], can: ['multi', 'coop'], score: 20, votes: 9000 } }), mk(8, 'Grand Theft Auto V', ['Open World', 'Action'], { last: now - 86400 * 3, earned: 10 }), mk(9, 'No Facts', [], { about: undefined })];
    for (const g of games) more[g.key] = { text: 'About ' + g.name, dev: 'Some Studio', pub: 'Some Studio', label: 'Very Positive', shots: [{ small: px, big: px }, { small: px + '#2', big: px + '#2' }] };
    const lib = { games, playing: [], playtime: {}, here: ['1', '3'], steamTime: { 1: 6000, 2: 30, 8: 900 }, steamSyncAt: Date.now(), away: [] };
    window.__plays = []; window.api.library = async () => ({ ok: true, data: lib }); window.api.gameFacts = async (k) => ({ ok: true, data: more[k] || null }); window.api.play = async (x) => { window.__plays.push(x); return { ok: true, data: true }; };
    S.prefs = { ...S.prefs, favs: [], hiddenGames: [], collections: [], libSkip: [] }; window.__games = []; S.games = []; S.lib = lib; go('lib'); renderLib();
  }); await p.waitForTimeout(400);
  const names = (s) => $((s) => [...document.querySelectorAll(s + ' .lcard')].map((c) => c.getAttribute('aria-label').split(',')[0]), s), grid = () => names('#lhome .lgrid');

  // spotlight
  const on = () => $(() => { const s = document.querySelector('.lslide.on'); return s && s.textContent.replace(/\s+/g, ' '); });
  ok(/Star Shooter.*You were here/.test(await on()), 'the spotlight starts with what you played last: ' + (await on()).slice(0, 60));
  await p.click('[data-dot="1"]'); await rest(); ok(/Picked for you, because you played/.test(await on()), 'then a pick, and why: ' + (await on()).slice(0, 90));
  ok(await $(() => [...document.querySelectorAll('.lslide:not(.on)')].every((s) => s.inert)), "slides you don't see can't be reached");
  await p.mouse.move(5, 500); await $(() => document.activeElement.blur()); await p.waitForFunction(() => !document.querySelector('.lspot').matches('.wait,:hover')); await p.waitForTimeout(600); await $(() => { L.slideAt = Date.now() - 20000; }); ok(await p.waitForFunction(() => L.slide === 2, null, { timeout: 8000 }).then(() => true, () => false), 'it moves on by itself');
  await p.click('.lstill'); await $(() => { document.activeElement.blur(); L.slideAt = 0; }); const at = await $(() => L.slide); await p.mouse.move(5, 500); await p.waitForTimeout(1200); ok(await $(() => L.slide) === at, 'unless you stop it');

  // recommendations
  const picks = await names('#lhome .lshelf.picked');
  ok(/^Mars Shooter/.test(picks[0]), 'you play shooters, so a good shooter comes first: ' + picks.join(', '));
  ok(picks.filter((n) => /^Mars/.test(n)).length === 1, 'not two editions of the same game');
  ok(!picks.includes('Star Shooter') && !picks.includes('Grand Theft Auto V'), 'nothing you have played');
  ok(picks.indexOf('Bad Shooter') !== 0, 'and a game players dislike is not at the top');
  ok((await names('#lhome .lshelf.near')).join() === 'Star Shooter', 'almost finished: nine of ten achievements');
  await p.locator('#lhome .lshelf.picked .lcard').first().click({ button: 'right' }); await rest();
  await p.locator('.lmenu button', { hasText: "Don't recommend" }).click(); await rest();
  ok(!(await names('#lhome .lshelf.picked')).includes(picks[0]) && (await grid()).includes(picks[0]), "one you don't want recommended is gone from there, not from your library");

  // filters
  await p.click('[data-f=filters]'); await rest();
  ok(!await p.locator('.lspot').count() && await p.locator('.lpanel').count() === 1, 'the filters take the place of the shelves');
  await p.click('[data-f="tag:FPS"]'); await rest(); ok((await grid()).sort().join() === 'Bad Shooter,Mars Shooter,Mars Shooter Remastered,Star Shooter', 'by genre: ' + await grid());
  ok(await $(() => document.activeElement.dataset.f) === 'tag:FPS', 'the keyboard stays where it was');
  await p.click('[data-f="state:new"]'); await p.click('[data-f="play:single"]'); await rest(); ok((await grid()).sort().join() === 'Mars Shooter,Mars Shooter Remastered', 'filters narrow each other down');
  const says = await $(() => Number(document.querySelector('[data-f="here:yes"] small').textContent)); await p.click('[data-f="here:yes"]'); await rest(); ok((await grid()).length === says && says === 1, 'and each says beforehand how many are left');
  await p.click('[data-x="here:yes"]'); await rest(); ok((await grid()).length === 2, 'one can be taken away at the top');

  // collections
  await p.click('[data-f=save]'); await p.fill('.lask input', 'Space <b>guns'); await p.keyboard.press('Enter'); await rest();
  ok(await p.textContent('.lsec-bar h2') === 'Space <b>guns (2)' && !await p.locator('.lmod').count(), 'filters can be kept as a collection');
  await p.keyboard.press('Escape'); await rest(); ok(await p.locator('.lspot').count() === 1, 'Esc goes back to the home page');
  ok((await names('#lhome .lsec-col')).length === 2, 'where the collection has a shelf');
  await p.locator('#lgames .lrow', { hasText: 'Card Duel' }).click({ button: 'right' }); await p.locator('.lmenu button', { hasText: 'new collection' }).click(); await p.fill('.lask input', 'Cards'); await p.keyboard.press('Enter'); await rest();
  await p.locator('#lgames .lrow', { hasText: 'Farm Days' }).click({ button: 'right' }); await p.locator('.lmenu button', { hasText: 'Add to Cards' }).click(); await rest();
  ok(await $(() => JSON.stringify(S.prefs.collections[1].keys)) === '["steam:6","steam:2"]', 'or made by hand, with a right-click');
  await p.locator('#lgames [data-col]').nth(1).click(); await rest(); ok((await grid()).sort().join() === 'Card Duel,Farm Days', 'the list on the left opens it');
  await p.click('[data-f=ren]'); await p.fill('.lask input', 'Cards and farms'); await p.keyboard.press('Enter'); await rest(); ok(/Cards and farms/.test(await p.textContent('.lsec-bar h2')), 'it can be renamed');
  await p.click('[data-f=del]'); await rest(); ok(await $(() => S.prefs.collections.length) === 1 && (await grid()).length === 9, 'deleting it leaves the games');
  await p.locator('#lgames .lrow', { hasText: 'Bad Shooter' }).click({ button: 'right' }); await p.locator('.lmenu button', { hasText: 'Hide from library' }).click(); await rest();
  ok(!(await grid()).includes('Bad Shooter') && await p.locator('#lgames .lrow', { hasText: 'Bad Shooter' }).count() === 0, 'a hidden game is gone everywhere');
  await p.click('[data-f=filters]'); await p.click('[data-f="hid:yes"]'); await rest(); ok((await grid()).join() === 'Bad Shooter', 'and the filters find it again');
  await p.locator('.lgrid .lcard').click({ button: 'right' }); await p.locator('.lmenu button', { hasText: 'Show in library again' }).click(); await p.keyboard.press('Escape'); await rest(); ok((await grid()).length === 9, 'so it can come back');

  // the picker
  await p.click('[data-f=spin]'); await p.locator('.lspin [data-kind=pc]').click(); await p.waitForTimeout(3700);
  const won = await p.textContent('.lwon b'), mid = await $(() => { const w = document.querySelector('.lreel .win').getBoundingClientRect(), r = document.querySelector('.lreel').getBoundingClientRect(); return Math.abs(w.left + w.width / 2 - r.left - r.width / 2); });
  ok(/^(Star|Mars) Shooter$/.test(won) && mid < 2, `"What should I play?" stops on an installed game, in the middle: ${won}, ${mid.toFixed(1)}`);
  await p.click('.lspin [data-go]'); await rest(); ok((await $(() => window.__plays)).length === 1 && !await p.locator('.lmod').count(), 'Play starts it');

  // quick search
  await p.keyboard.press('Control+k'); await p.keyboard.type('gtav'); await rest(); ok(await p.textContent('#lfound .on span:not(.lico)') === 'Grand Theft Auto V', 'Ctrl+K finds it by its initials');
  await p.keyboard.press('Enter'); await p.waitForTimeout(300); ok(/Grand Theft Auto V/.test(await p.textContent('#lpage h1')) && !await p.locator('.lmod').count(), 'and Enter opens it');
  await p.keyboard.press('Control+k'); await p.keyboard.type('zzz'); await rest(); ok(await p.locator('#lfound [role=option]').count() === 1 && /Search the store for "zzz"/.test(await p.textContent('#lfound')), 'what you do not have can be looked for in the store'); await p.keyboard.press('Escape'); await rest();
  ok(!await p.locator('.lmod').count() && await $(() => !!L.sel), 'Esc closes only the search');

  // a game's page
  await $(() => lOpen('steam:1')); await p.waitForTimeout(300);
  ok(/About Star Shooter/.test(await p.textContent('.labout')) && /Some Studio/.test(await p.textContent('.lfacts')) && await p.locator('.lshots button').count() === 2, 'a page has the description, who made it and screenshots');
  ok(await $(() => $('lmain').scrollWidth <= $('lmain').clientWidth), 'nothing makes the page too wide');
  ok((await names('#lpage .lalike')).some((n) => /Mars Shooter/.test(n)), 'and games like it');
  await p.locator('.lshots button').first().click(); await p.keyboard.press('ArrowRight'); await rest(); ok(await p.textContent('.lshot p') === '2 of 2', 'screenshots open large, the arrow keys go through them'); await p.keyboard.press('Escape'); await rest(); ok(await $(() => !!L.sel && document.activeElement.dataset.shot === '0'), 'Esc brings you back to where you were');
  await p.locator('.ltags button', { hasText: 'Sci-fi' }).click(); await rest(); ok((await grid()).length === 4, 'a genre on the page shows all of them'); await p.keyboard.press('Escape'); await rest();

  // stats
  await p.click('[data-f=stats]'); await rest(); const st = (await p.textContent('.lstats')).replace(/\s+/g, ' ');
  ok(/9games/.test(st) && /19achievements/.test(st) && /116hours/.test(st) && /1games with every/.test(st), 'your library in numbers adds up: ' + st.slice(0, 130)); await p.keyboard.press('Escape');

  // the menu with the keyboard, calm motion, small window
  await p.locator('#lgames .lrow').first().focus(); await $(() => document.activeElement.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))); await p.keyboard.press('ArrowDown'); ok(await $(() => document.activeElement.textContent.trim()) === 'See the game', 'the menu works with the arrow keys'); await p.keyboard.press('Escape'); ok(await $(() => document.activeElement.classList.contains('lrow')), 'and gives the keyboard back');
  await $(() => { S.prefs.motion = 'reduced'; applyPrefs(); L.still = false; L.slideAt = 0; lSlide(0); }); await p.waitForTimeout(1200); ok(await $(() => L.slide === 0 && document.querySelector('.lstill').hidden), 'with animations off the spotlight stays put');
  await p.setViewportSize({ width: 1000, height: 660 }); await rest();
  for (const f of ['lBrowse()', "lBrowse({f:{tag:['FPS']},panel:true})", "lOpen('steam:1')"]) { await $((f) => { (0, eval)(f); }, f); await rest(); ok(await $(() => $('lmain').scrollWidth <= $('lmain').clientWidth), 'fits a small window: ' + f.slice(0, 12)); }
  await $(() => { S.prefs.theme = 'frost'; applyPrefs(); lBrowse(); }); await p.waitForTimeout(400); ok(await $(() => getComputedStyle(document.querySelector('.lslide.on .pick.alt')).color) === 'rgb(255, 255, 255)', 'in a light theme the spotlight stays readable');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
