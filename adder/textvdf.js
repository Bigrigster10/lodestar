'use strict';
// Reader for Steam's text VDF files (loginusers.vdf, localconfig.vdf). Tolerant of junk; never throws.
// Objects are created without a prototype, so keys like "constructor" are just keys.

const TOKEN = /"((?:\\.|[^"\\])*)"|(\{)|(\})|\/\/[^\n]*|([^\s{}"]+)/g;
const ESCAPES = { n: '\n', t: '\t', r: '\r' };
const unescape = (s) => s.replace(/\\(.)/g, (_, c) => ESCAPES[c] ?? c);
const obj = () => Object.create(null);

function parse(text) {
  const root = obj(), stack = [root];
  let key = null;
  for (const m of String(text || '').matchAll(TOKEN)) {
    const [, quoted, opened, closed, bare] = m;
    if (opened) {
      let child = obj();
      if (key !== null) {
        const top = stack[stack.length - 1], existing = top[key];
        if (existing && typeof existing === 'object') child = existing; else top[key] = child;
      }
      stack.push(child);
      key = null;
    } else if (closed) {
      if (stack.length > 1) stack.pop();
      key = null;
    } else {
      let token;
      if (quoted !== undefined) token = unescape(quoted);
      else if (bare !== undefined) {
        if (bare.startsWith('[$') || bare.startsWith('[!$')) continue;   // platform conditional like [$WIN32]
        token = bare;
      } else continue;   // comment
      if (key === null) key = token;
      else { stack[stack.length - 1][key] = token; key = null; }
    }
  }
  return root;
}

/** Case-insensitive lookup (Steam isn't consistent about key case). */
function getCI(d, name, def = undefined) {
  if (!d || typeof d !== 'object') return def;
  if (Object.prototype.hasOwnProperty.call(d, name)) return d[name];
  const low = name.toLowerCase();
  for (const k of Object.keys(d)) if (k.toLowerCase() === low) return d[k];
  return def;
}

const PERSONA = /"PersonaName"\s+"((?:\\.|[^"\\])*)"/i;
function findPersonaName(text) {
  const m = PERSONA.exec(String(text || ''));
  return m ? unescape(m[1]).trim() || null : null;
}

module.exports = { parse, getCI, findPersonaName };
