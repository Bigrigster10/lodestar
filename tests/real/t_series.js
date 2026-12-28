// The Series tab (The Vault, in vault/): the real app, off screen, with a pretend Steam and a made-up games folder.
const fs = require('fs'), path = require('path'), os = require('os');
const { _electron } = require('playwright');
const packSource = require('./pack.js'), H = require('../adder/helpers.js');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-series-')), data = path.join(base, 'data'), games = path.join(base, 'Games');
  fs.mkdirSync(data); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ toldTray: true, prefs: { connectSeen: true, startIn: 'hub' } }));
  fs.mkdirSync(path.join(games, 'SNES'), { recursive: true }); fs.writeFileSync(path.join(games, 'SNES', 'Mortal Kombat II (USA).sfc'), Buffer.alloc(1024));
  for (let i = 0; i < 210; i++) fs.writeFileSync(path.join(games, 'SNES', `Homebrew ${i}.sfc`), 'x');   // it tells its progress every 200 game files
  const steamDir = H.makeSteam(base, { 2039000011: 'Nova' });
  const env = { ...process.env, ...require('./home')(base), LODESTAR_DATA_DIR: data, LODESTAR_STEAM_DIR: steamDir, LODESTAR_FAKE_STEAM: 'stopped', LODESTAR_PC_LISTS: '', LODESTAR_LEGACY_ADDER_CONFIG: path.join(base, 'no.json'), AM_SYNC_DELAY: '999999999', LODESTAR_COMMUNITY: '', LODESTAR_DISCORD_ID: '', LODESTAR_VAULT_NO_XBOX: '1' };
  delete env.ELECTRON_RUN_AS_NODE; delete env.LODESTAR_PC_LISTS;
  const app = await _electron.launch({ executablePath: require('electron'), args: ['-r', path.join(__dirname, 'quiet.js'), await packSource(base)], env, timeout: 60000 });
  const page = await app.firstWindow(), errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  try {
    await page.waitForSelector('#hub .door', { timeout: 30000 });
    const tab = page.locator('#ab-tabs [data-view=series]'), doorSub = await page.textContent('#door-series-sub').catch(() => '');
    ok(await tab.count() === 1 && /Series/.test(await tab.textContent()), 'a Series tab in the top bar');
    await page.keyboard.press('Control+4'); await page.waitForTimeout(500);
    ok(await page.evaluate(() => document.body.dataset.view) === 'series', 'Ctrl+4 opens it');
    const frame = await (await page.waitForSelector('#seriesv iframe', { timeout: 10000 })).contentFrame();
    await frame.waitForSelector('#main *', { timeout: 15000 });
    ok(await frame.evaluate(() => typeof window.vault === 'object' && typeof window.api === 'undefined'), 'its page gets its own calls, and none of the rest of Lodestar');
    const st = await frame.evaluate(() => window.vault.state());
    ok(st.catalog.series.length === 18 && doorSub.includes('18 ') && st.catalog.series.reduce((n, s) => n + s.games.length, 0) > 300, `all 18 series are there, as the home menu says (${st.catalog.series.reduce((n, s) => n + s.games.length, 0)} games)`);
    ok(st.config.steamPath === steamDir, "it uses Lodestar's Steam folder");
    await frame.evaluate((g) => window.vault.updateConfig({ folders: [g] }), games);
    let n = 0; await frame.evaluate(() => new Promise((r) => { window.vault.onScanProgress(() => { window.__p = (window.__p || 0) + 1; }); r(); }));
    const after = await frame.evaluate(() => window.vault.scan()); n = await frame.evaluate(() => window.__p || 0);
    const mk = after.versions.find((v) => v.gameId === 'mk/mk2');
    ok(mk && mk.platform === 'snes', 'a scan finds Mortal Kombat II for the SNES in a games folder');
    ok(n > 0, 'and reports its progress to the page');
    ok(fs.existsSync(path.join(data, 'vault', 'config.json')) && fs.existsSync(path.join(data, 'vault', 'library.json')), "its settings are in Lodestar's data folder");

    // it looks like the rest of Lodestar
    const lk = () => frame.evaluate(() => { const h = document.querySelector('.hub-head h1'), c = getComputedStyle(h); return { txt: document.body.innerText, bg: getComputedStyle(document.body).backgroundColor, h1: c.color, font: c.fontFamily, back: !document.querySelector('[data-act=home]').hidden }; });
    const ours = () => page.evaluate(() => ({ color: getComputedStyle(document.body).color, font: getComputedStyle(document.documentElement).getPropertyValue('--display').trim().split(',')[0].replace(/["']/g, '') }));
    await frame.evaluate(() => go('hub')); await page.waitForTimeout(400);
    let L1 = await lk(), O1 = await ours();
    ok(!/vault/i.test(L1.txt) && !L1.back, 'it never calls itself The Vault, and has no back button on its start page');
    ok(L1.bg === 'rgba(0, 0, 0, 0)' && await page.evaluate(() => getComputedStyle(document.querySelector('#seriesv iframe')).backgroundColor) === 'rgba(0, 0, 0, 0)' && L1.h1 === O1.color && L1.font.includes(O1.font), "its start page shows Lodestar's sky, in Lodestar's colors and lettering " + JSON.stringify([L1.bg, L1.h1, O1, L1.font]));
    await page.evaluate(() => setPref({ theme: 'paper' })); await page.waitForTimeout(600);
    const L2 = await lk(), O2 = await ours();
    ok(L2.h1 === O2.color && L2.h1 !== L1.h1 && L2.font.includes(O2.font), 'and it follows a change of theme ' + JSON.stringify([L2.h1, O2]));
    await page.evaluate(() => setPref({ theme: 'galaxy' })); await page.waitForTimeout(300);
    await frame.evaluate(() => go('series', 'tr')); await page.waitForTimeout(300);
    ok(await frame.evaluate(() => { const b = document.querySelector('[data-act=home]'); return !b.hidden && /All series/.test(b.textContent); }), 'a series has a button back to all of them');
    // achievements Lodestar knows about show up on the games
    await page.evaluate(() => { S.lib.games = [{ key: 'steam:1551360', source: 'steam', gid: '1551360', appId: '1551360', name: 'Forza Horizon 5', earned: 12, total: 40, achievements: null, last: 0 }]; feedSeries(); });
    await frame.evaluate(() => go('series', 'fh')); await page.waitForTimeout(400); await frame.evaluate(() => pick('fh/fh5')); await page.waitForTimeout(200);
    const pr = await frame.evaluate(() => ({ now: document.querySelector('#now').innerText, bar: (document.querySelector('.card[data-game="fh/fh5"] .ach i') || {}).style?.width, others: document.querySelectorAll('.ach').length }));
    ok(/12 of 40 achievements/.test(pr.now) && pr.bar === '30%' && pr.others === 1, 'a Steam game Lodestar follows shows its achievements, and only that one ' + JSON.stringify(pr));
    await page.evaluate(() => { S.lib.games[0] = { ...S.lib.games[0], earned: 20 }; feedSeries(); }); await page.waitForTimeout(200);
    const kept = () => document.querySelector('.card[data-game="fh/fh5"] .ach i').style.width === '50%' && /20 of 40/.test(document.querySelector('#now').innerText) && document.querySelector('#line .card.on').dataset.game === 'fh/fh5';
    await frame.waitForFunction(kept, null, { timeout: 5000 }).catch(() => {});
    ok(await frame.evaluate(kept), 'new unlocks show without losing your place ' + JSON.stringify(await frame.evaluate(() => [document.querySelector('.card[data-game="fh/fh5"] .ach i').style.width, document.querySelector('#now').innerText.slice(0, 80), (document.querySelector('#line .card.on') || {}).dataset?.game])));
    await page.evaluate(() => { S.lib.games[0] = { ...S.lib.games[0], earned: 40 }; feedSeries(); }); await frame.evaluate(() => pick('fh/fh4')); await page.waitForTimeout(200);
    ok(await frame.waitForFunction(() => { const a = document.querySelector('.card[data-game="fh/fh5"] .ach'); return a && a.classList.contains('full') && getComputedStyle(a).filter === 'none' && getComputedStyle(a.parentNode).filter === 'none'; }, null, { timeout: 5000 }).then(() => true, () => false), 'a finished game gets a gold bar, in color even when the game is not on this PC');
    await page.evaluate(() => { S.lib.games = []; feedSeries(); }); await frame.evaluate(() => go('hub'));

    // The covers have their size, in the engine Lodestar runs on: a browser's can lay out a button in another way
    const sizes = () => frame.evaluate(() => [...document.querySelectorAll('#main .card')].slice(0, 12).map((c) => { const r = c.getBoundingClientRect(), p = c.querySelector('.poster').getBoundingClientRect(), t = c.querySelector('.card-title').getBoundingClientRect(); return p.width > 90 && Math.abs(p.width - r.width) < 2 && Math.abs(p.height / p.width - 1.5) < 0.03 && t.width <= r.width + 1; }));
    const good = async (n) => { await page.waitForTimeout(150); const l = await sizes(); ok(l.length && l.every(Boolean), `covers and names fit on ${n}: ${l.filter(Boolean).length} of ${l.length}`); };
    await frame.evaluate(() => { const k = Object.keys(GAMES), at = (n) => new Date(Date.now() - n * 864e5).toISOString(); S.config.lastPlayed = { 'fh/fh4': at(1), 'fm/fm7': at(2), [k.find((x) => GAMES[x].title.length > 38)]: at(3) }; renderHub(); }); await good('the start page');
    await frame.evaluate(() => { find = 'forza'; renderHub(); }); await good('the search'); await frame.evaluate(() => { find = ''; look = 'grid'; go('series', 'fh'); }); await good('the grid'); await frame.evaluate(() => { look = 'line'; go('hub'); });

    // two full rows, or three, or six: never a half-empty last one
    const W = await page.evaluate(() => [innerWidth, innerHeight]), rows = [];
    const tiles = () => frame.evaluate(() => { const t = [...document.querySelectorAll('.tile')].map((e) => e.getBoundingClientRect()), top = t[0].top; return { cols: t.filter((r) => Math.abs(r.top - top) < 8).length, over: document.querySelector('#main').scrollWidth - document.querySelector('#main').clientWidth }; });
    for (const w of [820, 1240, 1920, 2560, 3840]) { await page.evaluate((w) => { const f = document.querySelector('#seriesv iframe'); f.style.width = w + 'px'; }, w); await page.waitForTimeout(150); rows.push({ w, ...await tiles() }); }
    ok(rows.every((r) => r.cols > 1 && 18 % r.cols === 0 && r.over <= 1), 'the tiles fill every row at every width ' + JSON.stringify(rows));
    ok(await frame.evaluate(() => { try { return Array.isArray([...navigator.getGamepads()]) && document.featurePolicy.allowsFeature('gamepad'); } catch (e) { return false; } }), 'the frame may use a controller');
    await page.evaluate(() => { document.querySelector('#seriesv iframe').style.width = ''; });

    // a series: its games in one line, like a console's home screen
    // the keyboard works without a click first, and Lodestar's own keys still work in here
    await page.keyboard.press('Control+1'); await page.waitForTimeout(400); await page.keyboard.press('Control+4'); await page.waitForTimeout(400); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300);
    ok(await frame.evaluate(() => /tile|card/.test(document.activeElement.className)), 'the arrow keys work as soon as it opens');
    await page.keyboard.press('Control+3'); await page.waitForTimeout(500); const inLib = await page.evaluate(() => document.body.dataset.view);
    await page.evaluate(() => go('series')); await page.waitForTimeout(400); await page.keyboard.press('Control+0'); await page.waitForTimeout(500);
    ok(inLib === 'lib' && await page.evaluate(() => document.body.dataset.view) === 'hub', 'and Ctrl+3 and Ctrl+0 still leave it ' + inLib);
    await page.keyboard.press('4'); await page.waitForTimeout(500); ok(await page.evaluate(() => document.body.dataset.view) === 'series', 'key 4 on the home menu opens it');
    const look = () => frame.evaluate(() => {
      const l = document.querySelector('#line'); if (!l) return null;
      const c = [...l.querySelectorAll('.card')], on = l.querySelector('.card.on'), box = l.getBoundingClientRect(), r = (e) => e.querySelector('.poster').getBoundingClientRect(), o = on && r(on), n = on && on.querySelector('.card-title').getBoundingClientRect();
      return { n: c.length, row: c.every((e) => Math.abs(e.offsetTop - c[0].offsetTop) < 2), i: c.indexOf(on), ons: l.querySelectorAll('.card.on').length, key: on && on.dataset.game, bigger: on && c.every((e) => e === on || o.width > r(e).width * 1.1),
        seen: on && o.left >= box.left - 1 && o.right <= box.right + 1, name: on && n.height > 8 && n.left >= box.left - 1 && n.right <= box.right + 1 && n.bottom <= o.top + 1, tab: c.filter((e) => e.tabIndex === 0).length, now: document.querySelector('#now').innerText, focus: document.activeElement.className };
    });
    const key = async (k, n = 1) => { for (let i = 0; i < n; i++) await frame.press('body', k); await page.waitForTimeout(500); };
    await frame.evaluate(() => update(window.vault.state())); await frame.click('.tile[data-series=mk]'); await page.waitForTimeout(400);
    let l = await look(); const mkN = st.catalog.series.find((s) => s.id === 'mk').games.length;
    ok(l && l.n === mkN && l.row && l.ons === 1, 'all its games are in one line ' + JSON.stringify(l));
    ok(l && l.key === 'mk/mk2' && /1993/.test(l.now) && /Play|set/i.test(l.now), 'it starts on a game you have, and tells about it');
    ok(await frame.evaluate(() => [...document.querySelectorAll('#line .gen-title')].every((e) => e.scrollWidth <= e.clientWidth + 1)), 'names on stand-in covers are whole');
    ok(l && l.bigger && l.seen && l.name, 'the one it is on is bigger, in view, with its name above it');
    if (l) {
      const at = l.i; await key('ArrowRight'); l = await look(); ok(l.i === at + 1 && /card/.test(l.focus) && l.tab === 1, 'the right arrow goes to the next game');
      await key('ArrowLeft', 2); l = await look(); ok(l.i === at - 1, 'and left goes back');
      await key('End'); l = await look(); ok(l.i === mkN - 1 && l.seen && l.name, 'End goes to the last, its name still whole ' + JSON.stringify(l));
      await key('Home'); l = await look(); ok(l.i === 0 && l.seen && l.name, 'Home to the first');
      await frame.evaluate(() => document.querySelectorAll('#line .card')[2].click()); await page.waitForTimeout(500); l = await look();
      ok(l.i === 2 && await frame.evaluate(() => !document.querySelector('#drawer').classList.contains('open')), 'a click on another game goes to it');
      await key('Enter'); ok(await frame.evaluate(() => document.querySelector('#drawer').classList.contains('open')), 'Enter opens its details');
      await key('Escape'); l = await look(); ok(l && l.i === 2 && /card/.test(l.focus), 'Esc closes them, and it is still on that game');
      await key('ArrowDown'); ok(await frame.evaluate(() => !!document.activeElement.closest('#now')), 'down goes to its buttons');
      await key('ArrowUp'); l = await look(); ok(/card/.test(l.focus) && l.i === 2, 'and up goes back');
      await frame.evaluate(() => { const b = [...document.querySelectorAll('[data-era]')].pop(); b.click(); }); await page.waitForTimeout(500); l = await look();
      ok(await frame.evaluate(() => { const g = GAMES[document.querySelector('#line .card.on').dataset.game], s = SER.mk; return g.era === s.eras[s.eras.length - 1].id && document.querySelector('[data-era].active').dataset.era === g.era; }), 'an era button jumps to its first game');
      await frame.click('[data-filter=found]'); await page.waitForTimeout(300); l = await look(); ok(l.n === 1 && l.key === 'mk/mk2', 'Found leaves only the games you have');
      await frame.click('.tile[data-series=mk], [data-act=home]'); await frame.click('.tile[data-series=halo]'); await page.waitForTimeout(300); await frame.click('[data-filter=found]'); await page.waitForTimeout(300);
      ok(/None of these games yet/i.test(await frame.textContent('#main')) && !(await look()), 'with none it says so');
      await frame.click('[data-filter=all]'); await frame.click('[data-look=grid]'); await page.waitForTimeout(300);
      ok(await frame.locator('.grid .card').count() > 5 && !(await look()), 'the old grid is one click away');
      await frame.click('[data-act=home]'); await frame.click('.tile[data-series=cod]'); await page.waitForTimeout(300); ok(await frame.locator('.grid .card').count() > 5, 'and it remembers that');
      await frame.click('[data-look=line]'); await page.waitForTimeout(300); l = await look(); ok(l && l.n > 10 && l.seen && l.name, 'the line is back');
      for (const [w, h] of [[820, 500], [1920, 1000]]) {
        await page.evaluate(([w, h]) => { const f = document.querySelector('#seriesv iframe'); f.style.cssText = `width:${w}px;height:${h}px;flex:none`; }, [w, h]); await page.waitForTimeout(300); await key('ArrowRight', 3); l = await look();
        const m = await frame.evaluate(() => { const m = document.querySelector('#main'); return [m.scrollWidth - m.clientWidth, document.querySelector('#now .btn').getBoundingClientRect().bottom <= innerHeight, document.querySelector('#line').clientHeight]; });
        ok(l.seen && l.name && m[0] <= 1 && m[1], `at ${w}x${h} the game, its name and its buttons all fit ` + JSON.stringify(m));
      }
    }
    const made = path.join(base, 'made-up.exe');
    const r = await frame.evaluate((p) => window.vault.launch({ path: p, gameId: 'mk/mk2', platform: 'pc' }), made);
    ok(r && r.ok === false, 'Play refuses a program The Vault never found');
    const u = await frame.evaluate(() => window.vault.openExternal('file:///C:/Windows/System32/calc.exe').then(() => 'opened', (e) => 'refused'));
    ok(u === 'refused', 'and links only open web pages');
    ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  } finally {
    await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await new Promise((r) => setTimeout(r, 800));
    try { fs.rmSync(base, { recursive: true, force: true }); } catch {}
  }
  process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
