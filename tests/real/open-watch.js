// Loaded into the real app by t_open.js (electron -r): notes when its window is made, when it opens, when its first
// screen was drawn and when the home menu's entrance began, keeps the picture it opened with, writes that down and
// quits. All times are in ms since the app was started.
require('./quiet.js');
const fs = require('fs');
const { app } = require('electron');
const t0 = process.getCreationTime(), since = (t) => Math.round(t - t0), seen = {};
// How bright a picture is (0 to 255) and how many different colors it has: 1 means nothing is drawn on it yet.
function describe(img) {
  const b = img.toBitmap(), colors = new Set();
  let sum = 0, n = 0;
  for (let i = 0; i + 3 < b.length; i += 4 * 97) { sum += b[i] + b[i + 1] + b[i + 2]; n += 3; colors.add((b[i] << 16) | (b[i + 1] << 8) | b[i + 2]); }
  return { bright: Math.round(sum / Math.max(1, n)), colors: colors.size };
}
app.on('browser-window-created', (_e, w) => {
  if (seen.made) return;
  seen.made = since(Date.now());
  // Started with Windows, it waits in the tray. Open it from there the way starting Lodestar a second time does.
  if (process.argv.includes('--hidden')) {
    setTimeout(async () => {
      seen.inTray = await w.webContents.executeJavaScript(`new Promise((done) => { let n = 0; const f = () => { n++; requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(() => done([document.visibilityState, n, performance.getEntriesByName('first-contentful-paint').length]), 2500); })`);
      seen.asked = since(Date.now());
      app.emit('second-instance', {}, []);
    }, 3000);
  }
  // main.js opens the window when its small page capture comes back. A full one, asked for at the same moment, shows
  // what the window opens with, without holding it up.
  const wc = w.webContents, capture = wc.capturePage.bind(wc);
  wc.capturePage = (...a) => {
    const small = capture(...a);
    if (!seen.first) { seen.first = {}; capture().then((img) => { seen.first = describe(img); fs.writeFileSync(process.env.LODESTAR_OPEN_LOG.replace(/json$/, 'png'), img.toPNG()); }, () => {}); }
    return small;
  };
  w.once('show', () => {
    seen.opened = since(Date.now());
    const ask = (js) => wc.executeJavaScript(`(() => { ${js} })()`);
    setTimeout(async () => {
      try {
        const drawn = await ask(`const e = performance.getEntriesByName('first-contentful-paint')[0]; return e ? performance.timeOrigin + e.startTime : 0;`);
        const entrance = await ask(`const a = document.getAnimations().find((x) => x.animationName === 'hubStar'); return a && a.startTime != null ? performance.timeOrigin + a.startTime : 0;`);
        seen.drawn = drawn ? since(drawn) : null;
        seen.entrance = entrance ? since(entrance) : null;
        seen.screen = await ask(`const v = document.body.dataset.view, root = document.getElementById('adder').shadowRoot;
          const there = v === 'hub' ? document.querySelectorAll('#hub .door').length === 5 : v === 'adder' ? !!(root && root.querySelector('.hero-title')) : v === 'ach' ? document.getElementById('main').childElementCount > 0 : false;
          return v + (there ? ', complete' : ', not complete');`);
        seen.theme = await ask('return document.documentElement.dataset.theme;');
      } catch (e) { seen.error = e.message; }
      fs.writeFileSync(process.env.LODESTAR_OPEN_LOG, JSON.stringify(seen));
      app.exit(0);
    }, 1200);
  });
});
