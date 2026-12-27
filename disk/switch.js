/* The Switch games of Citron and the emulators that come from the same place (Eden, yuzu, Suyu, Sudachi). They all keep the folders your games are
   in, and how long you played, in the same files, so that's where Lodestar looks. Nothing of theirs is ever changed, and no keys are read:
   a game's number is taken from the name of its file or from the list of files at the start of it. */
const fsp = require('fs').promises, path = require('path');
const low = (s) => String(s).toLowerCase(), NAMES = { citron: 'Citron', eden: 'Eden', yuzu: 'yuzu', suyu: 'Suyu', sudachi: 'Sudachi' };
const kind = (exe) => { const m = path.basename(String(exe || '')).match(/^(\w+)\.exe$/i); return m && Object.prototype.hasOwnProperty.call(NAMES, low(m[1])) ? low(m[1]) : ''; };
const STARTED = ['HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\Shell\\MuiCache', 'HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\AppCompatFlags\\Compatibility Assistant\\Store'];
const isGame = (id) => !(parseInt(id.slice(-4), 16) & 0x1fff);   // updates and extras count up from their game's number
/** How Qt writes a text into its settings */
const plain = (s) => s.trim().replace(/^"(.*)"$/, '$1').replace(/\\x([0-9a-f]{1,4})|\\(.)/gi, (m, x, c) => (x ? String.fromCharCode(parseInt(x, 16)) : c));
const nameOf = (file) => {
  let n = path.basename(file, path.extname(file)).replace(/\s*[[({][^\])}]*[\])}]/g, ' ').replace(/_/g, ' ');
  if (!/\s/.test(n.trim())) n = n.replace(/\./g, ' ');
  return n.replace(/\s+v\d+(\.\d+)+\s*$/i, '').replace(/\s+/g, ' ').trim();
};

module.exports = ({ home, env, reach, match, exec }) => {
  const is = async (p, what = 'isFile') => { try { return (await reach(p)) && (await fsp.stat(p))[what](); } catch { return false; } };
  const list = async (d) => { try { return await fsp.readdir(d, { withFileTypes: true }); } catch { return []; } };
  /** Where these emulators are: the one you chose, those Windows remembers having started, and the usual places. */
  async function programs(picked, app) {
    const out = [picked], pretend = env.LODESTAR_STEAM_DIR && !env.LODESTAR_PC_LISTS;   // a test with a pretend Steam never looks at the real PC (as in lists.js)
    const keys = await Promise.all((pretend ? [] : STARTED).map((k) => new Promise((res) => exec('reg', ['query', k], { windowsHide: true, timeout: 5000, maxBuffer: 1 << 25 }, (err, t) => res(err ? '' : String(t))))));
    for (const l of keys.join('\n').split(/\r?\n/)) { const m = l.match(/^\s+(.+?\.exe)(?:\.\w+)?\s+REG_/i); if (m) out.push(m[1]); }
    for (const n of Object.keys(NAMES)) {
      out.push(...[env.LOCALAPPDATA, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs'), home].filter(Boolean).map((d) => path.join(d, n, n + '.exe')));
      if (app && await reach(app)) out.push(await match(path.join(app, 'Emulators', n + '*', n + '.exe')));
    }
    const seen = new Set();
    return out.filter((p) => p && kind(p) && path.isAbsolute(p) && !seen.has(low(p)) && seen.add(low(p)));
  }
  /** The number in the list of files an .nsp starts with (its ticket is called after it) */
  async function ticket(file) {
    let h; try { h = await fsp.open(file, 'r'); const b = Buffer.alloc(65536), { bytesRead } = await h.read(b, 0, b.length, 0); const m = bytesRead > 16 && b.toString('latin1', 0, 4) === 'PFS0' && b.toString('latin1', 16, bytesRead).match(/(?:^|\0)(01[0-9a-f]{14})[0-9a-f]{16}\.tik/i); return m ? m[1] : ''; } catch { return ''; } finally { if (h) await h.close().catch(() => {}); }
  }
  async function gamesIn(root, deep, times, out) {
    const into = async (d, depth) => {
      for (const e of await list(d)) {
        const file = path.join(d, e.name);
        if (e.isDirectory()) { if (deep && depth < 6) await into(file, depth + 1); continue; }
        if (!/\.(nsp|xci|nro)$/i.test(e.name)) continue;
        const id = ((e.name.match(/(?:^|[^0-9a-f])(01[0-9a-f]{14})(?![0-9a-f])/i) || [])[1] || (/\.nsp$/i.test(e.name) ? await ticket(file) : '')).toUpperCase();
        if (id ? !isGame(id) : /\[(upd|dlc|update)\b|\[v[1-9]\d*\]/i.test(e.name)) continue;
        const key = id || e.name, name = nameOf(file) || e.name;
        if (!out.has(key)) out.set(key, { key, file, name, secs: times.get(id) || 0 });
      }
    };
    await into(root, 0);
  }
  async function look(exe, was) {
    const n = kind(exe), own = path.join(path.dirname(exe), 'user'), user = (await is(own, 'isDirectory')) ? own : path.join(env.APPDATA || home, n);
    let ini = ''; try { ini = await fsp.readFile(path.join(user, 'config', 'qt-config.ini'), 'utf8'); } catch { return null; }
    const dirs = new Map(), times = new Map(), out = new Map();
    for (const [, i, k, v] of ini.matchAll(/^Paths\\gamedirs\\(\d+)\\(path|deep_scan)=(.*)$/gm)) { if (!dirs.has(i)) dirs.set(i, {}); dirs.get(i)[k] = plain(v); }
    for (const e of await list(path.join(user, 'play_time'))) if (/\.bin$/i.test(e.name)) {
      let b; try { b = await fsp.readFile(path.join(user, 'play_time', e.name)); } catch { continue; }
      for (let i = 0; i + 16 <= b.length && i < 1 << 20; i += 16) { const id = b.readBigUInt64LE(i).toString(16).toUpperCase().padStart(16, '0'); times.set(id, (times.get(id) || 0) + Number(b.readBigUInt64LE(i + 8))); }
    }
    for (const { path: p = '', deep_scan: deep } of dirs.values()) {
      if (!path.isAbsolute(p)) continue;   // SDMC, UserNAND, SysNAND: what's installed inside of the emulator
      const root = path.resolve(p);
      if (await reach(root)) await gamesIn(root, deep === 'true', times, out);
      else for (const g of was.filter((x) => low(x.file).startsWith(low(root)))) if (!out.has(g.key)) out.set(g.key, g);   // a drive that isn't answering doesn't mean the games are gone
    }
    return { name: NAMES[n], exe, games: [...out.values()] };
  }
  return {
    kind,
    /** { name, exe, games: [{ key, file, name, secs }] }, or null. `old`: what it was last time. */
    async find(picked, app, old) {
      let best = null; const was = (old && old.games) || [];
      if (old && !(await reach(old.exe))) return old;
      // The one from last time is enough: looking for others takes Windows a few seconds
      if (old && was.length && !(picked && low(picked) !== low(old.exe)) && await is(old.exe)) { const s = await look(old.exe, was); if (s && s.games.length) return s; }
      for (const p of await programs(picked, app)) {
        if (!(await is(p))) continue;
        const s = await look(p, was); if (!s) continue;
        if (!best || s.games.length > best.games.length) best = s;
        if (picked && low(p) === low(picked)) break;
      }
      return best;
    },
  };
};
