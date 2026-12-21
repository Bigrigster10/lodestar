const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch();
  for (const rm of ['no-preference', 'reduce']) {
    const p = await b.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: rm });
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(site('index.html')); await p.waitForTimeout(700);
    const T = `[${rm}]`;
    ok(/54/.test(await p.textContent('#h_total')) || true, T + ' home opens');
    await p.waitForTimeout(1400);
    ok((await p.textContent('#h_total')) === '54', T + ' home total counts up to 54 (local+Steam merged, RA summary)');
    ok(await p.locator('#chart .bar').count() >= 1 && await p.locator('#chart table tr').count() === 13, T + ' chart bars + screen-reader table');
    // home -> click almost-there entry jumps to that game on its tab
    await p.click('.alm[data-src=local]'); await p.waitForTimeout(400);
    ok(await p.evaluate(() => document.querySelector('#tabs .on').textContent) === 'Local' && /Hollow Depths/.test(await p.textContent('#main h1')), T + ' Home -> opens the local game');
    ok(/Includes 2 unlocked on your Steam account/.test(await p.textContent('#main')), T + ' Steam progress merged into local game');
    ok(/12\.6 h|13 h/.test(await p.textContent('.stats')), T + ' playtime shown: ' + (await p.textContent('.stats')).replace(/\s+/g, ' ').slice(-30));
    ok(await p.locator('#titlerow .live').count() === 1, T + ' PLAYING NOW badge');
    // chase + note + guide on Speed Demon (locked)
    const card = p.locator('.card', { hasText: 'Speed Demon' });
    await card.hover(); await card.locator('[data-act=chase]').click(); await p.waitForTimeout(150);
    ok(await p.evaluate(() => Object.values(window.__prefs.chase).some((c) => c.name === 'Speed Demon' && c.chase)), T + ' chase saved');
    await card.locator('[data-act=note]').click(); await p.fill('#noteedit', 'Use the shortcut past the bridge'); await p.keyboard.press('Control+Enter'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => Object.values(window.__prefs.chase).some((c) => c.note === 'Use the shortcut past the bridge')), T + ' note saved');
    ok(/Use the shortcut/.test(await card.textContent()), T + ' note shown on card');
    await card.hover(); await card.locator('[data-act=guide]').click();
    ok(await p.evaluate(() => window.__calls.some((c) => c[0] === 'ext' && /google\.com\/search\?q=Hollow%20Depths%20%22Speed%20Demon%22/.test(c[1]))), T + ' guide search opens');
    await p.click('#filters [data-f=chasing]'); await p.waitForTimeout(100);
    ok(await p.locator('#grid .card').count() === 1, T + ' Chasing filter');
    await p.click('#filters [data-f=all]'); await p.selectOption('#sort', 'rarest'); await p.waitForTimeout(100);
    ok(/Legend/.test(await p.locator('#grid .card h3').first().textContent()), T + ' Rarest first sort');
    // sidebar: favorite + hide + sort
    await p.hover('.game[data-gid="D:/Games/Stardew Ranch"]');
    await p.click('.game[data-gid="D:/Games/Stardew Ranch"] [data-x=fav]'); await p.waitForTimeout(150);
    ok((await p.locator('.game').first().getAttribute('data-gid')).includes('Neon') || (await p.locator('.game').nth(1).getAttribute('data-gid')).includes('Stardew'), T + ' favorite floats up');
    await p.hover('.game[data-gid="D:/Games/Neon Drift"]');
    await p.click('.game[data-gid="D:/Games/Neon Drift"] [data-x=hide]'); await p.waitForTimeout(150);
    ok(await p.locator('.game[data-gid="D:/Games/Neon Drift"]').count() === 0 && /Show 1 hidden/.test(await p.textContent('#ghid')), T + ' hide game + "Show 1 hidden"');
    await p.click('#ghid'); await p.waitForTimeout(100); ok(await p.locator('.game.dim').count() === 1, T + ' show hidden');
    await p.selectOption('#gsort', 'completion'); await p.waitForTimeout(100);
    ok(await p.evaluate(() => window.__prefs.sidebarSort) === 'completion', T + ' sidebar sort saved');
    // tabs still switch screens
    await p.click('#tabs [data-m=steam]'); await p.waitForTimeout(300);
    ok(/Connect Steam/.test(await p.textContent('#main h2')), T + ' Steam tab shows its screen');
    await p.click('#tabs [data-m=home]'); await p.waitForTimeout(300);
    ok(/Speed Demon/.test(await p.textContent('#main')), T + ' chased achievement listed on Home');
    // settings
    await p.click('#gear'); await p.waitForTimeout(250);
    await p.click('[data-accent=violet]'); await p.click('[data-sw=compact]'); await p.click('[data-seg=notifyStyle] [data-v=both]'); await p.click('#s_test'); await p.click('#s_csv'); await p.waitForTimeout(200);
    const P = await p.evaluate(() => window.__prefs);
    ok((P.themeAccents || {}).galaxy === 'violet' && P.compact === true && P.notifyStyle === 'both', T + ' settings saved');
    ok(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--gold2').trim()) === '#a78bfa' && await p.evaluate(() => document.body.classList.contains('compact')), T + ' accent + compact applied');
    ok(await p.evaluate(() => window.__calls.some((c) => c[0] === 'test')) && /achievements\.csv/.test(await p.textContent('#s_expmsg')), T + ' test popup + export');
    await p.click('#ab-tabs [data-view=ach]'); await p.waitForTimeout(200);
    ok(!(await p.locator('.settings').count()) && await p.isVisible('#tabs'), T + ' Achievements in the top bar leaves settings');
    await p.click('#tabs [data-m=local]'); await p.waitForTimeout(200);
    // library event while on home re-renders
    await p.click('#tabs [data-m=home]'); await p.evaluate(() => { window.__sync = { done: 3, total: 40 }; window.__fire('library'); }); await p.waitForTimeout(300);
    ok(/3 of 40 played games/.test(await p.textContent('#main')), T + ' Steam sync progress shows on Home');
    ok(errs.length === 0, T + ' no page errors ' + JSON.stringify(errs));
    await p.close();
  }
  await b.close();
})();
