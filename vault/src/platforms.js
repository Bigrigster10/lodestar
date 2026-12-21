'use strict';
// Platforms and emulators shared by every series.

// `exe` matches the executable's file name when auto-detecting.
// `args` is a template: {rom} full path, {romdir} folder, {romname} file name without
// extension, {setname} MAME set name, {core} RetroArch core file, {iwad} base Doom IWAD.
const EMULATORS = {
  mame:        { name: 'MAME',            exe: /^mame(64)?\.exe$/i,             args: '{setname} -rompath "{romdir}"',     url: 'https://www.mamedev.org/release.html' },
  retroarch:   { name: 'RetroArch',       exe: /^retroarch\.exe$/i,             args: '-f -L "cores\\{core}" "{rom}"',    url: 'https://www.retroarch.com/?page=platforms' },
  duckstation: { name: 'DuckStation',     exe: /^duckstation.*\.exe$/i,         args: '-batch -fullscreen -- "{rom}"',     url: 'https://www.duckstation.org/' },
  pcsx2:       { name: 'PCSX2',           exe: /^pcsx2.*\.exe$/i,               args: '-batch -fullscreen -- "{rom}"',     url: 'https://pcsx2.net/downloads' },
  dolphin:     { name: 'Dolphin',         exe: /^dolphin\.exe$/i,               args: '-b -e "{rom}"',                     url: 'https://dolphin-emu.org/download/' },
  ppsspp:      { name: 'PPSSPP',          exe: /^ppssppwindows(64)?\.exe$/i,    args: '"{rom}" --fullscreen',              url: 'https://www.ppsspp.org/download/' },
  azahar:      { name: 'Azahar (3DS)',    exe: /^(azahar|citra-qt|citra|lime3ds-gui|lime3ds)\.exe$/i, args: '"{rom}"',      url: 'https://azahar-emu.org/' },
  xemu:        { name: 'xemu',            exe: /^xemu\.exe$/i,                  args: '-full-screen -dvd_path "{rom}"',    url: 'https://xemu.app/' },
  xenia:       { name: 'Xenia',           exe: /^xenia(_canary)?\.exe$/i,       args: '--fullscreen=true "{rom}"',         url: 'https://github.com/xenia-canary/xenia-canary/releases' },
  rpcs3:       { name: 'RPCS3',           exe: /^rpcs3\.exe$/i,                 args: '--no-gui "{rom}"',                  url: 'https://rpcs3.net/download' },
  flycast:     { name: 'Flycast',         exe: /^flycast\.exe$/i,               args: '"{rom}"',                           url: 'https://github.com/flyinghead/flycast/releases' },
  vita3k:      { name: 'Vita3K',          exe: /^vita3k\.exe$/i,                args: '"{rom}"',                           url: 'https://vita3k.org/' },
  dosbox:      { name: 'DOSBox',          exe: /^dosbox(-x|_x)?(-staging)?\.exe$/i, args: '"{rom}" -fullscreen -exit',     url: 'https://www.dosbox-staging.org/' },
  cemu:        { name: 'Cemu (Wii U)',    exe: /^cemu\.exe$/i,                  args: '-f -g "{rom}"',                     url: 'https://cemu.info/' },
  contentmanager: { name: 'Content Manager', exe: /^content manager\.exe$/i, args: '', url: 'https://assettocorsa.club/content-manager.html', app: true },
  gzdoom:      { name: 'GZDoom / UZDoom', exe: /^(uzdoom|gzdoom|lzdoom|dsda-doom|woof|crispy-doom|chocolate-doom)\.exe$/i, args: '-iwad "{rom}"', url: 'https://github.com/UZDoom/UZDoom/releases' },
};

// In rough release order. `core` is the RetroArch core used when emu is retroarch.
// `thumbs` is the libretro-thumbnails repository used for automatic box art.
// `console: true` marks systems that can't be played on a PC; they're listed for completeness.
const PLATFORMS = {
  arcade:   { name: 'Arcade',            short: 'ARCADE', emu: 'mame' },
  dos:      { name: 'MS-DOS',            short: 'DOS',    emu: 'dosbox',                                           thumbs: 'DOS' },
  nes:      { name: 'NES',               short: 'NES',    emu: 'retroarch', core: 'mesen_libretro.dll',            thumbs: 'Nintendo - Nintendo Entertainment System' },
  msx:      { name: 'MSX2',              short: 'MSX',    emu: 'retroarch', core: 'bluemsx_libretro.dll',          thumbs: 'Microsoft - MSX2' },
  pce:      { name: 'PC Engine',         short: 'PCE',    emu: 'retroarch', core: 'mednafen_pce_fast_libretro.dll', thumbs: 'NEC - PC Engine - TurboGrafx 16' },
  amiga:    { name: 'Amiga',             short: 'AMIGA',  emu: 'retroarch', core: 'puae_libretro.dll',             thumbs: 'Commodore - Amiga' },
  sms:      { name: 'Master System',     short: 'SMS',    emu: 'retroarch', core: 'genesis_plus_gx_libretro.dll',  thumbs: 'Sega - Master System - Mark III' },
  gb:       { name: 'Game Boy',          short: 'GB',     emu: 'retroarch', core: 'gambatte_libretro.dll',         thumbs: 'Nintendo - Game Boy' },
  snes:     { name: 'Super Nintendo',    short: 'SNES',   emu: 'retroarch', core: 'snes9x_libretro.dll',           thumbs: 'Nintendo - Super Nintendo Entertainment System' },
  genesis:  { name: 'Sega Genesis',      short: 'GEN',    emu: 'retroarch', core: 'genesis_plus_gx_libretro.dll',  thumbs: 'Sega - Mega Drive - Genesis' },
  gg:       { name: 'Game Gear',         short: 'GG',     emu: 'retroarch', core: 'genesis_plus_gx_libretro.dll',  thumbs: 'Sega - Game Gear' },
  segacd:   { name: 'Sega CD',           short: 'SCD',    emu: 'retroarch', core: 'genesis_plus_gx_libretro.dll',  thumbs: 'Sega - Mega-CD - Sega CD' },
  '3do':    { name: '3DO',               short: '3DO',    emu: 'retroarch', core: 'opera_libretro.dll',            thumbs: 'The 3DO Company - 3DO' },
  jaguar:   { name: 'Atari Jaguar',      short: 'JAG',    emu: 'retroarch', core: 'virtualjaguar_libretro.dll',    thumbs: 'Atari - Jaguar' },
  s32x:     { name: 'Sega 32X',          short: '32X',    emu: 'retroarch', core: 'picodrive_libretro.dll',        thumbs: 'Sega - 32X' },
  saturn:   { name: 'Sega Saturn',       short: 'SAT',    emu: 'retroarch', core: 'mednafen_saturn_libretro.dll',  thumbs: 'Sega - Saturn' },
  ps1:      { name: 'PlayStation',       short: 'PS1',    emu: 'duckstation',                                      thumbs: 'Sony - PlayStation' },
  n64:      { name: 'Nintendo 64',       short: 'N64',    emu: 'retroarch', core: 'mupen64plus_next_libretro.dll', thumbs: 'Nintendo - Nintendo 64' },
  gbc:      { name: 'Game Boy Color',    short: 'GBC',    emu: 'retroarch', core: 'gambatte_libretro.dll',         thumbs: 'Nintendo - Game Boy Color' },
  dc:       { name: 'Dreamcast',         short: 'DC',     emu: 'flycast',                                          thumbs: 'Sega - Dreamcast' },
  ps2:      { name: 'PlayStation 2',     short: 'PS2',    emu: 'pcsx2',                                            thumbs: 'Sony - PlayStation 2' },
  gba:      { name: 'Game Boy Advance',  short: 'GBA',    emu: 'retroarch', core: 'mgba_libretro.dll',             thumbs: 'Nintendo - Game Boy Advance' },
  gc:       { name: 'GameCube',          short: 'GC',     emu: 'dolphin',                                          thumbs: 'Nintendo - GameCube' },
  xbox:     { name: 'Xbox',              short: 'XBOX',   emu: 'xemu',                                             thumbs: 'Microsoft - Xbox' },
  nds:      { name: 'Nintendo DS',       short: 'DS',     emu: 'retroarch', core: 'melondsds_libretro.dll',        thumbs: 'Nintendo - Nintendo DS' },
  psp:      { name: 'PSP',               short: 'PSP',    emu: 'ppsspp',                                           thumbs: 'Sony - PlayStation Portable' },
  x360:     { name: 'Xbox 360',          short: '360',    emu: 'xenia',                                            thumbs: 'Microsoft - Xbox 360' },
  ps3:      { name: 'PlayStation 3',     short: 'PS3',    emu: 'rpcs3',                                            thumbs: 'Sony - PlayStation 3' },
  wii:      { name: 'Wii',               short: 'WII',    emu: 'dolphin',                                          thumbs: 'Nintendo - Wii' },
  wiiu:     { name: 'Wii U',             short: 'WIIU',   emu: 'cemu' },
  '3ds':    { name: 'Nintendo 3DS',      short: '3DS',    emu: 'azahar',                                           thumbs: 'Nintendo - Nintendo 3DS' },
  vita:     { name: 'PS Vita',           short: 'VITA',   emu: 'vita3k' },
  doomwad:  { name: 'WAD (source port)', short: 'WAD',    emu: 'gzdoom' },
  doompwad: { name: 'Add-on WAD',        short: 'WAD',    emu: 'gzdoom', args: '-iwad "{iwad}" -file "{rom}"' },
  pc:       { name: 'PC',                short: 'PC',     emu: null },
  xone:     { name: 'Xbox One',          short: 'XONE',   console: true },
  ps4:      { name: 'PlayStation 4',     short: 'PS4',    console: true },
  switch:   { name: 'Nintendo Switch',   short: 'NSW',    console: true },
  ps5:      { name: 'PlayStation 5',     short: 'PS5',    console: true },
  xsx:      { name: 'Xbox Series X|S',   short: 'XSX',    console: true },
};

module.exports = { EMULATORS, PLATFORMS };
