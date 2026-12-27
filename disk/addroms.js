'use strict';
/*
  "Add ROMs": puts game files where ES-DE (and Lodestar) look for them. You say which console they're for. This looks at what
  you chose, says what will happen with each game and why some can't go there, and only then copies or moves.

  Nothing that's already there is ever overwritten. A copy is made next to its place first and only gets its name once it's
  whole, so a stop or a crash leaves no half game. With "move", the original goes only after that.
*/
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const fsp = fs.promises, low = (s) => String(s).toLowerCase();
const ext = (n) => { const e = path.extname(n); return e && !/\s/.test(e) ? low(e) : ''; }, stem = (n) => (ext(n) ? n.slice(0, -ext(n).length) : n);
const inside = (a, b) => (low(b) + '\\').startsWith(low(a).replace(/\\+$/, '') + '\\');
const stat = (p) => fsp.lstat(p).catch(() => null), names = (d) => fsp.readdir(d, { withFileTypes: true }).catch(() => []);
const S = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

const PACK = new Set(['.zip', '.7z', '.rar']), SHEET = new Set(['.cue', '.gdi', '.ccd', '.mds', '.toc', '.m3u']), PART = new Set(['.bin', '.img', '.sub', '.raw', '.wav', '.iso', '.mdf', '.ogg', '.mp3', '.flac', '.ecm']);
const JUNK = /^\.(txt|nfo|diz|jpe?g|png|gif|bmp|webp|xml|dat|url|html?|pdf|srm|sav|state\d*|ini|db|md5|sha1|sfv|crc|json|log|lnk|exe|bat|cht|ips|bps|ups|xdelta|torrent|!qb|crdownload|part)$/;
const SPLIT = /\.(part\d+\.rar|r\d\d|z[01]\d|(7z|zip)\.\d{3})$/i, DISC = /\s*[([](?:disc|disk|cd)\s*(\w+)(?:\s+of\s+\d+)?[)\]]/i;
const ARCADE = /^(arcade|mame|fbneo|fba|neogeo$|cps|naomi|atomiswave|model[23]|daphne|cave|consolearcade|namco2x6|triforce|laserdisc|pgm)/;
const NOT_CONSOLE = /^(steam|epic|gog|desktop|emulators|ports?|windows\w*|win\d*\w*|pc|pcarcade|lutris|android\w*|flatpak|moonlight|tools|kodi|mess|bbcmicro-x|symbian|generic-applications|xbmc|trs-tools)$/;
const BIOS = /^(scph[\w-]*|gba_bios|gbc?_bios|dmg_boot|cgb_boot|bios7|bios9|firmware|bios_cd_[eju]|bios_[emjux]\w*|syscard\d|dc_boot|dc_flash|sega_101|mpr-\d+\S*|saturn_bios|disksys|neocd\S*|kick\d+\S*|ps[12]_?bios|mcpx_1\.0|complex_4627\S*|psxonpsp660)\.(bin|rom|zip|7z|fds|pce|bios|mec)$|\[bios\]/i;
const FOLDERS = /^(dos|scummvm|doom|quake|easyrpg|mugen|openbor|daphne|laserdisc|pc88|pc98|x68000|solarus|lutro|ags|chailove)$/;   // here a folder is a game, and its files make no sense alone
// One console under several names: ES-DE has a folder for each part of the world
const SAME = [['snes', 'snesna', 'sfc'], ['nes', 'famicom'], ['genesis', 'megadrive', 'megadrivejp'], ['tg16', 'pcengine'], ['tg-cd', 'pcenginecd'], ['segacd', 'megacd', 'megacdjp'], ['saturn', 'saturnjp'], ['sega32x', 'sega32xjp', 'sega32xna'], ['neogeocd', 'neogeocdjp']];
const kin = (id) => SAME.find((l) => l.includes(id)) || [id];
const BY_EXT = Object.fromEntries(Object.entries({ nes: 'nes unf unif', fds: 'fds', snes: 'sfc smc', n64: 'n64 z64 v64', gb: 'gb', gbc: 'gbc', gba: 'gba', nds: 'nds', n3ds: '3ds cci cxi', wii: 'wbfs', switch: 'nsp xci nsz xcz', wiiu: 'wua wux rpx', dreamcast: 'gdi cdi', gamegear: 'gg', mastersystem: 'sms',
  genesis: 'md gen smd', sega32x: '32x', tg16: 'pce', supergrafx: 'sgx', ngp: 'ngp', ngpc: 'ngc', wonderswan: 'ws', wonderswancolor: 'wsc', atarilynx: 'lnx', atari2600: 'a26', atari7800: 'a78', virtualboy: 'vb', pokemini: 'min', xbox360: 'xex', psvita: 'vpk', c64: 'd64', amiga: 'adf', atarijaguar: 'j64 jag' }).flatMap(([id, l]) => l.split(' ').map((e) => ['.' + e, id])));

/** What a disc image says it's for, by its first bytes: a list of consoles, or null when it doesn't say. */
async function sniff(file) {
  if (!['.iso', '.bin', '.img', '.gcm', '.rvz', '.ciso', '.gcz', '.xiso'].includes(ext(file))) return null;
  let fd; const b = Buffer.alloc(0x10020);
  try { fd = await fsp.open(file, 'r'); await fd.read(b, 0, b.length, 0); } catch { return null; } finally { if (fd) await fd.close().catch(() => {}); }
  const at = (o, n) => b.toString('latin1', o, o + n);
  for (const o of [0, 0x58]) { if (b.readUInt32BE(o + 0x1c) === 0xc2339f3d) return ['gc']; if (b.readUInt32BE(o + 0x18) === 0x5d1c9ea3) return ['wii']; }
  for (const o of [0, 0x10]) { const t = at(o, 16); if (/^SEGA SEGASATURN/.test(t)) return ['saturn']; if (/^SEGA SEGAKATANA/.test(t)) return ['dreamcast']; if (/^SEGADISCSYSTEM/.test(t)) return ['segacd']; }
  if (at(0x10000, 20) === 'MICROSOFT*XBOX*MEDIA') return ['xbox', 'xbox360'];
  for (const o of [0x8000, 0x9310, 0x9318]) if (at(o + 1, 5) === 'CD001') { const t = at(o + 8, 32).trim(); if (/^PLAYSTATION/.test(t)) return ['psx', 'ps2']; if (/^PSP GAME/.test(t)) return ['psp']; }
  return null;
}
/** A game that is a folder: which console it's for, or ''. */
async function gameDir(d, list) {
  const has = (re) => list.some((e) => re.test(e.name));
  if (has(/\.xex$/i)) return 'xbox360'; if (has(/^default\.xbe$/i)) return 'xbox'; if (has(/^PS3_GAME$/i)) return 'ps3';
  return has(/^code$/i) && has(/^content$/i) && has(/^meta$/i) ? 'wiiu' : '';
}

module.exports = ({ consoles, reach, look: rescan, changed = () => {}, tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') }) => {
  let plan = null, job = null, last = null, serial = 0;
  const usable = async () => (await consoles()).filter((s) => !NOT_CONSOLE.test(s.id));

  // ---------------------------------------------------------------- archives (Windows' own tar opens zip, 7z and rar)
  const run = (args, signal) => new Promise((res, rej) => {
    const c = spawn(tar, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let out = '', err = '';
    const stop = () => c.kill(); if (signal) signal.addEventListener('abort', stop, { once: true });
    c.stdout.on('data', (d) => { if (out.length < 8e6) out += d; }); c.stderr.on('data', (d) => { if (err.length < 4000) err += d; });
    c.once('error', rej); c.once('close', (code) => { if (signal) signal.removeEventListener('abort', stop); if (signal && signal.aborted) rej(new Error('stopped')); else if (code) rej(new Error(/passphrase|encrypt/i.test(err) ? 'It needs a password. Unpack it yourself, then add what was in it.' : "It can't be opened. It may be damaged, or not downloaded completely.")); else res(out); });
  });
  const inArchive = async (f) => (await run(['-tvf', f])).split(/\r?\n/).map((l) => /^-\S*\s+\S+\s+\S+\s+\S+\s+(\d+)\s+\S+\s+\S+\s+\S+\s+(.+)$/.exec(l)).filter(Boolean).map((m) => ({ name: path.basename(m[2]), size: Number(m[1]) }));

  // ---------------------------------------------------------------- what was chosen
  async function gather(paths, sys, max = 20000) {
    const files = new Map(), dirs = [], own = sys && FOLDERS.test(sys.id); let n = 0;
    const into = async (p, depth) => {
      const s = await stat(p); if (!s || s.isSymbolicLink()) return;
      if (++n > max) throw new Error('That folder has more than 20,000 files in it. Choose a smaller one.');
      if (s.isFile()) { files.set(low(p), { from: p, size: s.size }); return; }
      if (!s.isDirectory()) return;
      const l = await names(p), of = await gameDir(p, l), whole = of || (l.some((e) => low(e.name) === low(path.basename(p))) && ext(p) === '.m3u' ? 'list' : '') || (ext(p) === '.ps3' && 'ps3');
      if (whole) { dirs.push({ from: p, of: whole }); return; }
      if (own && l.some((e) => e.isFile() && (/\.(exe|com|bat)$/i.test(e.name) || !JUNK.test(ext(e.name))))) { dirs.push({ from: p, of: 'own' }); return; }
      if (depth < 8) for (const e of l) await into(path.join(p, e.name), depth + 1);
    };
    for (const p of paths) { if (!path.isAbsolute(p)) continue; if (!(await reach(p))) throw new Error("The drive those files are on isn't answering."); await into(path.resolve(p), 0); }
    return { files, dirs };
  }
  /** The files of a folder that is a game: [{ from, rel, size }] */
  async function every(d) {
    const out = [];
    const into = async (rel) => { for (const e of await names(path.join(d, rel))) { const r = path.join(rel, e.name); if (e.isDirectory()) await into(r); else if (e.isFile()) out.push({ from: path.join(d, r), rel: r, size: (await stat(path.join(d, r))).size }); } };
    await into(''); return out;
  }
  /** The files a .cue, .gdi, .m3u… needs next to it: { files, missing } */
  async function partsOf(sheet, seen = new Set()) {
    const d = path.dirname(sheet), e = ext(sheet), here = await names(d), files = [], missing = []; seen.add(low(sheet));
    let refs;
    if (e === '.ccd' || e === '.mds') refs = here.map((x) => x.name).filter((n) => low(stem(n)) === low(stem(path.basename(sheet))) && ['.img', '.sub', '.mdf'].includes(ext(n)));
    else {
      const t = await fsp.readFile(sheet, 'utf8').then((x) => x.slice(0, 1 << 20), () => '');
      refs = e === '.m3u' ? t.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && l[0] !== '#') : e === '.gdi' ? t.split(/\r?\n/).map((l) => (/^\s*\d+\s+\d+\s+\d+\s+\d+\s+(?:"([^"]+)"|(\S+))/.exec(l) || []).slice(1).find(Boolean)).filter(Boolean)
        : [...t.matchAll(/^\s*(?:FILE|DATAFILE|AUDIOFILE)\s+(?:"([^"]+)"|(\S+))/gim)].map((m) => m[1] || m[2]);
      refs = [...new Set(refs)];
    }
    for (const r of refs) {
      const rel = r.replace(/\//g, '\\').replace(/^\.\\/, ''), odd = path.isAbsolute(rel) || rel.split('\\').includes('..'), p = path.join(d, odd ? path.basename(rel) : rel), s = await stat(p);
      if (!s || !s.isFile() || odd) { missing.push(path.basename(rel)); continue; }
      if (seen.has(low(p))) continue;
      files.push({ from: p, rel, size: s.size });
      if (e === '.m3u' && SHEET.has(ext(p))) { const more = await partsOf(p, seen); files.push(...more.files.map((f) => ({ ...f, rel: path.join(path.dirname(rel), f.rel) }))); missing.push(...more.missing); }
    }
    return { files, missing };
  }

  /** Step one: how much was chosen, and which console it looks like. */
  async function peek(paths) {
    const { files, dirs } = await gather(paths), votes = {}, list = [...files.values()], all = await usable(); let size = 0;
    const vote = (id) => { const s = kin(id).map((k) => all.find((x) => x.id === k)).filter(Boolean).sort((a, b) => b.n - a.n)[0]; if (s) votes[s.id] = (votes[s.id] || 0) + 1; };
    for (const d of dirs) if (d.of !== 'list') vote(d.of);
    let read = 0, opened = 0;
    for (const f of list) {
      size += f.size; const id = BY_EXT[ext(f.from)]; if (id) { vote(id); continue; }
      const by = f.size > 1e6 && read < 40 && (read++, await sniff(f.from)); if (by) { if (by.length === 1) vote(by[0]); else if (by[0] === 'psx') vote(f.size > 8e8 ? 'ps2' : 'psx'); continue; }
      if (PACK.has(ext(f.from)) && opened < 12) { opened++; const e = (await inArchive(f.from).catch(() => [])).map((x) => BY_EXT[ext(x.name)]).find(Boolean); if (e) vote(e); }
    }
    return { files: list.length + dirs.length, size, first: path.basename((list[0] || dirs[0] || { from: '' }).from), like: Object.entries(votes).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id) };
  }

  /** What's in a console's folder already: names in lower case -> size (-1: a folder) */
  async function thereIn(root) {
    const by = new Map(), stems = new Map();
    const into = async (d, depth) => { for (const e of await names(d)) { const k = low(e.name); if (e.isDirectory()) { if (!depth) by.set(k, -1); if (depth < 2 && k !== WORK) await into(path.join(d, e.name), depth + 1); } else { if (!depth || !by.has(k)) by.set(k, (await stat(path.join(d, e.name)) || {}).size); if (!JUNK.test(ext(e.name))) stems.set(low(stem(e.name)), e.name); } } };
    await into(root, 0); return { by, stems };
  }
  const WORK = '.lodestar-adding';

  /** Step two: what happens with each game when it's for this console. */
  async function sort(paths, sys, all, opt = {}) {
    const { files, dirs } = await gather(paths, sys), items = [], used = new Set(), arcade = ARCADE.test(sys.id), fits = (e) => sys.ext.has(e), there = await thereIn(sys.root), taken = new Set(); let left = 0;
    const nameOf = (id) => (all.find((s) => s.id === id) || { name: id }).name;
    const add = (name, list, o = {}) => { const it = { name, files: list, size: list.reduce((n, f) => n + f.size, 0), state: 'ready', why: '', ...o }; items.push(it); for (const f of list) used.add(low(f.from)); return it; };
    const no = (f, why, soft) => add(path.basename(f.from), [{ ...f, rel: path.basename(f.from) }], { state: soft ? 'ask' : 'no', why });
    const suits = (e) => { const l = [...new Set(all.filter((s) => s.ext.has(e)).map((s) => s.name))]; return l.length && l.length < 6 ? ` It's for ${l.join(' or ')}.` : ''; };

    for (const d of dirs) {
      const base = path.basename(d.from), list = await every(d.from);
      if (d.of === 'own' && !list.some((f) => fits(ext(f.rel)) || /\.(exe|com|bat)$/i.test(f.rel))) { add(base, list.map((f) => ({ ...f, rel: path.join(base, f.rel) })), { state: 'no', why: `There is no game for ${sys.name} in this folder.` }); continue; }
      if (d.of !== 'list' && d.of !== 'own' && d.of !== sys.id) { add(base, list.map((f) => ({ ...f, rel: path.join(base, f.rel) })), { state: 'no', why: `This folder is a game for ${nameOf(d.of)}.` }); continue; }
      const to = d.of === 'ps3' && fits('.ps3') && ext(base) !== '.ps3' ? base + '.ps3' : base;
      add(base, list.map((f) => ({ ...f, rel: path.join(to, f.rel) })), { dir: d.from, top: to });
    }
    // Lists and cue sheets first: they say which files belong together
    const order = [...files.values()].sort((a, b) => (ext(b.from) === '.m3u') - (ext(a.from) === '.m3u') || SHEET.has(ext(b.from)) - SHEET.has(ext(a.from)) || (a.from < b.from ? -1 : 1));
    const sheet = async (f) => {
      const { files: more, missing } = await partsOf(f.from), base = path.basename(f.from), l = [{ ...f, rel: base }, ...more.filter((x) => !used.has(low(x.from)))];
      if (missing.length) return add(base, l, { state: 'no', why: `${missing.length > 1 ? S(missing.length, 'file') + ' it needs are' : missing[0] + ', which it needs, is'} missing. ${missing.length > 1 ? 'They have' : 'It has'} to be in the same folder.` });
      return add(base, l);
    };
    for (const f of order) {
      if (used.has(low(f.from))) continue;
      const base = path.basename(f.from), e = ext(base);
      if (!opt.fresh && inside(sys.root, f.from)) { no(f, "It's already in this console's folder."); items.at(-1).state = 'there'; continue; }
      if (SPLIT.test(base)) { no(f, 'This archive is in several parts. Unpack it first, then add what was in it.'); continue; }
      if (!arcade && BIOS.test(base)) { no(f, "This looks like a console's BIOS, not a game. It belongs in the emulator's own folder."); continue; }
      if (PACK.has(e) && !(arcade && fits(e))) {
        let l; try { l = await inArchive(f.from); } catch (x) { no(f, x.message); continue; }
        const good = l.filter((x) => fits(ext(x.name)) || (SHEET.has(ext(x.name)) && fits(ext(x.name)))), disc = l.some((x) => SHEET.has(ext(x.name)));
        if (!good.length) { const o = l.find((x) => x.size > 1000 && !JUNK.test(ext(x.name))); no(f, o ? `What's in it (${ext(o.name) || o.name}) doesn't fit ${sys.name}.${suits(ext(o.name))}` : 'There is no game in it.'); continue; }
        if (!fits(e) || disc) { add(base, [{ ...f, rel: base }], { unpack: true, size: l.reduce((n, x) => n + x.size, 0), why: 'Will be unpacked.' }); continue; }
      }
      if (sys.id === 'switch') { const id = (base.match(/01[0-9a-f]{14}(?![0-9a-f])/i) || [])[0]; if (id && !/000$/.test(id)) { no(f, "This is an update or extra content, not the game. Install it from the emulator's own menu."); continue; } }
      if (['.pkg', '.cia'].includes(e) && !fits(e)) { no(f, `${e} files have to be installed from the emulator's own menu.`); continue; }
      if (PART.has(e)) {   // part of a disc whose cue sheet is next to it, though it wasn't chosen
        let own = null; for (const n of await names(path.dirname(f.from))) if (SHEET.has(ext(n.name)) && fits(ext(n.name))) { const p = path.join(path.dirname(f.from), n.name); if (!used.has(low(p)) && (await partsOf(p)).files.some((x) => low(x.from) === low(f.from))) { own = p; break; } }
        if (own) { await sheet({ from: own, size: (await stat(own)).size }); continue; }
      }
      if (!fits(e)) { if (JUNK.test(e) || !e) { left++; continue; } no(f, `${sys.name} has no ${e} games.${suits(e)}`); continue; }
      if (SHEET.has(e)) { await sheet(f); continue; }
      const by = f.size > 1e6 ? await sniff(f.from) : null;
      if (by && !by.some((id) => kin(id).includes(sys.id))) { no(f, `It looks like a game for ${by.map(nameOf).join(' or ')}.`, true); continue; }
      // MAME looks for a game's disc in a folder called like the game
      let rel = base; if (arcade && e === '.chd') { const up = path.dirname(f.from), l = await names(up); if (l.length < 4 && l.every((x) => ext(x.name) === '.chd')) rel = path.join(path.basename(up), base); }
      const it = add(base, [{ ...f, rel }]);
      if (e === '.bin' && fits('.cue') && f.size > 1e7) it.why = 'It came without a .cue file. Some emulators need one.';
    }
    // Several discs of one game become one game, with a list of them that emulators understand
    if (fits('.m3u') && opt.lists !== false) {
      const sets = new Map();
      for (const it of items) if (it.state === 'ready' && !it.dir && !it.unpack && ext(it.name) !== '.m3u' && DISC.test(it.name)) { const k = low(stem(it.name).replace(DISC, '')); if (!sets.has(k)) sets.set(k, []); sets.get(k).push(it); }
      for (const l of sets.values()) {
        const nr = (it) => DISC.exec(it.name)[1]; if (l.length < 2 || new Set(l.map(nr)).size !== l.length) continue;
        l.sort((a, b) => nr(a).localeCompare(nr(b), 'en', { numeric: true }));
        const name = stem(l[0].name).replace(DISC, '').trim() + '.m3u';
        items.splice(items.indexOf(l[0]), 0, { name, files: l.flatMap((it) => it.files.map((f) => ({ ...f, rel: path.join(name, f.rel) }))), text: { rel: path.join(name, name), body: l.map((it) => it.name).join('\n') + '\n' }, top: name, size: l.reduce((n, it) => n + it.size, 0), state: 'ready', why: `${l.length} discs, kept together as one game.` });
        for (const it of l) items.splice(items.indexOf(it), 1);
      }
    }
    for (const it of items) {
      if (it.state === 'no' || it.state === 'there') continue;
      const tops = it.top ? [it.top] : it.unpack ? [] : it.files.map((f) => f.rel), hit = tops.find((t) => there.by.has(low(t))), twice = tops.find((t) => taken.has(low(t)));
      if (hit) { const same = !it.top && it.files.every((f) => there.by.get(low(f.rel)) === f.size); it.state = same || it.top ? 'there' : 'no'; it.why = same || it.top ? "It's already in this console's folder." : 'Another file with the same name is already there. Rename one of them.'; continue; }
      if (twice) { it.state = 'no'; it.why = 'You chose two files with this name.'; continue; }
      const like = there.stems.get(low(stem(it.name))); if (like && it.state === 'ready') { it.state = 'ask'; it.why = `You may have it already, as ${like}.`; }
      for (const t of tops) taken.add(low(t));
    }
    return { items, left };
  }

  async function look(paths, id) {
    if (job) throw new Error('Lodestar is still adding the last ones.');
    const all = await usable(), sys = all.find((s) => s.id === id); if (!sys) throw new Error("Lodestar doesn't know that console.");
    if (!(await reach(sys.root))) throw new Error("The drive with your ROMs isn't answering.");
    const r = await sort(paths, sys, all);
    plan = { nr: ++serial, sys, ...r };
    return { nr: plan.nr, id, name: sys.name, folder: sys.root, left: r.left, free: await free(sys.root), items: r.items.map((it, i) => ({ i, name: it.name, n: it.files.length, size: it.size, state: it.state, why: it.why })) };
  }
  const near = async (d) => { while (!(await stat(d)) && path.dirname(d) !== d) d = path.dirname(d); return d; };
  const free = async (root) => { try { const s = await fsp.statfs(await near(root)); return s.bavail * s.bsize; } catch { return -1; } };

  // ---------------------------------------------------------------- doing it
  const state = () => (job ? { busy: true, done: job.done, total: job.total, at: job.at, n: job.n, of: job.of } : { busy: false, last: last && { nr: last.nr, id: last.id, name: last.name, added: last.added, failed: last.failed, moved: last.moved, stopped: last.stopped, undo: last.log.length > 0 } });
  let said = 0; const say = (now) => { if (now || Date.now() - said > 200) { said = Date.now(); changed(); } };
  async function copy(from, to, signal, tell) {
    await fsp.mkdir(path.dirname(to), { recursive: true });
    const a = await fsp.open(from, 'r'); let b;
    try {
      b = await fsp.open(to, 'wx'); const buf = Buffer.allocUnsafe(4 << 20), s = await a.stat(); let n = 0;
      for (;;) { if (signal.aborted) throw new Error('stopped'); const { bytesRead } = await a.read(buf, 0, buf.length, n); if (!bytesRead) break; let w = 0; while (w < bytesRead) w += (await b.write(buf, w, bytesRead - w, n + w)).bytesWritten; n += bytesRead; tell(bytesRead); }
      if (n !== s.size) throw new Error('The file changed while it was being copied.');
      await b.utimes(s.atime, s.mtime);
    } finally { await a.close(); if (b) await b.close(); }
  }
  const sameDrive = (a, b) => low(path.parse(path.resolve(a)).root) === low(path.parse(path.resolve(b)).root);
  /** Gives files their place, all of them or none. pairs: [[from, to]] */
  async function place(pairs) {
    const done = [];
    try {
      for (const [a, b] of pairs) { if (await stat(b)) throw new Error(`${path.basename(b)} is already there.`); await fsp.mkdir(path.dirname(b), { recursive: true }); await fsp.rename(a, b); done.push([a, b]); }
    } catch (e) { for (const [a, b] of done.reverse()) { await fsp.mkdir(path.dirname(a), { recursive: true }).catch(() => {}); await fsp.rename(b, a).catch(() => {}); } throw e; }
  }
  const says = (e) => (e.code === 'ENOSPC' ? 'The drive is full.' : e.code === 'EFBIG' ? "The drive can't hold files this big (it's FAT32)." : e.code === 'EBUSY' || e.code === 'EPERM' || e.code === 'EACCES' ? 'Another program is using it, or Windows does not allow it.' : e.code === 'ENOENT' ? "It isn't there any more." : e.message);
  const bare = async (d, stop) => { while (inside(stop, d) && low(d) !== low(stop)) { try { await fsp.rmdir(d); } catch { return; } d = path.dirname(d); } };   // only folders that are empty

  async function go({ nr, picks, move }) {
    if (job) throw new Error('Lodestar is still adding the last ones.');
    if (!plan || plan.nr !== nr) throw new Error('Something changed. Look at the list again.');
    const { sys } = plan, root = sys.root, chosen = plan.items.filter((it, i) => picks.includes(i) && (it.state === 'ready' || it.state === 'ask')), ends = new AbortController();
    if (!chosen.length) throw new Error('Nothing is chosen.');
    const instant = (it) => move && !it.unpack && it.files.every((f) => sameDrive(f.from, root)), need = chosen.filter((it) => !instant(it)).reduce((n, it) => n + it.size, 0), room = await free(root);
    if (room >= 0 && need + 5e7 > room) throw new Error("There isn't enough room on that drive for all of them. Choose fewer.");
    job = { done: 0, total: chosen.reduce((n, it) => n + it.size, 0) || 1, at: '', n: 0, of: chosen.length, stop: () => ends.abort() };
    const out = { nr, id: sys.id, name: sys.name, added: 0, failed: [], moved: !!move, stopped: false, log: [], root }, work = path.join(root, WORK);
    plan = null; last = null; say(true);
    (async () => {
      await fsp.rm(work, { recursive: true, force: true });   // what a crash may have left. Only copies are ever in it
      for (const [i, it] of chosen.entries()) {
        if (ends.signal.aborted) break;
        job.n = i + 1; job.at = it.name; const before = job.done, tell = (n) => { job.done += n; say(); }, desk = path.join(work, String(i)); say(true);
        try {
          const made = []; let gone = [];
          if (it.unpack) {
            await fsp.mkdir(desk, { recursive: true }); await fsp.writeFile(path.join(work, 'noload.txt'), '');
            await run(['-xf', it.files[0].from, '-C', desk], ends.signal);
            const got = (await sort([desk], sys, [sys], { fresh: true })).items, ok = got.filter((x) => x.state === 'ready' && !x.unpack);
            if (!ok.length) throw new Error((got[0] || {}).why || 'There is no game in it.');
            for (const x of ok) { const l = x.files.map((f) => [f.from, path.join(root, f.rel)]); if (x.text) { const t = path.join(desk, '.list' + made.length); await fsp.writeFile(t, x.text.body); l.push([t, path.join(root, x.text.rel)]); } await place(l); made.push(...l.map(([, b]) => ({ to: b }))); }
          } else {
            const list = it.files.map((f) => ({ ...f, to: path.join(root, f.rel) }));
            if (instant(it)) { await place(list.map((f) => [f.from, f.to])); made.push(...list.map((f) => ({ from: f.from, to: f.to }))); }
            else {
              await fsp.mkdir(desk, { recursive: true }); await fsp.writeFile(path.join(work, 'noload.txt'), '');
              for (const f of list) await copy(f.from, path.join(desk, f.rel), ends.signal, tell);
              await place(list.map((f) => [path.join(desk, f.rel), f.to])); made.push(...list.map((f) => ({ to: f.to, ...(move ? { from: f.from } : {}) })));
              if (move) for (const f of list) await fsp.unlink(f.from).catch(() => { gone.push(path.basename(f.from)); });
            }
            if (it.text) { const t = path.join(root, it.text.rel); await fsp.writeFile(t, it.text.body, { flag: 'wx' }); made.push({ to: t }); }
            if (move && it.dir) for (const d of [...new Set(list.map((f) => path.dirname(f.from)))].sort((a, b) => b.length - a.length)) await bare(d, path.dirname(it.dir));
          }
          for (const m of made) { const s = await stat(m.to); if (s) out.log.push({ ...m, size: s.size, mtime: s.mtimeMs }); }
          out.added++; if (gone.length) out.failed.push({ name: it.name, why: "It was added, but the original couldn't be removed." });
        } catch (e) { if (ends.signal.aborted) break; out.failed.push({ name: it.name, why: says(e) }); }
        await fsp.rm(desk, { recursive: true, force: true }).catch(() => {});
        job.done = before + it.size; say();
      }
    })().catch((e) => { out.failed.push({ name: '', why: says(e) }); }).finally(async () => {
      await fsp.rm(work, { recursive: true, force: true }).catch(() => {});
      out.stopped = ends.signal.aborted; job = null; last = out; say(true);
      if (out.added) { try { await rescan(); } catch { /* it looks again by itself */ } }
    });
    return true;
  }
  /** Takes the last ones back out. A file that was changed since then stays. */
  async function undo(nr) {
    if (job || !last || last.nr !== nr) throw new Error("That can't be undone any more.");
    const { log, root } = last; let kept = 0; last = { ...last, log: [] };
    for (const m of log.reverse()) {
      const s = await stat(m.to); if (!s) continue;
      if (s.size !== m.size || s.mtimeMs !== m.mtime) { kept++; continue; }
      try {
        if (!m.from) await fsp.unlink(m.to);
        else { if (await stat(m.from)) { kept++; continue; } await fsp.mkdir(path.dirname(m.from), { recursive: true }); if (sameDrive(m.from, m.to)) await fsp.rename(m.to, m.from); else { await copy(m.to, m.from, new AbortController().signal, () => {}); await fsp.unlink(m.to); } }
        await bare(path.dirname(m.to), root);
      } catch { kept++; }
    }
    last = null; say(true); await rescan(); return { kept };
  }
  return { peek, look, go, undo, state, stop: () => { if (job) job.stop(); }, consoles: async () => (await usable()).map((s) => ({ id: s.id, name: s.name, n: s.n, folder: s.root, ext: [...s.ext].filter((e) => e.length > 1) })) };
};
