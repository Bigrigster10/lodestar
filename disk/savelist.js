'use strict';
/*
  Where games keep their saves: the Ludusavi project's list (github.com/mtkennerly/ludusavi-manifest, MIT, made from
  PCGamingWiki). Lodestar keeps the part Windows needs: { games: [[name, Steam number, [places], [registry keys]]], ids, alias }.
  It's YAML, but always written the same way, so it's read line by line.
*/
const norm = (s) => String(s).toLowerCase().replace(/[™®©]/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/[^\p{L}\p{N}]/gu, '');
const word = (s) => {
  s = s.trim();
  if (s[0] === '"') { try { return JSON.parse(s.replace(/\\x([0-9a-f]{2})/gi, '\\u00$1').replace(/\\U([0-9a-f]{8})/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))); } catch { return null; } }
  return s[0] === "'" ? s.slice(1, -1).replace(/''/g, "'") : s;
};
/** "key: value" -> [key, value]. A key can have ": " in it only when it's quoted. */
function pair(line) {
  const m = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|.*?):(?: (.*))?$/.exec(line);
  return m ? [word(m[1]), (m[2] || '').trim()] : [null, ''];
}

function parse(text) {
  const games = [], ids = {}, alias = {};
  let g = null, part = '', item = null, list = '', cond = null, at = 0;
  const isSave = (i) => (!i.tags.length || i.tags.includes('save')) && (!i.when.length || i.when.some((w) => !w.os || w.os === 'windows'));
  const endItem = () => { if (item && isSave(item) && item.p) (item.reg ? g.reg : g.files).push(item.p); item = null; };
  const endGame = () => {
    if (!g) return;
    endItem();
    if (g.alias) { alias[norm(g.name)] = norm(g.alias); return; }
    if (!g.files.length && !g.reg.length) return;
    const n = games.push([g.name, g.ids[0] || 0, g.files, g.reg]) - 1;
    for (const id of g.ids) if (!(id in ids)) ids[id] = n;
  };
  while (at < text.length) {
    let end = text.indexOf('\n', at); if (end < 0) end = text.length;
    let line = text.slice(at, end); at = end + 1;
    if (line.endsWith('\r')) line = line.slice(0, -1);
    const s = line.trimStart(), depth = line.length - s.length;
    if (!s || s[0] === '#' || line === '---') continue;
    if (depth === 0) { endGame(); g = { name: pair(s)[0] || '', files: [], reg: [], ids: [], alias: '' }; part = ''; continue; }
    if (!g) continue;
    if (depth === 2 && s[0] !== '-') { endItem(); const [k, v] = pair(s); part = k; if (k === 'alias') g.alias = word(v); continue; }
    if (part === 'steam' && depth === 4) { const [k, v] = pair(s); if (k === 'id' && /^\d+$/.test(v)) g.ids.unshift(v); continue; }
    if (part === 'id') { if (depth === 4) list = pair(s)[0]; else if (list === 'steamExtra' && /^- \d+$/.test(s)) g.ids.push(s.slice(2)); continue; }
    if (part !== 'files' && part !== 'registry') continue;
    if (depth === 4) { endItem(); item = { p: pair(s)[0], reg: part === 'registry', tags: [], when: [] }; list = ''; continue; }
    if (!item) continue;
    if (depth === 6 && s[0] !== '-') { list = pair(s)[0]; continue; }
    if (list === 'tags' && s.startsWith('- ')) item.tags.push(word(s.slice(2)));
    else if (list === 'when') {
      if (s.startsWith('- ')) item.when.push(cond = {});
      const [k, v] = pair(s.replace(/^- /, '')); if (cond && k) cond[k] = word(v);
    }
  }
  endGame();
  return { games, ids, alias };
}

/** Finds games in it: by Steam number first, then by exactly the same name. */
function finder({ games, ids, alias }) {
  const names = new Map();
  games.forEach((x, i) => { const n = norm(x[0]); if (n && !names.has(n)) names.set(n, i); });
  const byName = (name) => { let n = norm(name); for (let i = 0; i < 4 && !names.has(n) && alias[n]; i++) n = alias[n]; return names.get(n); };
  return (appId, name) => {
    const i = appId && ids[appId] !== undefined ? ids[appId] : name ? byName(name) : undefined, x = i === undefined ? null : games[i];
    // The same name with another Steam number is another game.
    return !x || (appId && x[1] && ids[appId] !== i) ? null : { name: x[0], files: x[2], reg: x[3] };
  };
}
module.exports = { parse, finder, norm };
