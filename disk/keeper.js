'use strict';
/*
  Save backups, Lodestar's side: which games there are, where each one may keep its saves, when they're copied, and what the
  window hears of it. The copying itself is done by saves.js in the helper process.
*/
const fs = require('fs'), path = require('path'), os = require('os');
const { filed } = require('./saves'), { finder } = require('./savelist'), { GENERIC_DIRS } = require('../adder/scan');

const LIST = 'https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/master/data/manifest.yaml', LIST_MS = 14 * 864e5, DAY = 864e5;
const ms = (name, or) => Number(process.env[name]) || or;

/* Emulators: how their program is called, and where they save. <Emulator> is its folder. Most look there first ("portable")
   and in your own folders otherwise, so both are looked at. What isn't here: xemu, which has one 8 GB file for everything. */
const D = '<Documents>', R = '<Roaming>', L = '<Local>', E = '<Emulator>', both = (dirs, parts) => dirs.flatMap((d) => parts.map((p) => `${d}/${p}`));
const EMUS = [
  ['retroarch', 'RetroArch', /^retroarch/i, [...both([E, `${R}/RetroArch`], ['saves', 'states', 'system/dc/vmu_save_*.bin', 'system/pcsx2/memcards'])]],
  ['duckstation', 'DuckStation', /^duckstation/i, both([E, `${D}/DuckStation`, `${L}/DuckStation`], ['memcards', 'savestates'])],
  ['pcsx2', 'PCSX2', /^pcsx2/i, both([E, `${D}/PCSX2`], ['memcards', 'sstates'])],
  ['ppsspp', 'PPSSPP', /^ppsspp/i, both([`${E}/memstick`, `${D}/PPSSPP`], ['PSP/SAVEDATA', 'PSP/PPSSPP_STATE'])],
  ['dolphin', 'Dolphin', /^dolphin/i, both([`${E}/User`, `${D}/Dolphin Emulator`, `${R}/Dolphin Emulator`], ['GC', 'StateSaves', 'Wii/title/*/*/data'])],
  ['rpcs3', 'RPCS3', /^rpcs3/i, both([E], ['dev_hdd0/home/*/savedata', 'dev_hdd0/home/*/trophy'])],
  ['xenia', 'Xenia', /^xenia/i, both([E, `${D}/Xenia`], ['content/*/00000001', 'content/*/*/00000001', 'content/*/FFFE07D1/00010000'])],
  ['cemu', 'Cemu', /^cemu/i, both([E, `${E}/portable`, `${R}/Cemu`], ['mlc01/usr/save'])],
  ['ryujinx', 'Ryujinx', /^ryujinx/i, both([`${E}/portable`, `${R}/Ryujinx`], ['bis/user/save', 'bis/user/saveMeta'])],
  ...['yuzu', 'suyu', 'sudachi', 'citron', 'eden'].map((n) => [n, n[0].toUpperCase() + n.slice(1), new RegExp('^' + n, 'i'), both([`${E}/user`, `${R}/${n}`], ['nand/user/save'])]),
  ...['Citra', 'Lime3DS', 'Azahar'].map((n) => [n.toLowerCase(), n, new RegExp('^' + n, 'i'), both([`${E}/user`, `${R}/${n}`], ['sdmc/Nintendo 3DS/*/*/title/*/*/data', 'sdmc/Nintendo 3DS/*/*/extdata', 'states'])]),
  ['vita3k', 'Vita3K', /^vita3k/i, both([E, `${E}/portable`, `${R}/Vita3K/Vita3K`], ['ux0/user/*/savedata'])],
  ['shadps4', 'shadPS4', /^shadps4/i, both([`${E}/user`, `${R}/shadPS4`], ['savedata', 'home/*/savedata'])],
  ['flycast', 'Flycast', /^flycast/i, both([`${E}/data`, `${R}/Flycast/data`], ['vmu_save_*.bin', '*.state'])],
  ['redream', 'Redream', /^redream/i, both([E, `${R}/redream`], ['vmu*.bin', 'states'])],
  ['mame', 'MAME', /^mame/i, both([E], ['nvram', 'sta', 'hi'])],
  ['mgba', 'mGBA', /^mgba/i, both([E, `${R}/mGBA`], ['*.sav', '*.ss?'])],
  ['snes9x', 'Snes9x', /^snes9x/i, both([E], ['Saves'])],
  ['mesen', 'Mesen', /^mesen/i, both([E, `${D}/Mesen2`], ['Saves', 'SaveStates'])],
  ['project64', 'Project64', /^project64/i, both([E], ['Save'])],
  ['bizhawk', 'BizHawk', /^emuhawk/i, both([E], ['*/SaveRAM', '*/State'])],
].map(([id, name, exe, find]) => ({ id, name, exe, find }));
const NEXT_TO = ['sav', 'srm', 'dsv', 'eep', 'fla', 'sra', 'mpk', 'state', 'state?', 'state.auto', 'ss?', 'ml?'];

module.exports = (x) => {   // what main.js lends: see there
  const { drives } = x, notes = () => x.settings().saves || (x.settings().saves = {}), home = x.home;
  const dest = () => notes().dir || path.join(home, 'Lodestar Backups'), listFile = () => path.join(x.data(), 'save-places.json');
  let sets = null, running = null, chain = Promise.resolve(), waiting = 0, restoring = false, problems = new Map(), known = null, knownT = null, listErr = '';
  const tell = () => x.changed();

  // ---------------------------------------------------------------- the list of save places
  function fromFile() {
    clearTimeout(knownT); knownT = setTimeout(() => { known = null; }, 60000); if (knownT.unref) knownT.unref();   // a few MB nobody needs in between
    if (!known) { try { const j = JSON.parse(fs.readFileSync(listFile(), 'utf8')); known = { at: j.at, etag: j.etag, find: finder(j) }; } catch { known = null; } }
    return known;
  }
  async function ready() {
    const k = fromFile();
    if ((k && Date.now() - k.at < LIST_MS) || !x.lookups()) return;
    try {
      const r = await fetch(LIST, { headers: { 'user-agent': 'Lodestar/' + x.version, ...(k && k.etag ? { 'if-none-match': k.etag } : {}) }, signal: AbortSignal.timeout(90000) }), etag = r.headers.get('etag') || '';
      if (r.status === 304 && k) { const j = JSON.parse(fs.readFileSync(listFile(), 'utf8')); fs.writeFileSync(listFile(), JSON.stringify({ ...j, at: Date.now() })); known = null; listErr = ''; return; }
      if (!r.ok) throw new Error(String(r.status));
      const raw = listFile() + '.raw'; fs.writeFileSync(raw, await r.text());
      try { await drives.outside('saveList', [raw, listFile(), { at: Date.now(), etag }, ms('AM_SAVES_LEAST', 5000)]); } finally { fs.unlink(raw, () => {}); }
      known = null; listErr = '';
    } catch { listErr = 'Lodestar couldn\'t get the list of where games keep their saves. It tries again next time.'; }
  }

  // ---------------------------------------------------------------- whose saves are where
  const base = (steam) => ({ Home: home, Documents: x.documents(), Roaming: process.env.APPDATA, Local: process.env.LOCALAPPDATA, LocalLow: path.join(home, 'AppData', 'LocalLow'), Public: process.env.PUBLIC, ProgramData: process.env.PROGRAMDATA, ...(steam ? { Steam: steam } : {}) });
  const WORDS = { base: 'Game', winDocuments: 'Documents', winAppData: 'Roaming', winLocalAppData: 'Local', home: 'Home', winPublic: 'Public', winProgramData: 'ProgramData', root: 'Steam' };
  /** A place from the list in our words, or null when it means nothing on Windows. */
  function place(p) {
    p = p.replace(/\\/g, '/').replace(/^<winLocalAppData>Low\//i, '<LocalLow>/').replace(/^<home>\/AppData\/LocalLow\//i, '<LocalLow>/').replace(/^<root>\/<game>/, '<base>')
      .replace(/<storeUserId>/g, '*').replace(/<osUserName>/g, os.userInfo().username).replace(/^<(\w+)>/, (m, w) => (WORDS[w] ? `<${WORDS[w]}>` : m));
    return /^(<(Game|Documents|Roaming|Local|LocalLow|Home|Public|ProgramData|Steam)>|[a-z]:)\/[^<>]+$/i.test(p) ? p : null;
  }
  const placesOf = (hit) => (hit ? hit.files.map(place).filter(Boolean).flatMap((p) => (p.startsWith('<Documents>/') ? [p, p.replace('<Documents>', '<Home>/Documents')] : [p])) : []);
  /** "<Label>/…" for a folder we know by its full path. */
  const spot = (places, p) => { const f = filed(places, p); return !f ? null : f.replace(/^Drive ([A-Z])\//, '$1:/').replace(/^([A-Z][a-zA-Z]+)\//, '<$1>/'); };

  const keyOk = (key) => typeof key === 'string' && /^(steam:\d+|local:.+|emu:\w+|rom:.+)$/.test(key);
  async function target(key, ctx) {
    const kind = key.split(':')[0], id = key.slice(kind.length + 1), list = ctx.find || (() => null);
    if (kind === 'steam' && /^\d+$/.test(id)) {
      const e = x.lib()[key]; if (!e) return null;
      const hit = list(id, e.name), lib = ctx.libs.get(id);
      return { key, name: e.name, places: base(ctx.steam), find: [...(ctx.steam ? [`<Steam>/userdata/*/${id}/remote`] : []), ...placesOf(hit)], reg: hit ? hit.reg : [], ...(lib ? { steam: { lib, app: id }, on: lib } : {}) };
    }
    if (kind === 'local') {
      const e = x.lib()[key]; if (!e) return null;
      const g = x.local(id), places = { ...base(ctx.steam) }, hit = list(e.appId, e.name);
      if (g.dir) { let d = g.dir; for (let i = 0; i < 4 && !g.found && GENERIC_DIRS.has(path.basename(d).toLowerCase()); i++) d = path.dirname(d); places.Game = d; }
      const find = placesOf(hit);
      for (const b of g.bases) { if (e.appId) find.push(spot(places, path.join(b, String(e.appId)))); if (g.own.includes(b) && places.Game && filed(places, b) && filed(places, b).startsWith('Game/')) find.push(spot(places, b)); }
      return { key, name: x.nameOf(id) || e.name, places, find: [...new Set(find.filter(Boolean))], reg: hit ? hit.reg : [], ...(g.dir ? { on: g.dir } : {}) };
    }
    if (kind === 'emu') {
      if (id === 'roms') { const roms = x.roms.folder(); return roms ? { key, name: 'Saves next to your ROMs', places: { ...base(''), Roms: roms }, find: NEXT_TO.map((n) => `<Roms>/*/*.${n}`), on: roms } : null; }
      const e = EMUS.find((m) => m.id === id); if (!e) return null;
      const exe = (await emuExes(ctx)).get(id), places = base(''); if (exe) places.Emulator = path.dirname(exe);
      const find = [...e.find];
      if (id === 'retroarch' && exe) for (const [k] of [['savefile_directory'], ['savestate_directory']]) {   // you can have told it to save elsewhere
        const m = new RegExp(`^${k}\\s*=\\s*"([^"]+)"`, 'm').exec(await fs.promises.readFile(path.join(places.Emulator, 'retroarch.cfg'), 'utf8').catch(() => '')), v = m && m[1].replace(/^:/, places.Emulator).replace(/^~/, home);
        if (v && path.isAbsolute(v)) { const s = spot(places, path.resolve(v)); if (s && !find.includes(s)) find.push(s); }
      }
      return { key, name: e.name, places, find, reg: [], ...(exe ? { on: exe } : {}) };
    }
    return null;
  }
  const emuOf = (exe) => { const e = exe && EMUS.find((m) => m.exe.test(path.basename(exe))); return e ? e.id : null; };
  async function emuExes(ctx) {
    if (!ctx.emus) { ctx.emus = new Map(); for (const exe of await x.roms.emus().catch(() => [])) { const id = emuOf(exe); if (id && !ctx.emus.has(id)) ctx.emus.set(id, exe); } }
    return ctx.emus;
  }
  async function context() {
    await ready();
    const steam = await x.steamFolder().catch(() => null), libs = new Map(), k = fromFile();
    if (steam) try {
      let lib = '';
      for (const line of (await fs.promises.readFile(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8')).split(/\r?\n/)) {
        const p = /^\s*"path"\s+"(.+)"\s*$/.exec(line), a = /^\s*"(\d+)"\s+"\d+"\s*$/.exec(line);
        if (p) lib = path.normalize(p[1].replace(/\\\\/g, '\\')); else if (a && lib) libs.set(a[1], lib);
      }
    } catch { /* no installed games, then */ }
    return { steam, libs, find: k && k.find, emus: null };
  }

  // ---------------------------------------------------------------- copying
  const line = (job) => { waiting++; const p = chain.then(job).finally(() => { waiting--; }); chain = p.catch(() => {}); return p; };
  async function destOk() { const why = await drives.why(dest()); if (why) throw new Error(`Your backups are on ${drives.driveOf(dest())}, and it ${why === 'gone' ? "isn't connected" : "isn't answering"}.`); }
  async function relist() { await destOk(); sets = await drives.outside('savesList', [dest()]); return sets; }
  const say = (r) => (r.big ? `Its saves come to ${(r.big / 1e9).toFixed(1)} GB or more, which is too much to copy each time.` : r.busy ? `${r.busy} was in use.` : r.error || '');
  /** Where to look, for these or for everything there is. */
  async function plan(keys) {
    const ctx = await context(), all = [];
    for (const key of keys || [...Object.keys(x.lib()).filter((k) => /^(steam|local):/.test(k)), 'emu:roms', ...EMUS.map((e) => 'emu:' + e.id)]) {
      const t = await target(key, ctx).catch(() => null); if (t && (t.find.length || t.reg.length)) all.push(t);
    }
    return all;
  }
  /** Backs up these, or everything there is. -> what became of each */
  const copy = (keys, why, asked) => line(async () => {
    await destOk();
    running = { done: 0, total: keys ? keys.length : 0 }; tell();
    try {
      const all = await plan(keys), groups = new Map(), out = new Map();
      for (const t of all) {
        const away = t.on && !drives.own(t.on) ? await drives.why(t.on) : null;
        if (away) { out.set(t.key, { error: `${drives.says(t.on, away)}.`, away: true }); continue; }
        const at = !drives.own(dest()) ? dest() : t.on && !drives.own(t.on) ? t.on : dest(), k = drives.driveOf(at) || 'own';
        if (!groups.has(k)) groups.set(k, [at, []]); groups.get(k)[1].push(t);
      }
      running.total = all.length; let before = out.size, told = 0;
      for (const [at, list] of groups.values()) {
        try {
          const r = await drives.outside('savesRun', [at, dest(), list, why], (n) => { running.done = before + n; if (Date.now() - told > 300) { told = Date.now(); tell(); } });
          for (const [k, v] of r) out.set(k, v);
        } catch (e) { for (const t of list) out.set(t.key, { error: e.message, away: true }); }
        before += list.length;
      }
      for (const t of all) { const r = out.get(t.key) || {}, text = say(r); if (text && !(r.away && !asked)) problems.set(t.key, { name: t.name, text }); else if (!text) problems.delete(t.key); }
      if (!keys) { notes().swept = Date.now(); x.save(); }
      await relist().catch(() => {});
      return out;
    } finally { running = null; tell(); }
  });

  /** A game or emulator was just closed. */
  const later = new Map();
  function played(key, tries = 0) {
    if (!notes().on || !keyOk(key)) return;
    clearTimeout(later.get(key));
    later.set(key, setTimeout(async () => {
      later.delete(key);
      try {
        const keys = key.startsWith('emu:') ? [key, 'emu:roms'] : [key], r = (await copy(keys, 'played')).get(key);
        if (r && r.busy && tries < 3) played(key, tries + 1);
      } catch { /* the backup drive isn't there: the daily round gets it */ }
    }, tries ? ms('AM_SAVES_AGAIN_MS', 30000) : ms('AM_SAVES_AFTER_MS', 6000)));
  }
  const round = () => { if (notes().on && !waiting && Date.now() - (notes().swept || 0) > DAY) copy(null, 'day').catch(() => {}); };

  // ---------------------------------------------------------------- what the window asks
  const present = (key) => { const e = x.lib()[key]; return !!e && !e.gone; };
  /** A game's backups. One that moved, or came back after Windows was reinstalled, has another key but the same name. */
  function setOf(key, name) {
    const l = sets || [], own = l.find((s) => s.key === key); if (own) return own;
    const n = String(name || '').toLowerCase(), kind = key.split(':')[0];
    return (n && kind === 'local' && l.find((s) => s.key.startsWith('local:') && s.name.toLowerCase() === n && !present(s.key))) || null;
  }
  /** What a key from the window stands for: an emulated game's saves are kept by its emulator. */
  async function which(key) {
    if (!keyOk(key)) throw new Error("Lodestar doesn't know that game.");
    if (!key.startsWith('rom:')) { const e = x.lib()[key]; if (!e && !key.startsWith('emu:')) throw new Error("Lodestar doesn't know that game."); return { key, name: e ? (key.startsWith('local:') && x.nameOf(key.slice(6))) || e.name : '', only: '' }; }
    const u = await x.roms.uses(key.slice(4)).catch(() => null), id = u && emuOf(u.exe), e = EMUS.find((m) => m.id === id);
    return e ? { key: 'emu:' + id, name: e.name, emu: e.name, only: id === 'retroarch' ? path.basename(u.file, path.extname(u.file)) : '', exe: u.exe } : { key: '', name: '', only: '' };
  }
  async function info(key) {
    const w = await which(key); if (!sets) await relist().catch(() => {});
    const s = w.key ? setOf(w.key, w.name) : null; let versions = s ? s.versions : [];
    if (s && w.only) versions = await drives.outside('savesOf', [dest(), s.dir, w.only]).catch(() => []);
    const p = problems.get(w.key);
    return { on: !!notes().on, can: !!w.key, emu: w.emu || '', alone: !!w.only, busy: !!running, dir: s ? s.dir : '', problem: p ? p.text : '', versions: versions.slice().sort((a, b) => b.at - a.at).map(({ file, at, why, n, bytes, keep }) => ({ file, at, why, n, bytes, keep: !!keep })) };
  }
  async function now(key) {
    const w = await which(key); if (!w.key) throw new Error("Lodestar doesn't know where this emulator keeps its saves.");
    const r = (await copy(w.key === 'emu:retroarch' ? [w.key, 'emu:roms'] : [w.key], 'asked', true)).get(w.key) || { none: true };
    if (say(r)) throw new Error(say(r));
    return r.made ? 'made' : r.same ? 'same' : 'none';
  }
  async function back(key, file) {
    const w = await which(key), s = w.key && setOf(w.key, w.name); if (!s || !s.versions.some((v) => v.file === file)) throw new Error("That backup isn't there any more.");
    const open = await x.isOpen(w.key, w.exe); if (open) throw new Error(`${open} is running. Close it first, then try again.`);
    return line(async () => {
      restoring = true; running = { done: 0, total: 0 }; tell();
      try {
        await destOk(); const t = await target(w.key, await context()); if (!t) throw new Error("Lodestar doesn't know that game.");
        if (t.on && !drives.own(t.on)) { const why = await drives.why(t.on); if (why) throw new Error(`${drives.says(t.on, why)}. ${drives.advice(t.on, why)}, then try again.`); }
        return await drives.outside('savesBack', [!drives.own(dest()) ? dest() : t.on || dest(), dest(), t, { dir: s.dir, file }, w.only]);
      } finally { restoring = false; running = null; await relist().catch(() => {}); tell(); }
    });
  }
  async function keep(key, file, on) { const w = await which(key), s = w.key && setOf(w.key, w.name); if (!s) throw new Error("That backup isn't there any more."); await line(async () => { await destOk(); await drives.outside('savesKeep', [dest(), s.dir, file, !!on]); await relist(); }); tell(); return true; }
  async function status() {
    if (!sets) await relist().catch(() => {});
    const l = sets || [], why = await drives.why(dest()).catch(() => null);
    return { on: !!notes().on, dir: dest(), away: why ? `${drives.says(dest(), why)}.` : '', running, games: l.length, versions: l.reduce((n, s) => n + s.versions.length, 0), bytes: l.reduce((n, s) => n + s.versions.reduce((m, v) => m + (v.zip || 0), 0), 0), last: Math.max(0, ...l.flatMap((s) => s.versions.map((v) => v.at))), swept: notes().swept || 0, problems: [...problems.values()].slice(0, 30), list: listErr || (!fromFile() && !x.lookups() ? 'To know where most games keep their saves, Lodestar needs a list from the internet. Turn on "Look things up online" for it.' : '') };
  }
  async function turn(on) { notes().on = !!on; x.save(); if (on) copy(null, 'first').catch((e) => { problems.set('', { name: 'Backups', text: e.message }); tell(); }); tell(); return true; }
  async function settle(dir) {
    dir = path.resolve(dir); const was = dest(); if (dir.toLowerCase() === was.toLowerCase()) return { moved: 0 };
    if ([was, dir].some((a, i, l) => (l[1 - i] + '\\').toLowerCase().startsWith((a + '\\').toLowerCase()))) throw new Error('Choose a folder that is not inside the one you have now.');
    const why = await drives.why(dir); if (why) throw new Error(`${drives.says(dir, why)}.`);
    return line(async () => {
      running = { done: 0, total: 0 }; tell();
      try { const moved = (await drives.why(was)) ? 0 : await drives.outside('savesMove', [!drives.own(dir) ? dir : was, was, dir]); notes().dir = dir; x.save(); sets = null; await relist().catch(() => {}); return { moved, was }; } finally { running = null; tell(); }
    });
  }
  return { plan, played, round, info, now, back, keep, status, turn, settle, dest, emuOf, on: () => !!notes().on, busy: () => restoring, idle: () => chain, all: () => copy(null, 'asked', true),
    folder: async (key) => { const w = key ? await which(key) : null, s = w && w.key && setOf(w.key, w.name); await destOk(); return s ? path.join(dest(), s.dir) : dest(); } };
};
module.exports.EMUS = EMUS;
