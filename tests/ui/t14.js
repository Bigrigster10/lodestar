// The games Lodestar finds by itself: in the Local tab, on their own page, in the All tab, in Settings and in the footer.
const { launch, site } = require('./pw');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, m + (x === y ? '' : `\n      got:  ${x}\n      want: ${y}`)); };
(async () => {
  const b = await launch();
  const p = await b.newPage({ viewport: { width: 1360, height: 860 }, reducedMotion: 'reduce' }), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => {
    localStorage.setItem('mode', 'local');
    const store = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { return store.call(this, k, k === 'dirs' ? '[]' : v); };   // no folder of yours, whatever mock2 says
    const now = Math.floor(Date.now() / 1000), day = 86400, answer = (data) => Promise.resolve({ ok: true, data }), copy = (x) => JSON.parse(JSON.stringify(x));
    const ach = (n, e) => Array.from({ length: n }, (_, i) => ({ id: 'A' + i, name: 'Ach ' + i, desc: 'Do it', earned: i < e, time: i < e ? now - i * day : 0, icon: null, rarity: 10 }));
    const game = (root, name, how, on, o = {}) => ({ root, name, folderName: name, named: true, renamed: false, appId: null, progressFile: null, achievements: [], last: 0, found: { how, on, where: o.where || root, exe: root + '\\g.exe' }, ...o });
    const W = window.__f = {
      ach, calls: [], on: true, gone: [], scans: 0, scanned: [], playing: [], playtime: { 'D:\\Games\\Aurora Drift': { secs: 7200, last: now - 3 * day } }, connected: ['gog', 'steam'], error: '', many: 0,
      state: { on: true, busy: false, step: '', done: 0, total: 0, failed: false, at: Date.now() - 300000, whole: true, away: [], removed: [{ root: 'D:\\Games\\Old One', name: 'Old One' }] },
      games: [
        game('D:\\Games\\Aurora Drift', 'Aurora Drift', 'steam', '', { last: now - 3 * day, art: { cover: 'icon.png', thumb: 'icon.png' } }),
        game('D:\\Games\\Bastion Keep', 'Bastion Keep', 'steam', '', { appId: '300', achievements: ach(8, 3), progressFile: 'C:\\Saves\\300\\achievements.json' }),
        game('D:\\Epic Games\\Cinder', 'Cinder', 'steam', 'epic'), game('C:\\GOG Games\\Dune Runner', 'Dune Runner', 'gog', 'gog'), game('E:\\Ubi\\Echo Isles', 'Echo Isles', 'ubisoft', 'ubisoft'),
        game('D:\\Epic Games\\Falcon 3', 'FALCON™ 3', 'epic', 'epic'), game('D:\\Games\\Gale', 'Gale', 'folder', ''), game('D:\\Games\\Harbor', 'Harbor', 'steam', '', { appId: '900' }), game('D:\\Games\\Harbor Copy', 'Harbor', 'steam', '', { appId: '900' }),
        game('C:\\GOG Games\\Jade', 'Jade', 'gog', 'gog', { appId: '901', achievements: ach(4, 4) }), game('C:\\XboxGames\\Ion', 'Ion', 'xbox', 'xbox', { where: 'C:\\XboxGames\\Ion\\Content' }),
      ],
    };
    const twin = { Cinder: 'epic:ns1', 'Dune Runner': 'gog:55', Jade: 'gog:56', Ion: 'xbox:777' };
    const row = (source, gid, name, o = {}) => ({ key: source + ':' + gid, source, gid, appId: source === 'steam' ? gid : null, name, thumb: null, total: 0, earned: 0, achievements: null, last: 0, ...o });
    const full = (n, e) => ({ total: n, earned: e, achievements: ach(n, e), played: true });
    W.lib = () => [
      ...(W.on ? W.games : []).map((g) => row('local', g.root, g.name, { appId: g.appId, last: g.last, thumb: (g.art || {}).thumb || null, found: g.found.how, ...(g.found.on ? { on: g.found.on } : {}), ...(twin[g.name] ? { twin: twin[g.name] } : {}), ...(g.achievements.length ? full(g.achievements.length, g.achievements.filter((a) => a.earned).length) : {}) })),
      row('epic', 'ns1', 'Cinder', { played: true, pc: true, thumb: 'icon.png' }), row('epic', 'ns2', 'Falcon 3', { played: false, pc: true }), row('epic', 'ns3', 'Gale', { played: false, pc: true }),
      row('gog', '55', 'Dune Runner', full(40, 10)), row('gog', '56', 'Jade', full(20, 5)), row('steam', '900', 'Harbor', full(30, 5)), row('steam', '620', 'Portal Puzzles', { ...full(13, 11), last: now - 30 * day }),
      ...Array.from({ length: W.many }, (_, i) => row('steam', String(9000 + i), 'Shelf Game ' + String(i).padStart(4, '0'), { played: false })),
    ];
    const call = (...a) => { W.calls.push(a); return W.error ? Promise.resolve({ ok: false, error: W.error }) : answer(true); };
    let api;
    Object.defineProperty(window, 'api', { configurable: true, get: () => api, set: (a) => {
      api = a;
      a.library = () => answer({ games: copy(W.lib()), playing: W.playing, playtime: copy(W.playtime), sync: null, steamSyncAt: Date.now(), away: [], connected: W.connected });
      a.foundGames = () => answer({ games: W.on ? copy(W.games) : [], state: { ...copy(W.state), on: W.on, games: W.on ? W.games.length : 0 } });
      a.foundLook = () => call('look'); a.foundBack = (root) => call('back', root); a.openFolder = (root) => call('folder', root); a.play = (x, s) => call('play', x, !!s); a.rename = (root, n) => call('rename', root, n);
      a.localForget = (root) => { const r = call('forget', root); W.games = W.games.filter((g) => g.root !== root); return r; };
      a.goneGames = () => answer(copy(W.gone)); a.seen = () => answer([]); a.scan = async (d) => { W.scans++; await new Promise((r) => setTimeout(r, /Slow/.test(d) ? 500 : 5)); return copy(W.scanned.filter((g) => g.root.startsWith(d))); };
      a.provStatus = (id) => answer({ connected: W.connected.includes(id), label: id, note: '' }); a.provGames = (id) => answer(id === 'gog' ? [{ id: '55', name: 'Dune Runner', sub: '10 of 40' }, { id: '56', name: 'Jade', sub: '' }] : []);
      a.provGame = (id, gid) => answer({ idText: 'GOG', name: 'x', meta: 'From GOG.', achievements: ach(40, 10) });
    } });
  });
  // These are about which copies belong together at all, so games are not joined by name here (that is in t28).
  const go = async (file = 'index.html') => { await p.goto(site(file)); await p.waitForTimeout(700); await p.evaluate(() => { S.prefs.oneEach = false; renderAll(); }); };
  await go();
  const text = (q) => p.evaluate((q) => { const e = document.querySelector(q); return e && e.getClientRects().length ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, q);
  const rows = () => p.evaluate(() => [...document.querySelectorAll('#games .game')].map((g) => ({ gid: g.dataset.gid, name: g.querySelector('b').textContent, sub: [...g.querySelector('small').childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join('').trim(), tag: (g.querySelector('.src') || {}).textContent || '', bar: !!g.querySelector('.gbar'), img: !!g.querySelector('img.gthumb'), on: g.classList.contains('on'), fav: g.classList.contains('fav') })));
  const of = (l, n) => l.find((x) => x.name === n) || {}, names = (l) => l.map((x) => x.name);
  const open = async (gid) => { await p.click(`#games .game[data-gid=${JSON.stringify(gid)}]`); await p.waitForTimeout(150); };
  const calls = () => p.evaluate(() => { const c = window.__f.calls.slice(); window.__f.calls.length = 0; return c; }), prefs = () => p.evaluate(() => window.__calls.filter((c) => c[0] === 'prefs').map((c) => c[1].join()).filter((k) => k !== 'badges').pop());
  const say = async (patch) => { await p.evaluate((s) => { Object.assign(window.__f.state, s); window.__fire('found', { ...window.__f.state, on: window.__f.on, games: window.__f.on ? window.__f.games.length : 0 }); }, patch); await p.waitForTimeout(60); };
  const shot = (n) => p.screenshot({ path: 'found-' + n + '.png' });

  // ---- the Local tab, without any folder of yours
  let r = await rows(); ok(await p.evaluate(() => !S.dirs.length), 'no folder was added');
  eq(names(r), ['Aurora Drift', 'Bastion Keep', 'Cinder', 'Dune Runner', 'Echo Isles', 'FALCON™ 3', 'Gale', 'Harbor', 'Harbor', 'Ion', 'Jade'], 'the games Lodestar found are in the Local tab, without adding a folder');
  eq([of(r, 'Aurora Drift').sub, of(r, 'Aurora Drift').bar, of(r, 'Aurora Drift').img], ['D:\\Games', false, true], 'one that is simply installed says where it is, and has its picture');
  eq([of(r, 'Bastion Keep').sub, of(r, 'Bastion Keep').bar], ['3 of 8 unlocked', true], 'one with achievements says how far you are');
  eq(r.filter((x) => x.name === 'Harbor').map((x) => x.sub), ['Harbor', 'Harbor Copy'], 'two with the same name in the same place say which folder they are in');
  eq(['Cinder', 'Dune Runner', 'Echo Isles', 'Ion', 'Gale'].map((n) => of(r, n).tag), ['Epic', 'GOG', 'Ubisoft', 'Xbox', ''], 'what a launcher installed is marked');
  ok(of(r, 'Bastion Keep').on && await text('#main h1') === 'Bastion Keep', 'the first one shown is one with achievements');
  await shot('local');

  // ---- what do you want to see
  const show = () => p.evaluate(() => [...document.querySelectorAll('#gshow option')].map((o) => o.value)), pick = async (v) => { await p.selectOption('#gshow', v); await p.waitForTimeout(120); return names(await rows()); };
  eq(await show(), ['all', 'ach', 'plain', 'epic', 'gog', 'ubisoft', 'xbox'], 'the list can be narrowed down');
  eq([await pick('ach'), await pick('epic'), (await pick('plain')).length], [['Bastion Keep', 'Jade'], ['Cinder', 'FALCON™ 3'], 9], 'to those with achievements, the ones from a launcher, or the ones that are only installed');
  ok(await prefs() === 'localShow' && await p.evaluate(() => window.__prefs.localShow === 'plain'), 'and it stays that way');
  await pick('gog'); await p.evaluate(() => { window.__keep = window.__f.games; window.__f.games = window.__f.games.filter((g) => g.found.on !== 'gog'); return rescan(); }); await p.waitForTimeout(100);
  ok((await rows()).length === 9 && await p.evaluate(() => document.getElementById('gshow').value) === 'all', 'without any game left of that kind, all of them are shown');
  await p.evaluate(() => { window.__f.games = window.__keep; return rescan(); }); await pick('all');
  await p.fill('#gsearch', 'zzz'); ok(/No games match/.test(await text('#games')), 'a search that finds nothing says so'); await p.fill('#gsearch', '');

  // ---- the page of an installed game
  await open('D:\\Games\\Aurora Drift');
  let main = await text('#main');
  ok(!/%|Complete|Unlocked|Locked|null|undefined/.test(main) && await p.evaluate(() => !document.getElementById('ring') && !!document.querySelector('.head .gcov img')), 'an installed game has its cover where others have the ring, and no "0%"');
  ok(/You added it to Steam\./.test(main) && /D:\\Games\\Aurora Drift/.test(main), 'it says where it is and how it was found');
  ok(/3 days ago Last played/.test(main) && /2\.0 h Played here/.test(main), 'when you played it last, and for how long');
  ok(await p.evaluate(() => !document.getElementById('share') && !document.getElementById('grid')), 'there is nothing to share or to filter');
  ok(/No achievements here/.test(main) && /doesn't save any that Lodestar can read/.test(main), 'and why there are no achievements: ' + await text('#main .empty'));
  await shot('installed');
  await p.click('#play'); await p.click('#openfolder'); eq(await calls(), [['play', { type: 'local', root: 'D:\\Games\\Aurora Drift' }, false], ['folder', 'D:\\Games\\Aurora Drift']], 'it can be started, and its folder opened');
  await p.evaluate(() => { window.__f.error = "D: isn't connected. Plug it in, then try again."; }); await p.click('#openfolder'); await p.waitForTimeout(60);
  ok(/D: isn't connected\. Plug it in/.test(await text('#playmsg')), 'when that does not work it says why'); await p.evaluate(() => { window.__f.error = ''; window.__f.calls.length = 0; });

  // ---- where its achievements may be
  await open('C:\\GOG Games\\Dune Runner'); main = await text('#main');
  ok(/Installed with GOG\./.test(main) && /Its achievements are on GOG/.test(main) && /10 of 40 unlocked/.test(main), 'a game from a platform leads to its achievements there');
  await p.click('#there'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => S.mode === 'gog' && R.gog.sel === '55') && await text('#main h1') === 'Dune Runner', 'one click and you are there');
  main = await text('#main'); ok(/C:\\GOG Games\\Dune Runner/.test(main) && await p.evaluate(() => !!document.getElementById('ring')), 'that page knows the copy on this PC');
  await p.click('#play'); eq(await calls(), [['play', { type: 'local', root: 'C:\\GOG Games\\Dune Runner' }, false]], 'and starts it');
  await p.evaluate(() => setMode('local')); await p.waitForTimeout(200);
  await open('D:\\Epic Games\\Cinder'); main = await text('#main');
  ok(/You added it to Steam\. It comes from Epic Games\./.test(main) && /If it has any, Epic Games keeps them/.test(main), 'a platform that is not connected is named');
  await p.click('#there'); await p.waitForTimeout(400); ok(/Connect Epic Games to see what you can unlock in Cinder/.test(await text('#main')), 'and the button leads to connecting it');
  await p.evaluate(() => setMode('local')); await p.waitForTimeout(200);
  await open('E:\\Ubi\\Echo Isles'); ok(/can't read achievements from Ubisoft Connect/.test(await text('#main')) && await p.evaluate(() => !document.getElementById('there')), "one that Lodestar can't read is honest about it");
  await open('C:\\XboxGames\\Ion'); ok(/C:\\XboxGames\\Ion\\Content/.test(await text('.where')), 'the folder shown is the one its files are in');
  await open('D:\\Games\\Harbor'); ok(/Its achievements are on Steam/.test(await text('#main')) && /5 of 30/.test(await text('#main')), 'the same game on Steam is found by its App ID');

  // ---- one with achievements
  await open('D:\\Games\\Bastion Keep'); main = await text('#main');
  ok(/38 ?%/.test(main) && /D:\\Games\\Bastion Keep/.test(main) && /You added it to Steam\./.test(main) && /Progress from C:\\Saves/.test(main), 'one with achievements has everything the others have, too');
  ok(await p.evaluate(() => !!document.getElementById('share') && !!document.getElementById('rename') && !!document.getElementById('forget') && !!document.getElementById('openfolder')), 'and can be shared, renamed and taken out');
  await shot('with-achievements');

  // ---- what you're doing on a page is left alone
  const hear = async (...a) => { await p.evaluate((a) => window.__fire(...a), a); await p.waitForTimeout(150); };
  await p.fill('#q', 'ach 2'); await hear('local'); ok(await p.evaluate(() => document.getElementById('q') === document.activeElement && document.getElementById('q').value === 'ach 2' && document.querySelectorAll('#grid .card').length === 1), 'what you are searching for on the page stays while Lodestar looks around');
  await p.evaluate(() => { window.__fire('local'); window.__fire('local'); window.__fire('local'); }); await p.waitForTimeout(250); ok(await p.evaluate(() => document.getElementById('q') === document.activeElement), 'also when there is a lot of news'); await p.fill('#q', '');
  await p.click('#rename'); await p.fill('#rn', 'Bastion'); await hear('local'); ok(await p.evaluate(() => (document.getElementById('rn') || {}).value === 'Bastion'), 'so does the new name you are typing');
  await p.click('#rnok'); await p.waitForTimeout(100); eq([await calls(), await p.evaluate(() => !document.getElementById('rn'))], [[['rename', 'D:\\Games\\Bastion Keep', 'Bastion']], true], 'a found game can be renamed');
  await p.evaluate(() => { window.__f.games[1].achievements[3].earned = true; window.__f.games[1].achievements[3].time = 1; window.__fire('local'); }); await p.waitForTimeout(150);
  ok(/50 ?%/.test(await text('#main')) && of(await rows(), 'Bastion Keep').sub === '4 of 8 unlocked', 'a new unlock does show up'); await p.evaluate(() => { window.__f.games[1].achievements[3].earned = false; window.__fire('local'); }); await p.waitForTimeout(150);
  await p.evaluate(() => { window.__f.playing = ['C:\\GOG Games\\Dune Runner']; window.__fire('playing'); }); await p.waitForTimeout(150); ok(await p.evaluate(() => [...document.querySelectorAll('#games .live')].map((x) => x.closest('.game').dataset.gid).join()) === 'C:\\GOG Games\\Dune Runner', 'the one you are playing is marked');
  await p.evaluate(() => openGame('gog', '55')); await p.waitForTimeout(250); ok(/Playing now/.test(await text('#main')) && /On this PC: C:\\GOG Games\\Dune Runner/.test(await text('.where')), 'also on its page at the platform, which says where it is');
  await p.evaluate(() => { window.__f.playing = []; window.__fire('playing'); return setMode('local'); }); await p.waitForTimeout(150);

  // ---- other places for achievements
  const as = async (patch, lib = '') => { await p.evaluate(([patch, lib]) => { const g = { ...window.__f.games[0], root: 'D:\\Games\\Zed', name: 'Zed', art: undefined, ...patch }; window.__zed = window.__zed || window.__f.games.slice(); window.__f.games = [...window.__zed, g]; if (!window.__lib0) window.__lib0 = window.__f.lib; window.__f.lib = () => [...window.__lib0(), ...(lib ? [lib] : [])]; return loadLibrary().then(() => rescan()).then(() => openGame('local', g.root)); }, [patch, lib]); await p.waitForTimeout(80); return text('#main'); };
  const from = (how, on) => ({ found: { how, on, where: 'D:\\Games\\Zed', exe: '' } }), row = (source, o) => ({ key: source + ':z', source, gid: 'z', appId: null, name: 'Zed', total: 0, earned: 0, achievements: null, last: 0, ...o });
  main = await as(from('xbox', 'store')); ok(/Installed from the Microsoft Store\./.test(main) && /If it has any, Xbox keeps them\. Connect Xbox/.test(main) && await text('#there') === 'Connect Xbox', 'a game from the Microsoft Store');
  main = await as(from('steam', 'gog'), row('gog')); ok(/If it has any, GOG keeps them\.$/.test(main.replace(/ Open the GOG tab$/, '')) && await text('#there') === 'Open the GOG tab', 'one from a connected platform whose achievements nobody has looked at yet');
  await p.click('#there'); await p.waitForTimeout(250); ok(await p.evaluate(() => S.mode === 'gog' && R.gog.sel === 'z'), 'which is one click away'); await p.evaluate(() => setMode('local'));
  main = await as(from('ea', 'ea')); ok(/Installed with the EA app\./.test(main) && /can't read achievements from the EA app\./.test(main), 'one from the EA app');
  main = await as({ ...from('steam', ''), appId: '300', double: true }); ok(/You have this game twice/.test(main) && /D:\\Games\\Bastion Keep/.test(main), 'a second copy says where the achievements are'); await p.click('#there'); await p.waitForTimeout(200); ok(await text('#main h1') === 'Bastion Keep', 'and leads there');
  main = await as({ ...from('steam', ''), appId: '4242' }); ok(/hasn't found any progress of this game yet/.test(main), 'one that could have some later on');
  main = await as({ ...from('steam', ''), appId: 'z' }, row('steam', { appId: 'z' })); ok(/If it has any, Steam keeps them/.test(main) && await text('#there') === 'Open the Steam tab', 'one you have on Steam but never played there');
  main = await as({ ...from('folder', ''), last: 0 }); ok(/Found in a folder full of games\./.test(main) && await p.evaluate(() => !document.querySelector('.head .stats') && document.querySelector('.headcov em').textContent === 'Z'), 'one without a picture that you never played');
  await p.evaluate(() => { window.__f.games = window.__zed; window.__f.lib = window.__lib0; return loadLibrary().then(() => rescan()); }); await p.waitForTimeout(80);

  // ---- a picture that isn't there
  await p.evaluate(() => { window.__f.games[0].art.thumb = 'nothere.png'; return loadLibrary().then(() => rescan()); }); await p.waitForTimeout(250); ok(!of(await rows(), 'Aurora Drift').img, 'a picture that is gone makes way for the initials');
  await p.evaluate(() => { window.__f.games[0].art.thumb = 'icon.png'; return loadLibrary().then(() => rescan()); }); await p.waitForTimeout(150); ok(of(await rows(), 'Aurora Drift').img, 'and is back when it is');

  // ---- out of the list
  await open('D:\\Games\\Gale'); await p.click('#forget'); await p.waitForTimeout(250);
  eq([await calls(), names(await rows()).includes('Gale'), (await rows()).some((x) => x.on)], [[['forget', 'D:\\Games\\Gale']], false, true], 'a game can be taken out of the list, and another one is shown'); eq((await rows()).filter((x) => x.on).map((x) => x.gid), ['D:\\Games\\Harbor'], 'the one below it, so that you can go on from there');
  ok(/Gale is out of your list/.test(await text('#toasts')), 'it says so, and where to bring it back: ' + await text('#toasts'));

  // ---- the footer
  ok(/On this PC/.test(await text('#foot')) && /10 games found/.test(await text('#pcbox')), 'the footer says how many were found');
  await p.click('#pclook'); eq(await calls(), [['look']], 'you can ask it to look again');
  await say({ busy: true, step: 'lists' }); ok(/Looking for games/.test(await text('#pcbox')) && await p.evaluate(() => !document.getElementById('pclook')), 'while it looks it says so: ' + await text('#pcbox'));
  await say({ step: 'folders', done: 3, total: 12 }); ok(/Looking through folders, 3 of 12/.test(await text('#pcbox')), 'which folder it is at');
  await say({ step: 'games', done: 40, total: 160 }); ok(/Reading games, 40 of 160/.test(await text('#pcbox')) && await p.evaluate(() => document.querySelector('#pcbox .sbtrack i').style.width) === '25%', 'and how far it is');
  await shot('looking');
  ok(await p.evaluate(() => { const a = document.querySelector('#main').firstElementChild; a.dataset.mark = 1; return true; })); await say({ step: 'games', done: 41, total: 160 }); ok(await p.evaluate(() => document.querySelector('#main').firstElementChild.dataset.mark === '1'), 'the page itself stays as it is meanwhile');
  await say({ step: 'waiting' }); ok(/Waiting until you're done playing/.test(await text('#pcbox')), 'that it waits while you play');
  await say({ busy: false, step: '', failed: true }); ok(/didn't work/.test(await text('#pcbox')) && await text('#pclook') === 'Try again', 'that it failed');
  await say({ failed: false, away: [{ drive: 'D:', why: 'gone' }] }); ok(/D: isn't connected/.test(await text('#pcbox')), 'and which drive is missing');
  await p.evaluate(() => { for (const g of window.__f.games) if (/^D:/.test(g.root)) Object.assign(g, { away: true, seen: true, meta: "D: isn't connected, so this is what Lodestar saw last." }); window.__fire('local'); }); await p.waitForTimeout(200);
  r = await rows(); eq([of(r, 'Aurora Drift').sub, of(r, 'Bastion Keep').sub, of(r, 'Echo Isles').sub], ["D: isn't connected", '3 of 8 unlocked', 'E:\\Ubi'], 'so do its games');
  await open('D:\\Games\\Aurora Drift'); ok(/D: isn't connected, so this is what Lodestar saw last/.test(await text('#main')), 'and their pages');
  await p.evaluate(() => { for (const g of window.__f.games) { delete g.away; delete g.seen; delete g.meta; } window.__f.state.away = []; window.__fire('local'); }); await p.waitForTimeout(150);

  // ---- Settings
  await p.evaluate(() => go('settings', { section: 'set-steam' })); await p.waitForTimeout(350);
  const told = await text('#set-steam'); ok(!/nothing is sent|nothing leaves/i.test(told) && (told.match(/looked up online/g) || []).length === 2, 'Settings says what is looked up online for found games and for those from the Epic launcher');
  ok(await p.evaluate(() => !!document.querySelector('[data-sw="foundGames"][aria-checked="true"]')) && /Old One/.test(await text('#set-found')), 'Settings has the switch, and the games you took out');
  await shot('settings');
  await say({ removed: Array.from({ length: 40 }, (_, i) => ({ root: 'D:\\Games\\Out ' + i, name: 'Out ' + i })) }); ok(await p.evaluate(() => document.getElementById('set-found').offsetHeight < 480 && document.querySelectorAll('#set-found [data-back]').length === 40), 'many of them do not make Settings endless');
  await say({ removed: [{ root: 'D:\\Games\\Old One', name: 'Old One' }] });
  await p.click('#set-found [data-back]'); await p.waitForTimeout(60); await say({ removed: [] });
  eq([await calls(), await text('#set-found')], [[['back', 'D:\\Games\\Old One']], ''], 'they can be brought back');
  await p.click('[data-sw="foundGames"]'); await p.waitForTimeout(60); ok(await p.evaluate(() => window.__prefs.foundGames === false), 'it can be switched off');
  await p.evaluate(() => { window.__f.on = false; window.__fire('found', { ...window.__f.state, on: false, games: 0 }); window.__fire('library'); window.__fire('local'); go('ach'); }); await p.waitForTimeout(300);
  ok((await rows()).length === 0 && /Switched off/.test(await text('#pcbox')), 'then the list is empty and the footer says why: ' + await text('#pcbox'));
  ok(/Add your game folders/.test(await text('#main')) && await p.evaluate(() => !!document.querySelector('#main .pick')), 'and you can add folders as before');
  ok(!/nothing leaves|stays here/i.test(await text('#main')) && /read from files on this PC, no account needed/.test(await text('#main')), 'without promising more than is true: ' + (await text('#main')).slice(0, 220));
  await p.click('#pcon'); await p.waitForTimeout(60); ok(await p.evaluate(() => window.__prefs.foundGames === true), 'from there it can be switched on again');

  // ---- nothing found yet, or at all
  await p.evaluate(() => { window.__f.on = true; window.__keep = window.__f.games; window.__f.games = []; return rescan(); }); await say({ busy: true, step: 'lists', at: 0 });
  ok(/Looking for the games on this PC/.test(await text('#main')), 'the first time it says that it is looking');
  await p.evaluate(() => { document.querySelector('#main').firstElementChild.dataset.mark = 1; }); await say({ step: 'folders', done: 1, total: 5 }); ok(await p.evaluate(() => document.querySelector('#main').firstElementChild.dataset.mark === '1'), 'without starting over at every step');
  await say({ busy: false, step: '', at: Date.now() }); ok(/No games found on this PC/.test(await text('#main')) && /No games found/.test(await text('#pcbox')), 'or that there are none');
  await p.evaluate(() => { window.__f.games = window.__keep.slice(0, 1); window.__fire('local'); }); await p.waitForTimeout(150); eq([names(await rows()), /1 game found/.test(await text('#pcbox'))], [['Aurora Drift'], true], 'the first one shows up by itself');
  await p.evaluate(() => { window.__f.games = window.__keep.slice(0, 2); window.__fire('local'); }); await p.waitForTimeout(150); ok(await text('#main h1') === 'Bastion Keep', 'one with achievements takes over as long as you did not pick one');
  await p.evaluate(() => { window.__f.games = window.__keep; window.__fire('local'); }); await p.waitForTimeout(150);

  // ---- together with folders of yours
  await p.evaluate(async () => { const g = (root, n, e) => ({ root, name: root.split('\\').pop(), appId: '1', progressFile: 'x', achievements: Array.from({ length: n }, (_, i) => ({ id: 'B' + i, name: 'B' + i, desc: '', earned: i < e, time: 0 })) });
    window.__f.scanned = [g('F:\\Fast\\Kilo', 4, 1), g('F:\\Slow\\Lima', 4, 2)]; S.dirs = ['F:\\Fast', 'F:\\Slow']; window.__going = rescan(); }); await p.waitForTimeout(250);
  let l = names(await rows()); ok(l.includes('Kilo') && l.includes('Aurora Drift') && !l.includes('Lima'), 'while folders are read, the found games stay in the list');
  await open('F:\\Fast\\Kilo'); ok(/F:\\Fast\\Kilo/.test(await text('.where')) && await p.evaluate(() => !document.getElementById('forget')), 'a game in a folder of yours says where it is, too');
  await p.evaluate(() => window.__going); await p.waitForTimeout(80); l = names(await rows()); ok(['Kilo', 'Lima', 'Aurora Drift'].every((n) => l.includes(n)) && l.length === 12, 'then all of them are there');
  await p.evaluate(() => { window.__f.games.push({ ...window.__f.games[0], root: 'F:\\Fast\\Kilo', name: 'Kilo' }); return rescan(); }); await p.waitForTimeout(80); ok(names(await rows()).filter((n) => n === 'Kilo').length === 1, 'each once');
  await p.evaluate(() => { window.__f.games.pop(); window.__f.scanned = []; S.dirs = []; return rescan(); });

  // ---- the All tab
  await p.evaluate(() => { window.__f.games.splice(6, 0, { ...window.__f.games[0], root: 'D:\\Games\\Gale', name: 'Gale', art: undefined, last: 0, found: { how: 'folder', on: '', where: 'D:\\Games\\Gale', exe: '' } }); return loadLibrary().then(() => setMode('home')); }); await p.waitForTimeout(300);
  const tiles = () => p.evaluate(() => [...document.querySelectorAll('.gtile')].map((t) => ({ name: t.querySelector('b').textContent, sub: t.querySelector('small').textContent.trim(), src: t.querySelector('.srcb').textContent, gid: t.dataset.gid }))), line = (x) => `${x.name}: ${x.src}, ${x.sub}`;
  eq((await tiles()).map(line).sort(), ['Aurora Drift: Local, Installed', 'Bastion Keep: Local, 3 of 8 38%', 'Cinder: Local + Epic, Installed', 'Dune Runner: GOG + Local, 10 of 40 25%', 'Echo Isles: Local, Installed', 'FALCON™ 3: Local + Epic, Installed', 'Gale: Epic, Not played', 'Gale: Local, Installed',
    'Harbor: Local, Installed', 'Harbor: Steam + Local, 5 of 30 17%', 'Ion: Local, Installed', 'Jade: GOG, 5 of 20 25%', 'Jade: Local, 4 of 4 100%', 'Portal Puzzles: Steam, 11 of 13 85%'], 'every game is in the All tab once. The same game on a platform is one with it');
  await shot('all');
  ok(/^14 /.test(await text('.tile')) && /6 with achievements/.test(await text('.tile')), 'and counted once: ' + await text('.tile'));
  const plat = async (v) => { await p.selectOption('#f_plat', v); await p.waitForTimeout(150); return (await tiles()).map((x) => x.name + ' ' + x.src.split(' ')[0]).sort(); };
  eq([(await plat('local')).length, await plat('epic'), await plat('gog'), await plat('steam')], [11, ['Cinder Local', 'FALCON™ 3 Local', 'Gale Epic'], ['Dune Runner GOG', 'Jade GOG'], ['Harbor Steam', 'Portal Puzzles Steam']], 'a game that is in two places is listed under both'); await plat('all');
  ok(/Local \+ Epic Installed/.test((await rows()).filter((x) => x.name === 'Cinder').map((x) => x.tag + ' ' + x.sub).join()), 'the list on the left says the same');
  await p.click('.gtile:has-text("Cinder")'); await p.waitForTimeout(300); ok(await p.evaluate(() => S.mode === 'local') && await text('#main h1') === 'Cinder', 'a click opens the copy on this PC');
  await pick('ach'); await p.evaluate(() => setMode('home')); await p.waitForTimeout(200); await p.click('.gtile:has-text("Echo Isles")'); await p.waitForTimeout(300);
  ok((await rows()).some((x) => x.name === 'Echo Isles' && x.on) && await text('#main h1') === 'Echo Isles', "also one that the Local tab's filter would hide");
  await p.evaluate(() => { S.prefs.mergeSteam = false; return setMode('home'); }); await p.waitForTimeout(200); ok((await tiles()).filter((x) => x.name === 'Harbor').length === 3, 'with Steam progress kept apart, so is the Steam game'); await p.evaluate(() => { S.prefs.mergeSteam = true; });

  await p.evaluate(() => { const two = window.__f.games.filter((g) => g.name === 'Harbor'); for (const g of two) g.achievements = window.__f.ach(30, 2); return loadLibrary().then(() => setMode('home')); }); await p.waitForTimeout(300);
  eq((await tiles()).filter((x) => x.name === 'Harbor').map((x) => x.sub), ['5 of 30 17%', '5 of 30 17%'], 'of two copies with achievements, both have what you unlocked on Steam');
  await p.evaluate(() => { for (const g of window.__f.games) if (g.name === 'Harbor') g.achievements = []; return loadLibrary().then(() => setMode('home')); }); await p.waitForTimeout(300);

  // ---- what you said about either of the two counts
  await p.evaluate(() => { S.prefs.favs = ['epic:ns1']; renderAll(); }); r = await rows(); ok(r[0].name === 'Cinder' && r[0].fav, 'a star on the Epic game is one on the copy as well');
  await p.hover('#games .game.fav'); await p.click('#games .game.fav [data-x="fav"]'); await p.waitForTimeout(100); eq(await p.evaluate(() => window.__prefs.favs), [], 'and can be taken off again');
  await p.evaluate(() => { window.__prefs.favs = ['local:D:\\Games\\Harbor Copy']; window.__fire('prefs'); }); await p.waitForTimeout(200);
  ok((await rows())[0].gid === 'D:\\Games\\Harbor Copy' && (await rows())[0].fav, 'when a game you starred has moved, the star is where it is now');

  // ---- left alone
  await p.evaluate(() => setMode('local')); await p.waitForTimeout(200);
  const same = await p.evaluate(async () => { const a = document.querySelector('#games .game'); await loadLibrary(); renderGames(); return a === document.querySelector('#games .game'); }); ok(same, 'nothing is drawn again when nothing changed, so pictures do not flicker');
  await open('D:\\Games\\Bastion Keep'); await p.click('.card [data-act="note"]', { force: true }); await p.waitForTimeout(80); await p.fill('#noteedit', 'half a thou'); await say({ busy: true, step: 'games', done: 1, total: 9 }); await p.evaluate(() => { window.__fire('local'); window.__fire('prefs'); }); await p.waitForTimeout(200);
  ok(await p.evaluate(() => (document.getElementById('noteedit') || {}).value === 'half a thou'), 'news from the search never takes a note away that you are writing'); await p.keyboard.press('Escape'); await say({ busy: false, step: '' });

  // ---- the report
  await p.click('#repbtn'); await p.waitForTimeout(150); ok(/What Lodestar found on this PC and in your folders/.test(await text('#main')), 'the report is about both'); await p.click('#repback');

  // ---- a small window, and a light theme
  await p.setViewportSize({ width: 900, height: 620 }); await p.evaluate(() => renderAll()); await p.waitForTimeout(200);
  const fit = await p.evaluate(() => { const box = (q) => document.querySelector(q).getBoundingClientRect(), a = box('aside'), over = [...document.querySelectorAll('#foot button, #foot .fold, #gtools select, #pcbox *')].filter((e) => e.offsetParent && (e.getBoundingClientRect().right > a.right - 6 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === 'visible' && e.clientWidth)); return { list: Math.round(box('#games').height), over: over.map((e) => e.id || e.className || e.tagName), wide: document.documentElement.scrollWidth - innerWidth }; });
  ok(fit.list >= 118 && !fit.over.length && fit.wide <= 0, 'in a small window everything fits: ' + JSON.stringify(fit)); await open('D:\\Games\\Aurora Drift'); await shot('small');
  await p.setViewportSize({ width: 1360, height: 860 }); await p.evaluate(() => renderAll()); await p.waitForTimeout(100);
  ok(await p.evaluate(() => document.getElementById('games').getBoundingClientRect().height) > 330, 'and in a usual one the list has more room than before');
  const contrast = () => p.evaluate(() => { const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number), lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const bg = document.documentElement.classList.contains('light') ? 0.85 : 0.02; return Math.min(...['#pclook', '#pick', '#openfolder', '.where span'].map((q) => { const l = lum(rgb(getComputedStyle(document.querySelector(q)).color)); return (Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05); })); });
  for (const t of ['galaxy', 'frost', 'minimal', 'arcade', 'terminal']) { if (!(await p.evaluate((t) => t in THEMES, t))) continue; await p.evaluate((t) => { S.prefs.theme = t; applyPrefs(); }, t); await p.waitForTimeout(60); const c = await contrast(); ok(c >= 4, `the small buttons can be read in ${t}: ${c.toFixed(1)}`); if (t === 'frost') await shot('light'); }
  await p.evaluate(() => { S.prefs.theme = 'galaxy'; applyPrefs(); });

  // ---- hundreds of them
  await p.evaluate(() => { const W = window.__f, g = W.games[0]; W.many = 1100; W.games = [...W.games, ...Array.from({ length: 350 }, (_, i) => ({ ...g, root: 'D:\\Many\\Game ' + i, name: 'Game ' + String(i).padStart(3, '0'), last: i, found: { ...g.found, on: ['', 'epic'][i % 2], where: 'D:\\Many\\Game ' + i } }))]; return loadLibrary().then(() => rescan()); }); await p.waitForTimeout(300);
  ok((await rows()).length === 361, 'hundreds of games are in the list');
  await p.evaluate(() => openGame('local', 'D:\\Many\\Game 300')); await p.waitForTimeout(150); ok(await p.evaluate(() => { const a = document.querySelector('#games .game.on').getBoundingClientRect(), b = document.getElementById('games').getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; }), 'opening one of them shows it in the list');
  const ms = await p.evaluate(async () => { const t = (f) => { const t0 = performance.now(); f(); document.body.offsetHeight; return Math.round(performance.now() - t0); }, out = { list: t(() => { S.listHtml = ''; renderAll(); }) }; S.lq = ''; await setMode('home'); out.all = t(() => renderAll()); await setMode('local'); return out; });
  ok(ms.list < 250 && ms.all < 400, `and it stays quick: ${ms.list} ms to draw the Local tab, ${ms.all} ms for the All tab`);
  ok(!/NaN|undefined|null|Infinity/.test(await p.evaluate(() => document.body.innerText)), 'no broken numbers');
  ok(!errs.length, 'no errors on the page ' + errs.join(' | ').slice(0, 300));
  await b.close();
})().catch((e) => { console.log('FAIL', 'stopped: ' + String(e && e.stack).slice(0, 600)); process.exit(1); });
