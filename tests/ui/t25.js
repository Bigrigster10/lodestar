// Big picture mode with the keyboard: its screens, moving around, lists, search, a game's page and what's on top of them.
const { launch, site } = require('./pw'), shelf = require('./shelf');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const PICS = process.env.BIG_PICS;   // where to put pictures of it, for looking at them
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1600, height: 900 } }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = (n = 160) => p.waitForTimeout(n);
  const pic = async (n) => { if (PICS) { await p.waitForTimeout(1100); await p.screenshot({ path: `${PICS}/b-${n}.png` }); } };
  const press = async (...k) => { for (const x of k) { await p.keyboard.press(x); await p.waitForTimeout(25); } await rest(60); };
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) errs.push(m.text()); });
  await p.goto(site('index.html')); await p.waitForTimeout(1000);
  await shelf(p, (lib, roms, draw) => {
    const g = lib.games[0]; Object.assign(g, { total: 10, earned: 8, name: 'Neon Harbor', achievements: Array.from({ length: 10 }, (_, i) => ({ id: 'a' + i, name: 'Thing ' + i, desc: 'Do the thing ' + i, earned: i < 8, time: i < 8 ? 1.7e9 + i : 0, rarity: 50 - i })), pic: { hero: draw('', 1920, 620, 4) }, about: { tags: ['RPG', 'Action'], can: ['single', 'pad', 'coop'], score: 92, votes: 9000 } });
    for (let i = 7; i < 120; i++) lib.games.push({ key: 'steam:' + i, source: 'steam', gid: String(i), appId: String(i), name: 'ABCDEFGHIJKLMNOPQRST'[i % 20] + 'game ' + i, total: 0, earned: 0, achievements: null, last: 0, thumb: draw('Game ' + i, 600, 900, i), about: { tags: [i % 3 ? 'Puzzle' : 'Racing'], can: ['single'], score: 60, votes: 500 } });
    lib.here = ['1', '2', '3'];
    window.api.gameFacts = async () => ({ ok: true, data: { text: 'A long story about a harbor. '.repeat(120), dev: 'Harbor Co', pub: 'Harbor Co', shots: [1, 2, 3, 4].map((i) => ({ small: draw('shot ' + i, 600, 338, i), big: draw('shot ' + i, 1920, 1080, i) })) } });
    window.__played = []; window.api.play = async (x) => { window.__played.push(x); if (window.__fail) return { ok: false, error: window.__fail }; return { ok: true, data: true }; };
    window.__big = []; window.api.winBig = async (x) => { window.__big.push(x); return { ok: true, data: true }; };
    document.hasFocus = () => true;
  });
  const on = () => $(() => { const e = document.querySelector('#big .bf.on'); return e && { id: e.dataset.id, name: e.dataset.k && !e.matches('.bbtn') ? lFind1(e.dataset.k).name : e.innerText.trim(), box: (({ left, top, right, bottom }) => ({ left, top, right, bottom }))(e.getBoundingClientRect()), focus: document.activeElement === e }; });
  const txt = (s) => $((s) => { const e = [...document.querySelectorAll('#big ' + s)].filter((x) => !x.closest('.out') && x.getClientRects().length)[0]; return e ? e.innerText : ''; }, s), see = (s) => $((s) => [...document.querySelectorAll('#big ' + s)].filter((e) => !e.closest('.out') && e.getClientRects().length).length, s);
  const inside = async () => { await rest(700); const { box } = await on(); return box.left >= 0 && box.top >= 40 && box.right <= 1600 && box.bottom <= 900; };
  const scr = () => $(() => { const l = [...document.querySelectorAll('#big .bscr')].filter((x) => !x.hidden); return l.length === 1 ? l[0].className.replace(/.* b-/, '') : l.length; });

  await p.click('#bigb'); await rest(500);
  ok(await see('.bshelves') === 1 && await $(() => window.__big.join() === 'true' && document.body.classList.contains('bigpic') && $('views').inert), 'the button at the top opens it, in full screen');
  let c = await on(); ok(/^recent\//.test(c.id) && c.focus, 'what you played last is chosen: ' + c.id); await pic('home');
  ok((await txt('.binfo')).includes(c.name), 'with its name in big letters');
  const heads = await p.locator('#big .bsec h2').allInnerTexts(); ok(['Jump back in', 'Consoles', 'Almost finished', 'Find something'].every((h) => heads.includes(h)), 'the shelves: ' + heads.join(', '));
  await press('ArrowRight', 'ArrowRight'); c = await on(); ok(/^recent\//.test(c.id), 'right goes along the shelf');
  const third = c.id; await press('ArrowDown'); ok(!/^recent\//.test((await on()).id), 'down goes to the next one'); await press('ArrowUp'); ok((await on()).id === third, 'and up to where you were');
  await press('ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft'); ok(/^recent\//.test((await on()).id), 'the end of a shelf is the end');
  for (let i = 0; i < 8; i++) await press('ArrowDown'); ok(/^ways\//.test((await on()).id) && await inside() && (await on()).box.top < 520, 'the last shelf is on the screen when you get there'); await pic('ways');
  for (let i = 0; i < 10; i++) await press('ArrowRight'); ok(await inside(), 'and so is its end');
  for (let i = 0; i < 9; i++) await press('ArrowUp'); ok((await on()).id === 'tab/home', 'up from the first shelf is the bar'); await press('ArrowRight', 'ArrowRight', 'Enter'); ok(await scr() === 'lib', 'which leads to the other screens');

  ok((await on()).name && await p.locator('#big .bgrid .bcard').count() < 80 && /119 games/.test(await txt('.b-lib .bcount')), 'the library has all games, but only the ones near the screen are drawn (' + await p.locator('#big .bgrid .bcard').count() + ' of 119)'); await pic('library');
  const first = (await on()).id; await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowRight'); c = await on(); ok(await $(() => document.querySelector('#big .bf.on').dataset.i) === '33' && await inside(), 'down goes a row further, and stays on the screen');
  for (let i = 0; i < 30; i++) await press('ArrowDown'); ok(Number(await $(() => document.querySelector('#big .bf.on').dataset.i)) >= 112 && await inside(), 'down to the last row');
  await press('PageUp', 'PageUp', 'PageUp', 'PageUp', 'PageUp', 'PageUp'); ok((await on()).id === first, 'Page Up goes back quickly');
  await press('ArrowUp', 'ArrowUp', 'Enter'); ok(await see('.bsheet') === 1 && /Recent activity/.test((await on()).name), 'sorting is a list to choose from, on what it is now: ' + JSON.stringify([await see('.bsheet'), (await on()).name])); await pic('sort');
  await press('ArrowDown', 'Enter'); ok(await see('.bsheet') === 0 && /Name/.test(await txt('[data-act=sort]')) && (await on()).id === 'c/sort', 'choosing closes it');
  await press('ArrowDown'); const a0 = (await on()).name; await press('PageDown'); const a1 = (await on()).name; ok(a0[0] !== a1[0] && a1[0] === 'B', `sorted by name, Page Down goes to the next letter (${a0}, ${a1})`); await press('PageUp'); ok((await on()).name[0] === 'A', 'and Page Up back');
  await press('ArrowUp', 'ArrowUp', 'ArrowRight', 'Enter'); await p.keyboard.press('Enter'); await rest(); ok(await see('.bsheet') === 1, 'filters stay open'); await pic('filter');
  const n = await txt('.b-lib .bcount'); ok(n !== '119 games', 'while they take effect: ' + n); await press('Escape'); ok(await see('.bsheet') === 0 && (await on()).id === 'c/filter' && await scr() === 'lib', 'Escape closes only them');
  await press('Enter'); for (let i = 0; i < 20 && !/Clear all/.test((await on()).name); i++) await press('ArrowUp'); await press('Enter'); ok(await txt('.b-lib .bcount') === '119 games', 'and they can be cleared');

  await $(() => Big.close()); await rest(300); ok(!await p.locator('#big').count() && await $(() => window.__big.join() === 'true,false' && !$('views').inert && !document.documentElement.style.fontSize && V.cur === 'lib'), 'closing it brings the normal window back as it was');
  await p.keyboard.press('F11'); await rest(400); ok(await p.locator('#big').count() === 1, 'F11 opens it, too');
  await $(() => document.querySelector('#big [data-k="steam:1"]').click()); await rest(700); ok(await scr() === 'game' && (await on()).id === 'b/play' && await inside(), "a game's page starts on Play"); await pic('game');
  const t = await txt('.b-game'); ok(/Neon Harbor/.test(t) && /8 of 10 achievements/.test(t) && /92% liked it/.test(t) && /A long story/.test(t) && /By Harbor Co/.test(t), 'with what there is to know');
  await press('Enter'); ok(await $(() => JSON.stringify(window.__played)) === '[{"type":"steam","id":"1"}]' && await see('.bover.start') === 1, 'Play starts it and says so'); await pic('starting'); await press('Escape'); ok(await see('.bover.start') === 0, 'Escape takes that away');
  await $(() => { window.__fail = "D:\\ isn't connected"; }); await press('Enter'); await rest(); ok(/isn't connected/.test(await txt('.bread')) && await see('.bover.start') === 0, "what went wrong stays until you've read it"); await pic('error'); await press('Enter'); ok(await see('.bread') === 0 && (await on()).id === 'b/play', 'and closes'); await $(() => { window.__fail = ''; });
  await press('ArrowRight', 'Enter'); await rest(); ok(await $(() => S.prefs.favs.includes('steam:1')) && /^Favorite/.test((await on()).name), 'it can be a favorite: ' + JSON.stringify([await $(() => S.prefs.favs), (await on()).name])); ok((await on()).id === 'b/fav', "and you're still there");
  await press('ArrowDown', 'Enter'); ok(/A long story/.test(await txt('.bread .btxt')), 'the whole text can be read'); await press('ArrowDown'); await rest(500); ok(await $(() => document.querySelector('.btxt').scrollTop > 40), 'and scrolled'); await press('Escape');
  await press('ArrowDown'); ok(/^p\//.test((await on()).id) && await inside(), 'then the pictures'); await pic('pictures'); await press('Enter'); ok(/1 of 4/.test(await txt('.view p')), 'full size'); await press('ArrowRight', 'ArrowRight'); ok(/3 of 4/.test(await txt('.view p')), 'one after the other'); await press('Escape'); ok((await on()).id === 'p/2', 'and closing it leaves you on the last one you saw');
  await press('ArrowDown'); ok(/^a\//.test((await on()).id) && await inside(), 'then the achievements'); await pic('achievements');
  await press('Escape'); ok(await scr() === 'home' && (await on()).id.endsWith('steam:1'), 'back is where you came from'); ok((await p.locator('#big .bsec h2').allInnerTexts()).includes('Favorites'), 'where it is with the favorites now');
  await press('o'); ok(/Neon Harbor/.test(await txt('.bsheet h2')) && /Remove from favorites/.test(await txt('.bsheet')), 'O shows what can be done with a game'); await pic('options'); await press('Escape', 'f'); await rest(); ok(!await $(() => S.prefs.favs.length), 'F is for favorite');

  await press('/'); ok(await scr() === 'find' && (await on()).id === 'k/a', '/ is search'); await p.keyboard.type('neon h', { delay: 20 }); await rest(); ok(await txt('.bq') === 'neon h' && /1 game/.test(await txt('.bfindr .bcount')), 'typing finds it'); await press('Backspace', 'Backspace', 'Backspace', 'Backspace', 'Backspace', 'Backspace'); await p.keyboard.type('turbo'); await rest(); ok(await p.locator('#big .bfindr .bcard').count() > 5, 'games of consoles, too'); await pic('search');
  await press('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight'); ok(/^g\//.test((await on()).id), 'right of the letters are the results'); await press('ArrowRight'); const hit = (await on()).id; await press('Enter'); await rest(300); ok(await scr() === 'game', 'which open'); await press('Escape'); ok((await on()).id === hit, 'and are still there'); await press('ArrowLeft', 'ArrowLeft'); ok(/^k\//.test((await on()).id), 'left are the letters'); await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown'); ok(/^k\/(space|del|clear)/.test((await on()).id), 'with space and delete below them');

  await press('Control+Shift+Tab', 'Control+Shift+Tab'); ok(await scr() === 'sys' && await p.locator('#big .bsys').filter({ visible: true }).count() === 6, 'the consoles'); await pic('consoles'); await press('Enter'); await rest(300); ok(await scr() === 'lib' && /games/.test(await txt('.b-lib .bcount')) && await $(() => document.querySelectorAll('#big .b-lib .bcard').length > 5), 'each has its games'); await pic('console'); await press('Enter'); await rest(500); ok(/A long time ago/.test(await txt('.b-game')) && /Snes9x|Game Boy|PlayStation|Nintendo|NES/.test(await txt('.b-game')), 'with a page'); await pic('rom');
  await press('Enter'); await rest(); ok(await $(() => window.__ran.length === 1), 'and they start'); await press('Escape', 'o'); const o = await txt('.bsheet'); ok(/Runs with/.test(o), 'the emulator can be chosen'); for (let i = 0; i < 9 && !/Runs with/.test((await on()).name); i++) await press('ArrowDown'); await press('Enter', 'ArrowDown', 'Enter', 'ArrowLeft', 'Enter'); await rest(); ok(await $(() => window.__ran[1] && window.__ran[1][1]) === 'bsnes', 'and is used'); await press('Escape', 'Escape', 'Escape', 'Escape');
  ok(await scr() === 'home', 'back leads home in the end'); await press('Escape'); ok(/Close big picture mode/.test((await on()).name), 'and from there to the menu'); await pic('menu');
  await press('ArrowDown', 'Enter'); await rest(3300); ok(await see('.bwon b') === 1 && /Play|Install/.test((await on()).name), 'What should I play? ends on a game'); await pic('spin'); await press('Escape');
  await $(() => { S.prefs.theme = 'frost'; applyPrefs(); }); await pic('light'); ok(await $(() => { const v = getComputedStyle(document.getElementById('big')); return v.color === 'rgb(243, 246, 251)'; }), 'light themes are dark on a TV'); await $(() => { S.prefs.theme = 'steam'; applyPrefs(); }); await pic('steam');
  for (const [w, h] of [[1280, 800], [2560, 1080], [1024, 768], [3840, 2160]]) { await p.setViewportSize({ width: w, height: h }); await rest(300); const bad = await $(() => { const W = innerWidth; return [...document.querySelectorAll('#big .btab,#big .bclock,#big .binfo,#big .bf.on')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > W + 1 || r.bottom > innerHeight); }).map((e) => e.className); }); ok(!bad.length, `fits ${w} × ${h} ${bad.join()}`); await pic(w); }
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
