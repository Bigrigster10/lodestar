/* What Lodestar's Library knows, for the Series tab: the games of a series that are on this PC (from Steam, any other launcher, a folder or an
   emulator), those you have but didn't install, when you played them, and their pictures. The Library page hands over its list, because only it
   knows every game once. Games of no series are dropped at once; the rest is kept in have.json, so the tab is right as soon as it opens. */
const fs = require('fs'), path = require('path');
const { SERIES, GAME_BY_ID } = require('./src/series'), { identifyAll, identifySure, identifyMameSet } = require('./src/scanner');
const STEAM = new Map(SERIES.flatMap((s) => s.games.flatMap((g) => (g.steam || []).map((id) => [String(id), `${s.id}/${g.id}`]))));
// ES-DE's names for consoles, where The Vault has others
const SYS = { psx: 'ps1', megadrive: 'genesis', megadrivejp: 'genesis', sfc: 'snes', snesna: 'snes', famicom: 'nes', n3ds: '3ds', psvita: 'vita', xbox360: 'x360', sega32x: 's32x', sega32xna: 's32x', gamegear: 'gg', mastersystem: 'sms', dreamcast: 'dc', megacd: 'segacd', pcengine: 'pce', tg16: 'pce', msx2: 'msx', atarijaguar: 'jaguar', mame: 'arcade', fbneo: 'arcade', fba: 'arcade' };
const FROM = { psn: ['ps5', 'ps4', 'ps3', 'vita'], xbox: ['pc', 'xsx', 'xone', 'x360', 'xbox'] };
const text = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : ''), num = (v) => (Number.isFinite(v) && v > 0 ? v : 0), pic = (v) => (/^(https:|file:)/i.test(text(v, 4000)) ? text(v, 4000) : '');
const low = (s) => String(s).toLowerCase(), base = (p) => path.basename(String(p).replace(/\//g, '\\'));
const spec = (p) => (!p ? null : p.type === 'steam' && /^\d+$/.test(String(p.id)) ? { type: 'steam', id: String(p.id) } : p.type === 'rom' && typeof p.id === 'string' ? { type: 'rom', id: p.id } : p.type === 'local' && typeof p.root === 'string' ? { type: 'local', root: p.root } : null);

/** Which game of a series this is, and on what: ['fh/fh5', 'pc'] */
function which(g) {
  for (const k of g.keys) { const id = k.startsWith('steam:') && STEAM.get(k.slice(6)); if (id) return [id, 'pc']; }
  const on = g.sys ? [Object.prototype.hasOwnProperty.call(SYS, g.sys) ? SYS[g.sys] : g.sys] : FROM[g.source] || ['pc'];
  if (on[0] === 'arcade') { const id = identifyMameSet(base(g.keys[0]).replace(/\.\w+$/, '')); if (id) return [id, 'arcade']; }
  // A shortcut's name can be vague ("Need for Speed Hot Pursuit"), where the folder isn't ("NFS III")
  const at = !g.sys && g.keys.find((k) => k.startsWith('local:')), dir = at && base(at.slice(6).replace(/[\\/]+$/, ''));
  if (dir && !/trilogy|collection|anthology|compilation/i.test(dir)) { const id = identifySure(dir, 'pc'); if (id && !(GAME_BY_ID[id].hosts || []).length && identifyAll(g.name, 'pc').some((x) => x.split('/')[0] === id.split('/')[0]) && (g.pc || GAME_BY_ID[id].platforms.includes('pc'))) return [id, 'pc']; }
  for (const p of on) { const id = identifyAll(g.name, p).find((k) => GAME_BY_ID[k].platforms.includes(p)); if (id) return [id, p]; }
  // It isn't out for the PC, but it's on this one all the same: some games get here in other ways
  if (!g.sys && g.pc) { const id = identifyAll(g.name, 'pc')[0]; if (id) return [id, 'pc']; }
  return null;
}

module.exports = (file) => {
  let kept = null;
  const list = () => { if (!kept) { try { kept = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet */ } if (!Array.isArray(kept)) kept = []; } return kept; };
  const at = (h) => 'lodestar:' + h.keys[0], steamOf = (h) => h.keys.filter((k) => k.startsWith('steam:')).map((k) => k.slice(6));
  /** A game a scan of the Series tab found as well */
  const covers = (v, h) => v.gameId === h.id && ((v.steam && steamOf(h).includes(String(v.steam.appid)) && h.play.type === 'steam') || (v.xbox && /xbox/i.test(h.from))
    || (h.play.type === 'local' && low(v.path).startsWith(low(h.play.root).replace(/[\\/]+$/, '') + '\\')) || (h.play.type === 'rom' && v.platform === h.platform && low(base(v.path)) === low(base(h.play.id))));
  return {
    take(all) {
      const next = (Array.isArray(all) ? all : []).slice(0, 20000).map((g) => ({ keys: (Array.isArray(g && g.keys) ? g.keys : []).map((k) => text(k, 1000)).filter(Boolean), name: text(g && g.name), from: text(g && g.from), source: text(g && g.source, 20), sys: text(g && g.sys, 40), play: spec(g && g.play), pc: !!(g && g.pc && spec(g.play)), last: num(g && g.last), secs: num(g && g.secs), cover: pic(g && g.cover), hero: pic(g && g.hero) }))
        .filter((g) => g.keys.length && g.name && g.source !== 'ra').map((g) => { const w = which(g); return w && { ...g, id: w[0], platform: w[1] }; }).filter(Boolean);
      const s = JSON.stringify(next); if (s === JSON.stringify(list())) return false;
      kept = next;
      try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.new', s); fs.renameSync(file + '.new', file); } catch { /* then it's in memory only */ }
      return true;
    },
    /** What a scan found, put right: without Steam games that are gone since then, and with everything it missed. */
    join(matched, hidden) {
      const gone = new Set(list().filter((h) => !h.pc).flatMap(steamOf)), left = matched.filter((v) => !(v.steam && gone.has(String(v.steam.appid))));
      return [...left, ...list().filter((h) => h.pc && !hidden(at(h)) && !left.some((v) => covers(v, h))).map((h) => ({ path: at(h), gameId: h.id, platform: h.platform, guess: false, lode: { name: h.name, from: h.from } }))];
    },
    /** The games you have that aren't on this PC: { 'fh/fh6': [{ from, name, path when it can be installed from here }] } */
    owned() { const out = {}; for (const h of list()) if (!h.pc) (out[h.id] = out[h.id] || []).push({ from: h.from, name: h.name, platform: h.platform, ...(h.play && h.play.type === 'steam' ? { path: at(h) } : {}) }); return out; },
    played() { const out = {}; for (const h of list()) if (h.last || h.secs) { const p = out[h.id] = out[h.id] || { last: 0, secs: 0 }; p.last = Math.max(p.last, h.last); p.secs = Math.max(p.secs, h.secs); } return out; },
    arts() { const out = {}; for (const h of [...list()].sort((a, b) => !!a.sys - !!b.sys)) if (h.cover || h.hero) { const a = out[h.id] = out[h.id] || {}; if (h.cover && !a.cover) { a.cover = h.cover; if (h.sys) a.rom = true; } if (h.hero && !a.hero) a.hero = h.hero; } return out; },
    playOf(p) { const h = list().find((x) => at(x) === p); return h ? h.play : null; },
  };
};
