'use strict';
// Binary VDF, the format of Steam's shortcuts.vdf.
//
// Safety rule: loads() only accepts data it can write back byte for byte (dumps(loads(data)) equals data).
// If a file contains anything this module can't reproduce exactly, it throws VDFError, so the user's library
// is never touched by a lossy rewrite.
//
// Representation: maps are JavaScript Maps (they keep the key order exactly, even for keys like "0", "1",
// which plain objects would re-sort). Keys and text values are "byte strings": one character per byte
// (latin1), so any bytes survive the round trip. Use text() to read one as normal text and bytes() to turn
// normal text into a byte string. Numbers are INT32 values; Raw keeps rarer value types as raw bytes.

const MAP = 0, STRING = 1, INT32 = 2, FLOAT32 = 3, POINTER = 4, WSTRING = 5, COLOR = 6, UINT64 = 7, END = 8, INT64 = 10;
const FIXED_SIZE = { [FLOAT32]: 4, [POINTER]: 4, [COLOR]: 4, [UINT64]: 8, [INT64]: 8 };
const MAX_DEPTH = 32;

class VDFError extends Error {}

/** A value of a type shortcuts.vdf doesn't normally use, kept as raw bytes. */
class Raw {
  constructor(type, data) { this.type = type; this.data = Buffer.from(data); }
}

/** Byte string -> normal text (UTF-8). */
const text = (s) => (typeof s === 'string' ? Buffer.from(s, 'latin1').toString('utf8') : '');
/** Normal text -> byte string (UTF-8). */
const bytes = (s) => Buffer.from(String(s), 'utf8').toString('latin1');
const shown = (k) => JSON.stringify(text(k));

function cstring(buf, i) {
  const end = buf.indexOf(0, i);
  if (end < 0) throw new VDFError('A text value never ends (the file looks cut off).');
  return [buf.toString('latin1', i, end), end + 1];
}

function wstring(buf, i) {
  for (let j = i; j + 2 <= buf.length; j += 2) {
    if (buf[j] === 0 && buf[j + 1] === 0) return [new Raw(WSTRING, buf.subarray(i, j + 2)), j + 2];
  }
  throw new VDFError('A wide text value never ends (the file looks cut off).');
}

function parseMap(buf, i, depth) {
  if (depth > MAX_DEPTH) throw new VDFError('The file is nested too deeply.');
  const out = new Map();
  for (;;) {
    if (i >= buf.length) throw new VDFError('The file ends unexpectedly.');
    const kind = buf[i++];
    if (kind === END) return [out, i];
    let key, value;
    [key, i] = cstring(buf, i);
    if (kind === MAP) {
      [value, i] = parseMap(buf, i, depth + 1);
    } else if (kind === STRING) {
      [value, i] = cstring(buf, i);
    } else if (kind === INT32) {
      if (i + 4 > buf.length) throw new VDFError('The file ends unexpectedly.');
      value = buf.readInt32LE(i);
      i += 4;
    } else if (kind in FIXED_SIZE) {
      const size = FIXED_SIZE[kind];
      if (i + size > buf.length) throw new VDFError('The file ends unexpectedly.');
      value = new Raw(kind, buf.subarray(i, i + size));
      i += size;
    } else if (kind === WSTRING) {
      [value, i] = wstring(buf, i);
    } else {
      throw new VDFError(`Unknown value type 0x${kind.toString(16).padStart(2, '0')} at byte ${i - 1}.`);
    }
    if (out.has(key)) throw new VDFError(`The key ${shown(key)} appears twice.`);
    out.set(key, value);
  }
}

/** Parse binary VDF into Maps. Throws VDFError unless it round-trips exactly. */
function loads(buf) {
  if (!buf || !buf.length) return new Map();
  const [root, end] = parseMap(buf, 0, 0);
  if (end !== buf.length) throw new VDFError('There is unexpected data after the end of the file.');
  if (!dumps(root).equals(buf)) throw new VDFError("The file uses a layout that can't be rewritten exactly.");
  return root;
}

const NOT_BYTES = /[^\x00-\xff]/;
function keyBytes(key) {
  if (typeof key !== 'string' || key.includes('\0') || NOT_BYTES.test(key)) throw new VDFError(`Invalid key ${JSON.stringify(key)}.`);
  return Buffer.from(key + '\0', 'latin1');
}

function dumpMap(map, parts, depth) {
  if (depth > MAX_DEPTH) throw new VDFError('Data is nested too deeply.');
  if (!(map instanceof Map)) throw new VDFError('Expected a map.');
  for (const [key, value] of map) {
    const k = keyBytes(key);
    if (value instanceof Map) {
      parts.push(Buffer.of(MAP), k);
      dumpMap(value, parts, depth + 1);
    } else if (typeof value === 'boolean') {
      throw new VDFError(`Store ${shown(key)} as 0/1, not true/false.`);
    } else if (typeof value === 'number') {
      if (!Number.isInteger(value) || value < -(2 ** 31) || value >= 2 ** 31) throw new VDFError(`The number for ${shown(key)} doesn't fit: ${value}.`);
      const n = Buffer.alloc(4);
      n.writeInt32LE(value);
      parts.push(Buffer.of(INT32), k, n);
    } else if (typeof value === 'string') {
      if (value.includes('\0')) throw new VDFError(`The text for ${shown(key)} contains a NUL character.`);
      if (NOT_BYTES.test(value)) throw new VDFError(`The text for ${shown(key)} isn't stored as bytes.`);
      parts.push(Buffer.of(STRING), k, Buffer.from(value, 'latin1'), Buffer.of(0));
    } else if (value instanceof Raw) {
      parts.push(Buffer.of(value.type), k, value.data);
    } else {
      throw new VDFError(`Can't store a ${value === null ? 'null' : typeof value} for ${shown(key)}.`);
    }
  }
  parts.push(Buffer.of(END));
}

/** Maps -> binary VDF bytes. */
function dumps(root) {
  const parts = [];
  dumpMap(root, parts, 0);
  return Buffer.concat(parts);
}

module.exports = { loads, dumps, text, bytes, Raw, VDFError, MAP, STRING, INT32, FLOAT32, POINTER, WSTRING, COLOR, UINT64, END, INT64 };
