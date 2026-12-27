// What hidden achievements ask for: from Steam's public list, once a month per game, and not at all when online lookups are off.
const { ok, eq, summary } = require('../adder/helpers');
const S = require('./stage')('words'), { call, start } = S;
let asked = [], mode = 'ok'; const before = global.fetch;
global.fetch = async (url, o) => {
  const u = new URL(String(url));
  if (!/IPlayerService\/GetGameAchievements/.test(u.pathname)) return before(url, o);
  asked.push(u); if (mode === 'offline') throw new Error('offline');
  const say = (x, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, text: async () => JSON.stringify(x) });
  return mode === 'busy' ? say({}, 500) : say({ response: { achievements: [{ internal_name: 'A', localized_name: 'Open', localized_desc: 'Seen by all', hidden: false }, { internal_name: 'B', localized_name: 'Secret', localized_desc: 'Find the cellar', hidden: true }, { internal_name: 'C', localized_name: 'Quiet', localized_desc: '', hidden: true }] } });
};
(async () => {
  await start(); mode = 'offline';
  eq(await call('ach-texts', '70'), {}, 'no answer: nothing to show, and no error'); mode = 'busy'; eq(await call('ach-texts', '70'), {}, 'the same when Steam is busy');
  mode = 'ok'; asked = []; const two = await Promise.all([call('ach-texts', '70'), call('ach-texts', 70)]);
  eq(two, [{ B: 'Find the cellar' }, { B: 'Find the cellar' }], 'the texts of the hidden ones'); eq(asked.length, 1, 'asked once');
  eq([...asked[0].searchParams.keys()].sort(), ['appid', 'language'], 'with only the game and the language');
  await start(); asked = []; eq([await call('ach-texts', '70'), asked.length], [{ B: 'Find the cellar' }, 0], 'and remembered after a restart');
  for (const bad of ['', null, '../70', '7a', '99999999999']) await call('ach-texts', bad); eq(asked.length, 0, 'only for Steam numbers');
  await call('prefs-set', { lookups: false }); eq([await call('ach-texts', '71'), asked.length, await call('ach-texts', '70')], [{}, 0, { B: 'Find the cellar' }], 'lookups off: nobody is asked, what is known stays');
  summary(); process.exit(process.exitCode || 0);
})().catch((e) => { ok(false, 'crashed: ' + e.stack); process.exit(1); });
