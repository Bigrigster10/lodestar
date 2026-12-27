// Big picture mode with a (pretend) controller, and what happens around it: starting a game and coming back, news about the games, an empty library.
const { launch, site } = require('./pw'), shelf = require('./shelf');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1600, height: 900 } }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = (n = 160) => p.waitForTimeout(n);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(site('index.html')); await p.waitForTimeout(1000);
  await $(() => {
    window.__front = true; document.hasFocus = () => window.__front;
    window.__pad = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    navigator.getGamepads = () => [window.__pad, null, null, null];
    window.__hold = (n, is) => { window.__pad.buttons[n] = { pressed: is, value: is ? 1 : 0 }; };
  });
  await shelf(p, (lib, roms, draw) => { for (let i = 7; i < 60; i++) lib.games.push({ key: 'steam:' + i, source: 'steam', gid: String(i), appId: String(i), name: 'Game ' + i, total: 0, earned: 0, achievements: null, last: 0, thumb: draw('Game ' + i, 600, 900, i), about: { tags: ['Puzzle'], can: [], score: 60, votes: 500 } }); lib.here = ['1', '2']; window.__lib = lib; window.__played = 0; window.api.play = async () => { window.__played++; return { ok: true, data: true }; }; window.api.winBig = async () => ({ ok: true, data: true }); });
  const hit = async (...l) => { for (const n of l) { await $((n) => window.__hold(n, true), n); await rest(70); await $((n) => window.__hold(n, false), n); await rest(70); } };
  const on = () => $(() => { const e = document.querySelector('#big .bf.on'); return e ? e.dataset.id : null; }), txt = (s) => $((s) => { const e = [...document.querySelectorAll('#big ' + s)].filter((x) => !x.closest('.out') && x.getClientRects().length)[0]; return e ? e.innerText : ''; }, s);
  const A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, RT = 7, VIEW = 8, START = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;

  await hit(START); ok(!await p.locator('#big').count(), 'without a controller nobody looks at one');
  await $(() => dispatchEvent(new Event('gamepadconnected'))); await rest(300); await $(() => window.__hold(9, true)); await rest(350);
  ok(await p.locator('#big').count() === 1, 'the menu button opens big picture mode'); await rest(200); ok(!await txt('.bsheet'), "and holding it doesn't open the menu in there"); await $(() => window.__hold(9, false)); await rest();
  const first = await on(); await hit(RIGHT); const second = await on(); ok(first !== second && /^recent\//.test(second), 'the cross moves'); ok(/A\s*Select/.test(await txt('.bhints')) && /LB/.test(await txt('.bbar')), "the buttons shown are the controller's");
  await $(() => { window.__pad.axes[0] = -0.9; }); await rest(90); await $(() => { window.__pad.axes[0] = 0; }); await rest(); ok(await on() === first, 'and so does the stick');
  await $(() => { window.__pad.axes[0] = 0.45; }); await rest(200); ok(await on() === first, 'a stick that only leans a little is left alone'); await $(() => { window.__pad.axes[0] = 0; });
  await hit(RB, RB); ok(await txt('.b-lib .bcount') === '59 games', 'RB is the next screen'); await $(() => window.__hold(13, true)); await rest(1100); await $(() => window.__hold(13, false)); const i = await $(() => Number(document.querySelector('#big .bf.on').dataset.i)); ok(i >= 40, 'holding a direction keeps going: ' + i);
  await hit(B); ok(/^recent\//.test(await on()), 'B is back'); await hit(LB); ok(/^recent\//.test(await on()), 'LB stops at the first screen');
  await hit(Y); await rest(); ok(await $(() => S.prefs.favs.length === 1), 'Y is favorite'); await hit(X); await rest(); ok(/Remove from favorites/.test(await txt('.bsheet')), 'X is options'); await hit(B); await hit(START); ok(/Close big picture mode/.test(await txt('.bsheet')), 'the menu button is the menu'); await hit(START); ok(!await txt('.bsheet'), 'and closes it');
  await hit(VIEW); await hit(RIGHT, DOWN, A, A, Y, X); await rest(); ok(await txt('.bq') === 'hh' && await on() === 'k/h', 'letters can be typed, with X to delete: ' + await txt('.bq')); await hit(B);
  await $(() => { window.__pad.id = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'; }); await hit(RIGHT); ok(/✕\s*Select/.test(await txt('.bhints')), "a PlayStation controller sees its own buttons");

  // a game starts, and gets the same button presses
  await $(() => document.querySelector('#big [data-id="recent/steam:1"]').click()); await rest(300); await hit(A); ok(await $(() => window.__played) === 1 && /Starting/.test(await txt('.start')), 'A on Play starts the game');
  await $(() => { window.__front = false; dispatchEvent(new Event('blur')); }); await rest(300); const was = await on(); await hit(A, RIGHT, B, START, DOWN); await rest(1300); ok(await $(() => window.__played) === 1 && await on() === was && !await txt('.bsheet'), 'while you play, nothing you press does anything here');
  await $(() => { window.__hold(0, true); window.__front = true; dispatchEvent(new Event('focus')); }); await rest(400); ok(await $(() => window.__played) === 1 && !await txt('.start') && await on() === 'b/play', "back from it you're where you were, and a button you still hold doesn't count"); await $(() => window.__hold(0, false)); await rest(300); await hit(RIGHT); ok(await on() === 'b/fav', 'after that they work again'); await hit(B);

  // news
  await $(() => { const g = window.__lib; g.games = [...g.games]; S.lib = { ...g, playing: [], games: [{ ...g.games[0], name: 'Renamed' }, ...g.games.slice(1)] }; window.api.library = async () => ({ ok: true, data: S.lib }); Big.changed(); }); await rest(300); ok(await $(() => /Renamed/.test(document.querySelector('#big [data-id="recent/steam:1"]').getAttribute('aria-label'))) && await on() === 'recent/steam:1', 'news about the games show without losing your place');
  await hit(DOWN); const at = await on(); await $(() => { Big.changed(); }); await rest(200); ok(await on() === at, 'also further down');
  await $(() => { const k = S.lib.games[0].key; S.prefs.hiddenGames = [k]; Big.changed(); }); await rest(200); ok(await on() && !await p.locator('#big [data-k="steam:1"]').count(), "a hidden game isn't shown"); await $(() => { S.prefs.hiddenGames = []; });
  await $(() => { S.roms = { ...S.roms, systems: [], games: [] }; Big.changed(); }); await rest(200); ok(!/Consoles/.test(await txt('.btabs')), 'without emulated games there is no Consoles screen');
  await $(() => { S.lib = { ...S.lib, games: [] }; Big.changed(); }); await rest(200); ok(/Your library is empty/.test(await txt('.b-home')) && await on() === 'e/x', 'an empty library says what to do'); await hit(A); await rest(300); ok(!await p.locator('#big').count() && await $(() => !document.body.classList.contains('bigpic')), 'and leads out');
  await $(() => { S.prefs.motion = 'reduced'; applyPrefs(); Big.open(); }); await rest(300); ok(await p.locator('#big').count() === 1, 'it opens without animations, too'); await $(() => { document.querySelector('#big').dispatchEvent(new MouseEvent('contextmenu')); Big.close(); Big.close(); });
  await $(() => go('settings')); await rest(300); await p.click('#s_big'); await rest(300); ok(await p.locator('#big').count() === 1, 'the button in the settings opens it'); await $(() => { Big.close(); go('hub'); }); await rest(300); await p.click('#hub-big'); await rest(300); ok(await p.locator('#big').count() === 1, 'and so does the one on the home menu'); await $(() => Big.close());
  await p.addInitScript(() => { window.__look = { theme: 'galaxy', startIn: 'big' }; window.__startIn = 'big'; }); await p.reload(); await p.waitForTimeout(1200); ok(await p.locator('#big .bf.on').count() === 1, 'Lodestar can open in it');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
