// The Jump back in pop-up: its shortcut, which games it has, when it's there and when it's gone. First by itself, then in the whole program.
const EE = require('events'), fs = require('fs'), os = require('os'), path = require('path');
process.env.AM_JUMP_REST_MS = '40'; process.env.LODESTAR_KEYS = '1';
const S = require('./stage')('jump'), { call, w, until, sleep } = S, jumpBack = require('../../disk/jump');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; }, fails = async (f) => { try { await f(); return ''; } catch (e) { return e.message; } };
(async () => {
  // ---- by itself
  const good = ['Control+Alt+J', 'Control+Shift+Space', 'Alt+F1', 'Control+Alt+Shift+9'], bad = ['J', 'Control+C', 'Shift+A', 'Shift+F5', 'Alt+F4', 'Alt+Tab', 'Control+Control+J', 'Super+J', 'Control+Alt+', '', 'Control+Alt+J+K'];
  ok(good.every(jumpBack.keyOk) && !bad.some(jumpBack.keyOk), 'shortcuts that would get in the way of typing are refused: ' + bad.filter(jumpBack.keyOk));
  const wins = [], sent = [], started = [], told = [], shown = []; let taken = '', regs = {}, prefs = { jumpKey: undefined }, last = {}, running = '', stop = null;
  class Win extends EE {
    constructor(opt) { super(); this.opt = opt; this.on1 = false; this.dead = false; this.load = true; wins.push(this); this.webContents = Object.assign(new EE(), { isLoading: () => this.load, send: (c, d) => sent.push(d), setWindowOpenHandler() {} }); }
    isDestroyed() { return this.dead; } isVisible() { return this.on1; } show() { this.on1 = true; } focus() { this.focused = true; } hide() { this.on1 = false; this.emit('blur'); } destroy() { this.dead = true; this.emit('closed'); } setBounds(b) { this.b = b; } setAlwaysOnTop() {} loadFile() {}
    ready() { this.load = false; this.webContents.emit('did-finish-load'); }
  }
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-jump-')), 'jump.json'), mk = () => jumpBack({ file: () => file, BrowserWindow: Win, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }), getCursorScreenPoint: () => ({ x: 2500, y: 5 }), getDisplayNearestPoint: () => ({ workArea: { x: 1920, y: 0, width: 1280, height: 720 } }) },
    globalShortcut: { register: (k, f) => { if (k === taken) return false; regs[k] = f; return true; }, unregister: (k) => { delete regs[k]; } }, prefs: () => prefs, save: (k) => { prefs.jumpKey = k; }, lastOf: (k) => (k in last ? last[k] : null), playing: (g) => g.key === running, start: async (p) => { if (stop) throw stop; started.push(p); }, show: (k) => shown.push(k), ask: () => told.push('ask'), failed: (n, m) => told.push(n + ': ' + m) });
  let j = mk(); j.bind(); ok(Object.keys(regs).join() === 'Control+Alt+J' && j.state().ok, 'Ctrl+Alt+J opens it at first');
  const game = (n, more = {}) => ({ key: 'steam:' + n, keys: ['steam:' + n], name: 'Game ' + n, from: 'Steam', play: { type: 'steam', id: String(n) }, pc: true, last: n * 100, secs: 5, got: 1, of: 2, thumb: 'https://x/y.jpg', hero: 'javascript:1', ...more });
  const L = { games: [...Array.from({ length: 9 }, (_, i) => game(i + 1)), game(20, { pc: false, last: 99999 }), game(21, { last: 0 }), game(22, { play: { type: 'steam', id: 'x; rm' } }), { name: 'x' }], look: { vars: { '--ink': '#123456', '--bad': 'url(https://x)', x: '1' }, light: true, theme: 'paper' } };
  ok(j.take(L) && !j.take(L), 'the games are kept once'); let v = j.view(true);
  ok(v.recent.join() === '9,8,7,6,5,4'.split(',').map((n) => 'steam:' + n).join(), 'the six you played last on this PC come first: ' + v.recent); ok(v.games.length === 11 && !v.games.some((g) => g.play || g.keys) && v.games[0].hero === '', "games that can't be started, and odd addresses, are left out"); ok(JSON.stringify(v.look.vars) === '{"--ink":"#123456"}' && v.look.light, 'in the colors of the theme');
  last['steam:2'] = 5000; last['steam:9'] = 10; v = j.view(); ok(v.recent[0] === 'steam:2' && !v.recent.includes('steam:9'), 'what was played since then counts'); running = 'steam:1'; ok(j.view().recent[0] === 'steam:1' && j.view().games[0].on, 'and what is running is first'); running = '';
  j = mk(); ok(j.view().games.length === 11, 'after a new start it still knows them'); j.bind();
  regs['Control+Alt+J'](); ok(wins.length === 1 && !wins[0].on1 && !sent.length, 'the window waits until its page is there'); wins[0].ready(); ok(wins[0].on1 && wins[0].focused && sent.length === 1 && sent[0].fresh && told.join() === 'ask', 'then it opens, and has the page look for news'); ok(wins[0].b.x === 1920 + 226 && wins[0].b.y >= 0 && wins[0].b.y + wins[0].b.height <= 720, 'on the screen the mouse is on');
  j.take({ ...L, games: L.games.slice(0, 3) }); ok(sent.length === 2 && !sent[1].fresh && sent[1].games.length === 3, 'news reaches it while it is open');
  regs['Control+Alt+J'](); ok(!wins[0].on1, 'the shortcut closes it, too'); await sleep(15); regs['Control+Alt+J'](); ok(wins.length === 1 && wins[0].on1, 'and opens the same window again'); wins[0].emit('blur'); ok(!wins[0].on1, 'it closes when you click somewhere else'); await sleep(90); ok(wins[0].dead, 'and a little later its memory is given back');
  j.open(); wins[1].ready(); await j.play('steam:2'); ok(started[0].id === '2' && !wins[1].on1, 'a game starts and the pop-up is gone'); ok(/isn't in your library/.test(await fails(() => j.play('steam:77'))), 'an unknown game is said to');
  running = 'steam:1'; ok(/already running/.test(await fails(() => j.play('steam:1'))), 'a game that is running is not started twice'); running = '';
  j.open(); stop = new Error('No drive'); ok((await fails(() => j.play('steam:3'))) === 'No drive' && wins[1].on1 && told.filter((x) => /No drive/.test(x)).length === 0, "a game that can't start says why in the pop-up"); j.hide(); await fails(() => j.play('steam:3')); ok(told.includes('Game 3: No drive'), 'or in a notification when that is gone'); stop = null;
  j.see('steam:3'); ok(shown.join() === 'steam:3', 'a game can be opened in Lodestar');
  ok(/two of Ctrl/.test(await fails(async () => j.setKey('Control+C'))) && regs['Control+Alt+J'], 'a bad shortcut changes nothing'); j.setKey(null); ok(!Object.keys(regs).length, 'while you press a new one, the old one rests'); j.setKey(); ok(!!regs['Control+Alt+J'], 'and comes back if you stop');
  ok(j.setKey('Alt+F1').ok && Object.keys(regs).join() === 'Alt+F1' && prefs.jumpKey === 'Alt+F1', 'a new one replaces it'); taken = 'Alt+F2'; ok(j.setKey('Alt+F2').ok === false, "one that another program has is said to"); ok(j.setKey('').ok && !Object.keys(regs).length && prefs.jumpKey === '', 'and it can be off'); j.drop();

  // ---- in the whole program
  const dir = S.D('Games', 'Star Racer'), exe = S.exe(dir, 'StarRacer.exe'); S.emu(dir, 900); w(path.join(S.data, 'settings.json'), { dirs: [S.D('Games')], prefs: {} });
  await S.start(); await until(async () => (await call('library')).games.some((g) => g.source === 'local')); const e = (await call('library')).games.find((g) => g.source === 'local');
  ok(typeof S.keys()['Control+Alt+J'] === 'function', 'Lodestar takes the shortcut when it starts'); await call('jump-list', { games: [{ key: e.key, keys: [e.key], name: 'Star Racer', from: 'Local', play: { type: 'local', root: e.gid }, pc: true, last: 5 }], look: {} });
  ok(S.json('jump.json').games.length === 1, 'and keeps the list'); await call('jump-play', e.key); ok(S.launched.some((x) => x.cmd === exe), 'a game on this PC starts');
  S.running.push('StarRacer.exe'); await until(async () => (await call('library')).playing.length); ok(/already running/.test(await fails(() => call('jump-play', e.key))), 'and not twice'); S.running.length = 0;
  ok((await call('jump-key', 'Control+Shift+Space')).ok && S.json('settings.json').prefs.jumpKey === 'Control+Shift+Space' && !S.keys()['Control+Alt+J'], 'the shortcut you choose is kept'); process.exit();
})().catch((e) => { console.log('FAIL crashed:', e.stack); process.exit(1); });
