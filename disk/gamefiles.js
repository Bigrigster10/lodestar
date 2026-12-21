'use strict';
/*
  The files an emulator keeps next to a game: its App ID, the list of achievements, and the folder it saves in. main.js
  reads the games in your folders with these, and the helper process (games.js) the ones Lodestar finds by itself.
  `stumble` hears of every file that is there but couldn't be read just now.
*/
const fs = require('fs');
const path = require('path');
const { EMU_INIS } = require('./roots');

const NOT_THERE = /^(ENOENT|ENOTDIR|EISDIR|EACCES|EPERM|ELOOP|ENAMETOOLONG|EINVAL)$/;
// 480 is Steam's test app, which other games borrow. Numbers from 2^31 on belong to non-Steam shortcuts, not to games.
const APP = /^[1-9]\d{0,9}$/;
const isApp = (id) => APP.test(id) && id !== '480' && Number(id) < 2 ** 31;

module.exports = (onStumble = () => {}) => {
  const stumble = (e) => { if (!NOT_THERE.test(e.code)) onStumble(e); };
  const rt = (p) => { try { return fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '').trim(); } catch (e) { stumble(e); return null; } };
  const rj = (p) => { const t = rt(p); if (!t) return null; try { return JSON.parse(t); } catch { return null; } };
  const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch (e) { stumble(e); return false; } };
  const dirOk = (p) => { try { return fs.statSync(p).isDirectory(); } catch (e) { stumble(e); return false; } };

  /** The App ID in a folder: { appId, from } or null. It's in steam_appid.txt, or AppId= in the emulator's .ini. */
  function appIdIn(dir) {
    for (const f of [['steam_settings', 'steam_appid.txt'], ['steam_appid.txt']]) {
      const v = (rt(path.join(dir, ...f)) || '').replace(/\0/g, '').trim();   // some programs leave a zero byte behind it
      if (isApp(v)) return { appId: v, from: f.join('/') };
    }
    // known emulator configs first, then any other small .ini next to the Steam DLL
    let inis = [];
    try { inis = fs.readdirSync(dir).filter((f) => /\.ini$/i.test(f)); } catch (e) { stumble(e); }
    const rank = (f) => { const i = EMU_INIS.indexOf(f.toLowerCase()); return i < 0 ? 99 : i; };
    for (const f of inis.sort((a, b) => rank(a) - rank(b)).slice(0, 15)) {
      const p = path.join(dir, f);
      try { if (fs.statSync(p).size > 65536) continue; } catch { continue; }
      const t = rt(p) || '';
      // A game that borrows 480 can have its own number next to it.
      for (const key of ['real_?app_?id', 'app_?id|steam_?app_?id|gameid']) {
        for (const m of t.matchAll(new RegExp(`^\\s*(?:${key})\\s*=\\s*"?(\\d{3,10})"?`, 'gim'))) if (isApp(m[1])) return { appId: m[1], from: path.basename(p) };
      }
    }
    return null;
  }

  // Names can come in every language at once, next to the name of the text itself ("token").
  const english = (v) => {
    if (v && typeof v === 'object') v = v.english || Object.entries(v).filter(([k, x]) => k !== 'token' && typeof x === 'string' && x).map(([, x]) => x)[0];
    return typeof v === 'string' || typeof v === 'number' ? String(v) : '';
  };
  /** The achievements in steam_settings, always written the same way, or null: [{ name, displayName, description, hidden, icon, icongray }] */
  function definitions(root) {
    const list = rj(path.join(root, 'steam_settings', 'achievements.json'));
    const defs = (Array.isArray(list) ? list : []).filter((d) => d && typeof d === 'object' && (typeof d.name === 'string' || typeof d.name === 'number') && d.name !== '')
      .map((d) => ({ name: String(d.name), displayName: english(d.displayName), description: english(d.description), hidden: d.hidden === true || String(d.hidden) === '1',
        icon: english(d.icon) || null, icongray: english(d.icongray) || english(d.icon_gray) || null }));
    return defs.length ? defs : null;
  }

  /** The folders a game was told to save in. */
  function saveFolders(root) {
    const ss = path.join(root, 'steam_settings'), out = [];
    // Goldberg: local_save.txt (path relative to the game DLL)
    for (const f of [path.join(root, 'local_save.txt'), path.join(ss, 'local_save.txt')]) {
      const v = rt(f);
      if (v) out.push(path.resolve(path.dirname(f), v));
    }
    // gbe_fork: [user::saves] local_save_path in configs.user.ini
    const ini = rt(path.join(ss, 'configs.user.ini'));
    const m = ini && ini.match(/^\s*local_save_path\s*=\s*(.+)$/m);
    if (m) out.push(path.resolve(root, m[1].trim()));
    return out;
  }

  return { stumble, rt, rj, isFile, dirOk, appIdIn, definitions, saveFolders };
};
