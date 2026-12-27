// Sounds: each kind has its own switch, and one button leaves only the one for achievements.
const { launch, site } = require('./pw'), path = require('path');
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await launch(), errs = [], p = await b.newPage({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' }); p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(5000);
  await p.addInitScript(() => {   // counts tones instead of playing them
    window.__tones = 0; const node = () => ({ connect: (x) => x, start() { window.__tones++; }, stop() {}, frequency: {}, gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} } });
    window.AudioContext = class { constructor() { this.currentTime = 0; this.state = 'running'; } createOscillator() { return node(); } createGain() { return node(); } resume() {} suspend() {} close() { return Promise.resolve(); } };
    document.hasFocus = () => true;
  });
  await p.goto(site('index.html')); await p.waitForTimeout(1200);
  const $ = (f, a) => p.evaluate(f, a), rest = (n = 250) => p.waitForTimeout(n), on = (k) => p.getAttribute(`#set-sound [data-sw=${k}]`, 'aria-checked'), pref = () => $(() => [S.prefs.sound, S.prefs.sndWin, S.prefs.sndBig, S.prefs.sndVid]);
  const settings = async () => { await $(() => go('ach')); await p.click('#gear'); await rest(400); }, press = async () => { await $(() => { window.__tones = 0; Big.open(); }); await rest(500); for (const k of ['ArrowDown', 'ArrowRight', 'ArrowDown']) { await p.keyboard.press(k); await rest(90); } const n = await $(() => window.__tones); await $(() => Big.close()); await rest(300); return n; };
  await settings();
  ok(await p.isVisible('.set-nav [data-goto=set-sound]') && await p.$('#set-sound #s_vol') && await p.$('#set-sound [data-seg=sound]'), 'Settings has a section for sounds, with the one for achievements in it');
  ok(await on('sndWin') === 'true' && await on('sndBig') === 'true' && await on('sndVid') === 'true', 'all are on at first');
  ok(await press() > 0, 'big picture mode has its tones');
  await settings(); await p.click('#set-sound [data-sw=sndBig]'); await rest();
  ok((await pref())[2] === false && await press() === 0, 'and none once they are off');
  await settings(); await p.click('#set-sound [data-sw=sndBig]'); await rest(); await p.click('#set-sound [data-seg=sound] [data-v=none]'); await rest(); await p.click('#s_only'); await rest();
  ok(JSON.stringify(await pref()) === '["chime",false,false,false]', 'one button leaves only the sound for achievements ' + JSON.stringify(await pref()));
  ok(await on('sndWin') === 'false' && await on('sndBig') === 'false' && await on('sndVid') === 'false' && await p.isVisible('#set-sound [data-seg=sound] .on[data-v=chime]') && await p.isDisabled('#s_only'), 'and the page shows it');
  if (process.env.SAVE_PICS) { await $(() => document.querySelector('#set-sound').scrollIntoView()); await rest(400); await p.screenshot({ path: path.join(process.env.SAVE_PICS, 'sounds.png') }); }
  // whoever had big picture mode silent before keeps it that way
  await $(() => { delete S.prefs.sndBig; delete S.prefs.sndVid; localStorage.setItem('bigSound', 'off'); }); ok(await press() === 0, 'turned off before in big picture mode: still off'); await settings(); ok(await on('sndBig') === 'false' && await on('sndVid') === 'false', 'Settings says so, too');
  ok(!errs.length, 'no errors ' + JSON.stringify(errs)); await b.close();
})().catch((e) => { ok(false, 'crashed: ' + e.stack); process.exit(1); });
