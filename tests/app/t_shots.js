// Your screenshots in one place, how much room games take, and achievement names without a Steam key.
const fs = require('fs'), path = require('path');
const { ok, eq, summary, sleep } = require('../adder/helpers');
const S = require('./stage')('shots'), { call, start } = S;
const w = (p, c = 'x') => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); return p; };
const { find, titleOf } = require('../../disk/shots'), { bytesOf, installed } = require('../../disk/space');
const asked = [], before = global.fetch;
global.fetch = async (url, o) => {
  const u = new URL(String(url)); if (!/GetGameAchievements/.test(u.pathname)) return before(url, o);
  asked.push(u.searchParams.get('appid'));
  return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ response: u.searchParams.get('appid') === '4242' ? { achievements: [{ internal_name: 'ACH_A', localized_name: 'First Light', localized_desc: 'Light the lamp', icon: 'abc.jpg', icon_gray: 'def.jpg', hidden: true }] } : {} }) };
};
(async () => {
  // ---- names
  eq(['Hollow Knight 2025-05-10 22-37-12.png', 'DOOM\u00ae 12_27_2026 3_45_12 AM.png', 'Halo 3 27.12.2026 15_45_12 (2).jpg', 'Portal 2 Screenshot 2025.05.10 - 22.37.12.33.png', 'Portal 2_2025.05.10-22.37.png'].map(titleOf), ['Hollow Knight', 'DOOM', 'Halo 3', 'Portal 2', 'Portal 2'], 'the name of the game is read from the file name');
  // ---- finding them
  const steam = process.env.LODESTAR_STEAM_DIR, v = path.join(process.env.USERPROFILE, 'Videos'), r = path.join(steam, 'userdata', '22', '760');
  const a = w(path.join(r, 'remote', '70', 'screenshots', '20250510223712_1.jpg')), th = w(path.join(r, 'remote', '70', 'screenshots', 'thumbnails', '20250510223712_1.jpg'));
  w(path.join(r, 'remote', '9999999999', 'screenshots', '20250511223712_1.jpg')); w(path.join(r, 'screenshots.vdf'), '"screenshots"\n{\n"shortcutnames"\n{\n"9999999999" "My Shortcut"\n}\n}\n');
  const c = w(path.join(v, 'Captures', 'Hollow Knight 2025-05-10 22-37-12.png')); w(path.join(v, 'Captures', 'clip.mp4')); w(path.join(v, 'Captures', 'desktop.ini'));
  const n = w(path.join(v, 'Portal 2', 'Portal 2 Screenshot 2025.05.10 - 22.37.12.33.png')); w(path.join(v, 'Holiday', 'IMG_1.jpg')); w(path.join(v, 'me.png'));
  const l = await find({ steam, videos: v });
  eq(l.map((x) => [x.app || '', x.name]).sort(), [['', 'Hollow Knight'], ['', 'Portal 2'], ['70', ''], ['9999999999', 'My Shortcut']].sort(), "Steam's, Game Bar's and NVIDIA's, and no other pictures of yours");
  const x = l.find((s) => s.app === '70'); ok(x.file === a && x.thumb === th, 'with the small copy Steam made'); eq(new Date(x.at * 1000).getFullYear(), 2025, 'and when it was taken');
  ok(l.every((s, i) => !i || l[i - 1].at >= s.at), 'newest first'); eq(await find({ steam: null, videos: path.join(v, 'no') }), [], 'nothing there: an empty list');
  // ---- through the program
  await start(); const got = await call('shots'); eq(got.length, 4, 'the window gets them'); ok(got.every((s) => /^file:/.test(s.big) && s.id && !('file' in s)), 'as addresses it can show');
  await call('shot-show', got[0].id); let bad = 0; for (const id of ['C:/Windows/win.ini', '', null, 'nope']) await call('shot-show', id).then(() => {}, () => bad++); eq(bad, 4, 'only pictures from the list can be opened');
  // ---- room
  const g = path.join(S.data, '..', 'D', 'Big'); w(path.join(g, 'a.bin'), Buffer.alloc(3000)); w(path.join(g, 'sub', 'b.bin'), Buffer.alloc(500)); eq(await bytesOf(g), 3500, 'a folder is added up, with what is in it'); eq(await bytesOf(path.join(g, 'no')), null, 'a folder that is gone has no size');
  w(path.join(steam, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"\n{\n"0"\n{\n"path" "${steam.replace(/\\/g, '\\\\')}"\n"apps"\n{\n"70" "5"\n}\n}\n}\n`);
  w(path.join(steam, 'steamapps', 'appmanifest_70.acf'), '"AppState"\n{\n"appid" "70"\n"name" "Half"\n"SizeOnDisk" "123456789"\n}\n');
  eq((await installed(steam)).map((y) => [y.app, y.name, y.bytes]), [['70', 'Half', 123456789]], "Steam's games: Steam knows their size");
  const sp = await call('space'); ok(sp.games.some((y) => y.key === 'steam:70' && y.bytes === 123456789), 'the window hears of it'); ok(sp.drives.length && sp.drives.every((d) => d.total >= d.free && d.free > 0), 'and how full the drives are');
  // ---- names of achievements, without Steam connected
  const { D, exe, emu, saves, has, now, until } = S, game = async (n) => (await call('found-games')).games.find((q) => q.name === n);
  exe(D('Games', 'Lamp', 'lamp.exe')); emu(D('Games', 'Lamp'), 4242, null); saves(4242, { ACH_A: now() - 50 });
  exe(D('Games', 'Odd', 'odd.exe')); emu(D('Games', 'Odd'), 4343, null); saves(4343, { ACH_9: now() - 50 });
  await has([['Lamp', 'lamp.exe'], ['Odd', 'odd.exe']].map(([name, p]) => ({ name, exe: D('Games', name, p) }))); await start();
  ok(await until(async () => { const q = await game('Lamp'); return q && q.achievements.length && q.achievements[0].name === 'First Light'; }), 'without Steam connected, names come from the public list');
  const q = (await game('Lamp')).achievements[0]; eq([q.desc, q.icon], ['Light the lamp', 'https://cdn.akamai.steamstatic.com/steamcommunity/public/images/apps/4242/abc.jpg'], 'with the text and the picture');
  ok(await until(async () => asked.includes('4343')), 'the other one is asked for, too'); await sleep(300); eq((await game('Odd')).achievements.map((z) => z.name), ['9'], 'when the list has nothing, the raw name stays');
  // measuring
  await call('space-measure'); ok(await until(async () => { const s = await call('space'); return !s.busy && s.games.filter((z) => /^local:/.test(z.key)).every((z) => z.bytes > 0); }), 'games Steam does not know are added up when asked'); await start(); ok((await call('space')).games.filter((z) => /^local:/.test(z.key)).length === 2 && (await call('space')).games.every((z) => z.bytes > 0), 'and remembered');
  const k = asked.length; await call('prefs-set', { lookups: false }); exe(D('Games', 'Third', 'third.exe')); emu(D('Games', 'Third'), 4444, null); saves(4444, { Z: now() }); await has([{ name: 'Third', exe: D('Games', 'Third', 'third.exe') }]); await start(); await sleep(900); eq(asked.length, k, 'lookups off: nobody is asked');
  summary(); process.exit(process.exitCode || 0);
})().catch((e) => { ok(false, 'crashed: ' + e.stack); process.exit(1); });
