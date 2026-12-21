// What the window shows while a drive isn't answering or isn't connected: the achievements side, the adder, the home
// menu and settings. And what happens with pictures that can't be loaded.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch();
  const open = async (init) => {
    const p = await b.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: 'reduce' });
    p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
    // __when(name, fn): change the pretend data of mock2.js the moment it's there, before the page asks for it
    await p.addInitScript(() => { window.__when = (name, fn) => { let v; Object.defineProperty(window, name, { configurable: true, get: () => v, set: (x) => { v = x; if (fn) { const f = fn; fn = null; f(x); } } }); }; });
    await p.addInitScript(init);
    await p.goto(site('index.html')); await p.waitForTimeout(900);
    return p;
  };
  const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
  const SILENT = { dir: 'D:/Games', why: 'silent', drive: 'D:' };

  // ---- a games folder on a silent drive
  let p = await open(() => {
    localStorage.setItem('mode', 'local');
    window.__away = [{ dir: 'D:/Games', why: 'silent', drive: 'D:' }, { dir: 'D:/Emulators/RPCS3', why: 'silent', drive: 'D:' }];
    window.__when('__games', (l) => { for (const g of l) Object.assign(g, { away: true, meta: "D: isn't answering, so this is what Lodestar saw last." }); });
  });
  ok(await p.locator('#games .game').count() === 3, 'the games of a silent drive are still listed');
  const row = await p.evaluate(() => {
    const f = document.querySelector('#folders .fold'), n = f.querySelector('span').getBoundingClientRect(), s = f.querySelector('small'), r = s.getBoundingClientRect(), b = f.getBoundingClientRect(), x = f.querySelector('button').getBoundingClientRect();
    return { away: f.classList.contains('away'), text: s.textContent, below: r.top >= n.bottom - 4, inside: r.left >= b.left && r.right <= b.right && r.bottom <= b.bottom + 1, button: Math.abs((x.top + x.bottom) / 2 - (n.top + n.bottom) / 2) < 4 };
  });
  ok(row.away && row.text === "D: isn't answering" && row.below && row.inside && row.button, 'the folder says why, under its name ' + JSON.stringify(row));
  await p.click('#games .game'); await p.waitForTimeout(200);
  ok(/D: isn't answering, so this is what Lodestar saw last\.$/.test(await text(p, '.headtxt .meta')), 'and so does each game: ' + await text(p, '.headtxt .meta'));
  const pill = await p.evaluate(() => { const c = document.querySelector('.card:not(.done)'); return c.querySelector('.rar').getBoundingClientRect().left - c.querySelector('p').getBoundingClientRect().left; });
  ok(Math.abs(pill) < 1, 'a locked achievement: how rare it is lines up with the text above ' + pill);
  await p.screenshot({ path: 't11_away.png' });
  await p.evaluate(() => setMode('emu')); await p.waitForTimeout(250);
  ok(await text(p, '#folders .fold.away small') === "D: isn't answering", 'an emulator folder does the same');
  await p.evaluate(() => setMode('local')); await p.waitForTimeout(250);

  // it comes back while you look
  await p.evaluate(() => {
    window.__scans = 0;
    const real = window.api.scan; window.api.scan = (...a) => { window.__scans++; return real(...a); };
    window.__away = []; for (const g of window.__games) { delete g.away; delete g.meta; }
    window.__fire('away', []);
  });
  await p.waitForTimeout(300);
  ok(await p.locator('#folders .fold.away').count() === 0 && await p.evaluate(() => window.__scans) >= 1, 'when it answers again the note goes away and the folder is read again');
  ok(/Progress from/.test(await text(p, '.headtxt .meta')), 'with the games as they are now');

  // a folder without games in it
  await p.evaluate(() => { window.__kept = window.__games; window.__games = []; return rescan(); }); await p.waitForTimeout(150);
  ok(/^No achievements found/.test(await text(p, '#main')), 'a folder without games: the search ends with saying so: ' + (await text(p, '#main')).slice(0, 60));

  // nothing known about it yet
  await p.evaluate((x) => { window.__games = []; window.__away = [x]; window.__fire('away', [x]); }, SILENT); await p.waitForTimeout(300);
  ok(/^D: isn't answering ?Lodestar leaves a drive alone/.test(await text(p, '#main')) && /looks again as soon as it does/.test(await text(p, '#main')), 'without known games the page explains: ' + (await text(p, '#main')).slice(0, 90));
  await p.screenshot({ path: 't11_empty.png' });
  await p.evaluate((x) => { window.__away = [{ ...x, why: 'gone' }]; window.__fire('away', window.__away); }, SILENT); await p.waitForTimeout(300);
  ok(/^D: isn't connected ?Plug it in/.test(await text(p, '#main')) && await text(p, '#folders .fold.away small') === "D: isn't connected", 'an unplugged drive is told apart: ' + await text(p, '#main'));
  await p.evaluate(() => setPref({ theme: 'paper' })); await p.waitForTimeout(200);
  const contrast = await p.evaluate(() => {
    const rgb = (c) => c.match(/[\d.]+/g).map(Number), lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
    let el = document.querySelector('#folders .fold.away small'), c = lum(rgb(getComputedStyle(el).color)), bg = null;
    for (let e = el; e && !bg; e = e.parentElement) { const v = rgb(getComputedStyle(e).backgroundColor); if (v.length < 4 || v[3] > 0.9) bg = v; }
    const l = lum(bg); return (Math.max(c, l) + 0.05) / (Math.min(c, l) + 0.05);
  });
  ok(contrast > 4.5, `the note is easy to read in a light theme too (contrast ${contrast.toFixed(1)})`);
  ok(!p.errs.length, 'no page errors ' + JSON.stringify(p.errs));
  await p.close();

  // ---- right after the start, before the folders have been read
  p = await open(() => {
    localStorage.setItem('mode', 'local');
    window.__when('__games', (l) => {
      window.__seen = l.map((g) => ({ ...g, seen: true, progressFile: null, meta: 'Looking for new progress…', achievements: g.achievements.map((a) => ({ ...a, earned: false })) }));
      // the first reading waits until the test says __go, later ones don't
      window.__when('api', (api) => { const real = api.scan; api.scan = (d) => new Promise((r) => { window.__go = () => { api.scan = real; r(real(d)); }; }); });
    });
  });
  ok(await p.locator('#games .game').count() === 3 && /Looking for new progress/.test(await text(p, '.headtxt .meta')) && await p.locator('#tabs button.on').count() === 1, 'a slow folder: the games are there at once, as last seen (' + await text(p, '.headtxt .meta') + ')');
  await p.evaluate(() => window.__go()); await p.waitForTimeout(250);
  ok(/Progress from/.test(await text(p, '.headtxt .meta')) && await p.locator('.card.done').count() > 0, 'and they are brought up to date when it has been read');
  ok(await p.locator('#toasts > *').count() === 0, "what you unlocked while Lodestar was closed isn't celebrated as new");
  await p.evaluate(() => { for (const g of window.__games) for (const a of g.achievements) a.earned = true; return rescan(); }); await p.waitForTimeout(500);
  ok(await p.locator('#toasts > *').count() > 0, 'but what you unlock from now on is');

  // two folders, the second one slower: the game you were looking at stays
  await p.evaluate(() => {
    const all = JSON.parse(JSON.stringify(window.__games)), other = { ...all[1], root: 'E:\\More\\Zed', name: 'Zed' };
    window.api.scan = (d) => new Promise((r) => setTimeout(() => r(JSON.parse(JSON.stringify(/^E:/.test(d) ? [other] : all))), /^E:/.test(d) ? 250 : 5));
    S.dirs = ['D:/Games', 'E:\\More']; return rescan();
  });
  await p.evaluate(() => [...document.querySelectorAll('#games .game')].find((g) => /Zed/.test(g.textContent)).click()); await p.waitForTimeout(150);
  await p.evaluate(() => {
    const scan = window.api.scan; window.__counts = []; window.__scans = 0; window.api.scan = (d) => { window.__scans++; return scan(d); };
    window.__look = setInterval(() => window.__counts.push(document.querySelectorAll('#games .game').length + (document.querySelector('.headtxt h1') || {}).textContent), 10);
    window.dispatchEvent(new Event('focus'));
  });
  await p.waitForTimeout(500);
  const [counts, scans] = await p.evaluate(() => { clearInterval(window.__look); return [window.__counts, window.__scans]; });
  ok(scans === 2 && counts.length > 10 && counts.every((c) => c === '4Zed'), `coming back to the window keeps the list and the game you were looking at, all the time: ${scans} folders read, seen ${counts.length} times, ${JSON.stringify([...new Set(counts)])}`);
  ok(!p.errs.length, 'no page errors ' + JSON.stringify(p.errs));
  await p.close();

  // the very first time there are no games to show yet: it says what it's doing, and why when the drive is silent
  p = await open(() => {
    localStorage.setItem('mode', 'local');
    window.__when('api', (api) => { window.__seen = []; const real = api.scan; api.scan = (d) => new Promise((r) => { window.__go = () => { api.scan = real; r(real(d)); }; }); });
  });
  ok(/^Searching your folders for games/.test(await text(p, '#main')), 'the very first reading: the page says it is searching, not that there is nothing: ' + (await text(p, '#main')).slice(0, 60));
  await p.evaluate((x) => { window.__away = [x]; window.__fire('away', [x]); }, SILENT); await p.waitForTimeout(150);
  ok(/^D: isn't answering ?Lodestar leaves a drive alone/.test(await text(p, '#main')), 'and as soon as the drive turns out to be silent, it says that: ' + (await text(p, '#main')).slice(0, 40));
  await p.evaluate(() => { window.__away = []; window.__fire('away', []); }); await p.waitForTimeout(150);
  ok(/^Searching your folders for games/.test(await text(p, '#main')), 'when it answers after all, the search goes on');
  await p.evaluate(() => window.__go()); await p.waitForTimeout(300);
  ok(await p.locator('#games .game').count() === 3 && /Progress from/.test(await text(p, '.headtxt .meta')), 'and then the games are there');
  ok(!p.errs.length, 'no page errors ' + JSON.stringify(p.errs));
  await p.close();

  // ---- pictures that can't be loaded
  p = await open(() => {
    localStorage.setItem('mode', 'home');
    window.__when('__games', ([g]) => { g.art = { ...g.art, thumb: 'nowhere/cover.png' }; for (const a of g.achievements) a.icon = 'nowhere/icon.png'; });
  });
  await p.waitForTimeout(300);
  const blank = () => p.evaluate(() => [...document.images].filter((i) => i.complete && !i.naturalWidth && i.offsetParent && !i.classList.contains('cwlogo')).map((i) => i.src.slice(-30) + ' in ' + i.parentElement.className));
  ok((await blank()).length === 0, 'all games: no empty boxes where a picture failed ' + JSON.stringify(await blank()));
  await p.evaluate(() => setMode('local')); await p.waitForTimeout(250);
  await p.evaluate(() => [...document.querySelectorAll('#games .game')].find((g) => /Hollow/.test(g.textContent)).click()); await p.waitForTimeout(400);
  const stand = await p.evaluate(() => ({ cover: (document.querySelector('#games .game.on .gmono') || {}).textContent, done: document.querySelectorAll('.card.done .thumb svg').length, locked: document.querySelectorAll('.card:not(.done) .thumb svg').length }));
  ok(stand.cover === 'HD' && stand.done > 0 && stand.locked > 0 && (await blank()).length === 0, 'a game: its initials, a trophy or a lock stand in ' + JSON.stringify(stand));
  ok(!p.errs.length, 'no page errors ' + JSON.stringify(p.errs));
  await p.close();

  // ---- Steam itself is on a silent drive, and one shows up in the folder chooser
  p = await open(() => { window.__startIn = 'hub'; window.__when('__adder', (a) => { a.steamAway = 'D:'; Object.assign(a.summary, { steamAway: 'D:', count: 0, covers: [] }); }); });
  ok(await text(p, '#door-adder-sub') === "Steam is on D:, and that drive isn't answering", 'home menu: ' + await text(p, '#door-adder-sub'));
  const fits = await p.evaluate(() => { const e = document.getElementById('door-adder-sub'); return e.scrollWidth <= e.clientWidth + 1; });
  ok(fits, 'the line fits its card');
  await p.evaluate(() => go('adder')); await p.waitForTimeout(350);
  const inAdder = (fn, arg) => p.evaluate(([f, a]) => (new Function('root', 'arg', 'return (' + f + ')(root, arg)'))(document.getElementById('adder').shadowRoot, a), [fn.toString(), arg]);
  const banner = await inAdder((root) => [...root.querySelectorAll('.banner')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
  ok(banner.length === 1 && /^Steam is on D:, and that drive isn't answering\. Check its cable, or unplug it and plug it back in\. ?Check again$/.test(banner[0]), 'the adder says so: ' + JSON.stringify(banner));
  await p.evaluate(() => go('settings')); await p.waitForTimeout(300);
  ok(/^Steam's drive isn't answering ?Steam is on D:\. Check its cable/.test(await text(p, '#set-adder-body')), 'settings: ' + (await text(p, '#set-adder-body')).slice(0, 80));
  await p.evaluate(() => { window.__adder.steamAway = null; window.__adderEmit({ type: 'state', state: window.__adderState() }); go('adder'); }); await p.waitForTimeout(350);
  ok(await inAdder((root) => root.querySelectorAll('.banner').length) === 0, 'and it goes away by itself');

  await inAdder((root) => { const b = [...root.querySelectorAll('button')].find((x) => /^(Browse|Choose|Change)/.test(x.textContent.trim())); b.click(); return b.textContent; }); await p.waitForTimeout(400);
  const places = await inAdder((root) => [...root.querySelectorAll('.place')].map((x) => ({ t: x.textContent, silent: x.classList.contains('silent'), title: x.title, over: x.scrollWidth > x.clientWidth + 1 })));
  const x = places.find((q) => /^X:/.test(q.t));
  ok(places.length >= 6 && x && x.silent && x.t === 'X:not answering' && /Click to try it again/.test(x.title) && !x.over && places.filter((q) => q.silent).length === 1, 'the folder chooser marks the silent drive ' + JSON.stringify(x));
  ok(await inAdder((root) => getComputedStyle(root.querySelector('[role=dialog]')).outlineStyle) === 'none', 'the chooser itself has no focus frame around it');
  await p.screenshot({ path: 't11_chooser.png' });
  await inAdder((root) => [...root.querySelectorAll('.place')].find((q) => /^X:/.test(q.textContent)).click()); await p.waitForTimeout(200);
  ok(/^X: isn't answering\. Check its cable/.test(await inAdder((root) => root.querySelector('.rows').textContent)), 'opening it says what to do');
  await inAdder((root) => [...root.querySelectorAll('.place')].find((q) => q.textContent === 'D:').click()); await p.waitForTimeout(200);
  ok(await inAdder((root) => root.querySelectorAll('.rows .row').length) === 5, 'and the other drives open as usual');
  ok(!p.errs.length, 'no page errors ' + JSON.stringify(p.errs));
  await p.close();
  await b.close();
})().catch((e) => { console.log('FAIL crashed:', e && e.stack); process.exit(1); });
