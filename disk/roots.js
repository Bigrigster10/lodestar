'use strict';
// The searches through many folders: for games in a library folder (walkRoots), and for saved progress (walkSaves).
const fsp = require('fs/promises');
const path = require('path');

// ---- folders below a game library that hold emulator or Steam files ("game roots")
const EMU_INIS = ['steamconfig.ini', 'steam_emu.ini', 'smartsteamemu.ini', 'ali213.ini', 'onlinefix.ini', '3dmgame.ini', 'cream_api.ini', 'creamapi.ini', 'codex.ini', 'steam_api.ini'];
// Unreal games keep steam_api64.dll 6 folders deep (Engine\Binaries\ThirdParty\Steamworks\SteamvNNN\Win64),
// plus your library folder and a download folder on top. Folders that only hold game data are skipped.
const ROOT_DEPTH = 9;
const SKIP_DIRS = /^(steam_settings|node_modules|\.git|paks|movies|streamingassets|shaders?|shadercache|logs|saved|localization|__pycache__|cache|crashreportclient|mono|monobleedingedge|resources|data|audio|sounds?|music|textures|videos?)$/i;
const isRoot = (names) => names.has('steam_settings') || names.has('steam_appid.txt') || EMU_INIS.some((f) => names.has(f))
  || names.has('steam_api64.dll') || names.has('steam_api.dll');

/**
 * Reads folders in the background, 8 at a time, and reports (folders read, roots found) after each. A folder that can't
 * be read just then is skipped, so the roots `known` from before stay as long as their folder is there.
 */
async function walkRoots(dir, onProg, known = []) {
  const out = [], queue = [[dir, ROOT_DEPTH]];
  let seen = 0, active = 0;
  await new Promise((done) => {
    const next = () => {
      if (!queue.length && !active) return done();
      while (active < 8 && queue.length) {
        const [d, depth] = queue.shift();
        active++;
        fsp.readdir(d, { withFileTypes: true }).then((entries) => {
          if (isRoot(new Set(entries.map((e) => e.name.toLowerCase())))) out.push(d);
          if (depth > 0) for (const e of entries) if (e.isDirectory() && !SKIP_DIRS.test(e.name)) queue.push([path.join(d, e.name), depth - 1]);
        }, () => {}).finally(() => { active--; seen++; if (onProg) onProg(seen, out.length); next(); });
      }
    };
    next();
  });
  const found = new Set(out);
  for (const d of known) {
    if (found.has(d)) continue;
    const there = await fsp.stat(d).then((s) => s.isDirectory(), (e) => e.code !== 'ENOENT' && e.code !== 'ENOTDIR');
    if (there) out.push(d);
  }
  return out.sort();
}

// ---- saved progress in places only its emulator knows: every achievements.json or .ini, up to 5 folders deep
const SAVE_SKIP = /^(cache|code cache|gpucache|crashpad|temp|tmp|packages|microsoft|google|mozilla|discord|npm|node_modules|nvidia|nvidia corporation|intel|amd|jetbrains|slack|spotify|python|pip|programs)$/i;

/**
 * Looks through folders one level after the other, 8 at a time, and gives up after `ms`. What they hold is put together in
 * the order of the folders, so the list always comes out the same. `whole` is false when it didn't get everywhere.
 */
async function walkSaves(roots, ms = 15000) {
  const files = [], until = Date.now() + ms;
  let level = roots, whole = true;
  for (let depth = 4; level.length; depth--) {
    const held = new Array(level.length);
    let i = 0;
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (i < level.length) {
        if (Date.now() > until) { whole = false; return; }
        const at = i++, dir = level[at], here = [], below = [];
        let entries;
        try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
        for (const e of entries) {
          if (e.isFile()) { if (/^achievements\.(json|ini)$/i.test(e.name)) here.push(path.join(dir, e.name)); }
          else if (depth > 0 && e.isDirectory() && !SAVE_SKIP.test(e.name)) below.push(path.join(dir, e.name));
        }
        held[at] = { here, below };
      }
    }));
    level = [];
    for (const h of held) if (h) { files.push(...h.here); for (const d of h.below) level.push(d); }
  }
  return { files, whole };
}

module.exports = { walkRoots, walkSaves, isRoot, EMU_INIS, SKIP_DIRS, ROOT_DEPTH };
