// Games from your Steam family on the Steam tab: how they're marked, the switch that shows only them, what it says below
// the list, and that a list that changed (or got old) is read again without starting Lodestar anew.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch();
  const p = await b.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: 'reduce' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => {
    localStorage.setItem('mode', 'steam');
    const now = Math.floor(Date.now() / 1000), answer = (data) => Promise.resolve({ ok: true, data });
    const W = window.__steam = { connected: true, asked: 0, opened: [], fail: false, wait: 0, others: false, askedOthers: 0, note: "2 games from your Steam family are marked Family. One family member's game list is private, so their games only show up once you install or play them, or when that person sets Game details to Public in Steam.",
      games: [
        { id: '620', name: 'Portal Puzzles', sub: '12 h played', hours: 12, last: now - 900 },
        { id: '700', name: 'Amber Valley', sub: 'Not played', hours: 0, last: 0, family: true },
        { id: '701', name: 'Zero Harbor and the Very Long Name of a Game', sub: '2.5 h played', hours: 2.5, last: now - 90, family: true },
        { id: '702', name: 'Old Friend', sub: '5 h played', hours: 5, last: now - 9000 },
      ] };
    let api;
    Object.defineProperty(window, 'api', { configurable: true, get: () => api, set: (a) => {
      api = a;
      a.provStatus = (id) => answer(id !== 'steam' && W.others ? { connected: true, label: id, note: '' } : id === 'steam' && W.connected ? { connected: true, label: 'Steam ID 7656', note: W.note } : { connected: false, label: null, note: '' });
      a.provGames = async (id) => { if (id !== 'steam') { W.askedOthers++; return answer([{ id: '1', name: 'Elsewhere', sub: '', last: 0 }]); } W.asked++; const bad = W.fail; await new Promise((r) => setTimeout(r, W.wait)); if (bad) return { ok: false, error: 'Could not reach Steam. Check your internet connection.' }; return answer(JSON.parse(JSON.stringify(W.games))); };
      a.provGame = async (id, gid) => { W.opened.push(gid); return answer({ idText: 'App ID ' + gid, name: 'x', meta: W.games.some((g) => g.id === gid && g.family) ? 'From your Steam family' : 'From your Steam account', achievements: [{ id: 'A', name: 'One', desc: '', earned: gid === '701', time: now - 50 }, { id: 'B', name: 'Two', desc: '', earned: false, time: 0 }] }); };
    } });
  });
  await p.goto(site('index.html')); await p.waitForTimeout(900);
  const rows = () => p.evaluate(() => [...document.querySelectorAll('#games .game')].map((g) => ({ name: g.querySelector('b').textContent, tag: (g.querySelector('.src') || {}).textContent || '', sub: g.querySelector('small').textContent })));
  const names = async () => (await rows()).map((r) => r.name.split(' ')[0]).join();
  const note = () => p.evaluate(() => (document.querySelector('#foot .provnote') || {}).textContent || '');
  const asked = () => p.evaluate(() => window.__steam.asked);

  // ---- the list
  let l = await rows();
  ok(l.length === 4 && l.filter((r) => r.tag === 'Family').map((r) => r.name.split(' ')[0]).join() === 'Amber,Zero', 'the games of your family are in the list and say so: ' + l.map((r) => r.name.split(' ')[0] + (r.tag ? ' (' + r.tag + ')' : '')));
  ok(l.find((r) => r.name === 'Amber Valley').sub === 'FamilyNot played', 'next to how far you are: ' + l.find((r) => r.name === 'Amber Valley').sub);
  ok(/^2 games from your Steam family are marked Family\. One family member's game list is private/.test(await note()), 'below the list it says what is missing and why');
  const fits = await p.evaluate(() => { const f = document.querySelector('#foot'), n = f.querySelector('.provnote'), r = n.getBoundingClientRect(), s = f.getBoundingClientRect(); return r.left >= s.left && r.right <= s.right && n.scrollWidth <= n.clientWidth && s.bottom <= innerHeight + 1 && document.querySelector('#games').getBoundingClientRect().height > 250; });
  ok(fits, 'that fits, and leaves room for the games');
  await p.click('#games .game:has-text("Zero Harbor")'); await p.waitForTimeout(250);
  ok(/App ID 701\. From your Steam family$/.test(((await p.textContent('.headtxt .meta')) || '').trim()), 'a game you open says where it comes from');
  await p.screenshot({ path: 't12_family.png' });

  // ---- only the family's
  ok(await p.isVisible('#gfam') && await p.getAttribute('#gfam', 'aria-pressed') === 'false', 'there is a switch for them');
  await p.click('#gfam'); await p.waitForTimeout(80);
  ok(await names() === 'Amber,Zero' && await p.getAttribute('#gfam', 'aria-pressed') === 'true', 'that shows only them: ' + await names());
  await p.screenshot({ path: 't12_only.png' });
  await p.fill('#gsearch', 'zero'); await p.waitForTimeout(80);
  ok(await names() === 'Zero', 'together with the search');
  await p.fill('#gsearch', ''); await p.click('#gfam'); await p.waitForTimeout(80);
  ok((await rows()).length === 4, 'and off again: everything is back');
  const tools = await p.evaluate(() => { const t = document.querySelector('#gtools').getBoundingClientRect(), s = document.querySelector('#gsort').getBoundingClientRect(), f = document.querySelector('#gfam').getBoundingClientRect(); return s.width > 90 && f.right <= t.right + 1 && Math.abs(s.height - f.height) < 3; });
  ok(tools, 'it sits next to the sorting without squeezing it');
  await p.evaluate(() => setPref({ hiddenGames: ['steam:702'] }).then(renderGames)); await p.waitForTimeout(100);
  const both = await p.evaluate(() => { const box = (s) => document.querySelector(s).getBoundingClientRect(), t = box('#gtools'), all = ['#gsort', '#gfam', '#ghid'].map(box); return { sort: Math.round(all[0].width), inside: all.every((r) => r.left >= t.left - 1 && r.right <= t.right + 1), apart: all[2].top >= all[0].bottom || all[2].left >= all[1].right }; });
  ok(both.sort > 110 && both.inside && both.apart && await p.isVisible('#ghid'), 'with a hidden game there is one button more, and still room to read the sorting ' + JSON.stringify(both));
  await p.screenshot({ path: 't12_both.png', clip: { x: 0, y: 0, width: 320, height: 860 } });
  // ---- the note: two lines, the rest is a click away
  const lines = () => p.evaluate(() => { const n = document.querySelector('#foot .provnote'); return Math.round(n.clientHeight / parseFloat(getComputedStyle(n).lineHeight)); });
  ok(await lines() === 2 && await p.getAttribute('#foot .provnote', 'aria-expanded') === 'false', 'the note below takes two lines, so the games get the space');
  const plain = await p.evaluate(() => { const c = getComputedStyle(document.querySelector('#foot .provnote')); return c.backgroundColor + ' ' + c.borderTopWidth; });
  ok(plain === 'rgba(0, 0, 0, 0) 0px', 'it looks like text, not like a button: ' + plain);
  await p.click('#foot .provnote'); await p.waitForTimeout(80);
  const open = await lines();
  ok(open > 3 && await p.getAttribute('#foot .provnote', 'aria-expanded') === 'true', 'a click shows all of it: ' + open + ' lines');
  await p.evaluate(() => renderFoot());
  ok(await lines() === open, 'and it stays open');
  await p.click('#foot .provnote'); await p.waitForTimeout(80);
  ok(await lines() === 2, 'until the next click');

  // ---- the smallest window, and one just under 900 wide
  const tight = [];
  for (const [width, height] of [[820, 560], [899, 600]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(150);
    for (const m of ['home', 'local', 'emu', 'ra', 'steam']) {
      await p.evaluate((x) => setMode(x), m); await p.waitForTimeout(120);
      const r = await p.evaluate(() => { const box = (q) => document.querySelector(q).getBoundingClientRect(), a = box('aside'), g = box('#games'), f = box('#foot'), M = document.querySelector('#main'), c = box('#main'); return { list: Math.round(g.height), below: Math.round(f.bottom - a.bottom), beside: c.left >= a.right - 1, main: Math.round(c.width), sideways: M.scrollWidth - M.clientWidth, over: g.bottom > f.top + 1 }; });
      if (r.list < 115 || r.below > 0 || !r.beside || r.main < 500 || r.sideways > 1 || r.over) tight.push(width + ' ' + m + ' ' + JSON.stringify(r));
    }
  }
  ok(!tight.length, 'a small window: the list has room, nothing hangs out of it, and the game stays next to it ' + tight.slice(0, 3).join(' | '));
  await p.setViewportSize({ width: 820, height: 560 }); await p.waitForTimeout(150);
  await p.screenshot({ path: 't12_small.png' });
  await p.setViewportSize({ width: 1360, height: 860 }); await p.evaluate(() => setPref({ hiddenGames: [] }).then(renderGames));
  await p.evaluate(() => setMode('local')); await p.waitForTimeout(200);
  const other = [await p.isVisible('#gfam'), await p.isVisible('#gsort'), (await rows()).length];
  ok(other[2] === 3 && !/No achievements found/.test(await p.textContent('#main')), 'Lodestar opened on the Steam tab: the Local tab has its games as soon as you go there ' + other[2]);
  ok(!other[0] && other[1], 'other tabs have no such switch ' + other);

  // ---- the list changes while Lodestar is open
  await p.evaluate(() => setMode('steam')); await p.waitForTimeout(200);
  ok(await asked() === 1, "coming back to the tab doesn't ask Steam again");
  await p.evaluate(() => { const W = window.__steam; W.opened.length = 0; W.games.push({ id: '703', name: 'Brand New Share', sub: 'Not played', hours: 0, last: 0, family: true }); W.note = '3 games from your Steam family are marked Family.'; window.__fire('games', 'steam'); }); await p.waitForTimeout(250);
  ok(await asked() === 2 && /Brand/.test(await names()) && await note() === '3 games from your Steam family are marked Family.', 'when the background sync found something, the list shows it: ' + await names());
  ok(await p.evaluate(() => !window.__steam.opened.length && document.querySelector('.headtxt h1').textContent.startsWith('Zero')), 'and the game you were looking at stays as it is');
  await p.evaluate(() => { window.__steam.games.push({ id: '704', name: 'Cousin Quest', sub: 'Not played', hours: 0, last: 0, family: true }); R.steam.at -= 11 * 60e3; return setMode('home'); }); await p.waitForTimeout(150);
  await p.evaluate(() => setMode('steam')); await p.waitForTimeout(250);
  ok(await asked() === 3 && /Cousin/.test(await names()), 'a list that has become old is read again when you come back to it');
  await p.evaluate(() => { window.__steam.games.push({ id: '705', name: 'Dear Sister', sub: 'Not played', hours: 0, last: 0, family: true }); R.steam.at -= 11 * 60e3; window.dispatchEvent(new Event('focus')); }); await p.waitForTimeout(250);
  ok(await asked() === 4 && /Dear/.test(await names()), 'or to the window');
  await p.evaluate(() => { window.__steam.fail = true; window.__fire('games', 'steam'); }); await p.waitForTimeout(250);
  ok(await asked() === 5 && (await rows()).length === 7 && await p.isVisible('.headtxt h1'), "when that doesn't work, what was there stays");
  await p.click('#gfam'); await p.waitForTimeout(80);
  ok((await rows()).length === 5, 'the switch follows the new list');
  await p.evaluate(() => { const W = window.__steam; W.fail = false; W.note = ''; W.games = W.games.filter((g) => !g.family); window.__fire('games', 'steam'); }); await p.waitForTimeout(250);
  ok(await names() === 'Old,Portal' && !(await p.isVisible('#gfam')) && await note() === '', 'without a family the switch and the note go, and your own games are all there');

  // ---- the game you're looking at goes away
  await p.evaluate(() => { const W = window.__steam; W.games.push({ id: '706', name: 'Soon Private', sub: 'Not played', hours: 0, last: 0 }); window.__fire('games', 'steam'); }); await p.waitForTimeout(200);
  await p.click('#games .game:has-text("Soon Private")'); await p.waitForTimeout(200);
  const was = (await p.textContent('.headtxt h1')).trim();
  await p.evaluate(() => { const W = window.__steam; W.games.pop(); window.__fire('games', 'steam'); }); await p.waitForTimeout(300);
  ok(was === 'Soon Private' && (await p.textContent('.headtxt h1')).trim() !== was && await p.locator('#games .game.on').count() === 1, "a game that's gone from the list isn't left on the screen");

  // ---- while the list is being read, and when that doesn't work
  const main = async () => ((await p.textContent('#main')) || '').replace(/\s+/g, ' ').trim();
  await p.evaluate(() => { window.__steam.wait = 500; Object.assign(R.steam, fresh()); setMode('steam'); }); await p.waitForTimeout(150);
  const during = await main();
  ok(/Reading your games/.test(during) && !/No games|no games/.test(during), "while Steam is being asked it doesn't claim that there are no games: " + during);
  const n = await asked();
  await p.evaluate(async () => { await setMode('home'); await setMode('steam'); }); await p.waitForTimeout(800);
  ok(await asked() === n && (await rows()).length > 0, "going away and back meanwhile doesn't ask twice");
  await p.evaluate(() => { const W = window.__steam; W.wait = 0; W.fail = true; Object.assign(R.steam, fresh()); return setMode('steam'); }); await p.waitForTimeout(200);
  const failed = await main();
  ok(/Couldn't read your games/.test(failed) && /Could not reach Steam/.test(failed) && !/No games found/.test(failed) && await p.isVisible('#again'), 'no connection: it says so and lets you try again: ' + failed);
  await p.screenshot({ path: 't12_failed.png' });
  await p.evaluate(() => { window.__steam.fail = false; }); await p.click('#again'); await p.waitForTimeout(250);
  ok((await rows()).length > 0 && await p.isVisible('.headtxt h1'), 'which then works');
  await p.evaluate(() => { const W = window.__steam; W.fail = true; Object.assign(R.steam, fresh()); return setMode('steam'); }); await p.waitForTimeout(150);
  await p.evaluate(async () => { await setMode('home'); window.__steam.fail = false; await setMode('steam'); }); await p.waitForTimeout(250);
  ok((await rows()).length > 0 && await p.isVisible('.headtxt h1'), 'so does simply coming back to the tab');
  await p.evaluate(() => { const W = window.__steam; W.fail = true; Object.assign(R.steam, fresh()); return setMode('steam'); }); await p.waitForTimeout(150);
  await p.evaluate(() => { window.__steam.fail = false; window.dispatchEvent(new Event('focus')); }); await p.waitForTimeout(250);
  ok((await rows()).length > 0 && await p.isVisible('.headtxt h1'), 'or to the window');

  // ---- the other platforms are left alone: some only allow so many requests
  await p.evaluate(async () => { window.__steam.others = true; await setMode('xbox'); R.xbox.at -= 60 * 60e3; await setMode('home'); await setMode('xbox'); window.dispatchEvent(new Event('focus')); }); await p.waitForTimeout(250);
  ok(await p.evaluate(() => window.__steam.askedOthers) === 1, 'other platforms are only asked for their games once');
  await p.evaluate(() => { window.__steam.others = false; return setMode('steam'); }); await p.waitForTimeout(150);

  // ---- disconnecting while the list is being read
  await p.evaluate(() => { const W = window.__steam; W.wait = 300; window.__fire('games', 'steam'); W.connected = false; return disconnect('steam'); }); await p.waitForTimeout(600);
  ok(await p.evaluate(() => !R.steam.connected && !R.steam.games.length), "a list that comes in after you've disconnected is dropped");
  await p.evaluate(() => { window.__steam.wait = 0; window.__steam.connected = true; Object.assign(R.steam, fresh()); return setMode('steam'); }); await p.waitForTimeout(200);

  // ---- the art manager says which platform a cover belongs to
  await p.evaluate(async () => { await setMode('local'); openArtMgr(); }); await p.waitForTimeout(250);
  const label = await p.evaluate(() => { const e = document.querySelector('.acard .srcb'), c = getComputedStyle(e), r = e.getBoundingClientRect(), o = e.closest('.gcov').getBoundingClientRect(); return { text: e.textContent, over: c.position, pill: c.backgroundColor !== 'rgba(0, 0, 0, 0)', inset: Math.round(r.left - o.left) }; });
  ok(label.text && label.over === 'absolute' && label.pill && label.inset >= 4, 'in the art manager the platform is readable on every cover ' + JSON.stringify(label));
  await p.evaluate(() => setMode('steam')); await p.waitForTimeout(150);

  // ---- before connecting
  await p.evaluate(() => { window.__steam.connected = false; return disconnect('steam'); }); await p.waitForTimeout(250);
  ok(/Steam family/.test((await p.textContent('.form p')) || ''), 'the connect page says that they are included');
  ok(!errs.length, 'no script errors ' + errs.slice(0, 2));
  await b.close();
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL crashed:', e.message.split('\n')[0]); process.exit(1); });
