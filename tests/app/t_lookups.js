// "Look things up online" in Settings, and its tick box in the setup file. Off: Lodestar asks nobody about anything by itself.
// What you connected keeps working. Off is a file in the data folder, so that the setup file can leave it there, too.
const fs = require('fs'), path = require('path');
process.env.LODESTAR_UPDATES = 'someone/lodestar'; process.env.LODESTAR_UPDATE_DELAY = '50';
const S = require('./stage')('lookups'), { D, w, web, until, sleep, call } = S;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const OFF = path.join(S.data, 'no-lookups.txt');
const hosts = () => [...new Set(web.asked.map((u) => u.hostname + (/steampowered/.test(u.hostname) ? u.pathname.replace(/^\/([^/]+\/[^/]+).*/, '/$1') : '')))].sort();
const rule = { ask: null, urls: [] };
S.session = { defaultSession: { webRequest: { onBeforeRequest: (f, fn) => { rule.urls = f.urls; rule.ask = (url) => new Promise((r) => fn({ url }, r)); } } } };
const COVER = 'https://cdn.cloudflare.steamstatic.com/steam/apps/400/library_600x900.jpg', BOX = 'https://raw.githubusercontent.com/libretro-thumbnails/x/master/Named_Boxarts/A.png';
const loads = async (url) => !(await rule.ask(url)).cancel;

(async () => {
  S.exe(D('Games', 'Alpha Quest'), 'alpha.exe'); S.emu(D('Games', 'Alpha Quest'), 0);        // its name is all there is: the store is asked
  S.exe(D('Games', 'Beta Run'), 'beta.exe'); S.emu(D('Games', 'Beta Run'), 200);             // its App ID is known: how rare are its achievements?
  S.saves(300, { A1: 1700000001 });                                                          // progress of a game that's gone: what was it called?
  web.search['Alpha Quest'] = 100; web.names[300] = 'Gone Game';
  w(path.join(S.data, 'settings.json'), { dirs: [D('Games')], prefs: {} });
  const see = async () => { await call('scan', D('Games')); return (await call('library')).games.map((g) => g.name).sort(); };

  // ---- on, as ever
  await S.start();
  ok((await call('prefs-get')).lookups === true, 'it is on unless you say otherwise');
  await see();
  const ALL = [/^api\.github\.com$/, /storesearch/, /GetGlobalAchievement|ISteamUserStats/, /IStoreBrowseService/];
  await until(async () => { await see(); return ALL.every((r) => hosts().some((h) => r.test(h))); });
  ok(ALL.every((r) => hosts().some((h) => r.test(h))), 'then it asks for new versions, names and how rare achievements are: ' + hosts().join(', '));
  ok(rule.urls.some((u) => /steamstatic/.test(u)) && rule.urls.some((u) => /raw\.githubusercontent/.test(u)) && await loads(COVER) && await loads(BOX), 'and pictures from Steam and libretro load');

  // ---- off, from the setup file
  w(OFF, 'x');
  await S.start();   // the first one has written everything down by now. Lodestar forgets it all:
  for (const f of fs.readdirSync(S.data)) if (/\.json$/.test(f) && f !== 'settings.json') fs.rmSync(path.join(S.data, f), { force: true });
  web.asked.length = 0;
  await S.start();
  ok((await call('prefs-get')).lookups === false, 'the setup file left word: it is off');
  let names; await until(async () => { names = await see(); return names.length >= 2; });
  await sleep(700); names = await see();
  ok(!web.asked.length, 'nobody is asked anything: ' + (hosts().join(', ') || 'no requests'));
  ok(names.includes('Alpha Quest') && names.includes('Beta Run'), 'your games are all there nevertheless: ' + names.join(', '));
  ok(!(await loads(COVER)) && !(await loads(BOX)), 'pictures from Steam and libretro are not loaded');
  await call('image-data', COVER);
  ok(!web.asked.length, 'not for a picture to share, either');
  await call('update-check');
  ok(hosts().join() === 'api.github.com', 'Check now still asks: you pressed it');

  // ---- connected: that is your choice, and it keeps working
  S.conn('steam', { key: 'k', steamId: '76561190000000022' });
  ok(await loads(COVER) && !(await loads(BOX)), "with Steam connected, Steam's pictures load; libretro's still don't");
  fs.rmSync(path.join(S.data, 'conn-steam.json'));

  // ---- the switch in Settings
  web.asked.length = 0;
  await call('prefs-set', { lookups: true });
  ok(!fs.existsSync(OFF) && (await call('prefs-get')).lookups === true, 'turning it on takes the word back');
  await until(async () => { await see(); return hosts().some((h) => /storesearch/.test(h)) && hosts().includes('api.github.com'); });
  ok(hosts().some((h) => /storesearch/.test(h)) && hosts().includes('api.github.com'), 'and it starts asking right away, without a restart: ' + hosts().join(', '));
  ok(await loads(COVER) && await loads(BOX), 'pictures, too');
  S.app().opened.length = 0; await call('open-external', 'https://github.com/Bigrigster10/lodestar/blob/main/PRIVACY.md'); await call('open-external', 'https://github.com/someone/else');
  ok(S.app().opened.length === 1 && /PRIVACY\.md$/.test(S.app().opened[0]), 'the privacy policy opens in the browser, other GitHub pages do not');
  await call('prefs-set', { lookups: false });
  ok(fs.existsSync(OFF) && (await call('prefs-get')).lookups === false && !(await loads(COVER)), 'turning it off works right away');
  await call('prefs-set', { compact: true });
  ok(fs.existsSync(OFF), 'other settings leave it alone');
  await S.start();
  ok((await call('prefs-get')).lookups === false, 'and it stays off after a restart');
  process.exit();
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
