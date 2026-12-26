'use strict';
// Zip files for save backups, so they can be opened without Lodestar, too. Files go through in pieces: none is ever held in memory whole.
const fsp = require('fs/promises'), zlib = require('zlib'), crypto = require('crypto');

const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = zlib.crc32 || ((buf, c = 0) => { c = ~c >>> 0; for (let i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8); return ~c >>> 0; });
const PIECE = 1 << 20, LIMIT = 0xf0000000;
const dos = (ms) => { const d = new Date(ms), y = d.getFullYear(); return y < 1980 ? [0, 33] : [d.getSeconds() >> 1 | d.getMinutes() << 5 | d.getHours() << 11, d.getDate() | d.getMonth() + 1 << 5 | y - 1980 << 9]; };

/** Writes a new zip. add(name, source, mtime): source is a Buffer or an open file. */
async function create(file, alive = () => {}) {
  const out = await fsp.open(file, 'wx'), list = []; let at = 0;
  const put = async (b) => { if (at + b.length > LIMIT) throw new Error('Too big for one backup.'); let n = 0; while (n < b.length) n += (await out.write(b, n, b.length - n, at + n)).bytesWritten; at += b.length; alive(); };
  const head = (e, central) => {
    const n = Buffer.from(e.name), b = Buffer.alloc(central ? 46 : 30), o = central ? 2 : 0, [t, d] = dos(e.mtime);
    b.writeUInt32LE(central ? 0x02014b50 : 0x04034b50, 0); if (central) b.writeUInt16LE(20, 4);
    b.writeUInt16LE(20, 4 + o); b.writeUInt16LE(0x800, 6 + o); b.writeUInt16LE(8, 8 + o); b.writeUInt16LE(t, 10 + o); b.writeUInt16LE(d, 12 + o);
    b.writeUInt32LE(e.crc, 14 + o); b.writeUInt32LE(e.packed, 18 + o); b.writeUInt32LE(e.size, 22 + o); b.writeUInt16LE(n.length, 26 + o);
    if (central) b.writeUInt32LE(e.at, 42);
    return Buffer.concat([b, n]);
  };
  return {
    async add(name, source, mtime = Date.now()) {
      const e = { name, mtime, at, crc: 0, size: 0, packed: 0 }, sum = crypto.createHash('sha1');
      await put(head(e));
      const from = at, z = zlib.createDeflateRaw({ level: 6 });
      const feed = (async () => {
        try {
          if (Buffer.isBuffer(source)) { e.crc = crc(source); e.size = source.length; sum.update(source); z.write(source); }
          else for (let pos = 0; ;) {
            const b = Buffer.allocUnsafe(PIECE), { bytesRead: n } = await source.read(b, 0, PIECE, pos); if (!n) break;
            const s = b.subarray(0, n); pos += n; e.crc = crc(s, e.crc); e.size += n; sum.update(s); alive();
            if (!z.write(s)) await new Promise((r) => { z.once('drain', r); z.once('close', r); });
          }
          z.end();
        } catch (err) { z.destroy(err); }
      })();
      for await (const part of z) await put(part);
      await feed;
      e.packed = at - from;
      const h = head(e); await out.write(h, 0, h.length, e.at);
      list.push(e);
      return { size: e.size, sha: sum.digest('hex') };
    },
    async end() {
      const from = at; for (const e of list) await put(head(e, true));
      const b = Buffer.alloc(22); b.writeUInt32LE(0x06054b50, 0); b.writeUInt16LE(list.length, 8); b.writeUInt16LE(list.length, 10); b.writeUInt32LE(at - from, 12); b.writeUInt32LE(from, 16);
      await put(b); await out.sync(); await out.close();
      return at;
    },
    async drop() { await out.close().catch(() => {}); await fsp.unlink(file).catch(() => {}); },
  };
}

/** Opens a zip: { names, read(name) -> Buffer, copy(name, to), check(name), close }. Everything that's read is checked. */
async function open(file, alive = () => {}) {
  const f = await fsp.open(file, 'r'), bad = () => new Error('This backup is damaged.');
  try {
    const { size } = await f.stat(), tail = Buffer.alloc(Math.min(size, 65557)); await f.read(tail, 0, tail.length, size - tail.length);
    const z = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); if (z < 0) throw bad();
    const n = tail.readUInt16LE(z + 10), len = tail.readUInt32LE(z + 12), from = tail.readUInt32LE(z + 16); if (from + len > size || n > 60000) throw bad();
    const dir = Buffer.alloc(len), all = new Map(); await f.read(dir, 0, len, from);
    for (let i = 0, p = 0; i < n; i++) {
      if (p + 46 > len || dir.readUInt32LE(p) !== 0x02014b50) throw bad();
      const l = dir.readUInt16LE(p + 28), e = { how: dir.readUInt16LE(p + 10), crc: dir.readUInt32LE(p + 16), packed: dir.readUInt32LE(p + 20), size: dir.readUInt32LE(p + 24), at: dir.readUInt32LE(p + 42) };
      all.set(dir.toString('utf8', p + 46, p + 46 + l), e); p += 46 + l + dir.readUInt16LE(p + 30) + dir.readUInt16LE(p + 32);
    }
    const pieces = async function* (name) {
      const e = all.get(name); if (!e || (e.how !== 8 && e.how !== 0)) throw bad();
      const h = Buffer.alloc(30); await f.read(h, 0, 30, e.at); if (h.readUInt32LE(0) !== 0x04034b50) throw bad();
      const start = e.at + 30 + h.readUInt16LE(26) + h.readUInt16LE(28); let sum = 0, got = 0;
      const raw = async function* () { for (let p = 0; p < e.packed;) { const b = Buffer.allocUnsafe(Math.min(PIECE, e.packed - p)), { bytesRead } = await f.read(b, 0, b.length, start + p); if (!bytesRead) throw bad(); p += bytesRead; alive(); yield b.subarray(0, bytesRead); } };
      let from2 = raw();
      if (e.how === 8) {
        const inf = zlib.createInflateRaw(), src = from2; from2 = inf;
        (async () => { try { for await (const b of src) if (!inf.write(b)) await new Promise((r) => { inf.once('drain', r); inf.once('close', r); }); inf.end(); } catch (err) { inf.destroy(err); } })();
      }
      try { for await (const b of from2) { got += b.length; if (got > e.size) throw bad(); sum = crc(b, sum); alive(); yield b; } } catch { throw bad(); }
      if (sum !== e.crc || got !== e.size) throw bad();
    };
    return {
      names: [...all.keys()], sizeOf: (name) => all.get(name).size, close: () => f.close(),
      async read(name) { const l = []; for await (const b of pieces(name)) l.push(b); return Buffer.concat(l); },
      async check(name) { for await (const b of pieces(name)) void b; },
      async copy(name, to) { const o = await fsp.open(to, 'w'); try { for await (const b of pieces(name)) { let n = 0; while (n < b.length) n += (await o.write(b, n)).bytesWritten; } await o.sync(); } finally { await o.close(); } },
    };
  } catch (e) { await f.close(); throw e; }
}
module.exports = { create, open, crc };
