/* "Jump back in": a small window over whatever you're doing, with the games you played last. A shortcut opens it from anywhere.
   The Library page hands over its games (every game once, with its pictures and how to start it), because only the page knows them
   that way. They're kept in jump.json, so the pop-up works right after Windows starts, before anyone has opened Lodestar. */
const fs = require('fs'), path = require('path');
const W = 828, H = 580, KEY = 'Control+Alt+J';
const NAMED = 'Space|Tab|Insert|Home|End|PageUp|PageDown|Up|Down|Left|Right';
/** A shortcut that can't get in the way of typing: two of Ctrl, Alt and Shift, or Ctrl or Alt with an F key. Alt+F4 closes windows. */
function keyOk(k) {
  const m = new RegExp(`^((?:(?:Control|Alt|Shift)\\+){1,3})([A-Z0-9]|F(?:[1-9]|1[0-2])|${NAMED})$`).exec(String(k)); if (!m) return false;
  const mods = m[1].split('+').filter(Boolean), one = new Set(mods); if (one.size !== mods.length) return false;
  if (one.size === 1) return !one.has('Shift') && /^F\d+$/.test(m[2]) && !(one.has('Alt') && m[2] === 'F4');
  return true;
}
const text = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : ''), num = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
const pic = (v) => (typeof v === 'string' && v.length < 6000 && /^(https:|file:|data:image\/)/i.test(v) ? v : '');
function spec(p) {
  if (!p || typeof p !== 'object') return null;
  if (p.type === 'steam') return /^\d+$/.test(String(p.id)) ? { type: 'steam', id: String(p.id) } : null;
  if (p.type === 'rom') return typeof p.id === 'string' ? { type: 'rom', id: p.id } : null;
  return p.type === 'local' && typeof p.root === 'string' ? { type: 'local', root: p.root } : null;
}

/* o: file() where the list is kept, prefs() and save(prefs), lastOf(key) when an entry was played last (null = no longer known), playing(game),
   start(spec), show(key) opens a game in Lodestar, ask() has the page look again, failed(name, why), and electron: BrowserWindow, screen, globalShortcut */
module.exports = (o) => {
  let kept = null, sig = '', w = null, rest = null, held = '', away = false, busy = false;
  const have = () => { if (!kept) { try { kept = JSON.parse(fs.readFileSync(o.file(), 'utf8')); } catch { kept = {}; } if (!Array.isArray(kept.games)) kept = { games: [], look: {} }; } return kept; };
  const isOpen = () => !!w && !w.isDestroyed() && w.isVisible();

  function take(d) {
    const games = (d && Array.isArray(d.games) ? d.games : []).slice(0, 20000).map((g) => ({
      key: text(g.key), keys: (Array.isArray(g.keys) ? g.keys : []).map((k) => text(k)).filter(Boolean), name: text(g.name), from: text(g.from), play: spec(g.play), pc: !!g.pc, last: num(g.last), secs: num(g.secs),
      got: num(g.got), of: num(g.of), thumb: pic(g.thumb), hero: pic(g.hero), logo: pic(g.logo) })).filter((g) => g.key && g.name && g.play);
    const vars = {}, L = (d && d.look) || {}; for (const [k, v] of Object.entries(L.vars || {})) if (/^--[\w-]+$/.test(k) && typeof v === 'string' && v.length < 300 && !/[;{}]|url\(/i.test(v)) vars[k] = v;
    const next = { games, look: { vars, light: !!L.light, still: !!L.still, theme: text(L.theme, 30).replace(/\W/g, '') } }, s = JSON.stringify(next);
    if (s === sig) return false;
    sig = s; kept = next;
    try { const f = o.file(); fs.writeFileSync(f + '.new', s); fs.renameSync(f + '.new', f); } catch { /* then it's in memory only */ }
    if (isOpen()) send(false);
    return true;
  }
  /** What the pop-up shows: every game, and which of them you played last on this PC. */
  function view(fresh) {
    const { games, look } = have(), all = games.map((g) => { const at = g.keys.map((k) => o.lastOf(k)).filter((t) => t !== null); return { ...g, keys: undefined, play: undefined, last: at.length ? Math.max(...at) : g.last, on: o.playing(g) }; });
    return { fresh, look, games: all, recent: all.filter((g) => g.pc && (g.last || g.on)).sort((a, b) => b.on - a.on || b.last - a.last).slice(0, 6).map((g) => g.key) };
  }
  const send = (fresh) => { if (w && !w.isDestroyed()) w.webContents.send('jump', view(fresh)); };

  function make() {
    w = new o.BrowserWindow({ width: W, height: H, show: false, frame: false, transparent: true, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, title: 'Jump back in', backgroundColor: '#00000000',
      webPreferences: { preload: path.join(__dirname, '..', 'jump-preload.js'), contextIsolation: true } });
    const mine = w, wc = w.webContents;
    w.setAlwaysOnTop(true, 'screen-saver');   // over a game in a borderless window, too
    wc.on('will-navigate', (e) => e.preventDefault()); wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.on('blur', () => { if (!busy) hide(); }); w.on('closed', () => { if (w === mine) w = null; });
    w.loadFile('jump.html');
  }
  function open() {
    clearTimeout(rest); busy = false;
    if (!w || w.isDestroyed()) make();
    let area = o.screen.getPrimaryDisplay().workArea; try { area = o.screen.getDisplayNearestPoint(o.screen.getCursorScreenPoint()).workArea; } catch { /* the main screen */ }
    w.setBounds({ x: Math.round(area.x + (area.width - W) / 2), y: Math.round(area.y + Math.max(0, (area.height - H) * 0.4)), width: W, height: H });
    const mine = w, go = () => { if (w !== mine || mine.isDestroyed()) return; send(true); mine.show(); mine.focus(); o.ask(); };
    if (w.webContents.isLoading()) w.webContents.once('did-finish-load', go); else go();
    return true;
  }
  /** Out of the way at once. The window itself goes a little later: it would only take up memory while you play. */
  function hide() {
    if (!w || w.isDestroyed()) return true;
    if (w.isVisible()) w.hide();
    clearTimeout(rest); rest = setTimeout(() => { if (w && !w.isDestroyed() && !w.isVisible()) w.destroy(); }, Number(process.env.AM_JUMP_REST_MS) || 90000); if (rest.unref) rest.unref();
    return true;
  }
  async function play(key) {
    const g = have().games.find((x) => x.key === key); if (!g) throw new Error("That game isn't in your library any more.");
    if (o.playing(g)) throw new Error(`${g.name} is already running.`);
    busy = true;   // a game that comes to the front takes the focus. A start that fails still has to be able to say why
    try { await o.start(g.play); hide(); return true; } catch (e) { if (!isOpen()) o.failed(g.name, e.message); throw e; } finally { busy = false; }
  }

  /* the shortcut */
  const keys = o.globalShortcut, wanted = () => { const k = o.prefs().jumpKey; return k === '' ? '' : keyOk(k) ? k : KEY; };
  const drop = () => { if (held && keys) { try { keys.unregister(held); } catch { /* it wasn't ours any more */ } } held = ''; };
  function bind() { drop(); const k = wanted(); if (away || !k || !keys) return; try { if (keys.register(k, () => (isOpen() ? hide() : open()))) held = k; } catch { /* not a key Windows knows */ } }
  const state = () => ({ key: wanted(), ok: !keys || !wanted() || held === wanted(), usual: KEY });
  function setKey(k) {
    if (k === null) { away = true; drop(); return state(); }   // a new one is being pressed: the old one mustn't open the pop-up meanwhile
    away = false;
    if (k !== undefined) { if (k !== '' && !keyOk(k)) { bind(); throw new Error('Use two of Ctrl, Alt and Shift with another key, for example Ctrl+Alt+J.'); } o.save(k); }
    bind(); return state();
  }
  return { take, view, open, hide, play, bind, drop, state, setKey, see: (key) => { hide(); o.show(String(key || '')); return true; } };
};
module.exports.keyOk = keyOk; module.exports.KEY = KEY;
