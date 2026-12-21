// The Library with a big, untidy collection: long names, covers of every shape, covers that don't load. No text may touch other text.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { let api; Object.defineProperty(window, 'api', { configurable: true, get: () => api, set: (a) => { api = a;
    const svg = (w, h) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#357"/></svg>`);
    const names = ['Halo', 'The Elder Scrolls V: Skyrim Special Edition Anniversary Upgrade', 'Warhammer 40,000: Space Marine 2 - Ultra Edition With Every Expansion', 'Portal 2', 'Supercalifragilisticexpialidociouslylongsingleword'];
    const now = Date.now(), games = Array.from({ length: 120 }, (_, i) => ({ key: 'steam:' + i, source: ['steam', 'xbox', 'epic'][i % 3], gid: String(i), appId: String(i), name: names[i % 5] + ' ' + i, thumb: [svg(267, 400), svg(300, 300), svg(460, 215), 'http://127.0.0.1:9/none.jpg', null, svg(267, 400), 'http://127.0.0.1:9/none2.jpg'][i % 7], total: i % 3 ? 40 : 0, earned: i % 3 ? i % 40 : 0, achievements: null, last: now - i * 36e5, played: true }));
    a.library = () => Promise.resolve({ ok: true, data: { rev: 1, games, playing: [], playtime: {}, sync: null, away: [] } }); } }); });
  await p.goto(site('index.html')); await p.waitForTimeout(1200);
  // every piece of text in view, by where its letters really are, clipped by whatever cuts it off
  const clashes = () => p.evaluate(() => {
    const out = [], found = [], w = document.createTreeWalker(document.getElementById('libv'), NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const el = n.parentElement; if (!n.nodeValue.trim() || el.closest('[hidden],select,option')) continue;
      const r = document.createRange(); r.selectNodeContents(n);
      for (const q of r.getClientRects()) {
        let x0 = q.left, y0 = q.top, x1 = q.right, y1 = q.bottom;
        for (let e = el; e && e.id !== 'libv'; e = e.parentElement) { const c = getComputedStyle(e); if (c.overflowX !== 'visible' || c.overflowY !== 'visible') { const b = e.getBoundingClientRect(); x0 = Math.max(x0, b.left); x1 = Math.min(x1, b.right); y0 = Math.max(y0, b.top); y1 = Math.min(y1, b.bottom); } }
        if (x1 - x0 > 1 && y1 - y0 > 1) found.push({ n, x0, y0, x1, y1, t: n.nodeValue.trim().slice(0, 24) });
      }
    }
    for (let i = 0; i < found.length; i++) for (let j = i + 1; j < found.length; j++) { const a = found[i], c = found[j]; if (a.n !== c.n && Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0) > 2 && Math.min(a.y1, c.y1) - Math.max(a.y0, c.y0) > 4) out.push(a.t + ' / ' + c.t); }
    return { texts: found.length, out: out.slice(0, 3), n: out.length };
  });
  for (const th of ['galaxy', 'steam', 'arcade', 'frost']) for (const [w, h] of [[1440, 900], [820, 560]]) {
    await p.setViewportSize({ width: w, height: h });
    await p.evaluate((t) => { S.prefs.theme = t; applyPrefs(); go('lib'); L.sel = null; renderLib(); document.getElementById('lmain').scrollTop = 0; }, th); await p.waitForTimeout(500);
    const at = `${th} ${w}x${h}`;
    let c = await clashes(); ok(c.texts > 10 && !c.n, `${at}: no text over other text on the shelves ${JSON.stringify(c)}`);
    ok(await p.evaluate(() => { const m = document.getElementById('lmain'); return m.scrollWidth <= m.clientWidth + 1; }), `${at}: nothing sticks out sideways`);
    await p.evaluate(() => { document.getElementById('lmain').scrollTop = 500; }); await p.waitForTimeout(300);
    c = await clashes(); ok(!c.n, `${at}: nor further down ${JSON.stringify(c)}`);
    ok(await p.evaluate(() => { const h = [...document.querySelectorAll('#lhome .lgrid .lcov')].map((e) => Math.round(e.getBoundingClientRect().height)); return h.length === 120 && Math.max(...h) - Math.min(...h) <= 2; }), `${at}: every cover has the same size, also one that didn't load`);
    for (const k of ['steam:1', 'steam:2', 'steam:3', 'steam:4']) { await p.evaluate((k) => { L.sel = k; renderLib(); document.getElementById('lmain').scrollTop = 0; }, k); await p.waitForTimeout(150); c = await clashes(); ok(!c.n, `${at}: page of ${k} ${JSON.stringify(c)}`);
      ok(await p.evaluate(() => document.querySelector('#lpage .lbig').getBoundingClientRect().top >= document.getElementById('lback').getBoundingClientRect().bottom), `${at}: the Back button is clear of the cover`); }
  }
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
