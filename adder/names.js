'use strict';
// Turning folder names into game names, and deciding when two names match.

// Packaging / store / release-group words that are never part of a real title.
// Only removed after the first word, so a title can never be emptied by this.
const SAFE_TAGS = [
  'anker\\s*games?', 'fit\\s*girl(?:\\s*repacks?)?', 'dodi(?:\\s*repacks?)?', 'el\\s*amigos',
  'steam\\s*rip', 'igg(?:\\s*games)?', 'gog(?:\\s*games)?', 'codex', 'skid\\s*row', 'razor\\s*1911',
  'tenoke', 'flt', 'cpy', 'hoodlum', 'tiny\\s*iso', 'p2p', 'repacks?', 'multi\\d+', 'x64', 'x86', 'x32',
  'win(?:dows)?\\s*(?:x?64|x?86|32)', 'online\\s*fix', 'xatab', 'decepticon', 'torrent', 'ofme',
  'free\\s*download', 'full\\s*version', 'pre\\s*installed', 'goldberg\\s*emu(?:lator)?',
].join('|');
const SAFE_TAG_RE = new RegExp(`(?<=\\s)(?:${SAFE_TAGS})(?=\\s|$)`, 'gi');

// Scene-style suffixes ("Game.Name-PLAZA"). These are real words too, so they are only stripped when glued
// to the end with "-" or ".".
const SCENE_SUFFIX_RE = /[-.](?:rune|plaza|reloaded|prophet|chronos|kaos|empress|razor1911|codex|skidrow|tenoke|flt|cpy|hoodlum|darksiders|dinobytes|doge|tinyiso|elamigos|gog|rip|repack|ankergames|fitgirl|dodi|steamrip|igggames|igg)$/i;
const BRACKETS_RE = /\s*[\[({][^\])}]*[\])}]\s*/g;
const VERSION_RES = [
  /(?<![a-z0-9])v\s?\d+(?:[._]\d+)*[a-z]?(?![a-z0-9])/gi,   // v1.5.78, v12, v1_2
  /(?<![A-Za-z0-9.])\d+(?:\.\d+){2,}(?![A-Za-z0-9])/g,      // 1.0.2 (3+ parts)
  /(?<=[-_])\d+(?:\.\d+)+[a-z]?(?=$|[-_ ])/gi,              // name-4.5
  /(?<![a-z0-9])(?:build|b)[\s._-]?\d{3,}(?![a-z0-9])/gi,    // build 12345
  /(?<![a-z0-9])update[\s._-]?\d+(?![a-z0-9])/gi,            // Update 5
];
const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'vs', 'with']);
const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', xi: '11', xii: '12', xiii: '13', xiv: '14', xv: '15' };
const EDITION_RE = /\b(?:game of the year|goty|definitive|complete|deluxe|digital deluxe|ultimate|gold|enhanced|anniversary|special|collector'?s|standard|premium)\s+edition\b/g;
const SUBTITLE_SPLIT = /\s*[:–—]\s*|\s+-\s+/;

// Python's str.islower()/isupper(): at least one cased letter, and all cased letters in that case.
const isLower = (s) => s.toLowerCase() === s && s.toUpperCase() !== s;
const isUpper = (s) => s.toUpperCase() === s && s.toLowerCase() !== s;
const squash = (s) => String(s).split(/\s+/).filter(Boolean).join(' ');
const stripChars = (s, chars) => {
  let a = 0, b = s.length;
  while (a < b && chars.includes(s[a])) a++;
  while (b > a && chars.includes(s[b - 1])) b--;
  return s.slice(a, b);
};
const plain = (s) => String(s || '').normalize('NFKD').replace(/\p{Mn}/gu, '');

/** 'HollowKnight' -> 'Hollow Knight', 'Fallout4' -> 'Fallout 4' (single words only). */
function splitCamel(s) {
  if (s.includes(' ')) return s;
  if (!isUpper(s)) {
    s = s.replace(/(?<=[a-z])(?=[A-Z])/g, ' ');
    s = s.replace(/(?<=[A-Z])(?=[A-Z][a-z])/g, ' ');
  }
  s = s.replace(/(?<=[A-Za-z])(?=\d)/g, ' ');
  s = s.replace(/(?<=\d)(?=[A-Z][a-z])/g, ' ');
  return s;
}

/** Title-case an all-lowercase name: 'just volleyball' -> 'Just Volleyball'. */
function smartTitle(s) {
  return s.split(' ').map((word, i) => {
    if (Object.prototype.hasOwnProperty.call(ROMAN, word)) return word.toUpperCase();
    if (i && SMALL_WORDS.has(word)) return word;
    return word.slice(0, 1).toUpperCase() + word.slice(1);
  }).join(' ');
}

/** Best-effort game title from a folder or file name. */
function cleanName(raw) {
  const original = String(raw || '').trim();
  // "Game_DOS_RIP_EN", "Game_Win_Preinstalled_EN"
  const plain = original.replace(/[ _-]+(?:DOS|Win(?:dows)?)(?:[ _-]+(?:RIP|ISO|Pre-?installed|Installed|Files|Portable))+(?:[ _-]+[A-Z]{2})?$/i, '');
  let s = (plain || original).replace(BRACKETS_RE, ' ');
  for (let i = 0; i < 3; i++) {
    const stripped = s.trim().replace(SCENE_SUFFIX_RE, '');
    if (stripped === s.trim()) break;
    s = stripped;
  }
  s = s.trim();
  const spaced = s.includes(' ');   // "Name-v1.2-x64" style names use separators instead of spaces
  for (const rx of VERSION_RES) s = s.replace(rx, spaced ? ' ' : '-');
  s = s.trim();
  if (!spaced) s = s.replace(/[._\-+]+/g, ' ');
  else s = s.replace(/_+/g, ' ').replace(/(?<=[A-Za-z])\.(?=[A-Za-z]{2})/g, ' ');
  s = squash(s);
  const sp = s.indexOf(' ');
  if (sp >= 0) {
    const first = s.slice(0, sp);
    let rest = s.slice(sp + 1);
    if (rest) {
      for (let i = 0; i < 4; i++) {
        const next = (' ' + rest).replace(SAFE_TAG_RE, ' ').trim();
        if (next === rest) break;
        rest = next;
      }
      s = squash(`${first} ${rest}`);
    }
  }
  s = splitCamel(s);
  s = stripChars(s, ' -_.,;:+&');
  if (isLower(s)) s = smartTitle(s);
  return s || original || 'Game';
}

/** The name to show in Steam: SteamGridDB's official name, tidied up. */
function displayName(official, fallback) {
  let name = squash(official || '') || fallback;
  if (isLower(name)) name = smartTitle(name);
  return name;
}

/** Comparison key: lowercase letters and digits only, accents removed. */
function norm(s) {
  return plain(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
}

/** Looser key: no leading 'The', no subtitle, no edition, roman numerals as digits. */
function core(s) {
  s = plain(s).toLowerCase();
  s = s.replace(/\(.*?\)|\[.*?\]/g, ' ');
  s = s.split(SUBTITLE_SPLIT)[0];
  s = s.replace(/^\s*the\s+/, '');
  s = s.replace(EDITION_RE, ' ');
  const words = (s.match(/[a-z0-9']+/g) || []).map((w) => (Object.prototype.hasOwnProperty.call(ROMAN, w) ? ROMAN[w] : w));
  return norm(words.join(' '));
}

/** Pick a SteamGridDB result only when it's clearly the right game. Null when unsure, so the user is asked. */
function chooseMatch(term, results) {
  if (!norm(term) || !results || !results.length) return null;
  for (const keyfn of [norm, core]) {
    const target = keyfn(term);
    if (!target) continue;
    const hits = results.filter((r) => keyfn(r.name || '') === target);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) {
      const verified = hits.filter((r) => r.verified);
      return verified.length === 1 ? verified[0] : null;
    }
  }
  return null;
}

/** SteamGridDB's order, with exact and close name matches moved to the top. */
function rankCandidates(term, results) {
  const k = norm(term), c = core(term);
  const tier = (r) => {
    const name = r.name || '';
    if (norm(name) === k) return 0;
    if (c && core(name) === c) return 1;
    if (k && norm(name).startsWith(k)) return 2;
    return 3;
  };
  return results.map((r, i) => [tier(r), i, r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}

/** Other things worth searching for when the folder name finds nothing. */
function fallbackTerms(name, exeStem) {
  const out = [];
  let short = String(name || '').split(SUBTITLE_SPLIT)[0].trim();
  short = short.toLowerCase().replace(EDITION_RE, ' ').trim();
  for (let candidate of [short, cleanName(exeStem || '')]) {
    candidate = squash(candidate);
    const n = norm(candidate);
    if (candidate && n !== norm(name) && !out.some((x) => norm(x) === n) && n.length >= 3) out.push(candidate);
  }
  return out;
}

module.exports = { cleanName, displayName, smartTitle, norm, core, chooseMatch, rankCandidates, fallbackTerms, EDITION_RE };
