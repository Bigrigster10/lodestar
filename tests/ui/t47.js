// The download page (docs/index.html): its buttons, looks and pictures, on big and small screens.
const { launch } = require('./pw'), path = require('path'), fs = require('fs'), { pathToFileURL } = require('url'), root = path.join(__dirname, '..', '..', 'docs');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = (n = 500) => p.waitForTimeout(n), all = 'https://github.com/Bigrigster10/lodestar/releases/latest', exe = 'https://github.com/Bigrigster10/lodestar/releases/download/v9.9.9/Lodestar-Setup-9.9.9.exe';
  const pic = async (n, o = {}) => { if (process.env.SAVE_PICS) await p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png'), ...o }); }, load = async () => { await p.goto(pathToFileURL(path.join(root, 'index.html')).href); await rest(900); };
  const seen = async () => { await $(async () => { for (const i of document.images) { i.loading = 'eager'; await i.decode().catch(() => {}); } }); };
  p.on('pageerror', (e) => errs.push(e.message)); let body = '';
  await p.route('https://api.github.com/**', (r) => (body ? r.fulfill({ body, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }) : r.abort()));
  await load(); const hrefs = () => $(() => [...document.querySelectorAll('[data-get]')].map((a) => a.href));
  ok((await hrefs()).length === 2 && (await hrefs()).every((h) => h === all), 'the buttons work when GitHub does not answer'); ok(await $(() => document.documentElement.classList.contains('galaxy-on')), 'the night sky is on'); ok(await $(() => getComputedStyle(document.body).backgroundColor === 'rgba(0, 0, 0, 0)'), 'and nothing covers it');
  body = JSON.stringify({ tag_name: 'v9.9.9', assets: [{ name: 'Lodestar-Setup-9.9.9.exe', size: 75461598, browser_download_url: exe }] }); await load();
  ok((await hrefs()).every((h) => h === exe) && /Version 9\.9\.9, 72 MB/.test(await $(() => document.querySelector('[data-about]').textContent)), 'they lead to the newest setup file, with its version and size'); await pic('page-top');
  await seen(); ok(await $(() => [...document.images].every((i) => i.naturalWidth > 0)), 'every picture is there'); await rest(300); await pic('page-full', { fullPage: true });
  ok(await $(() => [...document.querySelectorAll('a[href^="#"]')].every((a) => document.querySelector(a.getAttribute('href')))) && await $(() => [...document.querySelectorAll('main img')].every((i) => i.alt)), 'links on the page lead somewhere, and pictures are described');
  const K = 'a[href="https://ko-fi.com/righismith"]', top = await $((k) => [...document.querySelectorAll(k)].filter((a) => { const r = a.getBoundingClientRect(); return r.width && r.bottom + scrollY < innerHeight; }).length, K);
  ok(top === 2 && await p.locator('#support ' + K).isVisible() && await p.locator('footer ' + K).isVisible(), 'Ko-fi: two buttons at the top, a section of its own, and the footer');
  ok(!await p.locator('.thanks').isVisible(), 'no thank-you yet'); await $(() => { const a = document.querySelector('[data-get]'); a.addEventListener('click', (e) => e.preventDefault()); a.click(); }); ok(await p.locator('.thanks ' + K).isVisible(), 'a click on Download says thanks, with the link'); await pic('page-thanks'); await $(() => { document.querySelector('.thanks').hidden = true; });
  const light = (c) => { const [r, g, bl] = c.match(/[\d.]+/g).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; }, ratio = (x, y) => { const [a, c] = [light(x), light(y)].sort((m, n) => n - m); return (a + 0.05) / (c + 0.05); };
  for (const look of ['synthwave', 'sakura', 'terminal', 'paper', 'galaxy']) {
    await p.locator(`input[value=${look}]`).check(); await rest(900); const s = await $(() => ({ on: [...document.querySelectorAll('.pics .on')].map((i) => i.dataset.pic + i.naturalWidth).join(), bg: getComputedStyle(document.documentElement).backgroundColor, text: getComputedStyle(document.body).color, dim: getComputedStyle(document.querySelector('.hero p')).color, acc: getComputedStyle(document.querySelector('details a')).color }));
    ok(s.on === look + '1920', `${look}: its picture`); ok([s.text, s.dim, s.acc].every((c) => ratio(c, s.bg) >= 4.5), `and it can be read (${[s.text, s.dim, s.acc].map((c) => ratio(c, s.bg).toFixed(1)).join(', ')})`); if (look !== 'galaxy') await pic('page-' + look);
  }
  for (const [w, h] of [[820, 1100], [390, 844], [320, 640]]) { await p.setViewportSize({ width: w, height: h }); await rest(300); ok(await $(() => document.documentElement.scrollWidth <= innerWidth), `nothing sticks out at ${w} wide`); if (w === 390) { await $(() => scrollTo(0, 0)); await pic('page-phone', { fullPage: true }); } }
  ok(!errs.length, 'no page errors: ' + errs.join(' | ')); const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  ok([...html.matchAll(/(?:src|href)="((?:img|fonts)\/[^"]+)"/g)].every((m) => fs.existsSync(path.join(root, m[1]))) && fs.readFileSync(path.join(root, 'galaxy.js'), 'utf8') === fs.readFileSync(path.join(root, '..', 'galaxy.js'), 'utf8'), "its files are there, and the sky is the app's");
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
