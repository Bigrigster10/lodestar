'use strict';
/* How long games take. The times are IGDB.com's. Lodestar's own page on GitHub has a list of them that is made once a week
   (tools/lengths.js), and all of it is fetched at once, so nobody learns which games you have.
   IGDB agreed to this on December 28, 2026, with a visible "Data from IGDB.com" and a link. */
const fs = require('fs');
const LIST = 'https://raw.githubusercontent.com/Bigrigster10/lodestar/data/lengths.json', DAY = 864e5, AGAIN = 6 * 36e5;
const good = (t) => (Array.isArray(t) && t.length === 3 && t.every((m) => Number.isInteger(m) && m >= 0 && m < 3e5) && t.some(Boolean) ? t : null);

/** get(url) -> what's there, read. may() -> may it be fetched? changed() there's a new list */
module.exports = ({ file, get, may, changed }) => {
  let list = null, tried = 0;
  const known = () => { if (!list) { try { list = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { /* none yet */ } if (!list || !list.games || typeof list.games !== 'object') list = { got: 0, games: {} }; } return list; };
  async function fetchList() {
    tried = Date.now();
    try {
      const l = await get(LIST);
      if (!l || l.v !== 1 || !l.games || typeof l.games !== 'object') return;
      list = { got: Date.now(), at: l.at, games: l.games };
      await fs.promises.writeFile(file(), JSON.stringify(list)).catch(() => {});
      changed();
    } catch { /* no internet: later */ }
  }
  /** [story, story and extras, everything] in minutes, 0 for what isn't known, or null. Never waits. */
  return { of(id) {
    if (!/^\d+$/.test(String(id || ''))) return null;
    const k = known();
    if (Date.now() - k.got > 7 * DAY && Date.now() - tried > AGAIN && may()) fetchList();
    return Object.hasOwn(k.games, id) ? good(k.games[id]) : null;
  } };
};
