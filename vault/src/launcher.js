'use strict';
// Builds the command line for a game version and starts it.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { EMULATORS, PLATFORMS } = require('./platforms');
const { GAME_BY_ID } = require('./series');

// Split an argument template into tokens, honouring double quotes.
function tokenize(template) {
  const out = [];
  let cur = '', inQ = false, has = false;
  for (const ch of template) {
    if (ch === '"') { inQ = !inQ; has = true; continue; }
    if (!inQ && /\s/.test(ch)) { if (has || cur) out.push(cur); cur = ''; has = false; continue; }
    cur += ch; has = true;
  }
  if (has || cur) out.push(cur);
  return out;
}

function fill(token, vars) {
  return token.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}

// The emulator, arguments and core a platform uses, after the user's settings.
function platformSetup(platform, config) {
  const plat = PLATFORMS[platform];
  const user = (config.platforms && config.platforms[platform]) || {};
  const emuId = user.emulator || plat.emu;
  const emu = EMULATORS[emuId];
  return {
    emuId,
    args: user.args || plat.args || (emu ? emu.args : ''),
    core: user.core || plat.core || '',
    exe: emuId ? (config.emulators || {})[emuId] : null,
  };
}

// The base game WAD a Doom add-on runs on top of, from the user's library.
function findIwad(v, versions) {
  const game = GAME_BY_ID[v.gameId];
  if (!game || !game.requires) return null;
  const key = `${game.series}/${game.requires}`;
  const wads = (versions || []).filter(x => x.gameId === key && x.platform === 'doomwad' && fs.existsSync(x.path));
  // Prefer the full game over the shareware doom1.wad.
  wads.sort((a, b) => (/doom1\.wad$/i.test(a.path) ? 1 : 0) - (/doom1\.wad$/i.test(b.path) ? 1 : 0));
  return wads[0] ? wads[0].path : null;
}

// Is this version ready to play? Returns { ok, problem }.
function checkVersion(v, config, versions) {
  if (v.steam || v.xbox) return { ok: true };
  if (v.platform === 'pc') return fs.existsSync(v.path) ? { ok: true } : { ok: false, problem: 'File is missing' };
  if (!fs.existsSync(v.path)) return { ok: false, problem: 'File is missing' };
  const s = platformSetup(v.platform, config);
  if (!s.emuId) return { ok: false, problem: 'No emulator chosen' };
  if (!s.exe || !fs.existsSync(s.exe)) return { ok: false, problem: `${EMULATORS[s.emuId].name} not set up` };
  if (/\{iwad\}/.test(s.args) && !findIwad(v, versions)) {
    const base = GAME_BY_ID[GAME_BY_ID[v.gameId].series + '/' + GAME_BY_ID[v.gameId].requires];
    return { ok: false, problem: `Needs ${base.title}'s WAD in your library` };
  }
  if (s.emuId === 'retroarch' && /\{core\}/.test(s.args)) {
    const corePath = path.join(path.dirname(s.exe), 'cores', s.core);
    if (!fs.existsSync(corePath)) return { ok: false, problem: `RetroArch core missing: ${s.core}` };
  }
  return { ok: true };
}

function buildCommand(v, config, versions) {
  if (v.xbox) return { exe: 'explorer.exe', args: [`shell:AppsFolder\\${v.xbox.aumid}`], cwd: undefined };
  if (v.platform === 'pc') return { exe: v.path, args: [], cwd: path.dirname(v.path) };
  const s = platformSetup(v.platform, config);
  const vars = {
    rom: v.path,
    romdir: v.romdir || path.dirname(v.path),
    romname: path.basename(v.path, path.extname(v.path)),
    setname: v.setname || path.basename(v.path, path.extname(v.path)).toLowerCase(),
    core: s.core,
    iwad: findIwad(v, versions) || '',
    emudir: path.dirname(s.exe || ''),
  };
  return { exe: s.exe, args: tokenize(s.args).map(t => fill(t, vars)), cwd: path.dirname(s.exe) };
}

// Start a version. `openExternal` handles steam:// links.
async function launch(v, config, versions, openExternal) {
  if (v.steam) { await openExternal(v.path); return { ok: true }; }
  const check = checkVersion(v, config, versions);
  if (!check.ok) return check;
  const cmd = buildCommand(v, config, versions);
  return await new Promise((resolve) => {
    try {
      const child = spawn(cmd.exe, cmd.args, { cwd: cmd.cwd, detached: true, stdio: 'ignore', windowsHide: false });
      child.once('error', (e) => resolve({ ok: false, problem: e.message }));
      child.once('spawn', () => { child.unref(); resolve({ ok: true, pid: child.pid }); });
    } catch (e) {
      resolve({ ok: false, problem: e.message });
    }
  });
}

module.exports = { tokenize, fill, platformSetup, findIwad, checkVersion, buildCommand, launch };
