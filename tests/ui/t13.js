// The All tab with every game you have: ones you never played, ones nobody has asked about yet, and deleted ones.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch();
  const p = await b.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: 'reduce' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => {
    localStorage.setItem('mode', 'home');
    const now = Math.floor(Date.now() / 1000), answer = (data) => Promise.resolve({ ok: true, data });
    const ach = (n, e) => Array.from({ length: n }, (_, i) => ({ id: 'A' + i, name: 'Ach ' + i, desc: '', earned: i < e, time: i < e ? now - i * 86400 : 0, icon: null, rarity: 10 }));
    const left = { root: 'left:777', gid: 'left:777', name: 'Long Gone Saga', appId: '777', gone: 'left', seen: true, achievements: ach(3, 1), meta: "Lodestar found your progress on this PC, but the game isn't in any of your folders." };
    const deleted = { root: 'D:/Games/Gamma', name: 'Gamma Trail', appId: '300', gone: 'deleted', seen: true, achievements: ach(4, 2), meta: "This game isn't in your folders any more. Everything you unlocked is kept here." };
    const row = (source, gid, name, o = {}) => ({ key: source + ':' + gid, source, gid, appId: source === 'steam' ? gid : null, name, thumb: null, total: 0, earned: 0, achievements: null, last: 0, ...o });
    const W = window.__all = { gone: [left, deleted], forgot: [], lists: 0, syncs: 0, many: 0, connected: [], opened: [] };
    W.lib = () => [
      row('steam', '10', 'Own Quest', { total: 4, earned: 2, achievements: ach(4, 2), last: now - 50, played: true }), row('steam', '620', 'All Done', { total: 2, earned: 2, achievements: ach(2, 2), last: now - 90, played: true }),
      row('steam', '12', 'Unplayed Own Game', { played: false }), row('steam', '21', 'Shared Later', { played: false, family: true }), row('steam', '13', 'Played Without Any', { played: true, achievements: [], last: now - 70 }),
      row('steam', '9', 'Neon Drift', { played: false, total: 13 }), row('gog', '77', 'Harbor Lights', { played: false, total: 5, achievements: ach(5, 0) }), row('local', 'D:/Games/Harbor Lights', 'Harbor Lights', { total: 5, earned: 2, achievements: ach(5, 2), last: now - 100, played: true, found: 'steam', on: 'gog', twin: 'gog:77' }),   // the same game as a local one
      row('epic', 'ab'.repeat(16), 'Second Sun', { played: true, pc: true }), row('epic', 'cd'.repeat(16), 'Sail Away', { played: false, pc: true }), row('gog', '2', 'Gog Untouched', { played: false }),
      row('local', 'D:/Games/Neon Drift', 'Neon Drift', { appId: '9', total: 13, earned: 1, achievements: ach(13, 1), last: now - 99, played: true }),
      row('gog', '78', 'Plain Old Game', { played: false, achievements: [] }), row('local', 'D:/Games/Plain Old Game', 'Plain Old Game', { last: now - 600, played: true, found: 'gog', on: 'gog', twin: 'gog:78' }),   // installed, and GOG says it has none
      row('xbox', '5:360', 'Old Console Game', { earned: 7, played: true, last: now - 95 }),   // Xbox doesn't say how many there are
      ...W.gone.map((g) => row('local', g.root, g.name, { appId: g.appId, gone: g.gone, total: g.achievements.length, earned: g.achievements.filter((a) => a.earned).length, achievements: g.achievements, last: now - 500, played: true })),
      ...Array.from({ length: W.many }, (_, i) => row('steam', String(9000 + i), 'Shelf Game ' + String(i).padStart(4, '0'), { played: false })),
    ];
    let api;
    Object.defineProperty(window, 'api', { configurable: true, get: () => api, set: (a) => {
      api = a;
      a.library = () => answer({ games: JSON.parse(JSON.stringify(W.lib())), playing: [], playtime: {}, sync: null, steamSyncAt: Date.now(), away: [] });
      a.goneGames = () => answer(JSON.parse(JSON.stringify(W.gone)));
      a.localForget = (gid) => { W.forgot.push(gid); W.gone = W.gone.filter((g) => g.root !== gid); return answer(true); };
      a.steamSync = () => { W.syncs++; return answer(true); }; a.listSync = () => { W.lists++; return answer(true); };
      a.provStatus = (id) => answer({ connected: W.connected.includes(id), label: id, note: '' });
      a.provGames = (id) => answer(id === 'steam' ? [{ id: '10', name: 'Own Quest', sub: '2 h played', last: 5 }] : []);
      a.provGame = (id, gid) => { W.opened.push(id + ':' + gid); return answer({ idText: 'x', name: 'x', meta: '', achievements: ach(5, 0) }); };
    } });
  });
  await p.goto(site('index.html')); await p.waitForTimeout(900);
  const tiles = () => p.evaluate(() => [...document.querySelectorAll('.gtile')].map((t) => ({ name: t.querySelector('b').textContent, sub: t.querySelector('small').textContent.trim(), bar: !!t.querySelector('.gbar'), src: t.querySelector('.srcb').textContent })));
  const rows = () => p.evaluate(() => [...document.querySelectorAll('#games .game')].map((g) => ({ name: g.querySelector('b').textContent, sub: g.querySelector('small').textContent.trim(), bar: !!g.querySelector('.gbar') })));
  const of = (l, n) => l.find((x) => x.name === n) || {};
  const pick = async (id, v) => { await p.selectOption(id, v); await p.waitForTimeout(200); };

  // ---- everything is there
  let t = await tiles(), r = await rows();
  ok(t.length === 14 && r.length === 14, `every game is in the All tab, on the left and in the middle: ${t.length} and ${r.length}`);
  ok(of(t, 'Unplayed Own Game').sub === 'Not played' && !of(t, 'Unplayed Own Game').bar && /Not played$/.test(of(r, 'Unplayed Own Game').sub) && !of(r, 'Unplayed Own Game').bar, 'one you never played says so, without a bar');
  ok(of(t, 'Played Without Any').sub === 'No achievements' && /No achievements$/.test(of(r, 'Played Without Any').sub), 'one without achievements, too');
  ok(of(t, 'Second Sun').sub === 'Played', 'and one that was played but not looked at yet: ' + of(t, 'Second Sun').sub);
  ok(of(t, 'Old Console Game').sub === '7 unlocked' && /7 unlocked$/.test(of(r, 'Old Console Game').sub), 'an Xbox game says what you unlocked when Xbox keeps the total to itself');
  ok(/family/i.test(of(t, 'Shared Later').src) && /family/i.test(of(r, 'Shared Later').sub), 'a game from your Steam family is marked: ' + of(t, 'Shared Later').src);
  ok(t.filter((x) => x.name === 'Neon Drift').length === 1 && of(t, 'Neon Drift').src === 'Local + Steam', 'a local game that is also unplayed on Steam is there once: ' + of(t, 'Neon Drift').src);
  ok(!/NaN|undefined|null|Infinity/.test(await p.evaluate(() => document.body.innerText)), 'no broken numbers');
  const tile = (l) => p.evaluate((l) => { const x = [...document.querySelectorAll('.tile')].find((y) => y.textContent.includes(l)); return x ? x.textContent.replace(/\s+/g, ' ') : ''; }, l);
  ok(t.filter((x) => x.name === 'Harbor Lights').length === 1 && /^2 of 5/.test(of(t, 'Harbor Lights').sub), 'nor is one twice that you never played on GOG');
  ok(/5 not known yet/.test(await tile('Games in your library')), 'a game nobody could ask about is not counted as one without: ' + await tile('Games in your library'));
  ok(await p.evaluate(() => [...document.querySelectorAll('.tile small')].every((x) => x.scrollWidth <= x.clientWidth)), 'and nothing in there is cut off');
  const why = await p.evaluate(() => [...document.querySelectorAll('.tile')].find((y) => /Games in your library/.test(y.textContent)).title);
  ok(/Steam: 2/.test(why) && /Epic: 2\. Connect Epic/.test(why), 'pointing at it says which ones: ' + why.replace(/\n/g, ' | '));
  ok(/^14/.test(await tile('Games in your library')) && /7 with achievements/.test(await tile('Games in your library')), 'counted at the top: ' + await tile('Games in your library'));
  ok(/^47%/.test(await tile('Average completion')), "games you haven't started don't drag the average down: " + await tile('Average completion'));
  ok(t[0].name === 'Own Quest' && t.slice(-4).every((x) => x.sub === 'Not played'), 'recently active first, untouched ones last');

  ok(await p.evaluate(() => [...document.querySelectorAll('.gtile')].every((x) => Math.abs(x.querySelector('.gcov').getBoundingClientRect().top - x.getBoundingClientRect().top) < 2)), 'covers line up, with a bar or without');

  // ---- filters
  await pick('#f_stat', 'none'); t = await tiles();
  ok(t.map((x) => x.name).sort().join() === 'Gog Untouched,Sail Away,Shared Later,Unplayed Own Game', 'Not started: ' + t.map((x) => x.name).join());
  await pick('#f_stat', 'ach'); t = await tiles(); ok(t.length === 7 && t.every((x) => x.bar || x.name === 'Old Console Game'), 'With achievements: ' + t.length);
  await pick('#f_stat', 'perfect'); t = await tiles(); ok(t.length === 1 && t[0].name === 'All Done', '100% done: only real ones');
  await pick('#f_stat', 'all');
  ok((await p.evaluate(() => [...document.querySelectorAll('#f_plat option')].map((o) => o.value).sort().join())) === 'all,epic,gog,local,steam,xbox', 'every platform can be picked');
  await pick('#f_plat', 'epic'); t = await tiles(); ok(t.length === 2, 'only Epic'); await pick('#f_plat', 'all');
  for (const s of ['least', 'left', 'completion']) { await pick('#f_sort', s); t = await tiles(); ok(t[0].bar && !t[t.length - 1].bar, `sorted by "${s}", games without achievements come last`); }
  await pick('#f_sort', 'recent');

  // ---- opening them
  await p.click('.gtile:has-text("Sail Away")'); await p.waitForTimeout(400);
  let main = await p.evaluate(() => document.getElementById('main').innerText);
  ok(/Connect Epic Games to see what you can unlock in Sail Away/.test(main), 'not connected: it says what connecting is good for');
  await p.evaluate(() => { window.__all.connected = ['steam']; return setMode('home'); }); await p.waitForTimeout(300);
  await p.click('.gtile:has-text("Unplayed Own Game")'); await p.waitForTimeout(500);
  ok(await p.evaluate(() => window.__all.opened.includes('steam:12') && document.querySelector('.titlerow h1').textContent === 'Unplayed Own Game'), 'an unplayed Steam game opens with its name');
  await p.evaluate(() => setMode('home')); await p.waitForTimeout(300);
  await p.click('.gtile:has-text("Gamma Trail")'); await p.waitForTimeout(500);
  main = await p.evaluate(() => document.getElementById('main').innerText);
  ok(/Gamma Trail/.test(main) && /isn't in your folders any more/.test(main) && /Ach 0/.test(main), 'a deleted game opens, with what you unlocked');
  ok(await p.evaluate(() => !document.getElementById('play') && !document.getElementById('rename') && !!document.getElementById('forget')), 'nothing to play or rename there');
  ok(await p.evaluate(() => document.getElementById('forget').offsetWidth < 260), 'and the button is as wide as its words');

  // ---- the Local tab
  r = await rows();
  ok(r.length === 5 && /^Not installed/.test(of(r, 'Gamma Trail').sub) && /^Progress only/.test(of(r, 'Long Gone Saga').sub), 'the Local tab has them, marked: ' + of(r, 'Gamma Trail').sub + ' / ' + of(r, 'Long Gone Saga').sub);
  await p.click('#forget'); await p.waitForTimeout(500);
  ok((await p.evaluate(() => window.__all.forgot.join())) === 'D:/Games/Gamma' && !of(await rows(), 'Gamma Trail').name, 'and it can be taken out of the list');
  ok(await p.evaluate(() => !S.games.find((g) => g.root === S.sel).gone), 'then a game you have is shown');

  // ---- a game is deleted while you look at something else
  await p.evaluate(async () => { await setMode('home'); window.__all.gone.push({ root: 'D:/Games/Late', name: 'Late Goodbye', appId: '1', gone: 'deleted', seen: true, achievements: [], meta: '' }); window.__fire('local'); }); await p.waitForTimeout(200);
  await p.evaluate(() => setMode('local')); await p.waitForTimeout(500);
  ok(of(await rows(), 'Late Goodbye').name, 'the Local tab knows when you come back');
  await p.evaluate(async () => { S.dirs = []; await setMode('home'); window.__fire('local'); await new Promise((r) => setTimeout(r, 100)); await setMode('local'); }); await p.waitForTimeout(300);
  ok((await rows()).map((x) => x.name).sort().join() === 'Late Goodbye,Long Gone Saga', 'also without any game folder');

  // ---- right after the start the deleted ones are known first
  const sel = await p.evaluate(() => { const g = (root, gone) => ({ root, name: root, achievements: [], ...(gone ? { gone } : {}) }), out = []; S.games = []; S.sel = null;
    setLocalGames([g('A', 'left')]); out.push(S.sel); setLocalGames([g('A', 'left'), g('B')]); out.push(S.sel); S.sel = 'A'; S.selAuto = false; setLocalGames([g('A', 'left'), g('B')]); out.push(S.sel); return out.join(); });
  ok(sel === 'A,B,A', 'a game you have takes over as soon as it is there, unless you picked the other one: ' + sel);

  // ---- Settings
  await p.evaluate(() => go('settings')); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !!document.querySelector('[data-sw="epicPc"][aria-checked="true"]')), "Epic's launcher can be left out in Settings");
  await p.click('#s_sync'); await p.waitForTimeout(100);
  ok(await p.evaluate(() => window.__all.lists === 1 && window.__all.syncs === 1), 'Sync now asks every platform');

  // ---- a big collection
  await p.evaluate(async () => { window.__all.many = 1500; go('achievements'); await setMode('home'); await loadLibrary(); renderAll(); }); await p.waitForTimeout(400);
  const ms = await p.evaluate(async () => { const t0 = performance.now(); const q = document.getElementById('gsearch'); q.value = 'shelf'; q.dispatchEvent(new Event('input')); document.body.offsetHeight; return Math.round(performance.now() - t0); });
  const draw = await p.evaluate(() => { document.getElementById('gsearch').value = ''; S.lq = ''; const t0 = performance.now(); renderAll(); document.body.offsetHeight; return Math.round(performance.now() - t0); });
  ok((await rows()).length > 1400, 'all of 1,500 more are in the list');
  ok(ms < 400 && draw < 400, `and it stays quick: ${ms} ms for a search, ${draw} ms to draw`);
  ok(await p.evaluate(() => document.querySelectorAll('.gtile').length === 24), 'the middle starts with 24');
  ok(!errs.length, 'no errors on the page ' + errs.join(' | ').slice(0, 300));
  await b.close();
})().catch((e) => { console.log('FAIL', 'stopped: ' + String(e && e.message).slice(0, 400)); process.exit(1); });
