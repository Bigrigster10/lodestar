// What an achievement asks for: hidden ones can be shown, one by one or all, and the Library says it in full.
const { launch, site } = require('./pw'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), errs = [], p = await b.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' }); p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(5000);
  await p.addInitScript(() => { let api; Object.defineProperty(window, 'api', { configurable: true, get: () => api, set: (a) => { api = a; const ans = (d) => Promise.resolve({ ok: true, data: d }), now = Math.floor(Date.now() / 1000);
    const long = 'Reach the lighthouse on the far side of the island before the second storm, without using the boat or being seen by any of the keepers on the way there.';
    const list = [['a', 'Lighthouse', long, 0, 0], ['b', 'First Steps', 'Leave the house', 0, 1], ['s1', 'The Cellar', '', 1, 0], ['s2', 'Old Friend', '', 1, 0], ['s3', 'Told You', '', 1, 1], ['n', 'Wordless', '', 0, 0]].map(([id, name, desc, hidden, earned]) => ({ id, name, desc, hidden: !!hidden, earned: !!earned, time: earned ? now - 90000 : 0, icon: null, iconGray: null, rarity: 40 }));
    window.__asked = []; const g = { key: 'steam:5', source: 'steam', gid: '5', appId: '5', name: 'Lighthouse Keeper', total: 6, earned: 2, achievements: list, last: now, thumb: null };
    a.library = () => ans({ rev: 1, games: [g], playing: [], playtime: {}, steamTime: {}, here: [], sync: null, away: [], connected: ['steam'] });
    a.provStatus = (id) => ans({ connected: id === 'steam', user: 'me' }); a.provGames = () => ans([{ id: '5', name: g.name, total: 6, earned: 2 }]); a.provGame = () => ans({ appId: '5', name: g.name, achievements: list, meta: '' });
    a.achTexts = (id) => { window.__asked.push(id); return ans({ s1: 'Find the key under the stairs', s2: 'Meet the painter again', s3: 'Listen to the whole story' }); };
  } }); });
  await p.goto(site('index.html')); await p.waitForTimeout(1200);
  const $ = (f, a) => p.evaluate(f, a), rest = (n = 250) => p.waitForTimeout(n), card = (id) => $((id) => { const c = document.querySelector(`#grid .card[data-id="${id}"]`); return c ? c.innerText : null; }, id), pic = (n) => (process.env.SAVE_PICS ? p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }) : 0);
  await $(async () => { go('ach'); await openGame('steam', '5'); }); await rest(900);
  ok(await $(() => window.__asked.join()) === '5', 'Steam is asked for the hidden texts, once');
  ok(/Lighthouse[\s\S]*keepers on the way there/.test(await card('a')), 'a long description is there in full');
  let c = await card('s1'); ok(/Hidden achievement/.test(c) && !/Cellar|stairs/.test(c), 'a hidden one gives nothing away by itself');
  ok(/Listen to the whole story/.test(await card('s3')), 'one you have says what it was for');
  ok(/no description/i.test(await card('n')), 'a game that says nothing: Lodestar says so');
  await p.hover('#grid .card[data-id=s1]'); await rest(300); await pic('ach-hover'); await p.click('#grid .card[data-id=s1] [data-act=peek]'); await rest();
  c = await card('s1'); ok(/The Cellar/.test(c) && /key under the stairs/.test(c), 'the eye shows what it asks for ' + JSON.stringify(c)); ok(/Hidden achievement/.test(await card('s2')), 'only that one');
  await p.click('#grid .card[data-id=s1] [data-act=peek]'); await rest(); ok(/Hidden achievement/.test(await card('s1')), 'and hides it again');
  await p.click('#reveal'); await rest(); ok(/stairs/.test(await card('s1')) && /painter/.test(await card('s2')) && await p.getAttribute('#reveal', 'aria-pressed') === 'true' && await $(() => S.prefs.achReveal) === true, 'one button shows them all'); await pic('ach-reveal');
  await p.fill('#q', 'painter'); await rest(); ok(await p.locator('#grid .card').count() === 1, 'and they can be searched'); await p.fill('#q', '');
  await p.click('#reveal'); await rest(); ok(/Hidden achievement/.test(await card('s2')), 'or hides them again');
  await p.fill('#q', 'painter'); await rest(); ok(await p.locator('#grid .card').count() === 0, 'searching gives nothing away'); await p.fill('#q', '');
  await $(() => setPref({ chase: { 'steam:5|a': { chase: true, id: 'a', gk: 'steam:5', src: 'steam', gid: '5', game: 'Lighthouse Keeper', name: 'Lighthouse' } } })); await $(() => setMode('home')); await rest(400);
  ok(/Reach the lighthouse/.test(await $(() => (document.querySelector('.ev.chase') || {}).innerText || '')), 'what you are chasing says what to do');
  // the Library
  await $(() => { go('lib'); lOpen('steam:5'); }); await rest(700); await pic('ach-lib');
  await p.click('#lpage .lun[data-ach=a]'); await rest(); const w = await p.innerText('.mbox.lach1'); ok(/Lighthouse/.test(w) && /keepers on the way there/.test(w) && /40%/.test(w), 'a click on an achievement opens it, in full ' + JSON.stringify(w.slice(0, 260))); await pic('ach-one');
  await p.keyboard.press('Escape'); await rest(); ok(!(await p.$('.mbox.lach1')), 'Esc closes it');
  await p.click('#lpage .lun[data-ach=s3]'); await rest(); ok(/Listen to the whole story/.test(await p.innerText('.mbox.lach1')), 'also one that was hidden');
  ok(!errs.length, 'no errors ' + JSON.stringify(errs)); await b.close();
})().catch((e) => { ok(false, 'crashed: ' + e.stack); process.exit(1); });
