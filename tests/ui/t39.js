// Your screenshots in one place, and how much room games take.
const { launch, site } = require('./pw'), shelf = require('./shelf'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), errs = [], p = await b.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' }); p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(5000);
  const $ = (f, a) => p.evaluate(f, a), rest = (n = 250) => p.waitForTimeout(n), txt = (s) => $((s) => { const e = document.querySelector(s); return e ? e.innerText : null; }, s), pic = (n) => (process.env.SAVE_PICS ? p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }) : 0), fits = (s) => $((s) => { const x = document.querySelector(s); return !!x && x.scrollWidth <= x.clientWidth + 1; }, s);
  await p.goto(site('index.html')); await rest(700);
  await shelf(p); await $(() => {
    const pc = lEvery().filter((g) => !g.sys && g.source === 'steam'), ans = (d) => Promise.resolve({ ok: true, data: d }), at = Math.floor(Date.now() / 1000), im = (i) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><rect width="100%" height="100%" fill="hsl(${i * 40} 60% 40%)"/></svg>`);
    window.__pc = pc.map((g) => g.key); window.__log = [];
    const list = Array.from({ length: 14 }, (_, i) => ({ id: 's' + i, big: im(i), small: i % 2 ? im(i) : '', app: i < 9 ? String(pc[i < 6 ? 0 : 1].appId || pc[0].gid) : '', name: i < 9 ? '' : i < 12 ? pc[2].name.toUpperCase() + '\u2122' : 'Notepad', at: at - i * 86400 * 9 }));
    api.shots = () => ans(list); api.shotSmall = (id) => { __log.push('small ' + id); return ans(im(7)); }; api.shotShow = (id) => { __log.push('show ' + id); return ans(true); }; api.shotCopy = (id) => { __log.push('copy ' + id); return ans(true); };
    const G = 2 ** 30; api.space = () => ans({ busy: null, drives: [{ name: 'C:', free: 40 * G, total: 500 * G }, { name: 'D:', free: 900 * G, total: 2000 * G }], games: [...pc.slice(0, 5).map((g, i) => ({ key: 'steam:' + g.gid, name: g.name, bytes: (90 - i * 17) * G, drive: i % 2 ? 'D:' : 'C:' })), { key: 'local:Q', name: 'Loose Game', bytes: __log.includes('measure') ? 7 * G : null, at: 1, drive: 'D:' }] });
    api.spaceMeasure = () => { __log.push('measure'); return ans(true); }; api.steamUninstall = (id) => { __log.push('uninstall ' + id); return ans(true); }; api.openFolder = (r) => { __log.push('folder ' + r); return ans(true); };
    go('lib'); renderLib();
  }); await rest(300); const log = () => $(() => __log.join());
  await p.click('.ltabs [data-tab=shots]'); await rest(600); const n = () => p.locator('.algrid .alpic').count();
  ok(await n() === 12, 'all pictures of your games are there, other windows are not ' + await n()); ok((await txt('.alhead')).includes('12'), 'counted'); ok(/small s0/.test(await log()) && !/small s1,/.test(await log() + ','), 'small copies are made only where there are none'); await pic('shots-tab');
  await p.selectOption('#algame', await $(() => __pc[1])); await rest(); ok(await n() === 3, 'one game only'); await p.selectOption('#algame', 'other'); await rest(); ok(await n() === 2, 'the others are apart'); await p.selectOption('#algame', ''); await rest();
  await p.locator('.algrid .alpic').nth(1).click(); await rest(); ok(/2 of 12/.test(await txt('.alview')), 'one opens large'); await p.keyboard.press('ArrowRight'); await rest(100); ok(/3 of 12/.test(await txt('.alview')), 'arrow keys'); await pic('shots-view');
  await p.click('.alview [data-a=show]'); await p.click('.alview [data-a=copy]'); await rest(); ok(/show s2/.test(await log()) && /copy s2/.test(await log()), 'show the file, copy the picture'); await p.keyboard.press('Escape');
  await $(() => lOpen(__pc[0])); await rest(400); ok(await p.locator('#lpage .alstrip .alpic').count() === 6 && /Your screenshots/.test(await txt('#lpage')), "a game's page has its own"); await pic('shots-page'); await $(() => lOpen(null));
  // room
  await p.click('.ltabs [data-tab=space]'); await rest(500); const rows = () => $(() => [...document.querySelectorAll('.sprow')].map((r) => r.innerText.replace(/\s+/g, ' ')));
  let r = await rows(); ok(r.length === 6 && /90(\.0)? GB/.test(r[0]) && /73/.test(r[1]), 'games by size, the biggest first ' + r[0]); ok(/40(\.0)? GB free of 500/.test(await txt('.spdrives')), 'and how full the drives are'); await pic('space-tab');
  ok(/Not measured/.test(r[5]), "what Steam doesn't know says so"); await p.click('#spmeasure'); await rest(); await $(() => onSpace(null)); await rest(400); ok(/7(\.0)? GB/.test((await rows()).join()), 'until you have it measured');
  await p.click('[data-spdrive="D:"]'); await rest(); ok((await rows()).length === 3, 'one drive'); await p.click('[data-spdrive=""]'); await rest(); await p.click('[data-spold=never]'); await rest(); const never = await $(() => lEvery().filter((g) => lNew(g)).length); r = await rows(); ok(r.length < 6 && /GB/.test(await txt('.spsum')), `only what you never played (${r.length}, ${never}) and what that adds up to`); await p.click('[data-spold=""]'); await rest();
  await p.locator('.sprow').nth(0).locator('[data-un]').click(); await rest(); ok(/uninstall \d+/.test(await log()), 'Steam is asked to uninstall, which asks you'); await p.locator('.sprow:has-text("Loose Game") [data-dir]').click(); await rest(); ok(/folder Q/.test(await log()), 'other games open their folder');
  await p.setViewportSize({ width: 820, height: 600 }); await $(() => { S.prefs.theme = 'paper'; applyPrefs(); }); await rest(400); ok(await fits('#lmain'), 'a small window works'); await pic('space-small'); await p.click('.ltabs [data-tab=shots]'); await rest(400); ok(await fits('#lmain'), 'for the pictures, too');
  ok(!errs.length, 'no errors ' + JSON.stringify(errs)); await b.close();
})().catch((e) => { ok(false, 'crashed: ' + e.stack); process.exit(1); });
