// How long until the Lodestar window opens, and is its first screen already on it, in the right theme? Starts the real
// app a few times the way Windows does (no test tool attached, which would change when a page draws) and reads what
// open-watch.js noted. The windows stay off screen and never take the focus. The pictures the windows opened with land
// in tests/real/out.   node tests/real/t_open.js
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const packSource = require('./pack.js'), OUT = path.join(__dirname, 'out');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const STARTS = [   // theme, start screen, the screen it should open on, and whether it waits in the tray first
  ['galaxy', 'hub', 'hub'], ['galaxy', 'hub', 'hub'], ['paper', 'adder', 'adder'], ['galaxy', 'achievements', 'ach'], ['paper', 'hub', 'hub'],
  ['galaxy', 'hub', 'hub', true], ['paper', 'adder', 'adder', true],
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-open-')), app = await packSource(base), runs = [];
  for (const [i, [theme, startIn, view, tray]] of STARTS.entries()) {
    const data = path.join(base, 'data' + i), log = path.join(data, 'open.json');
    fs.mkdirSync(data);
    fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ galaxyDefault: true, adderMotion: true, toldTray: true, prefs: { connectSeen: true, theme, startIn, motion: 'full' } }));
    const env = { ...process.env, ...require('./home')(data), LODESTAR_OPEN_LOG: log, LODESTAR_DATA_DIR: data, LODESTAR_STEAM_DIR: path.join(data, 'no-steam'), LODESTAR_FAKE_STEAM: 'stopped',
      LODESTAR_LEGACY_ADDER_CONFIG: path.join(data, 'none.json'), AM_SYNC_DELAY: '999999999', LODESTAR_COMMUNITY: '', LODESTAR_DISCORD_ID: '' };
    delete env.ELECTRON_RUN_AS_NODE;
    const p = spawn(require('electron'), ['-r', path.join(__dirname, 'open-watch.js'), app, ...(tray ? ['--hidden'] : [])], { env, stdio: 'ignore' });
    await new Promise((done) => { const t = setTimeout(() => { p.kill(); done(); }, 20000); p.on('exit', () => { clearTimeout(t); done(); }); });
    let r = {};
    try { r = JSON.parse(fs.readFileSync(log, 'utf8')); fs.copyFileSync(log.replace(/json$/, 'png'), path.join(OUT, `open-${theme}-${view}${tray ? '-tray' : ''}.png`)); } catch {}
    runs.push({ ...r, want: { theme, view, tray } });
  }
  const name = (r) => `${r.want.theme} ${r.want.view}`, n = runs.length;
  ok(runs.every((r) => r.screen === r.want.view + ', complete' && r.theme === r.want.theme && !r.error), 'the window opens on the chosen screen in the chosen theme: ' + runs.map((r) => r.error || `${r.theme} ${r.screen}`).join('; '));
  const atOnce = runs.filter((r) => !r.want.tray), fromTray = runs.filter((r) => r.want.tray);
  ok(atOnce.every((r) => r.opened - r.made < 2500), 'it opens within 2.5 seconds of being made (it has a 1.5 s limit): ' + atOnce.map((r) => `${r.opened - r.made} ms`).join(', ') + `; after starting: ${atOnce.map((r) => r.opened + ' ms').join(', ')}`);
  ok(fromTray.every((r) => r.inTray && r.inTray[0] === 'hidden' && !r.inTray[1] && !r.inTray[2]), 'waiting in the tray, its page sleeps and draws nothing: ' + JSON.stringify(fromTray.map((r) => r.inTray)));
  ok(fromTray.every((r) => r.opened - r.asked < 500 && r.drawn - r.opened < 1000), 'and it opens at once from there: ' + fromTray.map((r) => `after ${r.opened - r.asked} ms, drawn ${r.drawn - r.opened} ms later`).join(', '));
  // a very busy PC may hit the time limit and open it blank now and then, but never mostly
  const drawn = atOnce.filter((r) => r.drawn && r.drawn <= r.opened + 150 && r.first && r.first.colors > 8).length;
  ok(drawn > atOnce.length / 2, `its first screen is already drawn when it opens (${drawn} of ${atOnce.length} times; different colors: ${atOnce.map((r) => r.first && r.first.colors).join(', ')})`);
  ok(atOnce.every((r) => r.first && (r.want.theme === 'paper' ? r.first.bright > 170 : r.first.bright < 70)), 'and never in the wrong theme first (brightness: ' + atOnce.map((r) => `${name(r)} ${r.first && r.first.bright}`).join(', ') + ')');
  const began = runs.filter((r) => r.want.view === 'hub').map((r) => (r.entrance ? r.entrance - r.opened : NaN));
  ok(began.filter((ms) => ms > -120).length > began.length / 2, "the home menu's entrance plays when the window opens, not before it can be seen (began " + began.map((ms) => ms + ' ms').join(', ') + ' after it opened)');
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
})().catch((e) => { console.log('FAIL crashed:', e && e.stack); process.exitCode = 1; });
