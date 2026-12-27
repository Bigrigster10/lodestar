// "Add ROMs": from choosing files to the games being there, with every step in between.
const { launch, site } = require('./pw'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1280, height: 860 } }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = (n = 200) => p.waitForTimeout(n), t = (s) => p.locator(s).first().textContent();
  const pic = async (n) => { if (process.env.SAVE_PICS) { await rest(400); await p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }); } };
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(site('index.html')); await p.waitForTimeout(1000); await require('./shelf')(p);
  await $(() => {
    const c = (id, name, n, ext) => ({ id, name, n, folder: 'C:/ES-DE/ROMs/' + id, ext }), yes = (data) => Promise.resolve({ ok: true, data });
    const w = window.__a = { list: [c('snes', 'Nintendo SNES (Super Nintendo)', 40, []), c('psx', 'Sony PlayStation', 9, []), c('gba', 'Nintendo Game Boy Advance', 0, []), c('genesis', 'Sega Genesis', 0, []), c('oddbox', 'The Odd Box', 0, [])], st: { busy: false }, went: null };
    const g = (i, name, state = 'ready', why = '', size = 2e6) => ({ i, name, n: 1, size, state, why });
    Object.assign(window.api, {
      addRoms: () => yes({ consoles: w.list, state: w.st }), addRomsState: () => yes(w.st), addRomsPick: (f) => yes(f ? ['D:/New'] : ['D:/New/Star.sfc']), addRomsPeek: () => yes({ files: 12, size: 7.1e8, first: 'Star.sfc', like: ['snes'] }),
      addRomsLook: (l, id) => { w.looked = [l, id]; return yes({ nr: 5, id, name: 'SNES', folder: 'C:/ES-DE/ROMs/' + id, left: 3, free: 5e10, items: [g(0, 'Star Quest (USA).sfc'), g(1, 'Moon Racer (Europe).zip'), g(2, 'Epic Story.m3u', 'ready', '3 discs, kept together as one game.', 1.6e9), g(3, 'Old One.smc', 'ask', 'You may have it already, as Old One.sfc.'), g(4, '<b>Pocket</b>.gba', 'no', "Super Nintendo has no .gba games. It's for Game Boy Advance."), g(5, 'Castle.sfc', 'there', "It's already in this console's folder.")] }); },
      addRomsGo: (o) => { w.went = o; w.st = { busy: true, done: 0, total: 100, n: 1, of: 3, at: 'Star Quest (USA).sfc' }; return yes(true); }, addRomsStop: () => { w.stopped = true; return yes(true); }, addRomsUndo: (nr) => { w.undone = nr; w.st = { busy: false, last: null }; return yes({ kept: 0 }); },
    });
    go('lib');
  }); await rest();
  await p.locator('[data-addroms]').click(); await rest(); await pic('roms-1'); ok(/Drop games here/.test(await t('.addroms')), 'Add ROMs is in the Library, next to the consoles');
  await p.click('#arfolder'); await rest(); await pic('roms-2');
  ok(await p.locator('.arcon.like').evaluate((e) => getComputedStyle(e).opacity === '1' && e.getBoundingClientRect().height > 30), 'the guess can be seen'); ok(/12 files, 677 MB/.test(await t('.arsteps')) && /Looks like/.test(await t('.arbody')) && await p.locator('.arcon.like').getAttribute('data-con') === 'snes', 'then it asks for the console, with a guess: ' + (await t('.arcon.like')));
  ok(/The Odd Box/.test(await t('.arlist')) && await p.locator('.arlist .arcon').first().getAttribute('data-con') !== 'gba', 'the consoles you use come first, and every one has a name');
  await p.fill('.arq', 'mega drive'); await rest(); ok(await p.locator('.arcon').count() === 1 && await p.locator('.arcon').getAttribute('data-con') === 'genesis', 'a console is found by its other names'); await p.fill('.arq', 'zzz'); ok(/No console/.test(await t('.arlist')), 'or not'); await p.fill('.arq', 'super nin'); await p.keyboard.press('Enter'); await rest(); await pic('roms-3');
  ok(await $(() => window.__a.looked[1]) === 'snes' && /3 games to add/.test(await t('.arlist')), 'Enter takes the first, and every game is checked');
  ok(/Not sure/.test(await t('.arlist')) && /can't be added/.test(await t('.arlist')) && /Already there/.test(await t('.arlist')) && /3 other files/.test(await t('.arlist')) && await p.locator('.arrows b b').count() === 0, 'with what will not be, and why');
  ok(/Add 3 games/.test(await t('#argo')), 'the button says how many'); await p.locator('[data-i="3"]').check(); await p.locator('[data-i="0"]').uncheck(); await p.locator('[data-i="1"]').uncheck(); ok(/Add 2 games/.test(await t('#argo')), 'you choose which');
  await p.click('[data-move="1"]'); ok(/leave the folder/.test(await t('.arfoot')), 'and whether they are copied or moved'); await p.click('#argo'); await rest();
  ok(await $(() => JSON.stringify(window.__a.went)) === '{"nr":5,"picks":[2,3],"move":true}', 'only those go'); await $(() => { window.__a.st = { ...window.__a.st, done: 40 }; AddRoms.news(); }); await rest(); await pic('roms-4');
  ok(await p.locator('.arbar').getAttribute('aria-valuenow') === '40' && /1 of 3: Star Quest/.test(await t('.arnow')), 'you see how far it is'); await p.click('#arstop'); ok(await $(() => window.__a.stopped), 'and can stop it');
  await $(() => { window.__a.st = { busy: false, last: { nr: 5, id: 'snes', name: 'SNES', added: 2, failed: [{ name: 'Moon.zip', why: 'The drive is full.' }], undo: true } }; AddRoms.news(); }); await rest(); await pic('roms-5');
  ok(/2 games added to SNES/.test(await t('.ardone')) && /drive is full/.test(await t('.ardone')), 'it says what became of them'); await p.click('#arshow'); await rest(); ok(!await p.locator('.addroms').count() && await $(() => (L.f.sys || [])[0]) === 'snes' && await p.locator('#lhome .lcard').count() > 0, 'Show them opens that console');
  await $(() => { window.__a.st = { busy: true, done: 1, total: 2, n: 1, of: 1, at: 'x' }; AddRoms.open(); }); await rest(); ok(await p.locator('.arbar').count() === 1, 'opened again while it works, it shows that'); await p.keyboard.press('Escape'); await rest(); ok(!await p.locator('.addroms').count(), 'Escape closes it');
  await $(() => { window.__a.st = { busy: false, last: { nr: 6, id: 'snes', name: 'SNES', added: 1, failed: [], undo: true } }; AddRoms.news(); }); await rest(); ok(/1 game added to SNES/.test(await $(() => document.body.textContent)), 'a message says when it is done');
  await $(() => { AddRoms.open(['E:/Dropped.sfc']); }); await rest(400); ok(/Which console/.test(await t('.addroms')), 'dropped files are taken at once'); await p.click('#aragain'); ok(/Drop games here/.test(await t('.addroms')), 'you can choose others'); await p.keyboard.press('Escape');
  await $(() => { window.__a.list = []; AddRoms.open(); }); await rest(); await pic('roms-6'); ok(/didn't find ES-DE/.test(await t('.addroms')) && await p.locator('#ardir').count() === 1, 'without ES-DE it says what is missing'); await p.keyboard.press('Escape');
  await $(() => go('settings')); await rest(); ok(await p.locator('#s_romadd').count() === 1, 'it is in Settings, too');
  await p.setViewportSize({ width: 820, height: 560 }); await $(() => { window.__a.list = [{ id: 'snes', name: 'S', n: 1, folder: 'C:/ES-DE/ROMs/snes', ext: [] }]; go('lib'); document.documentElement.classList.add('light'); AddRoms.open(['E:/x.sfc']); }); await rest(400); await pic('roms-8'); await p.locator('.arcon').first().click(); await rest(); await pic('roms-7');
  const box = await p.locator('#argo').boundingBox(); ok(box && box.y + box.height <= 560, 'in the smallest window the button is still on it');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
