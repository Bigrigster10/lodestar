'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const s = require('../../vault/src/scanner');
const { tokenize, buildCommand } = require('../../vault/src/launcher');

test('title matching', () => {
  const cases = [
    ['Mortal Kombat (USA)', 'snes', 'mk1992'],
    ['Mortal Kombat II (USA)', 'snes', 'mk2'],
    ['Mortal Kombat 3 (USA)', 'genesis', 'mk3'],
    ['Ultimate Mortal Kombat 3 (USA)', 'snes', 'umk3'],
    ['Mortal Kombat Trilogy (USA)', 'n64', 'trilogy'],
    ['Mortal Kombat Mythologies - Sub-Zero (USA)', 'n64', 'mythologies'],
    ['Mortal Kombat 4 (USA)', 'gbc', 'mk4'],
    ['Mortal Kombat Gold (USA)', 'dc', 'gold'],
    ['Mortal Kombat - Special Forces (USA)', 'ps1', 'specialforces'],
    ['Mortal Kombat Advance (USA)', 'gba', 'advance'],
    ['Mortal Kombat - Deadly Alliance (USA)', 'ps2', 'deadly'],
    ['Mortal Kombat - Tournament Edition (USA)', 'gba', 'tournament'],
    ['Mortal Kombat - Deception (USA)', 'gc', 'deception'],
    ['Mortal Kombat - Shaolin Monks (USA)', 'xbox', 'shaolin'],
    ['Mortal Kombat - Armageddon (USA)', 'wii', 'armageddon'],
    ['Mortal Kombat - Unchained (USA)', 'psp', 'unchained'],
    ['Mortal Kombat vs. DC Universe (USA)', 'x360', 'mkvsdc'],
    ['Mortal Kombat (USA)', 'ps3', 'mk2011'],
    ['Mortal Kombat Komplete Edition', 'pc', 'mk2011'],
    ['Mortal Kombat X', 'pc', 'mkx'],
    ['Mortal Kombat 11', 'pc', 'mk11'],
    ['Mortal Kombat 1', 'pc', 'mk1'],
    ['Mortal Kombat: Legacy Kollection', 'pc', 'legacykollection'],
    ['Mortal Kombat Arcade Kollection', 'pc', 'arcadekollection'],
    ['Ultimate Mortal Kombat (USA)', 'nds', 'umk3'],
    ['MK3', 'dos', 'mk3'],
  ];
  for (const [n, p, id] of cases) assert.strictEqual(s.identifyTitle(n, p), 'mk/' + id, `${n} on ${p}`);
});

test('MAME sets', () => {
  assert.strictEqual(s.identifyMameSet('mk'), 'mk/mk1992');
  assert.strictEqual(s.identifyMameSet('mkla4'), 'mk/mk1992');
  assert.strictEqual(s.identifyMameSet('mk2'), 'mk/mk2');
  assert.strictEqual(s.identifyMameSet('mk3r20'), 'mk/mk3');
  assert.strictEqual(s.identifyMameSet('umk3'), 'mk/umk3');
  assert.strictEqual(s.identifyMameSet('mk4a'), 'mk/mk4');
  assert.strictEqual(s.identifyMameSet('mslug'), null);
});

// Build a fake library on disk and scan it.
function mk(root, rel, data) {
  const f = path.join(root, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, data || Buffer.alloc(64));
  return f;
}
function iso9660(sysId, size = 0x9000) {
  const b = Buffer.alloc(size);
  b.write('\x01CD001', 0x8000, 'latin1');
  b.write(sysId.padEnd(32), 0x8008, 'latin1');
  return b;
}
function zipWith(name) {
  // Minimal zip: one central directory entry + end record.
  const n = Buffer.from(name);
  const cd = Buffer.alloc(46 + n.length);
  cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(n.length, 28); n.copy(cd, 46);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(0, 16);
  return Buffer.concat([cd, eocd]);
}

test('scan a fake library', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kv-'));
  mk(root, 'MAME/roms/mk2.zip', zipWith('u12.l31'));
  mk(root, 'MAME/roms/umk3.zip', zipWith('x.bin'));
  mk(root, 'MAME/roms/mslug.zip', zipWith('x.bin'));
  mk(root, 'Roms/Mortal Kombat (USA).sfc');
  mk(root, 'Roms/Mortal Kombat II (USA).zip', zipWith('Mortal Kombat II (USA).md'));
  mk(root, 'Roms/Mortal Kombat 3 (USA).bin');                 // small cart dump -> Genesis
  mk(root, 'Roms/Mortal Kombat 4 (USA).z64');
  const gc = Buffer.alloc(0x40); gc.writeUInt32BE(0xc2339f3d, 0x1c);
  mk(root, 'Discs/Mortal Kombat - Deadly Alliance (USA).iso', gc);
  mk(root, 'Discs/Mortal Kombat - Shaolin Monks (USA).iso', iso9660('PLAYSTATION', 0x9000));
  mk(root, 'Discs/Mortal Kombat - Unchained (USA).iso', iso9660('PSP GAME'));
  mk(root, 'PS1/Mortal Kombat Trilogy (USA)/Mortal Kombat Trilogy (USA).cue', 'FILE "Mortal Kombat Trilogy (USA).bin" BINARY\n');
  mk(root, 'PS1/Mortal Kombat Trilogy (USA)/Mortal Kombat Trilogy (USA).bin', iso9660('PLAYSTATION'));
  mk(root, 'PS2/Mortal Kombat - Armageddon (USA).chd');
  mk(root, 'DOS/MK3/MK3.EXE', Buffer.from('MZ' + '\0'.repeat(62)));
  mk(root, 'DOS/MK3/SETUP.EXE', Buffer.from('MZ' + '\0'.repeat(62)));
  mk(root, 'Other/Street Fighter II.sfc');
  mk(root, 'Other/Mortal Kombat Weird Hack.xyz');
  mk(root, 'Mystery/Mortal Kombat Deception.chd');            // no hint: PS2 / GC / Xbox all possible
  // A fake Steam library
  mk(root, 'Steam/steamapps/libraryfolders.vdf', '"libraryfolders"\n{\n}\n');
  mk(root, 'Steam/steamapps/appmanifest_976310.acf', '"AppState"\n{\n "appid" "976310"\n "name" "Mortal Kombat 11"\n}\n');
  mk(root, 'Steam/steamapps/appmanifest_10.acf', '"AppState"\n{\n "appid" "10"\n "name" "Counter-Strike"\n}\n');

  const r = await s.scanLibrary({ xbox: false, folders: [path.join(root, 'MAME'), path.join(root, 'Roms'), path.join(root, 'Discs'), path.join(root, 'PS1'), path.join(root, 'PS2'), path.join(root, 'DOS'), path.join(root, 'Other'), path.join(root, 'Mystery')], steamPath: path.join(root, 'Steam') });
  const got = r.matched.map(m => `${m.gameId.split('/')[1]}@${m.platform}`).sort();
  const want = [
    'mk2@arcade', 'umk3@arcade', 'mk1992@snes', 'mk2@genesis', 'mk3@genesis', 'mk4@n64',
    'deadly@gc', 'shaolin@ps2', 'unchained@psp', 'trilogy@ps1', 'armageddon@ps2', 'mk3@dos', 'mk11@pc',
    'deception@ps2', 'sf2@snes',
  ].sort();
  assert.deepStrictEqual(got, want);
  // CHD can only be PS2 for Deception (GC/Xbox don't use CHD), so no guess.
  assert.strictEqual(r.matched.find(m => m.gameId === 'mk/deception').guess, false);
  const mame = r.matched.find(m => m.gameId === 'mk/mk2');
  assert.strictEqual(mame.setname, 'mk2');
  assert.strictEqual(r.matched.find(m => m.platform === 'dos').path.endsWith('MK3.EXE'), true);
  assert.strictEqual(r.matched.filter(m => m.gameId === 'mk/trilogy').length, 1, 'cue track not double counted');
});

test('argument templates', () => {
  assert.deepStrictEqual(tokenize('-f -L "cores\\{core}" "{rom}"'), ['-f', '-L', 'cores\\{core}', '{rom}']);
  const cfg = { emulators: { retroarch: 'C:\\Emus\\RetroArch\\retroarch.exe', mame: 'C:\\Emus\\MAME\\mame.exe' }, platforms: {} };
  const c = buildCommand({ path: 'D:\\Games\\SNES\\Mortal Kombat (USA).sfc', platform: 'snes' }, cfg);
  assert.deepStrictEqual(c.args, ['-f', '-L', 'cores\\snes9x_libretro.dll', 'D:\\Games\\SNES\\Mortal Kombat (USA).sfc']);
  const m = buildCommand({ path: 'D:\\MAME\\roms\\mk2.zip', platform: 'arcade', setname: 'mk2', romdir: 'D:\\MAME\\roms' }, cfg);
  assert.deepStrictEqual(m.args, ['mk2', '-rompath', 'D:\\MAME\\roms']);
});
