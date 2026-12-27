// The lists that drop-downs open can be read, in every theme: in Lodestar itself and in the Series tab.
const { launch, site } = require('./pw'), path = require('path'), { pathToFileURL } = require('url');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
// What Windows draws behind the entries is white where the list has no solid color of its own. Contrast below 4.5 is hard to read.
const bad = (places) => {
  const rgb = (s) => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.canvas.width = c.canvas.height = 1; c.fillStyle = s; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
  const lum = ([r, g, b]) => [r, g, b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
  const out = [];
  for (const cls of places) {
    const box = document.body.appendChild(document.createElement('div')); box.className = cls; box.innerHTML = '<select><optgroup label="A"><option>One</option></optgroup><option>Two</option></select>';
    for (const e of box.querySelectorAll('option,optgroup')) { const cs = getComputedStyle(e), b = rgb(cs.backgroundColor), a = lum(b), t = lum(rgb(cs.color)), c = (Math.max(a, t) + 0.05) / (Math.min(a, t) + 0.05); if (b[3] < 255 || c < 4.5) out.push(`${cls || 'plain'} ${e.tagName} ${cs.color} on ${cs.backgroundColor}`); }
    box.remove();
  }
  return [...new Set(out)];
};
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1280, height: 860 } }), v = await b.newPage({ viewport: { width: 1000, height: 800 } });
  await p.goto(site('index.html')); await p.waitForTimeout(1000);
  await v.goto(pathToFileURL(path.join(__dirname, '..', '..', 'vault', 'ui', 'index.html')).href); await v.waitForTimeout(400);
  const themes = await p.evaluate(() => Object.keys(THEMES)), here = [], series = [];
  for (const t of themes) {
    const look = await p.evaluate((t) => { S.prefs = { ...S.prefs, theme: t }; applyPrefs(); const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
      return { light: document.documentElement.classList.contains('light'), text: v('--text'), dim: v('--dim'), faint: v('--faint'), line: v('--line'), line2: v('--line2'), surface: v('--surface'), surface2: v('--surface2'), ink: v('--ink'), accent: v('--gold2'), display: v('--display'), body: v('--body'), fonts: [] }; }, t);
    here.push(...(await p.evaluate(bad, ['', 'bar', 'gtools', 'srow', 'lsrow', 'lsort', 'lfacts', 'filters', 'swhead'])).map((x) => t + ': ' + x));
    await v.evaluate((l) => { document.body.dataset.theme = 'hub'; applyLook(l); }, look).catch(async () => { await v.evaluate((l) => { document.body.dataset.theme = 'hub'; window.postMessage({ lodestarLook: l }, '*'); }, look); await v.waitForTimeout(60); });
    series.push(...(await v.evaluate(bad, ['', 'row', 'inline'])).map((x) => t + ': ' + x));
  }
  ok(themes.length >= 20 && await v.evaluate(() => !!document.getElementById('lookcss')), themes.length + ' themes looked at');
  ok(!here.length, `Lodestar's own lists ${here.length} ${here.slice(0, 3).join(' | ')}`);
  ok(!series.length, `the ones in Series, like Unrecognised files ${series.length} ${series.slice(0, 3).join(' | ')}`);
  const own = [...new Set([...require('fs').readFileSync(path.join(__dirname, '..', '..', 'vault', 'ui', 'style.css'), 'utf8').matchAll(/\[data-theme="([\w-]+)"\]/g)].map((m) => m[1]))]; const left = [];
  for (const t of own.filter((x) => x !== 'hub')) { await v.evaluate((t) => { document.body.dataset.theme = t; }, t); left.push(...(await v.evaluate(bad, ['', 'row'])).map((x) => t + ': ' + x)); }
  ok(own.length > 10 && !left.length, `and in the looks of the ${own.length} series ${left.slice(0, 3).join(' | ')}`);
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
