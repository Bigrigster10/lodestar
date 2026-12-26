// Save backups in the window: a game's list of them, going back, and the settings.
const { launch, site } = require('./pw'), shelf = require('./shelf'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1280, height: 860 } }), errs = [], $ = (f, a) => p.evaluate(f, a), txt = (s) => p.locator(s).first().innerText(), pic = (n) => (process.env.SAVE_PICS ? p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }) : null), rest = (n = 150) => p.waitForTimeout(n);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(site('index.html')); await rest(900);
  await $(() => {
    const now = Date.now(), v = (n, h, why, keep) => ({ file: `v${n}.zip`, at: now - h * 3600e3, why, n: 4, bytes: 2.4e6, keep: !!keep });
    window.__s = { on: false, asked: [], versions: { 'steam:1': [v(1, 2, 'played'), v(2, 27, 'asked', true), v(3, 24 * 400, 'day')] }, fail: '' };
    const s = window.__s, yes = (data) => ({ ok: true, data }), log = (...a) => s.asked.push(a.join(' '));
    Object.assign(window.api, {
      saves: async (k) => yes(k ? { on: s.on, can: k !== 'steam:3', emu: k.startsWith('rom:psx') ? 'DuckStation' : k.startsWith('rom:') ? 'RetroArch' : '', alone: k.startsWith('rom:snes'), problem: '', versions: s.versions[k] || [] }
        : { on: s.on, dir: 'C:\\Users\\Me\\Lodestar Backups', away: '', running: s.running || null, games: 12, versions: 40, bytes: 3.1e8, last: now - 7200e3, problems: [{ name: 'Huge Game', text: 'Its saves come to 4.0 GB or more, which is too much to copy each time.' }], list: '' }),
      savesNow: async (k) => { log('now', k); if (s.fail) return { ok: false, error: s.fail }; (s.versions[k] = s.versions[k] || []).unshift(v(9, 0, 'asked')); return yes('made'); }, savesBack: async (k, f) => { log('back', k, f); return s.fail ? { ok: false, error: s.fail } : yes({}); },
      savesKeep: async (k, f, on) => { log('keep', f, on); s.versions[k].find((x) => x.file === f).keep = on; return yes(true); }, savesOn: async (on) => { log('on', on); s.on = on; return yes(true); }, savesAll: async () => { log('all'); return yes(true); }, savesOpen: async (k) => { log('open', k); return yes(true); }, savesDir: async () => { log('dir'); return yes({ moved: 3 }); },
    });
  });
  await shelf(p); const asked = () => $(() => window.__s.asked.splice(0).join('|'));
  await $(() => lOpen('steam:1')); await rest(400); ok(await txt('#lsav') === '3 backups, newest 2 hours ago', "a game's page says how its saves are doing: " + await txt('#lsav')); await pic('s-page');
  await p.click('#lsav'); await rest(300); ok(await p.locator('.svv').count() === 3 && /^Today|^Yesterday/.test(await txt('.svv b')) && /After playing, 4 files, 2.4 MB/.test(await txt('.svv small')), 'its backups, with when, why and how much'); await pic('s-list');
  await p.click('.svv:nth-child(2) [data-back]'); await rest(); ok(/backed up first/.test(await txt('.svv.ask small')) && /choose the ones on this PC/.test(await txt('.svv.ask small')) && await asked() === '', 'going back asks first'); await pic('s-ask');
  ok(await $(() => document.activeElement.dataset.f) === 'yes', 'and the keyboard is there'); await p.click('[data-f="no"]'); await rest(); ok(!await p.locator('.svv.ask').count(), 'no is no');
  await p.click('.svv:nth-child(2) [data-back]'); await p.click('[data-f="yes"]'); await rest(); ok(await asked() === 'back steam:1 v2.zip' && /^Done/.test(await txt('.svmsg')), 'yes goes back to that one');
  await p.click('.svv:nth-child(1) [data-keep]'); await rest(); ok(await asked() === 'keep v1.zip true' && await p.locator('.svv:nth-child(1) .lround.on').count() === 1, 'one can be kept for good');
  await p.click('[data-f="now"]'); await rest(); ok(await asked() === 'now steam:1' && await p.locator('.svv').count() === 4 && /backed up/.test(await txt('.svmsg')), 'one can be made by hand');
  await $(() => { window.__s.fail = 'D: isn\'t connected.'; }); await p.click('[data-f="now"]'); await rest(); ok(await txt('.svmsg.bad') === "D: isn't connected.", 'when it fails it says why'); await $(() => { window.__s.fail = ''; }); await asked();
  await p.click('[data-f="on"]'); await rest(); ok(await asked() === 'on true' && !await p.locator('.svoff').count(), 'it can be turned on from here'); await p.keyboard.press('Escape'); await rest(300); ok(!await p.locator('.lmod').count() && /^4 backups, newest just now/.test(await txt('#lsav')), 'and the page knows'); 
  await $(() => lOpen('steam:3')); await rest(300); ok(!await p.locator('#lsav').count(), "nothing about it for a game whose saves can't be found");
  const psx = await $(() => { const g = S.roms.games.find((x) => x.sys === 'psx'); lOpen('rom:' + g.id); return g.id; }); await rest(300); ok(await txt('#lsav') === 'None yet', 'emulated games have it, too'); await p.click('#lsav'); await rest(300); ok(/DuckStation keeps the saves of all its games together/.test(await txt('.svbody')), 'and say when their saves are shared: ' + psx.slice(0, 3)); await p.keyboard.press('Escape');
  await $(() => { lOpen(null); lMenu(lFind1('steam:1'), 300, 300); }); await rest(); await p.locator('.lmenu button', { hasText: 'Save backups' }).click(); await rest(300); ok(await p.locator('.lsvs').count() === 1, 'the right-click menu has it'); await p.keyboard.press('Escape');
  // settings
  await $(() => go('settings', { section: 'set-saves' })); await rest(500); ok(/12 games backed up, 40 backups, 310 MB. Newest 2 hours ago/.test(await txt('#set-saves')) && /Huge Game: Its saves/.test(await txt('#set-saves')), 'the settings say how much there is, and what was left out'); await pic('s-settings');
  await asked(); await p.click('#sv_on'); await rest(); await p.click('#sv_all'); await rest(); await p.click('#sv_open'); await p.click('#sv_dir'); await rest(); ok(await asked() === 'on false|all|open |dir' && /Copied 3 backups/.test(await txt('#sv_msg')), 'and its buttons work');
  await $(() => { window.__s.running = { done: 5, total: 20 }; renderSetSaves(); }); await rest(); ok(/20 games, 5 done/.test(await txt('#set-saves')) && await p.locator('#sv_all:disabled').count() === 1, 'while it runs you see how far it is'); await $(() => { window.__s.running = null; });
  for (const w of [760, 1280]) { await p.setViewportSize({ width: w, height: 800 }); await rest(); ok(await $(() => { const r = document.getElementById('set-saves').getBoundingClientRect(); return [...document.querySelectorAll('#set-saves button, #set-saves small')].every((e) => e.getBoundingClientRect().right <= r.right + 1); }), 'it fits at ' + w); }
  // big picture
  await $(() => { document.hasFocus = () => true; Big.open(); }); await rest(400); await $(() => { document.querySelector('#big [data-id="recent/steam:1"]').click(); }); await rest(400); await p.keyboard.press('o'); await rest(300); await p.locator('#big .bitem', { hasText: 'Save backups' }).click(); await rest(400);
  ok(await p.locator('#big .bitem').count() === 5, 'big picture mode has them, too'); await pic('s-big'); await p.locator('#big .bitem').nth(1).click(); await rest(400); ok(/backed up first/.test(await txt('#big .bsheet:has-text("Go back to")')), 'also asking first'); await asked(); await p.locator('#big .bitem', { hasText: /^Go back$/ }).click(); await rest(300); ok(await asked() === 'back steam:1 v9.zip', 'and goes back from there');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
