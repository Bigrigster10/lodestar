// The same game on two platforms shows once, with both copies on its page, and can be shown separately.
const { launch, site } = require('./pw'), shelf = require('./shelf'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1280, height: 860 } }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = (n = 200) => p.waitForTimeout(n), pic = (n) => (process.env.SAVE_PICS ? p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }) : null);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(site('index.html')); await rest(900);
  await shelf(p, ((lib, roms, draw) => {
    const ach = (n, got) => Array.from({ length: n }, (_, i) => ({ id: 'a' + i, name: 'Task ' + i, desc: '', earned: i < got, time: i < got ? 1.7e9 + i : 0 }));
    const add = (source, gid, name, more = {}) => { const g = { key: source + ':' + gid, source, gid: String(gid), name, total: 0, earned: 0, achievements: null, last: 0, thumb: draw(name, 600, 900, 9), ...(source === 'steam' ? { appId: String(gid) } : {}), ...more }; lib.games.push(g); return g; };
    add('steam', 50, 'Forza Motorsport', { total: 40, earned: 2, achievements: ach(40, 2), last: 1.7e9 });
    add('xbox', 'x50', 'Forza Motorsport™ Standard Edition', { total: 40, earned: 12, achievements: ach(40, 12), last: 1.75e9 });
    add('steam', 60, 'Prey'); add('steam', 61, 'Prey'); add('xbox', 'x60', 'Prey');                       // two games by that name
    add('steam', 70, 'Doom'); add('ra', 'r70', 'Doom', { total: 5, earned: 1, achievements: ach(5, 1) });    // another game, on an old console
    add('steam', 80, 'Mafia II'); add('xbox', 'x80', 'Mafia II: Definitive Edition');                       // a remake isn't the same
    add('epic', 'e90', 'Control'); add('gog', 'g90', 'Control'); add('xbox', 'x90', 'Control');
    add('steam', 95, 'Halo Wars', { last: 5 }); add('xbox', 'x95', 'Halo Wars', { last: 9 });
  }).toString());
  const names = (n) => $((n) => lAll().filter((g) => g.name.startsWith(n)).map((g) => g.key), n), one = (k) => $((k) => { const g = lFind1(k); return { key: g.key, keys: g.keys, src: srcOf(g), earned: g.earned, last: g.last, play: lPlay(g), verb: lVerb(g) }; }, k);
  ok((await names('Forza')).length === 1, 'a game on Steam and Xbox is one game'); let g = await one('steam:50');
  ok(g.key === 'xbox:x50' && g.earned === 12, 'it shows the copy you got furthest in'); ok(/Xbox \+ Steam/.test(g.src) && g.last === 1.75e9, 'says it is on both: ' + g.src);
  ok(g.play && g.play.type === 'steam' && g.play.id === '50' && g.verb === 'Install', 'and the copy Lodestar can start is the one it starts');
  ok((await names('Prey')).length === 3, 'names that two games share stay apart'); ok((await names('Doom')).length === 2, 'and so do games on old consoles'); ok((await names('Mafia')).length === 2, 'and remakes'); ok((await names('Control')).length === 1, 'three copies are one, too');
  // totals still count both
  ok(await $(() => { renderSummary(); return document.getElementById('summary').textContent; }) === '15 unlocked', 'achievements of every copy count: ' + await $(() => document.getElementById('summary').textContent));
  // its page
  await $(() => lOpen('steam:50')); await rest(); ok(await p.locator('.lcopy').count() === 2 && /Xbox/.test(await p.locator('.lcopy').nth(0).innerText()) && /12 of 40/.test(await p.locator('.lcopy').nth(0).innerText()) && /2 of 40/.test(await p.locator('.lcopy').nth(1).innerText()), 'its page lists your copies'); await pic('d-page');
  await p.click('#lapart'); await rest(300); ok((await names('Forza')).length === 2, 'they can be shown separately'); ok(await $(() => S.prefs.splitGames.length) === 1, 'which is remembered');
  await $(() => go('settings', { section: 'set-steam' })); await rest(400); ok(/Forza Motorsport/.test(await p.locator('#set-once').innerText()), 'Settings lists them'); await pic('d-set'); await p.click('#set-once [data-join]'); await rest(300); ok((await names('Forza')).length === 1, 'and puts them back together');
  await p.click('[data-sw="oneEach"]'); await rest(300); ok((await names('Forza')).length === 2 && (await names('Control')).length === 3, 'the switch shows every copy'); await p.click('[data-sw="oneEach"]'); await rest(300); ok((await names('Control')).length === 1, 'and once again');
  // hiding: somebody may have hidden the double already
  await $(() => { S.prefs.hiddenGames = ['xbox:x95']; lOpen(null); go('lib'); }); await rest(); ok((await names('Halo')).length === 1, 'a double you had hidden does not take the other one with it');
  await $(() => lFlip('hiddenGames', lFind1('steam:95'), true)); await rest(); ok((await names('Halo')).length === 0, 'hiding the game hides it'); await $(() => lFlip('hiddenGames', lEvery().find((x) => x.keys.includes('steam:95')), false)); await rest(); ok((await names('Halo')).length === 1, 'and showing brings it back');
  // the Achievements tab
  await $(() => { go('ach'); return setMode('home'); }); await rest(400); ok(await $(() => homeGames().filter((x) => x.name.startsWith('Forza')).length) === 1, 'Achievements shows it once, too');
  await $(() => setHomeFilter({ homePlat: 'steam' })); ok(await $(() => homeGames().filter((x) => x.name.startsWith('Forza')).map((x) => x.key).join()) === 'steam:50', "and with a platform chosen, that platform's copy"); await $(() => setHomeFilter({ homePlat: 'all' }));
  ok(!errs.length, 'no page errors: ' + errs.join(' | ')); await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
