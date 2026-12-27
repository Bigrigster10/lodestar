'use strict';
// Finds games from every series on disk: ROMs, disc images, DOS/Windows installs and Steam games.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { execFile } = require('child_process');
const { EMULATORS } = require('./platforms');
const { SERIES, SERIES_BY_ID, GAME_BY_ID } = require('./series');

// ---------- Title matching ----------

// Lower-case words separated by single spaces, with a space at each end so rules can match
// whole words. Run-together names are split: "ForzaHorizon5" -> "forza horizon 5".
function normalize(s) {
  return ' ' + String(s)
    .replace(/\[[^\]]*\]/g, ' ')        // [!], [b1] etc.
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-z])/g, '$1 $2')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[Δδ]/g, ' delta ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ').trim() + ' ';
}

// Series whose name pattern appears in this text.
function seriesFor(name) {
  const n = normalize(name);
  return SERIES.filter(s => s.gate.test(n));
}
const looksLikeGame = (name) => seriesFor(name).length > 0;

// Every (series, game) reading of a name on a platform. Returns game keys like "mk/mk2".
// Unofficial PC versions have names of their own: { 'spirited drive': 'nfs/tnfs' }. Azimuth runs several games, so its name says nothing
const bare = (s) => normalize(s).replace(/ (v|x|win|windows|setup|port|pc|native)(?= )/g, ' ').replace(/[^a-z]+/g, '');
const FAN = new Map(SERIES.flatMap((s) => s.games.flatMap((g) => (g.fan || []).filter((n) => n !== 'Azimuth').map((n) => [bare(n), `${s.id}/${g.id}`]))));
/** The game this can only mean, or null when it's a guess: the last rule of a series takes what is left. */
function identifySure(name, platform) {
  for (const s of seriesFor(name)) {
    let n = normalize(name);
    if (s.prepare) n = s.prepare(n);
    const at = s.rules.findIndex(([re]) => re.test(n));
    if (at >= 0 && at < s.rules.length - 1) { const [, id] = s.rules[at]; return `${s.id}/${typeof id === 'function' ? id(platform) : id}`; }
  }
  return null;
}
function identifyAll(name, platform) {
  const out = platform === 'pc' && FAN.has(bare(name)) ? [FAN.get(bare(name))] : [];
  for (const s of seriesFor(name)) {
    let n = normalize(name);
    if (s.prepare) n = s.prepare(n);
    for (const [re, id] of s.rules) {
      if (re.test(n)) { out.push(`${s.id}/${typeof id === 'function' ? id(platform) : id}`); break; }
    }
  }
  return out;
}
// Best reading: one that was released on this platform, else the first.
function identifyTitle(name, platform) {
  const all = identifyAll(name, platform);
  return all.find(k => GAME_BY_ID[k].platforms.includes(platform) || (platform === 'pc' && GAME_BY_ID[k].fan)) || all[0] || null;
}

function identifyMameSet(base) {
  const b = base.toLowerCase();
  for (const s of SERIES) if (s.mame) { const id = s.mame(b); if (id) return `${s.id}/${id}`; }
  return null;
}

// Files recognised by exact name (Doom WADs).
function identifyByFileName(fileName) {
  const f = fileName.toLowerCase();
  for (const s of SERIES) for (const [re, id] of (s.files || [])) if (re.test(f)) return `${s.id}/${id}`;
  return null;
}

// ---------- Platform detection ----------

const EXT_PLATFORMS = {
  '.sfc': ['snes'], '.smc': ['snes'], '.fig': ['snes'],
  '.md': ['genesis'], '.gen': ['genesis'], '.smd': ['genesis'],
  '.32x': ['s32x'], '.sms': ['sms'], '.gg': ['gg'],
  '.gb': ['gb'], '.gbc': ['gbc'], '.gba': ['gba'], '.nds': ['nds'],
  '.n64': ['n64'], '.z64': ['n64'], '.v64': ['n64'],
  '.adf': ['amiga'], '.hdf': ['amiga'], '.ipf': ['amiga'], '.lha': ['amiga'],
  '.gdi': ['dc'], '.cdi': ['dc'],
  '.rvz': ['gc', 'wii'], '.gcz': ['gc', 'wii'], '.wia': ['gc', 'wii'], '.wbfs': ['wii'], '.gcm': ['gc'],
  '.cso': ['psp', 'ps2'], '.pbp': ['ps1', 'psp'],
  '.xiso': ['xbox', 'x360'], '.xex': ['x360'],
  '.vpk': ['vita'],
  '.3ds': ['3ds'], '.cia': ['3ds'], '.cci': ['3ds'], '.3dsx': ['3ds'],
  '.nes': ['nes'], '.mx1': ['msx'], '.mx2': ['msx'], '.pce': ['pce'],
  '.wua': ['wiiu'], '.wux': ['wiiu'], '.rpx': ['wiiu'],
  '.j64': ['jaguar'], '.jag': ['jaguar'],
  '.chd': ['ps1', 'ps2', 'saturn', 'segacd', 'dc', '3do', 'arcade'],
  '.iso': ['ps2', 'ps1', 'gc', 'wii', 'xbox', 'x360', 'psp', 'ps3', 'saturn', 'segacd', '3do'],
  '.cue': ['ps1', 'saturn', 'segacd', 'ps2', '3do'],
  '.bin': ['ps1', 'saturn', 'segacd', 'genesis', 'ps2', '3do'],
  '.img': ['ps1', 'saturn', 'segacd'],
  '.m3u': ['ps1', 'saturn', 'segacd', 'ps2', 'dc'],
  '.wad': [],
  '.zip': [], '.7z': [],
  '.exe': [], '.com': [], '.bat': [],
};

// Folder names that say which platform a file belongs to.
const HINTS = [
  [/^(mame|arcade|fba|fbneo|finalburn.*)$/, 'arcade'],
  [/^(nes|famicom|nintendo - nintendo entertainment system)$/, 'nes'],
  [/^(msx|msx ?2|microsoft - msx2?)$/, 'msx'],
  [/^(pce|pc ?engine|turbografx(-| )?16|tg16|nec - pc engine.*)$/, 'pce'],
  [/^(wiiu|wii ?u|nintendo - wii u)$/, 'wiiu'],
  [/^(snes|sfc|super ?nintendo.*|super ?famicom|nintendo - super nintendo.*)$/, 'snes'],
  [/^(genesis|mega ?drive|megadrive|md|sega genesis|sega - mega drive.*)$/, 'genesis'],
  [/^(sega ?cd|mega ?cd|segacd|megacd|sega - mega-cd.*)$/, 'segacd'],
  [/^(32x|sega ?32x|sega - 32x)$/, 's32x'],
  [/^(sms|master ?system|sega master system|sega - master system.*)$/, 'sms'],
  [/^(gg|game ?gear|sega game ?gear|sega - game gear)$/, 'gg'],
  [/^(gb|game ?boy|nintendo - game boy)$/, 'gb'],
  [/^(gbc|game ?boy ?colou?r|nintendo - game boy color)$/, 'gbc'],
  [/^(gba|game ?boy ?advance|nintendo - game boy advance)$/, 'gba'],
  [/^(nds|ds|nintendo ?ds|nintendo - nintendo ds)$/, 'nds'],
  [/^(n64|nintendo ?64|nintendo - nintendo 64)$/, 'n64'],
  [/^(amiga|commodore amiga|whdload)$/, 'amiga'],
  [/^(dos|ms-?dos|dosbox|pc ?dos)$/, 'dos'],
  [/^(saturn|sega ?saturn|sega - saturn)$/, 'saturn'],
  [/^(psx|ps1|psone|playstation ?1?|sony - playstation)$/, 'ps1'],
  [/^(dc|dreamcast|sega ?dreamcast|sega - dreamcast)$/, 'dc'],
  [/^(ps2|playstation ?2|sony - playstation 2)$/, 'ps2'],
  [/^(gc|ngc|gcn|gamecube|game ?cube|nintendo - gamecube)$/, 'gc'],
  [/^(xbox|original xbox|xbox ?og|microsoft - xbox)$/, 'xbox'],
  [/^(psp|playstation ?portable|sony - playstation portable)$/, 'psp'],
  [/^(wii|nintendo ?wii|nintendo - wii)$/, 'wii'],
  [/^(x360|xbox ?360|360|microsoft - xbox 360)$/, 'x360'],
  [/^(ps3|playstation ?3|sony - playstation 3)$/, 'ps3'],
  [/^(vita|ps ?vita|psvita|sony - playstation vita)$/, 'vita'],
  [/^(3ds|nintendo ?3ds|nintendo - nintendo 3ds)$/, '3ds'],
  [/^(jaguar|atari ?jaguar|atari - jaguar)$/, 'jaguar'],
  [/^(3do|panasonic ?3do|the 3do company - 3do)$/, '3do'],
  [/^(pc|windows|steam|gog)$/, 'pc'],
];

function platformHint(filePath) {
  const parts = filePath.split(/[\\/]/).slice(0, -1).reverse();
  for (const part of parts) {
    const p = part.toLowerCase().trim();
    for (const [re, plat] of HINTS) if (re.test(p)) return plat;
  }
  return null;
}

async function readAt(fd, pos, len) {
  const buf = Buffer.alloc(len);
  const { bytesRead } = await fd.read(buf, 0, len, pos);
  return buf.subarray(0, bytesRead);
}

// Look inside a disc image for its console's signature.
async function sniffDisc(file) {
  let fd;
  try {
    fd = await fsp.open(file, 'r');
    const size = (await fd.stat()).size;
    const head = await readAt(fd, 0, 0x40);
    if (head.length >= 0x20) {
      if (head.readUInt32BE(0x1c) === 0xc2339f3d) return ['gc'];
      if (head.readUInt32BE(0x18) === 0x5d1c9ea3) return ['wii'];
    }
    // 3DO Opera file system: record type 1 followed by five 0x5A sync bytes.
    if (head[0] === 1 && head.subarray(1, 6).every(b => b === 0x5a)) return ['3do'];
    const h = head.toString('latin1');
    if (/SEGA SEGASATURN/.test(h)) return ['saturn'];
    if (/SEGADISCSYSTEM/.test(h)) return ['segacd'];
    if (/SEGA SEGAKATANA/.test(h)) return ['dc'];
    // ISO 9660 primary volume descriptor: cooked (2048) and raw (2352) sectors.
    for (const pvd of [0x8000, 0x9318, 0x9310]) {
      const b = await readAt(fd, pvd, 48);
      if (b.toString('latin1', 1, 6) === 'CD001') {
        const sys = b.toString('latin1', 8, 40).trim();
        if (/PSP GAME/.test(sys)) return ['psp'];
        if (/PS3VOLUME/.test(sys)) return ['ps3'];
        if (/PLAYSTATION/.test(sys)) return size > 800 * 1024 * 1024 ? ['ps2', 'ps1'] : ['ps1', 'ps2'];
        break;
      }
    }
    // Xbox / Xbox 360 game partitions (trimmed XISO, XGD1, XGD2, XGD3).
    for (const off of [0, 0x18300000, 0xfd90000, 0x2080000]) {
      const b = await readAt(fd, off + 0x10000, 20);
      if (b.toString('latin1') === 'MICROSOFT*XBOX*MEDIA') return ['xbox', 'x360'];
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd) await fd.close();
  }
}

// List file names inside a zip without extracting it.
async function zipEntries(file) {
  let fd;
  try {
    fd = await fsp.open(file, 'r');
    const size = (await fd.stat()).size;
    const tailLen = Math.min(size, 65557);
    const tail = await readAt(fd, size - tailLen, tailLen);
    const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (eocd < 0) return [];
    const count = tail.readUInt16LE(eocd + 10);
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOff = tail.readUInt32LE(eocd + 16);
    const cd = await readAt(fd, cdOff, cdSize);
    const names = [];
    let p = 0;
    for (let i = 0; i < count && p + 46 <= cd.length; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) break;
      const nLen = cd.readUInt16LE(p + 28), eLen = cd.readUInt16LE(p + 30), cLen = cd.readUInt16LE(p + 32);
      names.push(cd.toString('utf8', p + 46, p + 46 + nLen));
      p += 46 + nLen + eLen + cLen;
    }
    return names;
  } catch {
    return [];
  } finally {
    if (fd) await fd.close();
  }
}

// Windows (PE) vs DOS (MZ only) executable.
async function exeKind(file) {
  let fd;
  try {
    fd = await fsp.open(file, 'r');
    const mz = await readAt(fd, 0, 0x40);
    if (mz.length < 0x40 || mz.toString('latin1', 0, 2) !== 'MZ') return 'dos'; // .com files etc.
    const peOff = mz.readUInt32LE(0x3c);
    const pe = await readAt(fd, peOff, 4);
    return pe.toString('latin1') === 'PE\0\0' ? 'pc' : 'dos';
  } catch {
    return null;
  } finally {
    if (fd) await fd.close();
  }
}

function cueTracks(text) {
  const out = [];
  for (const m of text.matchAll(/FILE\s+"([^"]+)"/gi)) out.push(m[1]);
  return out;
}

const EXE_SKIP = /setup|install|unins|config|setsound|sndsetup|crash|update|redist|vcredist|dxsetup|directx|launcher_|uninstall|patch|readme|eac|easyanticheat|unitycrash|helper/i;

// Work out platform candidates for one file. Returns { cands, sniffed }.
async function platformCandidates(file, ext) {
  if (ext === '.zip') {
    const entries = await zipEntries(file);
    const cands = new Set();
    for (const e of entries) {
      const pe = EXT_PLATFORMS[path.extname(e).toLowerCase()];
      if (pe && pe.length) pe.forEach(x => cands.add(x));
    }
    return { cands: [...cands], sniffed: false };
  }
  if (ext === '.exe' || ext === '.com' || ext === '.bat') {
    if (ext !== '.exe') return { cands: ['dos'], sniffed: true };
    const k = await exeKind(file);
    return { cands: k ? [k] : [], sniffed: true };
  }
  if (['.iso', '.bin', '.img', '.gcm'].includes(ext)) {
    const s = await sniffDisc(file);
    if (s) return { cands: s, sniffed: true };
    // A small .bin with no disc header is a cartridge dump (Genesis / 32X).
    if (ext === '.bin') {
      try {
        if ((await fsp.stat(file)).size < 16 * 1024 * 1024) return { cands: ['genesis', 's32x'], sniffed: false };
      } catch { /* ignore */ }
    }
  }
  if (ext === '.cue') {
    try {
      const tracks = cueTracks(await fsp.readFile(file, 'latin1'));
      if (tracks[0]) {
        const s = await sniffDisc(path.join(path.dirname(file), tracks[0]));
        if (s) return { cands: s, sniffed: true };
      }
    } catch { /* fall through */ }
  }
  return { cands: EXT_PLATFORMS[ext] || [], sniffed: false };
}

// ---------- Scanning ----------

async function walk(dir, depth, out, onProgress) {
  if (depth > 8) return;
  let entries;
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (/^(\$recycle\.bin|system volume information|windows|node_modules|\.git)$/i.test(e.name)) continue;
      // A PS3 game folder (disc dump or installed game) is one game, not many files.
      if (fs.existsSync(path.join(full, 'PS3_GAME')) || fs.existsSync(path.join(full, 'USRDIR', 'EBOOT.BIN'))) {
        out.push({ path: full, ps3dir: true });
        continue;
      }
      await walk(full, depth + 1, out, onProgress);
    } else if (e.isFile()) {
      const ext = path.extname(e.name).toLowerCase();
      if (ext in EXT_PLATFORMS) out.push({ path: full });
    }
    if (onProgress && out.length % 200 === 0) onProgress(out.length);
  }
}

/**
 * Identify one candidate file. Returns
 *   { path, gameId, platform, setname?, guess } on a match ("gameId" is a key like "mk/mk2"),
 *   { path, unmatched: true, suggestion? }     when it looks like a known series but can't be placed,
 *   null                                       when it isn't one of ours at all.
 */
async function identifyFile(item) {
  const file = item.path;
  const base = path.basename(file, path.extname(file));
  const parent = path.basename(path.dirname(file));
  const ext = path.extname(file).toLowerCase();

  if (item.ps3dir) {
    const g = identifyTitle(path.basename(file), 'ps3');
    if (!g) return null;
    return GAME_BY_ID[g].platforms.includes('ps3')
      ? { path: file, gameId: g, platform: 'ps3', guess: false }
      : { path: file, unmatched: true, suggestion: g };
  }

  // Doom WADs by exact file name. Other WADs (mods, maps) are left alone.
  if (ext === '.wad') {
    const g = identifyByFileName(path.basename(file));
    if (!g) return null;
    return { path: file, gameId: g, platform: GAME_BY_ID[g].platforms.includes('doompwad') ? 'doompwad' : 'doomwad', guess: false };
  }

  // MAME sets are recognised by their short names.
  if (ext === '.zip' || ext === '.7z' || ext === '.chd') {
    const set = identifyMameSet(base) || (ext === '.chd' ? identifyMameSet(parent) : null);
    if (set) {
      const setname = ext === '.chd' ? parent.toLowerCase() : base.toLowerCase();
      const romdir = ext === '.chd' ? path.dirname(path.dirname(file)) : path.dirname(file);
      return { path: file, gameId: set, platform: 'arcade', setname, romdir, guess: false };
    }
  }

  const isExe = ext === '.exe' || ext === '.com' || ext === '.bat';
  if (isExe && EXE_SKIP.test(base)) return null;

  // Use the file name, or the folder name for generic names like "track 01.bin" or "speed.exe".
  let titleSource = null;
  if (looksLikeGame(base)) titleSource = base;
  else if (looksLikeGame(parent)) titleSource = parent;
  if (!titleSource) return null;

  const { cands, sniffed } = await platformCandidates(file, ext);
  const hint = platformHint(file);
  let order = cands.slice();
  if (hint && (order.length === 0 || order.includes(hint)) && !(sniffed && order.length === 1)) {
    order = [hint, ...order.filter(c => c !== hint)];
  }
  if (order.length === 0 && hint) order = [hint];

  const valid = [];
  let suggestion = null;
  for (const p of order) {
    const readings = identifyAll(titleSource, p);
    // A folder name can be more specific than the file name ("Shift 2/speed2.exe").
    if (titleSource === base && looksLikeGame(parent)) readings.push(...identifyAll(parent, p));
    for (const g of readings) {
      suggestion = suggestion || g;
      if (GAME_BY_ID[g].platforms.includes(p) && !valid.some(v => v.g === g && v.p === p)) valid.push({ g, p });
    }
  }
  // Executables only count when they clearly belong to a game.
  if (isExe && !valid.length) return null;
  if (!valid.length) return { path: file, unmatched: true, suggestion };
  const first = valid[0];
  const confident = valid.length === 1 || (hint && first.p === hint) || sniffed;
  return { path: file, gameId: first.g, platform: first.p, guess: !confident };
}

// ---------- Steam ----------

async function readText(f) { try { return await fsp.readFile(f, 'utf8'); } catch { return null; } }

const STEAM_IDS = {};
for (const s of SERIES) for (const g of s.games) for (const id of (g.steam || [])) STEAM_IDS[id] = `${s.id}/${g.id}`;
/** What an earlier scan found, with the Steam numbers as they're known today. */
const corrected = (list) => list.map((v) => { const id = v.steam && STEAM_IDS[v.steam.appid]; return id && id !== v.gameId ? { ...v, gameId: id } : v; });

async function scanSteam(steamPath) {
  const found = [];
  if (!steamPath) return found;
  const libs = new Set([steamPath]);
  const vdf = await readText(path.join(steamPath, 'steamapps', 'libraryfolders.vdf'));
  if (vdf) for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libs.add(m[1].replace(/\\\\/g, '\\'));
  for (const lib of libs) {
    const appsDir = path.join(lib, 'steamapps');
    let files = [];
    try { files = await fsp.readdir(appsDir); } catch { continue; }
    for (const f of files) {
      if (!/^appmanifest_\d+\.acf$/.test(f)) continue;
      const acf = await readText(path.join(appsDir, f));
      if (!acf) continue;
      const name = (acf.match(/"name"\s+"([^"]+)"/) || [])[1];
      const appid = (acf.match(/"appid"\s+"(\d+)"/) || [])[1];
      if (!name || !appid || !looksLikeGame(name)) continue;
      // Known Steam app ids first, then the game's name.
      let gameId = STEAM_IDS[appid];
      if (!gameId) {
        const g = identifyTitle(name, 'pc');
        if (g && GAME_BY_ID[g].platforms.includes('pc')) gameId = g;
      }
      if (gameId) found.push({ path: `steam://rungameid/${appid}`, steam: { appid, name }, gameId, platform: 'pc', guess: false });
    }
  }
  return found;
}

// ---------- Xbox app / Microsoft Store ----------

const STORE_NAMES = {};
for (const s of SERIES) for (const [pkg, id] of Object.entries(s.store || {})) STORE_NAMES[pkg.toLowerCase()] = `${s.id}/${id}`;

// Lists installed Store / Game Pass games through PowerShell. Windows only.
const PS_LIST_APPS = "$ErrorActionPreference='SilentlyContinue'; Get-AppxPackage | Where-Object { -not $_.IsFramework -and $_.SignatureKind -eq 'Store' } | ForEach-Object { $m = [xml](Get-Content -LiteralPath (Join-Path $_.InstallLocation 'AppxManifest.xml') -Raw); $a = @($m.Package.Applications.Application)[0]; [pscustomobject]@{ Name = $_.Name; Pfn = $_.PackageFamilyName; Loc = [string]$_.InstallLocation; Disp = [string]$m.Package.Properties.DisplayName; App = [string]$a.Id } } | ConvertTo-Json -Compress";

function scanXboxApps() {
  if (process.platform !== 'win32') return Promise.resolve([]);
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS_LIST_APPS],
      { timeout: 90000, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
        if (err || !stdout.trim()) return resolve([]);
        let list;
        try { list = JSON.parse(stdout); } catch { return resolve([]); }
        if (!Array.isArray(list)) list = [list];
        resolve(matchXboxApps(list));
      });
  });
}

function matchXboxApps(list) {
  const out = [];
  for (const a of list) {
    if (!a || !a.Pfn || !a.App) continue;
    const disp = /^ms-resource:/i.test(a.Disp || '') ? '' : (a.Disp || '');
    let gameId = STORE_NAMES[(a.Name || '').toLowerCase()];
    if (!gameId) {
      // C:\XboxGames\Forza Horizon 5\Content -> "Forza Horizon 5"
      const folder = (a.Loc || '').split(/[\\/]/).filter(x => x && !/^content$/i.test(x)).pop() || '';
      for (const text of [disp, folder]) {
        const g = text && identifyTitle(text, 'pc');
        if (g && GAME_BY_ID[g].platforms.includes('pc')) { gameId = g; break; }
      }
    }
    if (gameId) out.push({ path: `xbox:${a.Pfn}!${a.App}`, xbox: { aumid: `${a.Pfn}!${a.App}`, name: disp || a.Name }, gameId, platform: 'pc', guess: false });
  }
  return out;
}

// ---------- Emulator auto-detection ----------

async function findEmulators(root) {
  const found = {};
  async function rec(dir, depth) {
    if (depth > 4) return;
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { await rec(full, depth + 1); continue; }
      if (!/\.exe$/i.test(e.name) || /unins|setup|updater|crash|nogui/i.test(e.name)) continue;
      for (const [id, emu] of Object.entries(EMULATORS)) {
        if (!found[id] && emu.exe.test(e.name)) found[id] = full;
      }
    }
  }
  if (root) await rec(root, 0);
  return found;
}

// ---------- Full scan ----------

async function scanLibrary({ folders = [], steamPath, overrides = {}, onProgress, xbox = true } = {}) {
  const items = [];
  for (const f of folders) await walk(f, 0, items, onProgress);

  // Skip files that a .cue, .gdi or .m3u already points at.
  const referenced = new Set();
  for (const it of items) {
    const ext = path.extname(it.path).toLowerCase();
    if (ext === '.cue' || ext === '.m3u' || ext === '.gdi') {
      const txt = await readText(it.path) || '';
      const refs = ext === '.cue' ? cueTracks(txt)
        : txt.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => (ext === '.gdi' ? (l.match(/\s"?([^"\s]+\.(bin|raw))"?\s/i) || [])[1] : l)).filter(Boolean);
      for (const r of refs) referenced.add(path.resolve(path.dirname(it.path), r).toLowerCase());
    }
  }

  const matched = [];
  const unmatched = [];
  for (const it of items) {
    if (referenced.has(path.resolve(it.path).toLowerCase())) continue;
    const ov = overrides[it.path];
    if (ov && ov.ignore) continue;
    if (ov && ov.gameId) { matched.push({ path: it.path, gameId: ov.gameId, platform: ov.platform, guess: false, manual: true }); continue; }
    const r = await identifyFile(it);
    if (!r) continue;
    if (r.unmatched) unmatched.push(r); else matched.push(r);
  }
  matched.push(...await scanSteam(steamPath));
  if (xbox) matched.push(...await scanXboxApps());

  // For PC/DOS installs keep one executable per game + platform + folder: the best-named one.
  const seen = new Map();
  const out = [];
  for (const m of matched) {
    if (!/\.(exe|com|bat)$/i.test(m.path)) { out.push(m); continue; }
    const key = `${m.gameId}|${m.platform}|${path.dirname(m.path).toLowerCase()}`;
    const score = (p) => (looksLikeGame(path.basename(p, path.extname(p))) ? 2 : 0) + (/\.exe$/i.test(p) ? 1 : 0);
    const prev = seen.get(key);
    if (!prev) { seen.set(key, m); out.push(m); }
    else if (score(m.path) > score(prev.path)) { out[out.indexOf(prev)] = m; seen.set(key, m); }
  }
  return { matched: out, unmatched };
}

module.exports = {
  normalize, seriesFor, looksLikeGame, corrected, identifyAll, identifySure, identifyTitle, identifyMameSet, identifyByFileName,
  platformHint, sniffDisc, zipEntries, exeKind, identifyFile, scanSteam, matchXboxApps, findEmulators, scanLibrary,
};
