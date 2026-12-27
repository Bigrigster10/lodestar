'use strict';
/* DOS games. Windows can't run their programs by itself any more, so they go through DOSBox, if it's on this PC. */
const fsp = require('fs/promises'), fs = require('fs'), path = require('path');

/** Is this a DOS program, or a .bat that starts one next to it? */
async function isDos(file, deep = 0) {
  if (/\.com$/i.test(file)) return true;
  if (/\.(bat|cmd)$/i.test(file)) {
    if (deep > 2) return false;
    const text = await fsp.readFile(file, 'latin1').catch(() => ''), dir = path.dirname(file), here = await fsp.readdir(dir).catch(() => []);
    if (text.length > 65536) return false;
    let dos = false;
    for (const word of new Set(text.toLowerCase().split(/[\s"=@&|<>]+/).filter(Boolean))) {
      const base = path.basename(word), hit = here.find((n) => n.toLowerCase() === base && /\.(exe|com|bat|cmd)$/i.test(n)) || here.find((n) => /\.(exe|com|bat|cmd)$/i.test(n) && n.toLowerCase().replace(/\.\w+$/, '') === base);
      if (!hit || path.join(dir, hit).toLowerCase() === file.toLowerCase()) continue;
      if (await isDos(path.join(dir, hit), deep + 1)) dos = true; else if (/\.exe$/i.test(hit)) return false;
    }
    return dos;
  }
  if (!/\.exe$/i.test(file)) return false;
  let fd;
  try {
    fd = await fsp.open(file, 'r');
    const b = Buffer.alloc(0x40), { bytesRead } = await fd.read(b, 0, 0x40, 0);
    if (bytesRead < 0x1c || !/^(MZ|ZM)$/.test(b.toString('latin1', 0, 2))) return false;
    if (!b.readUInt16LE(4) || !b.readUInt16LE(8)) return false;   // no size: it's damaged, or not a program at all
    if (bytesRead < 0x40) return true;
    const at = b.readUInt32LE(0x3c), sig = Buffer.alloc(2), r = at ? await fd.read(sig, 0, 2, at) : { bytesRead: 0 };
    return !(r.bytesRead === 2 && /^(PE|NE)$/.test(sig.toString('latin1')));   // NE is Windows 3
  } catch { return false; } finally { if (fd) await fd.close().catch(() => {}); }
}

/** DOSBox on this PC, where its setups put it. `more`: places somebody gave us. */
function dosbox(more = []) {
  const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
  for (const p of more) if (p && isFile(p)) return p;
  const homes = [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'), process.env.ProgramFiles, process.env['ProgramFiles(x86)'], (process.env.SystemDrive || 'C:') + '\\'].filter(Boolean), found = [];
  for (const h of process.env.LODESTAR_PC_LISTS ? homes.slice(0, 1) : homes) {   // a test only has the first
    let list = []; try { list = fs.readdirSync(h); } catch { /* not there */ }
    for (const n of list.filter((x) => /^dosbox/i.test(x))) for (const e of ['dosbox.exe', 'dosbox-x.exe']) { const p = path.join(h, n, e); if (isFile(p)) found.push(p); }
  }
  return found.sort((a, b) => /staging/i.test(b) - /staging/i.test(a))[0] || '';
}

module.exports = { isDos, dosbox };
