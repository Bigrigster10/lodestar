/* How many can play a game together. Steam knows how it's played (co-op, one screen, online), but not for how many people. Its page often
   says so in words: "up to four players", "1-10 players", "a 4 player online co-op". Without such words nothing is claimed. */
const WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, sixteen: 16 };
const NUM = `(\\d{1,3}|${Object.keys(WORDS).join('|')})`, WHO = '(?:players?|people|friends|gamers|buddies|survivors|heroes)', num = (s) => WORDS[String(s).toLowerCase()] || Number(s);
const HERE = /\b(local|locally|couch|split[- ]?screen|same screen|shared[- ]screen|offline)\b/i, AWAY = /\b(online|internet|servers?|lan)\b/i;
/** Text like Steam's, with its [b]marks[/b], to { all, couch, online }: the most players it names, or 0. */
function mostIn(text) {
  const t = String(text || '').replace(/[[<]\/?(?:b|i|u|strong|em|url|a|span)\b[^\]>]*[\]>]/gi, '').replace(/\[[^\]]*\]|<[^>]*>/g, '\n').replace(/[‐-―]/g, '-').replace(/[ \t]+/g, ' '), out = { all: 0, couch: 0, online: 0 };
  const note = (n, at, len) => {
    if (!(n >= 2 && n <= 128)) return;
    const from = Math.max(t.lastIndexOf('\n', at), t.slice(0, at).search(/[.!?][^.!?]*$/)), rest = t.slice(at + len).search(/[.!?\n]/), s = t.slice(from + 1, rest < 0 ? undefined : at + len + rest), here = HERE.test(s), away = AWAY.test(s), k = here === away ? 'all' : here ? 'couch' : 'online';
    out[k] = Math.max(out[k], n);
  };
  const each = (re, f) => { for (const m of t.matchAll(new RegExp(re, 'gi'))) note(f(m), m.index, m[0].length); };
  each(`(?<![\\d.,])\\b${NUM} ?(?:-|to) ?${NUM}[ -](?:(?:other|online|local|co-?op) )?${WHO}\\b`, (m) => (num(m[1]) < num(m[2]) ? num(m[2]) : 0));
  each(`\\b(with |and |invite |join )?up to ${NUM}[ -](other |more |of your |additional )?(?:(?:online|local|co-?op) )?(${WHO})\\b`, (m) => num(m[2]) + (/other|more|additional/i.test(m[3] || '') || (/friends|buddies|your/i.test((m[3] || '') + m[4]) && m[1]) ? 1 : 0));
  each(`(?<![\\d.,-])\\b${NUM}[ -]player\\b(?! characters?| classes)`, (m) => num(m[1]));
  each(`\\bfor ${NUM} (?:${WHO})\\b`, (m) => (/players|people/i.test(m[0]) ? num(m[1]) : 0));
  each(`\\bwith (?:a group of )?${NUM} (?:other |more )?(?:friends|buddies|other players)\\b`, (m) => num(m[1]) + 1);
  return out;
}
/** Steam's categories, as ways to play together. */
function waysOf(ids, tags = []) {
  const c = new Set(ids), any = (...l) => l.some((x) => c.has(x)), out = [];
  if (!any(1, 9, 20, 24, 27, 36, 37, 38, 39, 47, 48, 49)) return out;
  if (any(24, 37, 39)) out.push('couch'); if (any(20, 27, 36, 38, 47, 48) || !any(24, 37, 39)) out.push('online'); if (any(24, 37, 39) && any(44)) out.push('share');   // one copy, friends over the internet
  if (any(9, 38, 39, 48)) out.push('coop'); if (any(20, 36, 37, 47, 49)) out.push('vs'); if (any(20) || tags.includes(128)) out.push('mmo');
  return out;
}
module.exports = { mostIn, waysOf };
