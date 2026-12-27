// Connect your games: the window of the first start, and the ways back to it from the home menu, the Library and Settings.
const { launch, site } = require('./pw'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), errs = [];
  const open = async (o) => {
    const p = await b.newPage({ viewport: { width: 1240, height: 840 }, reducedMotion: 'reduce' }); p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript((o) => { let api; Object.defineProperty(window, 'api', { configurable: true, get: () => api, set: (a) => { api = a; const W = window.__c = { on: o.on || [], sets: [], tries: [], fail: '' }, ans = (d) => Promise.resolve({ ok: true, data: d });
      a.library = () => ans({ rev: W.on.length + 1, games: [{ key: 'epic:1', source: 'epic', gid: '1', name: 'Sail Away', total: 0, earned: 0, achievements: null, last: 0 }, ...(W.on.includes('steam') ? [{ key: 'steam:1', source: 'steam', gid: '1', appId: '1', name: 'Halo', total: 0, earned: 0, achievements: null, last: 0 }] : [])], playing: [], playtime: {}, sync: null, away: [], connected: W.on });
      const prefs = a.prefsGet; a.prefsGet = async () => { const r = await prefs(); return { ok: true, data: { ...r.data, startIn: 'hub', motion: o.ask ? 'system' : 'reduced', firstConnect: !!o.first } }; };
      const set = a.prefsSet; a.prefsSet = (x) => { W.sets.push(x); return set(x); };
      a.provStatus = (id) => ans({ connected: W.on.includes(id), label: id, note: '' }); a.provGames = () => ans([]);
      a.provConnect = (id, v) => { W.tries.push([id, v]); if (W.fail) return Promise.resolve({ ok: false, error: W.fail }); W.on.push(id); return ans({ label: id, note: '', games: [] }); };
            const play = a.play; a.play = async (...x) => (window.__epic ? { ok: true, data: 'epic' } : play(...x)); } }); }, o);
    await p.goto(site('index.html')); await p.waitForTimeout(900); p.setDefaultTimeout(5000); return p;
  };
  let p = await open({ first: true }); const $ = (f, a) => p.evaluate(f, a), txt = (q) => $((q) => { const e = document.querySelector(q); return e ? e.innerText : ''; }, q), rest = (n = 250) => p.waitForTimeout(n), pic = (n) => (process.env.SAVE_PICS ? p.screenshot({ path: path.join(process.env.SAVE_PICS, n + '.png') }) : null);

  // ---- the first start
  ok(/Connect your games/.test(await txt('.cnbox h2')), 'the first start asks which accounts you use');
  ok(await $(() => [...document.querySelectorAll('.cnlist b')].map((x) => x.textContent).join()) === 'Steam,Xbox,Epic Games,PlayStation,GOG,RetroAchievements', 'all of them are there, Steam first');
  ok(/Nova is signed in to Steam on this PC/.test(await txt('.cnlist')) && /Your Epic games are here already/.test(await txt('.cnlist')), 'it says what it knows already: ' + JSON.stringify((await txt('.cnlist')).slice(0, 200)));
  ok(await $(() => { const m = document.querySelector('.cnbox'); return m.scrollHeight <= m.clientHeight + 1 && document.activeElement.dataset.to === 'steam'; }), 'it fits, and starts at Steam'); await pic('cn-list');
  await p.click('[data-to=steam]'); await rest();
  ok(await p.inputValue('.cnbox #f_profile') === '76561199999265739' && /Nova, the Steam account on this PC/.test(await txt('.cnbox')), 'your Steam profile is filled in, only the key is left'); await pic('cn-steam');
  await p.click('.cnbox #go'); ok(/Fill in every field/.test(await txt('.cnbox #formmsg')), 'without a key it says so');
  await $(() => { window.__c.fail = 'Steam did not accept that key.'; }); await p.fill('.cnbox #f_key', 'k'.repeat(32)); await p.press('.cnbox #f_key', 'Enter'); await rest();
  ok(/did not accept/.test(await txt('.cnbox #formmsg')) && await p.isEnabled('.cnbox #go'), 'what went wrong shows there, and you can try again');
  await $(() => { window.__c.fail = ''; }); await p.click('.cnbox #go'); await rest(500);
  ok(await $(() => window.__c.tries.at(-1)[1].profile) === '76561199999265739', 'and it connects with that');
  ok(await $(() => { const l = document.querySelector('.cnlist li'); return l && l.classList.contains('on') && /Connected/.test(l.innerText) && !l.querySelector('button'); }), 'afterwards you are back at the list, with Steam connected'); await pic('cn-done');
  await p.click('[data-to=psn]'); await rest(); ok(/works like your PlayStation password/.test(await txt('.cnbox')) && await p.isVisible('.cnbox #f_ack'), 'the warnings are there, too');
  await p.click('.cnback'); ok(await $(() => document.activeElement.dataset.to) === 'psn', 'back goes to where you were');
  await p.click('.cnend [data-close]'); await rest(); ok(!await p.$('.cnbox') && await $(() => window.__c.sets.some((x) => x.connectSeen === true)), 'closing it is remembered, so it asks once');
  ok(!await p.$('#hub-connect') && await p.isVisible('#hub-accts'), 'with an account, the home menu has a quiet way back'); await p.click('#hub-accts'); await rest(); ok(await p.isVisible('.cnlist'), 'that works'); await p.keyboard.press('Escape'); await rest(); ok(!await p.$('.cnbox'), 'Escape closes it');
  await p.close();

  // ---- you skipped it
  p = await open({}); ok(!await p.$('.cnbox'), 'later it does not open by itself');
  ok(/Connect Steam, Xbox and your other accounts/.test(await txt('#hub-foot')), 'without any account, the home menu says so'); await pic('cn-hub');
  ok(await $(() => { const h = document.getElementById('hub'), c = document.getElementById('hub-foot').getBoundingClientRect(); return c.bottom <= innerHeight && h.scrollWidth <= h.clientWidth; }), 'and it fits');
  await $(() => go('lib')); await rest(400); ok(/Your Steam games aren't here yet/.test(await txt('.cnstrip')), 'the Library says that your Steam games are missing'); await pic('cn-lib');
  await p.click('[data-cn=steam]'); await rest(); ok(await p.inputValue('.cnbox #f_profile') === '76561199999265739', 'and takes you straight to Steam'); await p.keyboard.press('Escape'); await rest();
  await p.click('[data-cn=hush]'); await rest(); ok(!await p.$('.cnstrip') && await $(() => window.__c.sets.some((x) => x.connectHush)), 'or you send it away for good');
  await $(() => go('settings')); await rest(300); await p.click('#s_accts'); await rest(); ok(await p.isVisible('.cnlist'), 'Settings opens it as well'); await p.keyboard.press('Escape');
  await $(async () => { go('ach'); await setMode('steam'); }); await rest(400); ok(await p.inputValue('#main #f_profile') === '76561199999265739', "the Achievements tab's own form fills in your profile, too");
  await $(() => { window.__epic = true; go('lib'); const g = { ...libGames()[0], name: 'Sail Away' }; window.lPlayWas = 1; return lStart({ type: 'local', root: 'x' }).then((r) => { window.__r = r; }); }); ok(await $(() => window.__r) === 'epic', 'the window hears that Epic starts a game');
  await p.close();
  p = await open({ ask: true }); ok(await p.isVisible('#hub-connect') && await p.isVisible('#hub-wake'), 'also when Windows has animations off'); await p.close();
  p = await open({}); await $(() => { window.api.adder.state = async () => ({ ok: false, error: 'no Steam' }); Connect.open('steam'); }); await rest(); ok(await p.inputValue('.cnbox #f_profile') === '', 'without Steam on this PC the profile is yours to fill in'); await p.close();
  ok(!errs.length, 'no errors on the page: ' + errs.join(' | '));
  await b.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
