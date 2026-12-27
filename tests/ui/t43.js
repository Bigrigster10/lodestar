// Switch games from Citron in the Library: their covers, play time and page, and the setting.
const { launch, site } = require('./pw'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errs = [], $ = (f, a) => p.evaluate(f, a), rest = () => p.waitForTimeout(250);
  const pic = async (n) => { if (process.env.SAVE_PICS) { await p.waitForTimeout(400); await p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }); } };
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(site('index.html')); await p.waitForTimeout(1000);
  await require('./shelf')(p, ((lib, roms, draw) => {
    ['Star Racer', 'Moon Castle', 'Deep Sea'].forEach((name, i) => { const id = 'switch/010000000001' + i + '000'; roms.games.push({ id, sys: 'switch', name, own: true, ...(i ? {} : { secs: 7200, played: true }) }); if (i < 2) (roms.art = roms.art || {})[id] = { cover: draw(name, 600, 900, i + 3), thumb: draw(name, 600, 900, i + 3), hero: draw('', 1600, 700, i + 5) }; if (!i) roms.play[id] = { secs: 7200, last: 0, n: 0 }; });
    roms.systems.push({ id: 'switch', name: 'Nintendo Switch', n: 3 }); roms.sw = { name: 'Citron', exe: 'C:/Citron/citron.exe', n: 3 };
    window.api.switchPick = async () => { window.__picked = true; return { ok: true, data: false }; };
  }).toString());
  const g = await $(() => romGames().filter((x) => x.sys === 'switch').map((x) => ({ name: x.name, key: x.key, thumb: !!x.thumb, hero: !!x.pic.hero, played: x.played, secs: lCounted(x) })));
  ok(g.length === 3 && g[0].thumb && g[0].hero && g[1].thumb && !g[2].thumb, 'with covers from SteamGridDB, where there are some');
  ok(g[0].played && g[0].secs === 7200 && !g[1].played, "and Citron's play time");
  ok(await p.locator('.lsys', { hasText: 'Nintendo Switch' }).count() > 0, 'the Nintendo Switch is one of the consoles');
  await p.locator('.lsys', { hasText: 'Nintendo Switch' }).first().click(); await rest(); await pic('switch-list');
  ok(await p.locator('#lhome .lgrid .lcard').count() === 3 && await p.locator('#lhome .lgrid .lcard img').count() === 2, 'its games are there');
  await $((k) => lOpen(k), g[0].key); await rest(); await pic('switch-game');
  ok(/Star Racer/.test(await p.textContent('#libv')) && /2(\.0)? h|2 hours/.test(await p.textContent('#libv')), 'a game has its page, with its hours');
  await p.click('#lplay'); await rest(); ok(await $(() => window.__ran.some(([id]) => id === 'switch/0100000000010000')), 'and Play starts it');
  await $(() => { lBrowse(); go('settings'); }); await rest(); await p.locator('#s_swsay').scrollIntoViewIfNeeded(); await pic('switch-set');
  ok(/3 games, from Citron\./.test(await p.textContent('#s_swsay')) && /117 games on 6 consoles, from C:\/ES-DE/.test(await p.textContent('#s_romsay')), 'Settings says how many, apart from those of ES-DE');
  await p.click('#s_swpick'); await rest(); ok(await $(() => window.__picked), 'and lets you choose the emulator');
  await $(() => { S.roms = { ...S.roms, sw: null }; renderSetRoms(); }); ok(/None of them was found/.test(await p.textContent('#s_swsay')), 'if there is none, it says so');
  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await b.close(); process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
