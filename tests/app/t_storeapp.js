// Apps from Microsoft's store that are in a folder of your own (Forza Motorsport 6: Apex): found by their AppxManifest.xml, started
// as an app, with the pictures and the description of Microsoft's catalogue. SteamGridDB doesn't have many of them.
const fs = require('fs'), path = require('path');
const S = require('./stage')('storeapp', { AM_MSSTORE_MS: '10' }), { D, w, exe, web, until, sleep, call } = S;
const { entry } = require('./pc');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const same = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `\n  got  ${JSON.stringify(a)}\n  want ${JSON.stringify(b)}`));
const MSFT = 'CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US';
const manifest = (name, app, title, program) => `\ufeff<?xml version="1.0" encoding="utf-8"?>\r\n<!-- <Identity Name="Wrong" Publisher="CN=x"/> --><Package xmlns:uap="u"><Identity Name="${name}" ProcessorArchitecture="x64" Publisher="${MSFT}" Version="2.8.18.1000" /><Properties><DisplayName>${title}</DisplayName></Properties><Applications><Application Id="${app}" Executable="${program}" EntryPoint="Forza.App"><uap:VisualElements DisplayName="ms-resource:Title"/></Application></Applications></Package>`;
const IMG = '//store-images.s-microsoft.com/image/apps.';
const listing = (title, more = {}) => ({ ProductId: '9NBLGGH3SHM7', ProductType: 'Game', Properties: { Category: 'Racing & flying', Attributes: [{ Name: 'SinglePlayer' }, { Name: 'XblOnlineMultiPlayer' }] }, MarketProperties: [{ OriginalReleaseDate: '2016-03-04T17:43:23.27Z' }],
  LocalizedProperties: [{ ProductTitle: title, DeveloperName: 'Turn 10 Studios', PublisherName: 'Microsoft Studios', ShortDescription: '', ProductDescription: 'Free &amp; fast.', Images: [['Tile', '1'], ['Poster', '2'], ['SuperHeroArt', '3'], ['TitledHeroArt', '4'], ['Screenshot', '5'], ['Screenshot', '6']].map(([ImagePurpose, n]) => ({ ImagePurpose, Uri: IMG + n })).concat({ ImagePurpose: 'Screenshot', Uri: '//evil.example/x' }) }], ...more });
const shop = { 'Microsoft.ApexPG_8wekyb3d8bbwe': listing('Forza Motorsport 6: Apex') }; let asked = [], down = false;
const inner = global.fetch;
global.fetch = async (url) => {
  const u = new URL(String(url));
  if (/autocomplete/.test(u.pathname)) return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ success: true, data: [{ id: 77, name: 'Forza Motorsport 6' }] }) };   // the nearest it has
  if (u.hostname !== 'displaycatalog.mp.microsoft.com') return inner(url);
  if (down) throw new Error('offline');
  asked.push(u.searchParams.get('value')); const p = shop[u.searchParams.get('value')];
  return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ Products: p ? [p] : [] }) };
};
(async () => {
  const appx = require('../../disk/appx');
  ok(appx.familyOf('Microsoft.ApexPG', MSFT) === 'Microsoft.ApexPG_8wekyb3d8bbwe', "an app's family is worked out like Windows does it");
  const dir = D('Games', 'Forza Motorsport 6 Apex Premium Edition'), big = exe(path.join(dir, 'forzamotorsportapex.exe')); exe(path.join(dir, 'InstallApp.exe'));
  w(path.join(dir, 'AppxManifest.xml'), manifest('Microsoft.ApexPG', 'forzamotorsportapex', 'Forza Motorsport 6: Apex', 'ForzaMotorsportApex.exe'));
  const copy = D('Games', 'Only A Copy'); exe(path.join(copy, 'zzz.exe')); w(path.join(copy, 'AppxManifest.xml'), manifest('Some.Copy', 'App', 'ms-resource:Name', 'zzz.exe'));
  const odd = D('Games', 'Oddity'); exe(path.join(odd, 'oddity.exe')); w(path.join(odd, 'AppxManifest.xml'), '<Package><Identity Name="..\\x!" Publisher="a"/><Applications><Application Id="a b&quot;" Executable="..\\..\\evil.exe"/></Applications></Package>');
  for (const n of ['One', 'Two']) { exe(D('Games', n, n + '.exe')); w(D('Games', n, 'steam_api64.dll'), 'x'); }
  const read = await appx.read(dir); same([read.name, read.store, read.exe.toLowerCase()], ['Forza Motorsport 6: Apex', 'Microsoft.ApexPG_8wekyb3d8bbwe!forzamotorsportapex', big.toLowerCase()], 'its manifest says what it is called, how it is started and which program it is');
  same((await appx.read(copy)).name, '', "a name that's only a reference is none"); ok(await appx.read(odd) === null && await appx.read(D('Games', 'One')) === null, 'a broken manifest, or none, is nothing');

  S.conn('sgdb', { key: 'k' });
  await S.has([], entry.store('Microsoft.ApexPG_2.8.18.1000_x64__8wekyb3d8bbwe', dir));
  w(path.join(S.data, 'settings.json'), { dirs: [], prefs: {} });
  await S.start();
  const lib = async () => Object.fromEntries((await call('library')).games.map((g) => [path.basename(g.gid), g])), KEY = path.basename(dir);
  const got = await until(async () => { const l = await lib(); return l[KEY] && l[KEY].about && l[KEY]; });
  ok(!!got, 'the game is in the Library, although its program is not called like its folder'); if (!got) { console.log(JSON.stringify(await call('found-games'))); process.exit(1); }
  ok(got.name === 'Forza Motorsport 6: Apex', 'with its real name: ' + got.name);
  ok(/image\/apps\.2\b/.test(got.thumb) && /image\/apps\.2\b/.test(got.pic.cover) && /image\/apps\.3\b/.test(got.pic.hero) && got.thumb.startsWith('https://store-images.s-microsoft.com/'), "its pictures are Microsoft's, not those of a similar game: " + JSON.stringify([got.thumb, got.pic]));
  same([got.about.tags, got.about.can, got.about.dev, got.about.pub, new Date(got.about.released * 1000).getUTCFullYear()], [['Racing'], ['single', 'multi'], 'Turn 10 Studios', 'Microsoft Studios', 2016], 'and filters know what it is');
  const more = await call('game-facts', got.key); ok(more && more.text === 'Free & fast.' && more.shots.length === 2 && more.shots.every((s) => s.big.startsWith('https://store-images.s-microsoft.com/')), "its page has a description, and screenshots only from Microsoft's store: " + JSON.stringify(more));
  const g = (await call('found-games')).games.find((x) => x.root === dir); ok(g && g.art && /apps\.2\b/.test(g.art.thumb) && /apps\.3\b/.test(g.art.hero), 'the list of games on this PC shows the same pictures');

  const play = async (root) => { S.launched.length = 0; try { await call('play', { type: 'local', root }); return ''; } catch (e) { return e.message; } };
  same([await play(dir), S.launched.map((l) => [path.basename(l.cmd), l.args])], ['', [['explorer.exe', ['shell:AppsFolder\\Microsoft.ApexPG_8wekyb3d8bbwe!forzamotorsportapex']]]], 'Play starts it as an app');
  ok(/isn't installed in Windows/.test(await play(copy)) && !S.launched.length, "one whose files are only lying there says so, instead of opening a folder");
  ok(await play(odd) === '' && path.basename(S.launched[0].cmd) === 'oddity.exe', 'one with a broken manifest starts like any other');
  ok(asked.filter((x) => x === 'Microsoft.ApexPG_8wekyb3d8bbwe').length === 1, 'Microsoft is asked once');

  const art = await call('vault:art', 'fm/fm6apex'); ok(art && /apps\.2\b/.test(art.cover), 'Series gets that cover, too: ' + JSON.stringify(art));
  w(path.join(S.data, 'sgdb-cache.json'), { 'series:fm/fm6apex': { miss: true, at: Date.now() } }); asked = []; await S.start();
  ok(/apps\.2\b/.test(((await call('vault:art', 'fm/fm6apex')) || {}).cover || ''), "also when SteamGridDB was found not to have it before"); await lib(); await sleep(100); ok(!asked.includes('Microsoft.ApexPG_8wekyb3d8bbwe'), 'and the next start remembers all of it');
  web.art['id 5'] = 5; await call('art-set', got.key, 5); ok(await until(async () => /grid\/5|thumb\/5/.test((await lib())[KEY].thumb || '')), 'a picture you picked yourself counts more'); await call('art-set', got.key, null);

  fs.rmSync(path.join(S.data, 'ms-store.json')); down = true; await S.start(); await lib(); await sleep(150); down = false; ok(await until(async () => (await lib())[KEY].about), 'without internet it is asked again later');
  await sleep(300); fs.rmSync(path.join(S.data, 'ms-store.json')); w(path.join(S.data, 'no-lookups.txt')); asked = []; await S.start(); await lib(); await call('vault:art', 'fm/fm6apex'); await sleep(200); ok(!asked.length, 'with looking things up online off, nobody is asked');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('FAIL', e.stack); process.exit(1); });
