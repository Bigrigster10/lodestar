// The privacy policy as plain text, for the page in the setup file (see installer.nsh). Written from PRIVACY.md, so the two can't differ.
const fs = require('fs'), path = require('path');

function toText(md) {
  const out = []; let head = null;
  for (const line of md.replace(/\r\n/g, '\n').split('\n')) {
    const cells = /^\|.*\|$/.test(line) ? line.slice(1, -1).split('|').map((c) => c.trim()) : null;
    if (!cells) { head = null; out.push(line); continue; }
    if (!head) { head = cells; continue; }
    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
    out.push(`- ${cells[0]}. ${cells.slice(1).map((c, i) => `${head[i + 1]}: ${c}${/[.!?]$/.test(c) ? '' : '.'}`).join(' ')}`);
  }
  return out.join('\n')
    .replace(/^#+ (.*)$/gm, '$1').replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/^\*(.+)\*$/gm, '$1').replace(/`([^`]+)`/g, '$1')
    .replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
/** Puts privacy.txt next to installer.nsh. In UTF-16, the way the setup file reads it. */
function write() {
  const text = toText(fs.readFileSync(path.join(__dirname, 'PRIVACY.md'), 'utf8'));
  fs.writeFileSync(path.join(__dirname, 'privacy.txt'), '\ufeff' + text.replace(/\n/g, '\r\n'), 'utf16le');
  return text;
}
module.exports = { toText, write };
