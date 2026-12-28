// Tips: the heart at the top, the line in Settings, and the one question in the Library.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1360, height: 860 } }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = (n = 200) => p.waitForTimeout(n);
  const pic = async (n) => { if (process.env.SAVE_PICS) { await rest(400); await p.screenshot({ path: `${process.env.SAVE_PICS}/tip-${n}.png` }); } };
  p.on('pageerror', (e) => errs.push(e.message)); await p.goto(site('index.html')); await p.waitForTimeout(1200);
  await $(() => { window.__o = []; window.__t = []; window.api.openExternal = (u) => { window.__o.push(u); }; const was = window.api.prefsSet; window.api.prefsSet = (x) => { if (x.tip) window.__t.push(x.tip); return was(x); };
    const games = Array.from({ length: 14 }, (_, i) => ({ key: 'steam:' + (i + 1), source: 'steam', gid: String(i + 1), appId: String(i + 1), name: 'Game ' + (i + 1), total: 4, earned: 1, achievements: null, last: i, thumb: null, pic: {} }));
    const lib = { games, playing: [], playtime: {}, here: [], steamTime: {}, steamSyncAt: Date.now(), away: [] }; window.api.library = async () => ({ ok: true, data: lib }); window.__games = []; S.games = []; S.lib = lib; S.prefs = { ...S.prefs, connectHush: true, tip: undefined }; go('lib'); renderLib(); }); await rest();
  const strip = () => p.locator('.tipstrip').count(), last = () => $(() => window.__t.at(-1)), day = (n) => $((n) => { S.prefs.tip = { n, day: 'some other day' }; L.html = {}; renderLib(); }, n), opened = () => $(() => window.__o.splice(0));
  ok(!await strip() && (await last()).n === 1, 'the first day it only counts'); await $(() => { renderLib(); renderLib(); }); await rest(); ok((await $(() => window.__t.length)) === 1, 'once a day');
  await day(3); await rest(); ok(!await strip() && (await last()).n === 4, 'on the fourth day nothing yet');
  await day(4); await rest(); ok(await strip() === 1 && (await last()).done === true, 'on the fifth it asks, and remembers that it did'); await pic('strip'); await $(() => renderLib()); ok(await strip() === 1, 'it stays while you look around');
  await p.click('.tipstrip [data-tipno]'); await rest(); ok(!await strip() && !(await opened()).length, 'no is no'); await $(() => { L.html = {}; renderLib(); }); await rest(); ok(!await strip(), "and it doesn't come back");
  await day(9); await rest(); await p.click('.tipstrip [data-tip]'); await rest(); ok((await opened()).join() === 'https://ko-fi.com/righismith' && !await strip(), 'yes opens Ko-fi');
  await p.click('#tipb'); ok((await opened()).join() === 'https://ko-fi.com/righismith', 'so does the heart at the top');
  await $(() => go('settings', { section: 'set-tip' })); await rest(500); ok(await p.locator('#set-tip [data-tip]').isVisible(), 'and there is a line in Settings'); await p.click('#set-tip [data-tip]'); ok((await opened()).length === 1, 'that opens it, too'); await pic('settings');
  await p.setViewportSize({ width: 900, height: 700 }); await rest(); ok(await $(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById('tipb').getBoundingClientRect().right <= innerWidth), 'the top bar still fits a small window');
  ok(!errs.length, 'no page errors: ' + errs.join(' | ')); await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
