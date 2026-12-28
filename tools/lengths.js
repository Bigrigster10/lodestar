'use strict';
/* Makes the list of how long games take, from IGDB.com, for each number a game has on Steam. GitHub runs it once a week
   (.github/workflows/lengths.yml) with the keys from the repository's secrets, so Lodestar itself needs no key.
     IGDB_ID=... IGDB_SECRET=... node tools/lengths.js lengths.json */
const TOKEN = 'https://id.twitch.tv/oauth2/token', API = 'https://api.igdb.com/v4/', PAGE = 500, STEAM = 1;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Seconds as whole minutes. 0: not known, or not believable. */
const minutes = (s) => { const m = Math.round(Number(s) / 60); return m > 0 && m < 60 * 5000 ? m : 0; };

/** { v, at, from, games: { steam number: [story, story and extras, everything] } }, in minutes. IGDB allows four questions a second. */
async function make({ id, secret, fetch = globalThis.fetch, gap = 300, now = Date.now, least = 3000, tries = 6 }) {
  const said = await fetch(TOKEN, { method: 'POST', body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'client_credentials' }) });
  const token = said.ok && (await said.json()).access_token;
  if (!token) throw new Error(`Twitch didn't accept the keys (${said.status})`);
  async function ask(what, body) {
    for (let n = 1; ; n++) {
      await wait(gap);
      const r = await fetch(API + what, { method: 'POST', headers: { 'Client-ID': id, Authorization: 'Bearer ' + token, Accept: 'application/json' }, body });
      if (r.ok) return r.json();
      if (n >= tries || (r.status !== 429 && r.status < 500)) throw new Error(`IGDB answered ${r.status} for ${what}`);
      await wait(gap * 2 ** n);
    }
  }
  /** Everything that fits, a page at a time. */
  async function all(what, fields, where, each) {
    for (let last = 0; ;) {
      const l = await ask(what, `fields ${fields}; where id > ${last}${where}; sort id asc; limit ${PAGE};`);
      l.forEach(each);
      if (l.length < PAGE) return;
      last = l[l.length - 1].id;
    }
  }
  const times = new Map();
  await all('game_time_to_beats', 'game_id,hastily,normally,completely,count', '', (x) => {
    const h = minutes(x.hastily); let n = minutes(x.normally), c = minutes(x.completely);
    if (n < h) n = 0;
    if (c < Math.max(h, n)) c = 0;
    if (h || n || c) times.set(x.game_id, { t: [h, n, c], count: x.count || 0 });
  });
  const ids = [...times.keys()], best = new Map();
  for (let i = 0; i < ids.length; i += PAGE) await all('external_games', 'game,uid', ` & external_game_source = ${STEAM} & game = (${ids.slice(i, i + PAGE).join(',')})`, (x) => {
    const g = times.get(x.game), had = best.get(x.uid);
    if (g && /^\d{1,10}$/.test(x.uid) && !(had && had.count >= g.count)) best.set(x.uid, g);   // two games with one number: the one more people answered for
  });
  if (best.size < least) throw new Error(`There are only ${best.size} games in the new list. The old one stays.`);
  return { v: 1, at: Math.floor(now() / 1000), from: 'IGDB.com', games: Object.fromEntries([...best].map(([uid, g]) => [uid, g.t])) };
}
module.exports = { make };

if (require.main === module) make({ id: process.env.IGDB_ID, secret: process.env.IGDB_SECRET }).then((l) => {
  require('fs').writeFileSync(process.argv[2] || 'lengths.json', JSON.stringify(l));
  console.log(`${Object.keys(l.games).length} games`);
}).catch((e) => { console.error(e.message); process.exit(1); });
