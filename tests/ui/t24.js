// Emulated games from ES-DE in the Library: consoles, their games, a game's page, search, filters and the setting.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const PICS = process.env.ROM_PICS;   // where to put pictures of it, for looking at them
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = () => p.waitForTimeout(180);
  const pic = async (n) => { if (PICS) { await p.waitForTimeout(500); await p.screenshot({ path: `${PICS}/r-${n}.png` }); } };
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(site('index.html')); await p.waitForTimeout(1200);
  await $(() => {
    const draw = (t, w, h, n) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="hsl(${n * 47 % 360} 70% 55%)"/><stop offset="1" stop-color="hsl(${(n * 47 + 70) % 360} 65% 25%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="70%" cy="35%" r="${Math.min(w, h) / 4}" fill="#fff4"/><text x="6%" y="88%" font-family="sans-serif" font-weight="700" font-size="${w / 11}" fill="#fff">${t}</text></svg>`);
    const words = ['Star', 'Moon', 'Turbo', 'Dragon', 'Castle', 'Sonic Boom', 'Pixel', 'Jungle', 'Robot', 'Ninja'], ends = ['Quest', 'Racer', 'Saga', 'Fighter', 'Island', 'Story'], box = { snes: [700, 500], nes: [500, 700], gb: [600, 600], psx: [600, 600], ps2: [500, 700], n64: [700, 500] }, games = []; let n = 0;
    for (const [sys, k] of [['snes', 40], ['nes', 30], ['gb', 12], ['psx', 9], ['ps2', 6], ['n64', 20]]) for (let i = 0; i < k; i++) { const name = `${words[(i + n) % 10]} ${ends[(i * 3 + n) % 6]} ${i + 1}`; n++; games.push({ id: `${sys}/${name}.zip`, sys, name, tags: [['Platformer'], ['RPG', 'Adventure'], ['Racing'], ['Shooter', 'Action']][i % 4], can: i % 2 ? ['single', 'couch'] : ['single'], year: 1990 + (i % 12), ...(i % 9 === 8 ? {} : { pic: { cover: draw(name, ...box[sys], n), ...(i % 2 ? {} : { hero: draw('', 1600, 700, n + 3) }), shot: draw('', 640, 480, n + 5), title: draw(name, 640, 480, n + 6) } }), ...(i === 0 && sys === 'snes' ? { last: Date.now() / 1000 - 7200 } : {}) }); }
    const roms = window.__roms = { rev: 3, on: true, playing: [], play: { [games[1].id]: { secs: 5400, last: Date.now() / 1000 - 600, n: 2 } }, dir: 'C:/ES-DE', media: '', systems: [['snes', 40], ['nes', 30], ['gb', 12], ['psx', 9], ['ps2', 6], ['n64', 20]].map(([id, k]) => ({ id, name: id, n: k })), games };
    window.__ran = []; window.__opened = [];
    Object.assign(window.api, { roms: async (r) => ({ ok: true, data: r === roms.rev ? { rev: r, on: true, playing: roms.playing, play: roms.play } : roms }), romMore: async (id) => ({ ok: true, data: { text: 'A long time ago, ' + id, dev: 'Dev Co', pub: 'Pub Co', players: '1-2', manual: true, runs: 'Snes9x - Current', with: ['Snes9x - Current', 'bsnes'] } }),
      romPlay: async (id, how) => { window.__ran.push([id, how]); return { ok: true, data: { with: how } }; }, romOpen: async (id, w) => { window.__opened.push([id, w]); return { ok: true, data: true }; }, romsPick: async () => ({ ok: true, data: false }) });
    const px = (i) => draw('Steam game ' + i, 600, 900, i + 20), lib = { games: [1, 2, 3, 4, 5, 6].map((i) => ({ key: 'steam:' + i, source: 'steam', gid: String(i), appId: String(i), name: 'Steam game ' + i, total: 0, earned: 0, achievements: null, last: i < 3 ? 1.7e9 : 0, thumb: px(i), about: { tags: ['RPG', 'Action'], can: [], score: 90, votes: 5000 } })), playing: [], playtime: {}, here: ['1'], steamTime: {}, steamSyncAt: Date.now(), away: [] };
    window.api.library = async () => ({ ok: true, data: lib }); S.prefs = { ...S.prefs, favs: [], hiddenGames: [], collections: [], libSkip: [] }; S.lib = lib; go('lib'); return loadRoms();
  }); await p.waitForTimeout(400);
  const names = (s) => $((s) => [...document.querySelectorAll(s + ' .lcard')].map((c) => c.getAttribute('aria-label').split(',')[0]), s), grid = () => names('#lhome .lgrid');

  ok(await p.locator('.lsys').count() === 6 && /Super Nintendo\s*40 games/.test(await $(() => [...document.querySelectorAll('.lsys')].map((x) => x.innerText).join(' '))), 'every console is on the home page, with how many games it has'); await $(() => document.querySelector('.lsec-sys').scrollIntoView({ block: 'center' })); await pic('home');
  ok((await grid()).length === 6, "all games doesn't drown in them");
  ok((await names('#lhome .lshelf.recent')).length === 4 && (await names('#lhome .lshelf.recent')).slice(0, 2).every((n) => !/Steam/.test(n)), 'what you played last is with your recent games, from ES-DE and from here');
  ok(!(await names('#lhome .lshelf.picked')).some((n) => !/Steam/.test(n)), 'picks stay with the games you own');
  await p.locator('.lsys', { hasText: 'Super Nintendo' }).click(); await rest();
  ok((await grid()).length === 40 && /Super Nintendo \(40\)/.test(await p.textContent('.lsec-bar h2')), 'a click shows its games'); ok(await p.locator('.lgrid .lwide').count() > 20, "wide boxes aren't cut off"); await pic('console');
  await p.click('[data-f=panel]'); await rest(); await p.click('[data-f="tag:RPG"]'); await rest(); ok((await grid()).length === 10, 'genres narrow it down'); await pic('filters');
  await p.click('[data-f="tag:RPG"]'); await p.click('[data-f="sys:snes"]'); await rest(); await p.click('[data-f="tag:RPG"]'); await rest(); ok((await grid()).every((n) => /Steam/.test(n)), "a filter without a console leaves them out");
  await p.click('[data-f="sys:gb"]'); await rest(); ok((await grid()).length === 3, 'until you choose one'); await p.keyboard.press('Escape'); await rest();
  await p.fill('#lsearch', 'Turbo'); await rest(); ok((await grid()).length > 5 && (await grid()).every((n) => /Turbo/.test(n)), 'search finds them, too'); await p.fill('#lsearch', ''); await rest();
  await p.locator('#lgames [data-fold="sys:gb"]').click(); await rest(); ok(await p.locator('#lgames .lrow').count() === 6 + 12, 'the list on the left opens a console'); await p.locator('#lgames [data-fold="sys:gb"]').click(); await rest();

  const key = await $(() => romGames()[0].key); await $((k) => lOpen(k), key); await p.waitForTimeout(350); await pic('page');
  const page = await p.textContent('#lpage'); ok(/A long time ago/.test(page) && /Dev Co/.test(page) && /1990/.test(page) && /Super Nintendo/.test(page) && !/Achievements/.test(page) && await p.locator('.lshots button').count() === 2, 'a page has the text, the pictures and the facts, and nothing about achievements');
  ok((await names('#lpage .lalike')).length > 2, 'and others like it on that console');
  await p.click('#lplay'); await rest(); ok(await $(() => JSON.stringify(window.__ran[0])) === JSON.stringify([key.slice(4), null]), 'Play starts it');
  await p.selectOption('#lwith', 'bsnes'); await p.click('#lplay'); await rest(); ok(await $(() => window.__ran[1][1]) === 'bsnes', 'in the emulator you choose');
  await p.click('#lman'); await rest(); ok(await $(() => window.__opened[0][1]) === 'manual', 'the manual opens');
  await $(() => { window.__roms.playing = [romGames()[0].gid]; return loadRoms(); }); await rest(); ok(/Playing/.test(await p.textContent('#lplay')), 'it says when you are playing');
  await p.click('#lfav'); await p.keyboard.press('Escape'); await rest(); ok((await names('#lhome .lshelf.favs')).length === 1, 'it can be a favorite');
  $((k) => { lNewCol({ g: lFind1(k) }); }, key); await p.fill('.lask input', 'Old gems'); await p.keyboard.press('Enter'); await rest(); await $(() => lBrowse({ col: S.prefs.collections[0].id })); await rest(); ok((await grid()).length === 1, 'and in a collection'); await p.keyboard.press('Escape'); await rest();
  await p.click('[data-f=spin]'); await p.locator('.lspin [data-kind=rom]').click(); await p.waitForTimeout(3600); ok(!/Steam/.test(await p.textContent('.lwon b')), '"What should I play?" can pick one'); await p.keyboard.press('Escape');
  await p.keyboard.press('Control+k'); await p.keyboard.type('Turbo'); await rest(); ok(/Super Nintendo|NES|Game Boy|PlayStation|Nintendo 64/.test(await p.textContent('#lfound')), 'quick search says which console'); await p.keyboard.press('Escape');
  await p.setViewportSize({ width: 1000, height: 660 }); for (const f of ['lBrowse()', "lBrowse({f:{sys:['snes']}})", 'lOpen(romGames()[0].key)']) { await $((f) => { (0, eval)(f); }, f); await rest(); ok(await $(() => $('lmain').scrollWidth <= $('lmain').clientWidth), 'fits a small window: ' + f.slice(0, 20)); }
  await p.setViewportSize({ width: 1440, height: 900 }); await $(() => { S.prefs.theme = 'frost'; applyPrefs(); lOpen(null); lBrowse(); document.querySelector('.lsec-sys').scrollIntoView({ block: 'center' }); }); await pic('light');
  await $(() => { lBrowse(); go('settings'); }); await p.waitForTimeout(400); ok(/117 games on 6 consoles, from C:\/ES-DE/.test(await p.textContent('#s_romsay')) && await p.locator('#s_romdir').count() === 1, 'the settings say where they come from');
  await $(() => { window.api.roms = async () => ({ ok: true, data: { rev: 0, on: false, playing: [], play: {}, dir: '', media: '', systems: [], games: [] } }); go('lib'); return loadRoms(); }); await rest(); ok(!await p.locator('.lsys').count() && (await grid()).length === 6, 'without ES-DE nothing of it shows');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
