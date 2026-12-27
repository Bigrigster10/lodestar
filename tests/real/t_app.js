// Starts the real Lodestar (Electron, main.js and all) on a throwaway data folder and a pretend Steam folder,
// then uses it like a person would: home menu, scan a games folder, add the games to Steam, undo, themes.
// It never touches the real Steam, the real data folder or any real key. Its window stays off screen and never takes
// the focus. It takes about a minute.
//   node tests/real/t_app.js [theme]        (screenshots of the page land in tests/real/out)
// The source is first packed into an app.asar, like the built app. Set LODESTAR_EXE to a built Lodestar.exe
// (dist\win-unpacked\Lodestar.exe) to check the build instead.
const fs = require('fs'), path = require('path'), os = require('os');
const { _electron } = require('playwright');
const packSource = require('./pack.js'), { quiet } = require('./quiet.js');
const H = require('../adder/helpers.js');
const ROOT = path.join(__dirname, '..', '..'), OUT = path.join(__dirname, 'out');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NAMES = ['Hollow Knight', 'Celeste', 'Hades', 'Outer Wilds'];
const NAMES_IN = (t) => NAMES.every((n) => t.includes(n));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-real-'));
  const data = path.join(base, 'data');
  fs.mkdirSync(data);
  const look = process.argv[2] || 'galaxy';
  fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ galaxyDefault: true, toldTray: true, prefs: { connectSeen: true, theme: look, startIn: 'hub', jumpKey: 'Control+Alt+Shift+F11' } }));
  const login = '"users"\n{\n\t"76561199999265739"\n\t{\n\t\t"AccountName"\t\t"nova_main"\n\t\t"PersonaName"\t\t"Nova"\n\t\t"MostRecent"\t\t"1"\n\t\t"timestamp"\t\t"1796875940"\n\t}\n\t"76561197960287930"\n\t{\n\t\t"AccountName"\t\t"couch"\n\t\t"PersonaName"\t\t"Couch Co-op"\n\t\t"timestamp"\t\t"1790000000"\n\t}\n}\n';
  const steamDir = H.makeSteam(base, { 2039000011: 'Nova', 22202: 'Couch Co-op' }, login);
  const games = path.join(base, 'Games');
  for (const g of ['Hollow Knight/hollow_knight.exe', 'Celeste/Celeste.exe', 'Hades/x64/Hades.exe', 'Outer Wilds/OuterWilds.exe']) H.makeGame(games, g, 300000);

  const env = { ...process.env, ...require('./home')(base), LODESTAR_DATA_DIR: data, LODESTAR_STEAM_DIR: steamDir, LODESTAR_FAKE_STEAM: 'stopped', LODESTAR_FAKE_ACTIVE_USER: '2039000011',
    LODESTAR_LEGACY_ADDER_CONFIG: path.join(base, 'no-old-adder.json'), AM_SYNC_DELAY: '999999999', LODESTAR_COMMUNITY: '', LODESTAR_DISCORD_ID: '', LODESTAR_KEYS: '1', AM_JUMP_REST_MS: '400' };
  delete env.ELECTRON_RUN_AS_NODE;
  const exe = process.env.LODESTAR_EXE;
  delete env.LODESTAR_EXE;
  const packed = exe ? null : await packSource(base);
  const t0 = Date.now();
  const app = await _electron.launch(exe ? { executablePath: path.resolve(exe), args: [], env, timeout: 60000 } : { executablePath: require('electron'), args: ['-r', path.join(__dirname, 'quiet.js'), packed], env, timeout: 60000 });
  if (exe) await app.evaluate(quiet);   // a built app can't load quiet.js first; its window isn't open yet at this point
  const from = await app.evaluate(({ app }) => ({ packaged: app.isPackaged, asar: /\.asar$/.test(app.getAppPath()) }));
  ok(from.packaged === !!exe && from.asar, exe ? 'testing the built app (' + path.basename(exe) + ')' : 'testing the source, packed into an app.asar');
  const errs = [];
  const page = await app.firstWindow();
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const shot = (name) => page.screenshot({ path: path.join(OUT, name + '.png') }).catch(() => {});
  try {
    await page.waitForSelector('#hub .door', { timeout: 30000 });
    let shown = null;
    for (let i = 0; i < 200 && !(shown && shown.visible); i++) {
      shown = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x.getTitle().startsWith('Lodestar')); return w ? { visible: w.isVisible(), title: w.getTitle(), focused: w.isFocused() } : null; });
      if (!(shown && shown.visible)) await sleep(50);
    }
    ok(shown && shown.visible && shown.title === 'Lodestar', 'the window opens, called Lodestar (after ' + (Date.now() - t0) + ' ms; t_open.js times it properly)');
    ok(!shown.focused, 'and the test run leaves the focus where it was');
    await sleep(1800);   // the intro animation

    const info = await page.evaluate(() => {
      const o = navigator.windowControlsOverlay, r = o && o.visible ? o.getTitlebarAreaRect() : null;
      return {
        wco: o ? { visible: o.visible, h: r && r.height } : null,
        wcoRight: getComputedStyle(document.documentElement).getPropertyValue('--wco-right').trim(),
        galaxy: document.documentElement.classList.contains('galaxy-on'), theme: document.documentElement.dataset.theme,
        adderSub: document.getElementById('door-adder-sub').textContent,
        ringEmpty: !!document.querySelector('#door-ach .ring-empty svg'),
        doors: [...document.querySelectorAll('.door')].map((d) => {
          const b = d.getBoundingClientRect(), a = d.querySelector('.door-art').getBoundingClientRect(), t = d.querySelector('.door-text').getBoundingClientRect();
          return Math.abs(a.width - (b.width - 2)) < 2 && Math.abs(t.width - (b.width - 2)) < 2;
        }),
      };
    });
    ok(info.wco && info.wco.visible && info.wco.h === 40, 'Windows draws its buttons over the top bar (40 px tall)');
    ok(parseInt(info.wcoRight, 10) > 100 && parseInt(info.wcoRight, 10) < 200, 'the top bar leaves room for the window buttons (' + info.wcoRight + ')');
    ok(look !== 'galaxy' || (info.galaxy && info.theme === 'galaxy'), 'Galaxy sky is on');
    ok(info.doors.length === 5 && info.doors.every(Boolean), 'all five home menu cards are filled edge to edge ' + JSON.stringify(info.doors));
    ok(info.ringEmpty, 'no achievements yet: the ring shows a trophy instead of 0%');
    ok(/No PC games added to Nova's library yet/.test(info.adderSub), 'home menu reads the pretend Steam: ' + info.adderSub);
    await shot('1-hub-' + look);

    // Add to Steam with the pretend Steam
    await page.keyboard.press('Control+1'); await sleep(900);
    const chip = await page.evaluate(() => document.getElementById('ab-acct').textContent.replace(/\s+/g, ' ').trim());
    ok(/Nova/.test(chip) && /Steam is closed/.test(chip), 'account chip: ' + chip);
    await page.evaluate((dir) => AdderUI.drop([dir]), games);
    let cards = 0;
    for (let i = 0; i < 60 && cards < 4; i++) { await sleep(200); cards = await page.evaluate(() => document.getElementById('adder').shadowRoot.querySelectorAll('.card').length); }
    ok(cards === 4, 'scanning the pretend games folder finds 4 games (' + cards + ')');
    await sleep(600);
    await shot('2-adder-' + look);

    // add them for real (into the pretend Steam folder) and read Steam's file back
    await page.evaluate(() => document.getElementById('adder').shadowRoot.querySelector('.dock .btn-primary').click());
    let job = null;
    for (let i = 0; i < 160; i++) { await sleep(250); job = await page.evaluate(() => { const s = AdderUI.state(); return s && s.job ? { running: s.job.running, phase: s.job.phase, result: s.job.result, error: s.job.error } : null; }); if (job && !job.running) break; }
    ok(job && job.phase === 'done' && job.result && job.result.added === 4, 'adding 4 games finishes: ' + JSON.stringify(job && { phase: job.phase, added: job.result && job.result.added, error: job.error }));
    const sf = path.join(steamDir, 'userdata', '2039000011', 'config', 'shortcuts.vdf');
    const raw = fs.existsSync(sf) ? fs.readFileSync(sf) : Buffer.alloc(0);
    const names = NAMES.filter((n) => raw.includes(Buffer.from(n)));
    ok(names.length === 4, "Steam's shortcuts.vdf really holds the 4 games (" + names.join(', ') + ')');
    const backups = path.join(steamDir, 'userdata', '2039000011', 'config', 'shortcut-adder-backups');
    ok(!fs.existsSync(backups), 'no backup for an empty Steam list (nothing to protect yet)');
    const notes = await page.evaluate(() => [...document.getElementById('adder').shadowRoot.querySelectorAll('.problems li')].map((x) => x.textContent));
    ok(notes.length === 1 && /: Added without artwork, because no SteamGridDB API key was set\.$/.test(notes[0]) && NAMES_IN(notes[0]),
      'no key: one line names all 4 games ' + JSON.stringify(notes));
    await shot('3-added-' + look);
    await page.keyboard.press('Escape'); await sleep(500);
    await page.keyboard.press('Control+0'); await sleep(1200);
    const sub = await page.evaluate(() => document.getElementById('door-adder-sub').textContent + ' | ' + document.getElementById('door-adder-meta').textContent);
    ok(/^4 PC games in Nova's Steam library \| Last time: 4 games added, just now$/.test(sub), 'home menu shows the new games: ' + sub);

    // Undo from settings: asks first, backs up Steam's list, then takes the 4 games back out
    await page.keyboard.press('Control+Comma'); await sleep(800);
    ok(await page.isVisible('#setv .set-nav'), 'settings open');
    await page.click('#s_undo'); await sleep(700);
    const ask = await page.evaluate(() => { const m = document.getElementById('adder').shadowRoot.querySelector('.modal'); return m ? m.textContent.replace(/\s+/g, ' ') : ''; });
    ok(/Take 4 games back out of Steam\?/.test(ask), 'undo asks first: ' + ask.slice(0, 60));
    await page.evaluate(() => document.getElementById('adder').shadowRoot.querySelector('.modal .btn-primary').click());
    job = null;
    for (let i = 0; i < 160; i++) { await sleep(250); job = await page.evaluate(() => { const s = AdderUI.state(); return s && s.job && s.job.kind === 'undo' ? { running: s.job.running, phase: s.job.phase } : null; }); if (job && !job.running) break; }
    const left = NAMES.filter((n) => fs.readFileSync(sf).includes(Buffer.from(n)));
    ok(job && job.phase === 'done' && left.length === 0, 'undo finished and the games are gone from Steam ' + JSON.stringify({ phase: job && job.phase, left }));
    const nb = fs.existsSync(backups) ? fs.readdirSync(backups).length : 0;
    ok(nb >= 1, "undo saved a backup of Steam's list first (" + nb + ')');
    await page.keyboard.press('Escape'); await sleep(400);
    await page.keyboard.press('Control+Comma'); await sleep(800);
    await shot('4-settings-' + look);

    // a light theme: the window's own buttons and background follow, and are saved for the next start
    await page.evaluate(() => setPref({ theme: 'paper' }));
    let chrome = null;
    for (let i = 0; i < 30 && !(chrome && chrome.bg === '#efe6d2'); i++) { await sleep(100); chrome = JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')).chrome || null; }
    ok(chrome && chrome.bg === '#efe6d2' && chrome.symbol === '#2a1f14', 'light theme: window colors follow and are saved ' + JSON.stringify(chrome));
    await page.evaluate(() => go('hub')); await sleep(900);
    await shot('5-hub-paper');
    await page.evaluate((t) => setPref({ theme: t }), look); await sleep(500);

    // the tray's "Achievements" item
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x.getTitle().startsWith('Lodestar')); w.webContents.send('nav', 'ach'); });
    await sleep(700);
    ok(await page.isVisible('#app #tabs'), "the tray's Achievements item opens Achievements");
    await shot('6-achievements-' + look);

    // the Jump back in pop-up: a real window of its own, with a shortcut Windows really gives it (one nobody presses)
    const key = await page.evaluate(() => window.api.jumpKey()); ok(key.ok && key.data.ok && key.data.key === 'Control+Alt+Shift+F11', 'Windows gives Lodestar its shortcut ' + JSON.stringify(key.data));
    await page.evaluate(() => window.api.jumpList({ games: [{ key: 'steam:1', keys: ['steam:1'], name: 'Hollow Depths', from: 'Steam', play: { type: 'steam', id: '1' }, pc: true, last: Date.now() / 1000 - 7300, got: 1, of: 2 }], look: { vars: { '--ink': '#123456' } } }));
    const [pop] = await Promise.all([app.waitForEvent('window', { timeout: 15000 }), page.evaluate(() => window.api.jumpOpen())]); pop.on('pageerror', (e) => errs.push('pop-up: ' + e.message)); await pop.waitForSelector('#strip [role=option]', { timeout: 15000 });
    // Moving it out of sight (quiet.js) can cross to a screen with another scale, which stretches it. Opening it on a screen doesn't.
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x.getTitle() === 'Jump back in'), [x, y] = w.getPosition(); w.setBounds({ x, y, width: 828, height: 580 }); }); await sleep(300);
    ok(/Hollow Depths/.test(await pop.innerText('#info')) && await pop.evaluate(() => innerWidth === 828 && innerHeight === 580 && getComputedStyle(document.getElementById('card')).backgroundColor === 'rgb(18, 52, 86)'), 'the pop-up opens with your games ' + await pop.evaluate(() => [innerWidth, innerHeight, devicePixelRatio, getComputedStyle(document.getElementById('card')).backgroundColor, document.getElementById('info').innerText].join())); await pop.screenshot({ path: path.join(OUT, '7-jump.png') }).catch(() => {});
    const n = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((x) => x.getTitle() === 'Jump back in').length); ok(await n() === 1, 'in one window'); await pop.keyboard.press('Escape'); await sleep(1200); ok(await n() === 0, 'Esc closes it, and soon it takes no memory any more');

    ok(errs.length === 0, 'no errors in the window ' + JSON.stringify(errs.slice(0, 5)));
  } finally {
    await app.evaluate(({ app }) => { app.exit(0); }).catch(() => {});
    await app.close().catch(() => {});
    fs.rmSync(base, { recursive: true, force: true });
  }
})().catch((e) => { console.log('FAIL crashed:', e && e.stack); process.exitCode = 1; });
