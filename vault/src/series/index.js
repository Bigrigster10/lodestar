'use strict';
// All series, in the order the hub shows them.
const SERIES = [
  'mk', 'sf', 'tekken',            // fighting
  'doom', 'halo', 'cod',           // shooters
  'gta', 're', 'mgs', 'sonic', 'thps', 'asc', 'tr', // action
  'nfs', 'fh', 'fm', 'gt', 'ac',   // racing
].map(id => require(`./${id}`));

// Game ids are namespaced by series: "mk/mk2", "doom/sigil".
const GAME_BY_ID = {};
for (const s of SERIES) {
  for (const g of s.games) {
    g.series = s.id;
    g.key = `${s.id}/${g.id}`;
    GAME_BY_ID[g.key] = g;
  }
}
const SERIES_BY_ID = Object.fromEntries(SERIES.map(s => [s.id, s]));

module.exports = { SERIES, SERIES_BY_ID, GAME_BY_ID };
