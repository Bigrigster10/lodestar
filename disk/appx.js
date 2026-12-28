'use strict';
/* Apps the way Microsoft's store packs them. Such a game has a file AppxManifest.xml next to its program, and Windows only starts it
   as an app ("family!app"), never by its program. This works out what it's called and how it's started. It only reads. */
const fsp = require('fs/promises'), path = require('path'), crypto = require('crypto');

const FILE = /^appxmanifest\.xml$/i, LETTERS = '0123456789abcdefghjkmnpqrstvwxyz';
const unescaped = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** The name Windows gives all versions of an app: its own name, and 13 letters worked out from who made it. */
function familyOf(name, publisher) {
  const bits = [...crypto.createHash('sha256').update(Buffer.from(publisher, 'utf16le')).digest().subarray(0, 8)].map((b) => b.toString(2).padStart(8, '0')).join('') + '0';
  return `${name}_${bits.match(/.{5}/g).map((b) => LETTERS[parseInt(b, 2)]).join('')}`;
}

/** What the manifest in a folder says: { name ('' when it has none of its own), store: "family!app", exe }, or null. */
async function read(dir, file = 'AppxManifest.xml') {
  const xml = (await fsp.readFile(path.join(dir, file), 'utf8').catch(() => '')).replace(/<!--[\s\S]*?-->/g, '');
  const tag = (n) => (new RegExp(`<${n}\\s[^>]*>`).exec(xml) || [''])[0], attr = (t, n) => { const m = new RegExp(`\\s${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(t); return m ? unescaped(m[1] ?? m[2]) : ''; };
  const own = tag('Identity'), app = tag('Application'), name = attr(own, 'Name'), publisher = attr(own, 'Publisher'), id = attr(app, 'Id'), program = attr(app, 'Executable');
  if (!/^[A-Za-z0-9.-]{3,50}$/.test(name) || !publisher || !/^[A-Za-z0-9.]{1,64}$/.test(id)) return null;
  const title = unescaped((/<DisplayName>([^<]*)<\/DisplayName>/.exec(xml) || ['', ''])[1]).trim(), exe = program ? path.resolve(dir, program) : '';
  const there = exe.toLowerCase().startsWith(path.resolve(dir).toLowerCase() + path.sep) && await fsp.stat(exe).then((s) => s.isFile(), () => false);
  return { name: /^ms-resource:/i.test(title) ? '' : title, store: `${familyOf(name, publisher)}!${id}`, exe: there ? exe : '' };
}

/** A shortcut that starts such an app, through a little helper (UWPHook) or through Windows: "family!app", or ''. */
function storeLink(exe, args) {
  const name = path.win32.basename(String(exe)).toLowerCase();
  const m = name === 'uwphook.exe' ? /^\s*"?([\w.-]+_[a-z0-9]{13}![^\s"]+)/i.exec(args) : name === 'explorer.exe' ? /shell:AppsFolder\\([\w.-]+_[a-z0-9]{13}![^\s"]+)/i.exec(args) : null;
  return m ? m[1] : '';
}
/** What starts it: Windows' own Explorer */
const starter = (store) => ({ exe: path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), args: `shell:AppsFolder\\${store}` });
const NOT_IN_WINDOWS = "isn't installed in Windows yet, only its files are there. It's a Microsoft Store app, so run its installer first, then try again.";

module.exports = { FILE, familyOf, read, storeLink, starter, NOT_IN_WINDOWS };
