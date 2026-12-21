// The Steam theme: Steam's own colors, font and shapes, a green Play button, and everything still easy to read.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(site('index.html')); await p.waitForTimeout(1500);
  ok(await p.evaluate(() => 'steam' in THEMES && THEMES.steam.name === 'Steam' && !THEMES.steam.light && THEMES.steam.fx === 'none'), 'there is a dark Steam theme without moving effects');
  await p.evaluate(() => setPref({ theme: 'steam' })); await p.waitForTimeout(400);
  const css = (sel, prop) => p.evaluate(([s, q]) => { const e = document.querySelector(s); return e ? getComputedStyle(e)[q] : null; }, [sel, prop]);
  const v = (n) => p.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), n);
  ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'steam', 'it switches on');
  ok(await v('--gold2') === '#1a9fff', "Steam's blue is the accent: " + await v('--gold2'));
  ok(await v('--ink') === '#171d25', "Steam's dark blue-grey background: " + await v('--ink'));
  ok(/Motiva Sans/.test(await css('body', 'fontFamily')) && /Arial/.test(await css('body', 'fontFamily')), "Steam's font, with Arial when it isn't there: " + await css('body', 'fontFamily'));
  ok(await css('.ab-tabs button', 'textTransform') === 'uppercase', 'the top tabs are in capitals, like Steam');
  ok(parseFloat(await css('aside', 'borderTopLeftRadius')) <= 4, 'square-ish corners: ' + await css('aside', 'borderTopLeftRadius'));
  ok(await p.evaluate(() => { const s = document.querySelector('.sky'); return !s || getComputedStyle(s).opacity === '0'; }), 'no glowing blobs behind');
  await p.locator('#games .game').first().click(); await p.waitForTimeout(700);
  const play = await p.evaluate(() => { const e = document.getElementById('play'); if (!e) return null; const c = getComputedStyle(e); return { bg: c.backgroundImage + ' ' + c.backgroundColor, color: c.color, tt: c.textTransform }; });
  ok(play && /(117, 176, 34|111, 191, 59|94, 168, 46|89, 191, 64|114, 196, 55)/.test(play.bg) && play.color === 'rgb(255, 255, 255)' && play.tt === 'uppercase', 'a green PLAY button with white text: ' + JSON.stringify(play));
  // readable: the light text on the backgrounds it sits on
  const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const pairs = await p.evaluate(() => { const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink'); const c = document.createElement('div'); document.body.append(c);
    const rgb = (v) => { c.style.color = v; return getComputedStyle(c).color; };
    const out = { ink: rgb(ink), text: rgb('var(--text)'), dim: rgb('var(--dim)'), faint: rgb('var(--faint)'), on: getComputedStyle(document.querySelector('.tabs button.on') || document.body).color, onbg: rgb('var(--gold2)') }; c.remove(); return out; });
  ok(ratio(pairs.text, pairs.ink) >= 7, 'main text: ' + ratio(pairs.text, pairs.ink).toFixed(1));
  ok(ratio(pairs.dim, pairs.ink) >= 4.5, 'grey text: ' + ratio(pairs.dim, pairs.ink).toFixed(1));
  ok(ratio(pairs.faint, pairs.ink) >= 3, 'the faintest text: ' + ratio(pairs.faint, pairs.ink).toFixed(1));
  // the gallery: the Steam card is there and the old ones are too
  await p.evaluate(() => document.getElementById('gear').click()); await p.waitForTimeout(400);
  ok(await p.locator('[data-themepick=steam]').count() === 1, 'Settings show a Steam card');
  ok(await p.locator('.tcard').count() === 20, 'and 20 themes in all: ' + await p.locator('.tcard').count());
  await p.click('[data-themepick=galaxy]'); await p.waitForTimeout(300);
  ok(await v('--gold2') !== '#1a9fff' && await css('.ab-tabs button', 'textTransform') !== 'uppercase', 'going back to Galaxy leaves nothing of Steam behind');
  await p.click('[data-themepick=steam]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => window.__prefs ? window.__prefs.theme : S.prefs.theme) === 'steam', 'picking it in Settings keeps it');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
