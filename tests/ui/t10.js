// Lodestar's own screens: the home menu, Add to Steam (with a pretend adder from mock2.js), settings and the top bar.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
(async () => {
  const b = await launch();
  for (const rm of ['no-preference', 'reduce']) {
    const p = await b.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: rm, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => { window.__startIn = 'hub'; });
    await p.goto(site('index.html')); await p.waitForTimeout(1200);
    const T = `[${rm}]`, shot = (n) => p.screenshot({ path: `t10_${n}_${rm === 'reduce' ? 'still' : 'moving'}.png` });

    // home menu
    const ua = await p.evaluate(() => navigator.userAgent);
    ok(process.env.PW_ENGINE ? true : /Electron\//.test(ua), T + ' runs in Electron\'s engine, like the app (' + (ua.match(/(Electron|Chrome|Edg)\/[\d]+/g) || []).join(', ') + ')');
    ok(await p.isVisible('#hub') && !(await p.isVisible('#app')) && !(await p.isVisible('#adder')), T + ' opens on the home menu');
    const lay = await p.evaluate(() => [...document.querySelectorAll('.door')].map((d) => {
      const r = d.getBoundingClientRect(), a = d.querySelector('.door-art').getBoundingClientRect(), t = d.querySelector('.door-text').getBoundingClientRect();
      const fan = [...d.querySelectorAll('.fan > *')].map((e) => e.getBoundingClientRect());
      return Math.abs(a.width - (r.width - 2)) < 2 && Math.abs(t.width - (r.width - 2)) < 2 && fan.every((b) => b.left >= r.left - 1 && b.right <= r.right + 1);
    }));
    ok(lay.length === 5 && lay.every(Boolean), T + ' each card is filled edge to edge, covers inside it ' + JSON.stringify(lay));
    ok(await p.evaluate(() => document.documentElement.dataset.theme === 'galaxy' && document.documentElement.classList.contains('galaxy-on')), T + ' Galaxy theme and its sky are the default');
    ok(await p.evaluate(() => document.title) === 'Lodestar', T + ' window title');
    ok(/^368 PC games in Nova's Steam library$/.test(await text(p, '#door-adder-sub')), T + ' adder door: game count (' + await text(p, '#door-adder-sub') + ')');
    ok(await p.locator('#door-adder-art .fan img').count() === 5, T + ' adder door: the five newest covers');
    ok(/^Last time: 12 games added, 2 days ago$/.test(await text(p, '#door-adder-meta')), T + ' adder door: the last add (' + await text(p, '#door-adder-meta') + ')');
    ok(/achievements unlocked in \d+ games$/.test(await text(p, '#door-ach-sub')) && /^Latest: .+ in .+, /.test(await text(p, '#door-ach-meta')), T + ' achievements door: totals and the latest unlock (' + await text(p, '#door-ach-meta') + ')');
    ok(await p.evaluate(() => document.body.dataset.view === 'hub' && getComputedStyle(document.querySelector('#ab-tabs')).visibility === 'hidden'), T + ' tool tabs stay out of the way on the home menu');
    await shot('hub');

    // the line under the doors: the keys, or the offer to wake the sky when it only stands still because of Windows
    const foot = () => text(p, '#hub-foot'), isStill = () => p.evaluate(() => document.body.classList.contains('still'));
    const KEYS = /^(Your \d{4} in games is ready)?\s*Press 1 to 5 to open one/, NOTE = /^Windows has animations turned off, so the stars stand still/;
    if (rm === 'reduce') {
      ok(await isStill() && NOTE.test(await foot()), T + ' Windows has animations off: the sky is still and the menu says why (' + await foot() + ')');
      await p.click('#hub-calm'); await p.waitForTimeout(100);
      ok(await isStill() && KEYS.test(await foot()) && await p.evaluate(() => window.__prefs.motion) === 'reduced', T + ' "Keep them still" is remembered and the note goes away');
      await p.evaluate(() => setPref({ motion: 'system', theme: 'minimal' })); await p.waitForTimeout(100);
      ok(KEYS.test(await foot()), T + ' no note in themes without a sky');
      await p.evaluate(() => setPref({ theme: 'galaxy' })); await p.waitForTimeout(100);
      await p.focus('#hub-wake'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
      ok(!(await isStill()) && KEYS.test(await foot()) && await p.evaluate(() => window.__prefs.motion) === 'full', T + ' "Turn on shooting stars" starts the sky');
      ok(await p.evaluate(() => Galaxy.meteors) > 0, T + ' and a shooting star answers right away');
      ok(await p.evaluate(() => !!document.activeElement.closest('#hub-foot')), T + ' keyboard focus stays on that line');
      await p.evaluate(() => { document.activeElement.blur(); return setPref({ motion: 'system' }); }); await p.waitForTimeout(100);
      ok(await isStill() && NOTE.test(await foot()), T + ' back to following Windows: still again');
    } else {
      ok(!(await isStill()) && KEYS.test(await foot()), T + ' the line under the doors explains the keys (' + await foot() + ')');
      await p.emulateMedia({ reducedMotion: 'reduce' }); await p.waitForTimeout(200);
      ok(await isStill() && NOTE.test(await foot()), T + ' animations switched off in Windows while Lodestar is open: the sky stops, and the menu says why');
      await p.emulateMedia({ reducedMotion: rm }); await p.waitForTimeout(200);
      ok(!(await isStill()) && KEYS.test(await foot()), T + ' and switched on again: it moves');
      await p.click('#hub-start'); await p.waitForTimeout(400);
      ok(await p.isVisible('#set-start'), T + ' "Choose what opens first" opens that setting');
      await p.evaluate(() => go('hub')); await p.waitForTimeout(350);
    }

    // keyboard
    await p.keyboard.press('2'); await p.waitForTimeout(450);
    ok(await p.isVisible('#app') && await p.isVisible('#tabs') && (await text(p, '#ab-tabs .on')) === 'Achievements', T + ' 2 opens Achievements');
    ok(await p.evaluate(() => { const pill = document.getElementById('tabpill'); return pill.offsetWidth > 20; }), T + ' tab highlight is measured once the screen shows');
    await p.keyboard.press('Control+0'); await p.waitForTimeout(350);
    ok(await p.isVisible('#hub') && !(await p.isVisible('#app')), T + ' Ctrl+0 comes back to the home menu');
    await p.keyboard.press('1'); await p.waitForTimeout(600);
    ok(await p.isVisible('#adder') && /Put your games in Steam/.test(await text(p, '#adder .hero-title')), T + ' 1 opens Add to Steam');
    ok(/Nova/.test(await text(p, '#ab-acct')) && await p.isVisible('#ab-acct .ab-acct'), T + ' Steam account chip in the top bar');
    await shot('adder_welcome');

    // drop a folder, add the games
    await p.evaluate(() => AdderUI.drop(['D:/Games'])); await p.waitForTimeout(700);
    ok(await p.locator('#adder .card').count() === 3, T + ' a dropped folder lists its three games');
    await shot('adder_library');
    await p.evaluate(() => {
      window.__warps = 0; const w = Galaxy.warp; Galaxy.warp = () => { window.__warps++; return w(); };
      const nokey = { text: 'Added without artwork, because no SteamGridDB API key was set.', many: 'Added without artwork, because no SteamGridDB API key was set.' };
      window.__problems = [{ game: 'Celeste', ...nokey }, { game: 'Hades', ...nokey }, { game: 'Hollow Knight', text: 'SteamGridDB has no logo for this game.', many: 'SteamGridDB has no logo for these games.' }];
    });
    await p.click('#adder .dock .btn-primary'); await p.waitForTimeout(250);
    ok(await p.evaluate(() => { const e = document.elementFromPoint(400, 18); return !!e && e.id === 'adder'; }), T + ' the progress panel covers the top bar too');
    await p.waitForTimeout(1200);
    ok(await p.evaluate(() => window.__adder.calls.some((c) => c[0] === 'add' && c[1].length === 3)), T + ' Add sends the three games');
    ok(/added/i.test(await text(p, '#adder .job')), T + ' the finished job says what happened');
    const notes = await p.$$eval('#adder .problems li', (l) => l.map((x) => x.textContent));
    ok(JSON.stringify(notes) === JSON.stringify(['Celeste and Hades: Added without artwork, because no SteamGridDB API key was set.', 'Hollow Knight: SteamGridDB has no logo for this game.']),
      T + ' missing artwork: games that share a reason get one line ' + JSON.stringify(notes));
    ok(await p.evaluate(() => window.__warps) === (rm === 'reduce' ? 0 : 1), T + (rm === 'reduce' ? ' no light-speed effect with reduced motion' : ' light-speed effect plays once'));
    await shot('adder_done');
    await p.keyboard.press('Escape'); await p.waitForTimeout(450);
    ok(!(await p.locator('#adder .job').count()), T + ' Esc closes the finished job');

    // Steam is open: adding asks before restarting it, and names what is open in it
    const modal = () => text(p, '#adder .modal'), focused = () => p.evaluate(() => { const a = document.getElementById('adder').shadowRoot.activeElement; return a ? a.textContent.trim() : ''; });
    const adds = () => p.evaluate(() => window.__adder.calls.filter((c) => c[0] === 'add'));
    await p.evaluate(() => { const M = window.__adder; M.steamRunning = true; for (const g of M.games) g.include = true; window.__adderEmit({ type: 'state', state: window.__adderState() }); window.__adderEmit({ type: 'games', games: M.games.map((g) => ({ ...g })), folder: M.folder }); });
    await p.waitForTimeout(250);
    const n0 = (await adds()).length;
    await p.click('#adder .dock .btn-primary'); await p.waitForTimeout(450);
    ok(/^Steam needs to restart.*I'll close Steam, add 3 games, then start it again/.test(await modal()) && await focused() === 'Restart Steam and add', T + ' Steam is open: asks before restarting it');
    await shot('restart');
    await p.locator('#adder .modal .btn-ghost').click(); await p.waitForTimeout(450);
    ok(!(await p.locator('#adder .modal').count()) && !(await p.locator('#adder .job').count()) && (await adds()).length === n0 + 1, T + ' Cancel leaves Steam alone');
    await p.evaluate(() => { window.__adder.openGames = [{ id: 3419430, name: 'Bongo Cat' }]; });
    await p.click('#adder .dock .btn-primary'); await p.waitForTimeout(450);
    ok(/^Bongo Cat is open in Steam.*that can close Bongo Cat too/.test(await modal()), T + ' a game open in Steam is named: ' + (await modal()).slice(0, 70));
    ok(await focused() === 'Cancel', T + ' and Enter would cancel, not close the game');
    await shot('restart_game');
    await p.evaluate(() => { window.__adder.openGames = [{ id: 3419430, name: 'Bongo Cat' }, { id: 1145360, name: 'Hades' }]; });   // opened while the question was up
    await p.locator('#adder .modal .btn-primary').click(); await p.waitForTimeout(600);
    ok(/^Bongo Cat and Hades are open in Steam/.test(await modal()), T + ' a game opened in the meantime is asked about as well');
    await p.locator('#adder .modal .btn-primary').click(); await p.waitForTimeout(1300);
    ok(JSON.stringify((await adds()).pop().slice(2)) === '[true,[3419430,1145360]]' && /added/i.test(await text(p, '#adder .job')), T + ' a yes covers exactly the games that were named');
    await p.keyboard.press('Escape'); await p.waitForTimeout(450);
    await p.evaluate(() => { window.__adder.openGames = [{ id: 5, name: '' }]; AdderUI.startUndo(); }); await p.waitForTimeout(450);
    await p.locator('#adder .modal .btn-primary').click(); await p.waitForTimeout(600);
    ok(/^A game is open in Steam.*remove the games I added, and that can close your game too/.test(await modal()), T + ' undo asks too, also when Steam has no name for the game');
    await p.keyboard.press('Escape'); await p.waitForTimeout(450);
    await p.evaluate(() => { window.__adder.steamRunning = false; window.__adder.openGames = []; window.__adderEmit({ type: 'state', state: window.__adderState() }); });

    // the home menu follows
    await p.click('#ab-home'); await p.waitForTimeout(500);
    ok(/^374 PC games/.test(await text(p, '#door-adder-sub')) && /^Last time: 3 games added, just now$/.test(await text(p, '#door-adder-meta')), T + ' the home menu updates after adding (' + await text(p, '#door-adder-meta') + ')');

    // settings
    await p.click('#gear'); await p.waitForTimeout(450);
    ok(await p.isVisible('#setv') && await p.locator('.set-nav [data-goto]').count() === 10 && await p.evaluate(() => document.getElementById('gear').classList.contains('on')), T + ' settings open with a list of sections');
    ok(await p.locator('#s_acct option').count() === 2, T + ' Steam account picker lists both accounts');
    await p.selectOption('#s_acct', '22202'); await p.waitForTimeout(200);
    ok(await p.evaluate(() => window.__adder.calls.some((c) => c[0] === 'account' && c[1] === '22202')), T + ' choosing another account');
    ok(/Connected/.test(await text(p, '#set-art-body')) && await p.isVisible('#s_art'), T + ' SteamGridDB shows connected');
    await p.click('#s_keyoff'); await p.waitForTimeout(250);
    ok(await p.isVisible('#s_key') && /Not connected/.test(await text(p, '#set-art-body')), T + ' removing the key shows the key form');
    await p.click('#s_keysave'); await p.waitForTimeout(100);
    ok(/Paste your API key first/.test(await text(p, '#s_keymsg')), T + ' empty key explained');
    await p.fill('#s_key', 'abcdefghijklmnop1234'); await p.press('#s_key', 'Enter'); await p.waitForTimeout(350);
    ok(/Connected/.test(await text(p, '#set-art-body')) && /Saved/.test(await text(p, '#s_keymsg')), T + ' saving a key connects again');
    await p.click('[data-seg=startIn] [data-v=adder]'); await p.waitForTimeout(120);
    ok(await p.evaluate(() => window.__prefs.startIn) === 'adder', T + ' "When Lodestar opens" is saved');
    await p.click('.set-nav [data-goto=set-alerts]'); await p.waitForTimeout(rm === 'reduce' ? 150 : 900);
    ok(await p.evaluate(() => document.querySelector('.set-nav .on') && document.querySelector('.set-nav .on').dataset.goto === 'set-alerts'), T + ' section list follows the scroll');
    await p.click('.set-nav [data-goto=set-look]'); await p.waitForTimeout(rm === 'reduce' ? 150 : 900);
    await shot('settings');

    // undo from settings asks first, on the adder screen
    await p.click('.set-nav [data-goto=set-adder]'); await p.waitForTimeout(rm === 'reduce' ? 150 : 900);
    await p.click('#s_undo'); await p.waitForTimeout(500);
    ok(await p.isVisible('#adder') && /Take 3 games back out of Steam/.test(await text(p, '#adder .modal')), T + ' Undo asks first, on the Add to Steam screen');
    await shot('undo_confirm');
    await p.locator('#adder .modal .btn-primary').click(); await p.waitForTimeout(1300);
    ok(await p.evaluate(() => window.__adder.calls.some((c) => c[0] === 'undo')), T + ' confirmed undo runs');
    await p.keyboard.press('Escape'); await p.waitForTimeout(450);

    // shortcuts around settings
    await p.keyboard.press('Control+Comma'); await p.waitForTimeout(350);
    ok(await p.isVisible('#setv'), T + ' Ctrl+, opens settings');
    ok(/which is off right now/.test(await text(p, '#setv')) === (rm === 'reduce'), T + (rm === 'reduce' ? ' settings say that Windows has animations off' : ' nothing about Windows having animations off'));
    await p.keyboard.press('Escape'); await p.waitForTimeout(350);
    ok(await p.isVisible('#adder') && !(await p.locator('.settings').count()), T + ' Esc goes back to where you were');

    // tray shortcut and a light theme
    await p.evaluate(() => window.__nav('ach')); await p.waitForTimeout(350);
    ok(await p.isVisible('#app'), T + ' tray "Achievements" opens that screen');
    await p.evaluate(() => setPref({ theme: 'paper' })); await p.evaluate(() => go('hub')); await p.waitForTimeout(500);
    ok(await p.evaluate(() => !document.documentElement.classList.contains('galaxy-on') && document.getElementById('adder').classList.contains('light')), T + ' other themes turn the sky off and reach the adder');
    await shot('hub_paper');
    await p.evaluate(() => setPref({ theme: 'galaxy' }));
    await p.setViewportSize({ width: 820, height: 560 }); await p.waitForTimeout(400);
    const fit = await p.evaluate(() => { const h = document.getElementById('hub'), d = [...document.querySelectorAll('.door')].map((e) => e.getBoundingClientRect()); return { x: h.scrollWidth - h.clientWidth, y: h.scrollHeight - h.clientHeight, side: d.length === 5 && d[4].top >= d[2].bottom && Math.abs(d[0].top - d[1].top) < 2 && Math.abs(d[2].top - d[3].top) < 2 && d[2].top >= d[0].bottom && Math.abs(d[0].left - d[2].left) < 2, cut: [...document.querySelectorAll('.door-title > span')].filter((e) => e.getClientRects().length > 1 || e.parentNode.scrollWidth > e.parentNode.clientWidth + 1).length }; });
    ok(fit.x <= 1 && fit.y <= 1 && fit.side && !fit.cut, T + ' home menu fits the smallest window, the choices two by two, names whole ' + JSON.stringify(fit));
    await shot('hub_small');
    ok(errs.length === 0, T + ' no page errors ' + JSON.stringify(errs));
    await p.close();
  }

  // opening: blank until the first screen is ready, and already in your theme
  const p = await b.newPage({ viewport: { width: 1360, height: 860 } });
  await p.addInitScript(() => {
    window.__startIn = 'hub';
    window.__look = { theme: 'paper', startIn: 'hub' };   // main.js sends it along with the window (see preload.js)
    window.api = { look: window.__look };
    window.__entrance = [];
    new MutationObserver((l) => { for (const m of l) if (m.target.id === 'hubin') window.__entrance.push(m.target.className); }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
    new MutationObserver((_m, o) => {   // the top bar is there, but the page's own script has not run yet
      const bar = document.getElementById('appbar');
      if (!bar) return;
      o.disconnect();
      const root = document.documentElement;
      window.__early = { view: document.body.dataset.view || '', bar: getComputedStyle(bar).visibility, theme: root.dataset.theme, light: root.classList.contains('light'), bg: getComputedStyle(root).backgroundColor };
    }).observe(document, { childList: true, subtree: true });
  });
  await p.goto(site('index.html')); await p.waitForTimeout(900);
  const early = await p.evaluate(() => window.__early);
  ok(early && early.view === '' && early.bar === 'hidden', 'nothing half-ready shows while the page starts ' + JSON.stringify(early));
  ok(early && early.theme === 'paper' && early.light && early.bg === 'rgb(239, 230, 210)', 'your theme is on before anything is drawn');
  ok(await p.evaluate(() => { const l = Object.keys(THEMES).filter((k) => THEMES[k].light); return l.length === 2 && l.every((k) => LIGHT_THEMES.includes(k)); }), 'both light themes are known before that, too');
  ok(await p.isVisible('#hub .door') && await p.isVisible('#appbar'), 'then the first screen and the top bar appear');
  await p.waitForTimeout(1200);
  const entrance = await p.evaluate(() => window.__entrance);
  ok(JSON.stringify(entrance) === '["hub wait","hub intro","hub"]', "the menu's entrance waits for the first picture, plays once and is done " + JSON.stringify(entrance));
  await p.close();

  // the popup over your game, with animations on and off
  const o = await b.newPage({ viewport: { width: 420, height: 130 } });
  await o.goto(site('overlay.html'));
  const popup = (motion) => o.evaluate((m) => {
    window.__show({ game: 'Hollow Depths', items: [{ name: 'Night Owl', rarity: 3.4 }], more: 0, pos: 'top-left', motion: m });
    const c = getComputedStyle(document.querySelector('.pop'));
    return { name: c.animationName, icon: getComputedStyle(document.querySelector('.ico')).animationName, text: document.querySelector('.pop').textContent.replace(/\s+/g, ' ').trim() };
  }, motion);
  let pop = await popup('full');
  ok(pop.name === 'inl' && pop.icon === 'pop' && /^Achievement unlocked ?Night Owl ?Hollow Depths ?3.4% of players$/.test(pop.text), 'an unlock popup flies in from its side ' + JSON.stringify(pop));
  pop = await popup('reduced');
  ok(pop.name === 'fade' && pop.icon === 'none', 'with animations off it only fades in ' + JSON.stringify(pop));
  ok((await popup('system')).name === 'inl', 'following Windows, with animations on there: it flies in');
  await o.emulateMedia({ reducedMotion: 'reduce' });
  ok((await popup('system')).name === 'fade', 'following Windows, with animations off there: it fades');
  ok((await popup('full')).name === 'inl', 'animations on in Lodestar wins over Windows');
  await o.close();
  await b.close();
})().catch((e) => { console.log('FAIL crashed:', e && e.stack); process.exit(1); });
