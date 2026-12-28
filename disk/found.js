'use strict';
/*
  Finds the games on this PC: the ones you added to Steam, what GOG, Epic, the Xbox app and the others installed, and what
  else is in your folders full of games.

  A look has two halves. The quick one reads the lists (lists.js), checks what of it is really there, and decides what's
  what (homes.js). From then on your games are listed. The slow one reads through folders: first those full of games, for the
  ones nobody told of, then each game that is new or has changed, for its program and for what its emulator knows.

  What was found is kept in a file, so it's there right after a start, and a folder is only read again when something in it
  changed. Whatever looks at a drive runs in the helper process. A drive that isn't answering, or isn't connected, is left
  alone, and its games stay as they were. While you're playing, no folder is read.
*/
const fs = require('fs');
const path = require('path');
const drives = require('./drives');
const { pcGames } = require('./lists');
const { decide, inside, low } = require('./homes');
const { looks } = require('./games');
const { cleanName, norm } = require('../adder/names');

const VERSION = 1;              // of the file. Another one, and everything is found anew
const RULES = 3;                // raised when more folders count as games: those that didn't are looked at again
const AT_ONCE = 10;             // games per process
const OLD = 14 * 864e5, OLD_AT_ONCE = 25;   // after two weeks a game is read again, a few with every look
const DAY = 864e5;
const PROGRAM = { exe: '', args: '', cwd: '' };

const sleep = (ms) => new Promise((done) => { const t = setTimeout(done, ms); if (t.unref) t.unref(); });
const ms = (name, usual) => Number(process.env[name]) || usual;
const nested = (a, b) => low(a) === low(b) || inside(a, b) || inside(b, a);
const programOf = (r) => r.exe || (r.in && r.in.exe) || '';
const placeOf = (r) => r.dir || r.root;
const picturesOf = (r) => Object.values(r.art || {}).filter(Boolean);
const nameOf = (r) => (r.guess && r.in && r.in.name) || r.name;   // named after its folder, unless its own files know better

/** A game the way the rest of Lodestar sees it: what the lists said and, where they said nothing, what was read in its folder.
    `unread`: nobody has looked into the folder yet. One that a drive hung on twice isn't waited for any longer. */
// `loose`: its folder says it's an app, but Windows may not have it installed
function view(r) {
  const i = r.in || {}, on = r.on && r.on !== 'store' ? r.on : i.on || r.on || '', from = r.exe ? r : i;
  return { root: r.root, name: nameOf(r), how: r.how, on, id: r.on === on && r.id ? r.id : (i.on === on && i.id) || '', exe: from.exe || '', args: from.args || '', cwd: from.cwd || '',
    store: r.store || i.store || '', loose: !r.store && !!i.store, run: r.run || '', dir: r.dir || '', only: !!r.only, last: r.last || 0, art: r.art || {}, exes: i.exes || (r.exe ? [low(path.basename(r.exe))] : []), emu: i.emu || null, was: r.was || [],
    unread: !r.only && !r.read && !(r.hung > 1) };
}

/**
 * file     where to keep what was found
 * off      () -> the games you took out: { root in lower case: … }. `moved`: you said that it's somewhere else now
 * placed   () -> the games you showed Lodestar the folder of: [{ root, exe, name, on, id, from: [where it was before] }]
 * busy     () -> true while you're playing
 * onNews   the games changed
 * onState  how far it is: see state()
 */
function finder({ file, off = () => ({}), placed = () => [], busy = () => false, onNews = () => {}, onState = () => {} }) {
  const WAIT = ms('AM_FOUND_WAIT_MS', 15000), REST = ms('AM_FOUND_REST_MS', 4000), WATCH = ms('AM_FOUND_WATCH_MS', 15000);
  let records = null;        // the folder in lower case -> what is known about the game in it
  let others = {};           // drive -> folders in a folder full of games that are none (see shelf in games.js)
  let stuck = {};            // drive -> { n, at }: it hung while its folders full of games were looked through
  let reasons = new Map();   // drive -> 'silent' or 'gone'
  const spots = new Map();   // such a drive -> a path on it, to ask again
  let gone = [];             // games that aren't there any more, in case they turn up in another place
  let left = [], beside = [], due = new Map(), listFiles = [], anew = false, lastLook = 0, whole = false, stopped = false;   // whole: it has been through everything at least once
  let nowhere = 0;           // when it found nothing to look at: no list, no drive. That's no reason to think that games are gone, so `lastLook` stays

  // ---------------------------------------------------------------- the file

  function all() {
    if (records) return records;
    records = new Map();
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (j.v === VERSION && Array.isArray(j.games)) {
        for (const r of j.games) if (r && typeof r.root === 'string' && r.root && typeof r.name === 'string') records.set(low(r.root), r);
        others = j.rules === RULES ? j.others || {} : {}; stuck = j.stuck || {}; gone = j.gone || []; lastLook = j.at || 0; whole = !!j.whole;
      }
    } catch { /* nothing was found yet, or nobody can read it any more */ }
    told = JSON.stringify(listed().map(view));
    return records;
  }

  let saved = '', saving = null, dirty = false;
  async function write() {
    const data = JSON.stringify({ v: VERSION, rules: RULES, at: lastLook, whole, games: [...all().values()], others, stuck, gone });
    if (data === saved) return;
    const next = file + '.tmp';
    try {
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(next, data);
      for (let n = 0; ; n++) { try { await fs.promises.rename(next, file); break; } catch (e) { if (n > 4) throw e; await sleep(100); } }   // a virus scanner may be at it
      saved = data;
    } catch { /* then it's found again next time */ }
  }
  function save() {
    dirty = true;
    saving = saving || (async () => { while (dirty) { dirty = false; await write(); } })().finally(() => { saving = null; });
    return saving;
  }

  // ---------------------------------------------------------------- what's known

  const offNow = () => { const o = off() || {}; return { roots: o, programs: new Set(Object.values(o).map((x) => low(x && x.exe)).filter(Boolean)) }; };
  const isOff = (r, o) => low(r.root) in o.roots || (!!programOf(r) && o.programs.has(low(programOf(r))));
  // A folder counts once it's known what starts the game. One whose program was given a new name still does until it has been read.
  const isGame = (r) => !r.none && !r.maybe && !!(programOf(r) || r.store || r.like);
  const listed = () => { const o = offNow(); return [...all().values()].filter((r) => isGame(r) && !isOff(r, o)); };
  const awayOf = (p) => reasons.get(drives.driveOf(p)) || null;

  let told = '';   // the games as they were when somebody last heard of them
  function tell() {
    const now = JSON.stringify(listed().map(view));
    if (now === told) return;
    told = now;
    try { onNews(); } catch { /* not this one's problem */ }
  }

  const state = { busy: false, step: '', done: 0, total: 0, failed: false };
  function say(patch) {
    Object.assign(state, patch);
    try { onState(stateNow()); } catch { /* same here */ }
  }
  function report() {
    const games = listed(), o = offNow(), seen = new Set(), out = [];
    const add = (x) => { const k = low(x.where) + '|' + x.why; if (!seen.has(k)) { seen.add(k); out.push(x); } };
    // A shortcut to a program with a new name isn't worth a word when its game was found all the same.
    for (const x of left) if (x.why !== 'gone' || !games.some((g) => inside(g.root, x.where) && norm(g.name) === norm(x.name))) add(x);
    for (const r of all().values()) if ((o.roots[low(r.root)] || {}).moved) continue; else if (isOff(r, o) && !r.maybe && !r.none) add({ name: r.name, where: r.root, why: 'removed' }); else if (r.none && !r.maybe) add({ name: r.name, where: r.root, why: 'gone' });
    return out;
  }
  const stateNow = () => { const games = listed().length; return { ...state, at: lastLook || nowhere, whole, games, out: report(), away: [...reasons].map(([drive, why]) => ({ drive, why })) }; };   // listed() first: it loads the file

  // ---------------------------------------------------------------- the quick half

  /** Looks up files and folders on all drives at once. What a drive says goes into `seen`, and why one can't be asked into `why`. */
  async function askDrives(paths, seen, why) {
    const asks = new Map();
    await Promise.all([...new Set(paths.map(([kind, p]) => (kind === 'files' ? path.dirname(p) : p)))].map((p) => drives.follow(p)));
    for (const [kind, p] of paths) {
      const d = drives.driveOf(p);
      if (!asks.has(d)) asks.set(d, { at: p, files: new Map(), dirs: new Map() });
      if (kind) asks.get(d)[kind].set(low(p), p);
    }
    await Promise.all([...asks].map(async ([drive, { at, files, dirs }]) => {
      let reason = why.get(drive) || await drives.why(at);
      if (!reason && (files.size || dirs.size)) {
        try {
          const got = await drives.outside('check', [at, [...files.values()], [...dirs.values()]]);
          [...files.keys()].forEach((k, i) => seen.files.set(k, got.files[i]));
          [...dirs.keys()].forEach((k, i) => seen.dirs.set(k, got.dirs[i]));
        } catch { reason = 'silent'; }
      }
      if (reason) { why.set(drive, reason); spots.set(drive, at); }
    }));
  }

  const stamps = new Map();   // a file with the games you added to Steam -> what it looked like
  /** Is one of these files another one than last time? One that's new here isn't. */
  async function listsChanged() {
    let changed = false;
    for (const f of listFiles) {
      if (!drives.safe(f)) continue;
      const s = await fs.promises.stat(f).catch(() => null), now = s ? `${s.size} ${s.mtimeMs}` : '';
      if (stamps.has(f) && stamps.get(f) !== now) changed = true;
      stamps.set(f, now);
    }
    return changed;
  }

  async function quick(force) {
    const old = all();
    say({ busy: true, step: 'lists', ...(working ? {} : { done: 0, total: 0 }) });
    await listsChanged();   // what is in them by now is about to be read
    const pc = await pcGames();
    pc.games = [...pc.games, ...placed().map((p) => ({ how: 'hand', on: p.on || '', id: p.id || '', name: p.name, dir: p.root, exe: p.exe || '', args: '', cwd: '', store: '', last: 0, art: {}, was: p.from }))];
    listFiles = pc.files;
    if (await listsChanged()) look();   // something came in while they were being read
    if (!pc.games.length && !pc.roots.length && !old.size) { nowhere = Date.now(); return; }

    // Is it there? Each drive is asked once, about everything on it.
    const paths = [], seen = { files: new Map(), dirs: new Map() }, why = new Map(), pictures = new Set(pc.games.flatMap((c) => picturesOf(c)).map(low));
    const ask = (kind, p) => { if (p) paths.push([kind, p]); };
    for (const c of pc.games) { ask('files', c.exe); ask('dirs', c.dir); }
    for (const r of old.values()) { ask('files', programOf(r)); if (!r.only) ask('dirs', placeOf(r)); ask('dirs', settings(r)); for (const p of picturesOf(r)) if (!pictures.has(low(p))) ask('files', p); }
    for (const r of pc.roots) ask('', r);
    const asked = new Map([...old].map(([k, r]) => [k, programOf(r)])), later = (r) => asked.get(low(r.root)) !== programOf(r);   // read in the meantime: nothing to compare
    await askDrives(paths, seen, why);
    if (stopped) return;

    const silent = (p) => why.get(drives.driveOf(p)), there = (p) => { const k = low(p); return seen.files.get(k) || (seen.dirs.get(k) ? {} : null); };
    const claims = [], away = [];
    for (const c of pc.games) {
      const at = c.how === 'steam' && c.exe ? c.exe : c.dir;
      if (at && silent(at)) { if (![...old.values()].some((r) => low(r.root) === low(at) || inside(r.root, at))) away.push({ name: c.name || path.basename(at), where: at, why: 'away' }); continue; }
      claims.push(c.how !== 'steam' && c.exe && !there(c.exe) ? { ...c, ...PROGRAM } : c);   // the launcher is wrong about its program, but the folder may still hold it
    }
    const had = force ? [] : [...old.values()].filter((r) => programOf(r) && !silent(r.root)).map((r) => ({ root: r.root, exe: programOf(r) }));
    const is = decide(claims, { roots: pc.roots, there, had, off: offNow().roots });
    is.out = is.out.filter((x) => !(x.why === 'removed' && (offNow().roots[low(x.where)] || {}).moved));
    await askDrives(is.lost.filter((l) => !seen.dirs.has(low(l.root))).map((l) => ['dirs', l.root]), seen, why);
    if (stopped) return;

    // From here on nothing waits, so nobody sees half of it.
    reasons = why;
    left = [...is.out, ...away];
    beside = is.out.filter((x) => /^(hidden|tool|emulator|shared|file|removed)$/.test(x.why) && x.where).map((x) => low(x.where));

    const next = new Map(), decided = new Set(is.games.map((g) => low(g.root))), rest = [...old.values()].filter((r) => !decided.has(low(r.root))), moved = new Set();
    for (const g of is.games) {
      const k = low(g.root);
      let before = old.get(k), was = before && before.was;
      if (g.was) was = [...new Set([...g.was, ...(was || [])])].slice(0, 6);
      if (!before) {   // the same program, but by now another folder looks like the game's
        before = rest.find((r) => g.exe && low(programOf(r)) === low(g.exe)) || null;
        if (before) { moved.add(before); was = past(before, before.was); if (g.was) was = [...new Set([...g.was, ...was])]; before = { ...before, read: 0 }; }
      }
      const r = { ...g, ...(was ? { was } : {}) };
      if (before && low(before.root) === k) r.root = before.root;   // the lists may spell it differently, but your data is filed under it
      if (before) for (const f of ['read', 'sig', 'in', 'none', 'hung', 'hungAt', 'alone', 'again', 'like']) if (before[f] !== undefined) r[f] = before[f];
      if (before) { r.last = g.last || before.last || 0; if (!g.art.cover && !g.art.hero) r.art = before.art || {}; }
      next.set(k, old.has(k) && later(old.get(k)) ? r : lostProgram(r, there));
    }
    for (const r of rest) {
      const k = low(r.root), exe = programOf(r);
      if (moved.has(r)) continue;
      if (awayOf(r.root)) { next.set(k, r); continue; }
      // Its launcher moved it, and left something behind
      if (r.on === 'epic' && r.id && exe && !there(exe) && is.games.some((g) => g.on === 'epic' && g.id === r.id && low(path.basename(g.exe)) === low(path.basename(exe)))) continue;
      // You hid it, or it was never a game
      if (is.out.some((x) => /^(hidden|tool|emulator|shared|file)$/.test(x.why) && x.where && ((exe && low(x.where) === low(exe)) || (x.why === 'hidden' && inside(r.root, x.where))))) continue;
      if (r.how === 'folder' && is.games.some((g) => nested(g.root, r.root))) continue;
      if (later(r)) { next.set(k, r); continue; }
      const folder = !r.only && there(placeOf(r));
      if (r.only ? !there(exe) : !folder && !(exe && there(exe))) continue;
      if (r.none || r.maybe || (!exe && !r.store && !r.like && r.read)) continue;
      next.set(k, lostProgram(r, there));
    }
    for (const l of is.lost) {   // the program is gone, but maybe only its name changed
      const k = low(l.root), before = old.get(k);
      if (!there(l.root) || next.has(k) || [...next.values()].some((r) => nested(r.root, l.root))) continue;
      next.set(k, { ...(before && before.maybe ? before : {}), root: l.root, name: l.name, how: l.how, on: '', id: '', ...PROGRAM, store: '', dir: '', only: false, last: l.last || 0, art: l.art || {}, maybe: true, like: path.basename(l.exe) });
    }

    const now = Date.now(), stale = [], lasts = (p) => pictures.has(low(p)) || silent(p) || seen.files.get(low(p));
    for (const r of next.values()) {
      if (picturesOf(r).some((p) => !lasts(p))) r.art = Object.fromEntries(Object.entries(r.art).filter(([, p]) => p && lasts(p)));
      if (awayOf(r.root)) { if (force) r.again = true; continue; }
      if (old.has(low(r.root)) && later(old.get(low(r.root)))) continue;
      const f = seen.files.get(low(programOf(r))), dir = programOf(r) ? seen.dirs.get(low(settings(r))) : seen.dirs.get(low(placeOf(r)));
      if (r.read && String(r.sig) !== String(looks(f, dir))) r.again = true;
      if (force) Object.assign(r, { again: true, hung: 0, alone: false });
      if (r.read && !r.again && now - r.read > OLD) stale.push(r);
    }
    for (const r of stale.sort((a, b) => a.read - b.read).slice(0, OLD_AT_ONCE)) r.again = true;
    for (const r of old.values()) if (isGame(r) && !next.has(low(r.root)) && !moved.has(r) && !later(r) && !there(programOf(r) || placeOf(r))) gone.unshift({ root: r.root, name: r.name, program: path.basename(programOf(r)), was: r.was, at: now });
    gone = gone.filter((x) => now - x.at < 90 * DAY).slice(0, 200);
    records = next;
    reunite();

    // Which folders are full of games? Those that were judged so, and on every drive the ones whose name says it.
    due = new Map();
    const put = (kind, p) => { const d = drives.driveOf(p); if (reasons.has(d) || (!force && resting(stuck[d]))) return; if (!due.has(d)) due.set(d, { at: p, roots: [], dirs: [] }); due.get(d)[kind].push(p); };
    pc.roots.forEach((p) => put('roots', p));
    is.shelves.forEach((p) => put('dirs', p));
    anew = anew || force;
    lastLook = now;
    tell();
    await save();
  }

  /** The places a game was known at before: yours may have more to say about it there (your name for it, how long you played). */
  const past = (x, more = []) => [...new Set([x.root, ...(x.was || []), ...(more || [])])].slice(0, 4);
  /** A game that isn't where it was any more, and one with its name and its program somewhere else: you moved it. */
  function reunite() {
    if (!gone.length) return;
    const games = [...all().values()].filter((r) => isGame(r) && programOf(r));
    gone = gone.filter((x) => {
      const heir = games.find((r) => norm(nameOf(r)) === norm(x.name) && low(path.basename(programOf(r))) === low(x.program));
      if (heir && low(heir.root) !== low(x.root)) heir.was = past(x, heir.was).filter((p) => low(p) !== low(heir.root));
      return !heir;
    });
  }

  const settings = (r) => (r.in && r.in.emu && r.in.emu.dir ? path.join(r.in.emu.dir, 'steam_settings') : '');
  /** Its program isn't there any more, but its folder is. Maybe it has a new name: what's in the folder will tell. */
  function lostProgram(r, there) {
    const exe = programOf(r);
    if (!exe || there(exe)) return r;
    return { ...r, ...PROGRAM, in: { ...r.in, ...PROGRAM }, like: path.basename(exe), again: true };
  }

  // ---------------------------------------------------------------- the slow half

  const resting = (x) => !!x && x.n >= 2 && Date.now() - x.at < DAY;   // a drive hung twice there: another day
  const unread = (r) => !r.only && (!r.read || r.again) && !awayOf(r.root) && !resting({ n: r.hung, at: r.hungAt });
  /** The next few to read, all of them on one drive. New ones come first, then what you played last, and what a drive hung on at the end, on its own. */
  function batch() {
    const o = offNow(), list = [...all().values()].filter((r) => unread(r) && !isOff(r, o));
    list.sort((a, b) => !!a.alone - !!b.alone || !!a.read - !!b.read || (b.last || 0) - (a.last || 0));
    if (!list.length || list[0].alone) return [list.length, list.slice(0, 1)];
    const drive = drives.driveOf(list[0].root);
    return [list.length, list.filter((r) => !r.alone && drives.driveOf(r.root) === drive).slice(0, AT_ONCE)];
  }

  async function searchShelves(drive) {
    const { at, roots, dirs } = due.get(drive), known = [...all().values()].flatMap((r) => [low(r.root), low(r.dir)]).filter(Boolean).concat(beside, Object.keys(offNow().roots));
    due.delete(drive);
    let got;
    try { got = await drives.outside('shelves', [at, { roots, dirs }, known, anew ? {} : others[drive] || {}], (done, total) => say({ step: 'folders', done, total })); } catch (e) {
      const before = stuck[drive];
      stuck[drive] = { n: before && Date.now() - before.at < DAY ? before.n + 1 : 1, at: Date.now() };
      if (e.silent) reasons.set(drive, 'silent');
      return;
    }
    delete stuck[drive];
    others[drive] = got.others;
    for (const g of got.games) {
      if ([...all().values()].some((r) => nested(r.root, g.dir))) continue;
      all().set(low(g.dir), { root: g.dir, name: g.name || cleanName(path.basename(g.dir)), guess: true, how: 'folder', on: '', id: '', ...PROGRAM, store: '', dir: '', only: false, last: 0, art: {} });
    }
  }

  async function read(list) {
    const drive = drives.driveOf(list[0].root), keys = list.map((r) => low(r.root));
    const asked = list.map((r) => ({ dir: placeOf(r), exe: r.exe || (r.again || !r.in ? '' : r.in.exe) || '', like: r.like, skip: [...all().keys()].filter((k) => inside(r.root, k)) }));
    let got = null, failed = null;
    try { got = await drives.outside('inspect', [asked[0].dir, asked]); } catch (e) { failed = e; }
    if (failed && failed.silent) reasons.set(drive, 'silent');
    keys.forEach((k, i) => {
      const r = all().get(k);   // the quick half may have been here in the meantime
      if (!r || (r.exe || '') !== (list[i].exe || '')) return;
      if (failed) { if (list.length > 1) r.alone = true; else Object.assign(r, { hung: (r.hung || 0) + 1, hungAt: Date.now(), alone: true }); return; }
      learn(r, got[i]);
    });
  }

  /** Is it called like its program, or like the folder it's in? */
  const named = (r, exes) => exes.some((x) => { const s = norm(x.replace(/\.\w+$/, '')); return s.length >= 3 && [r.name, path.basename(r.root), cleanName(path.basename(r.root))].some((n) => norm(n) === s); });
  function learn(r, got) {
    const { looks: sig, gone, found, exe, args, cwd, on, id, name, exes, marks, emu, store } = got;
    // Only a shortcut to a program that isn't there any more speaks for this folder, so what's in it has to look like a game.
    const unsure = r.maybe || (r.like && /^(steam|folder)$/.test(r.how)), real = r.store || r.exe || (!gone && exe && (!unsure || found || marks || named(r, exes)));
    Object.assign(r, { read: Date.now(), sig, in: { exe: exe || '', args: args || '', cwd: cwd || '', on: on || '', id: id || '', name: name || '', exes, emu, ...(store ? { store } : {}) } });
    for (const k of ['again', 'alone', 'hung', 'hungAt', 'none']) delete r[k];
    if (!real) { if (r.how === 'folder') all().delete(low(r.root)); else r.none = true; return; }
    delete r.like; delete r.maybe;
    reunite();
  }

  let working = null;
  function work() {
    working = working || (async () => {
      let done = 0;
      while (!stopped) {
        const drive = [...due.keys()].find((d) => !reasons.has(d)), [open, list] = drive ? [0, []] : batch();
        if (!drive && !open) break;
        if (busy()) { say({ busy: true, step: 'waiting' }); await sleep(WAIT); continue; }
        const from = Date.now();
        if (drive) { say({ busy: true, step: 'folders', done: 0, total: 0 }); await searchShelves(drive); } else {
          say({ busy: true, step: 'games', done, total: done + open });
          await read(list);
          done += list.length;
        }
        if (stopped) break;
        tell();
        save();
        await sleep(Math.min(REST, Date.now() - from));   // the drive is yours, too
      }
      anew = false;
      if (!stopped && lastLook && !whole) { whole = true; save(); }
    })().catch(() => {}).finally(() => { working = null; say({ busy: false, step: '', done: 0, total: 0 }); });
    return working;
  }

  // ---------------------------------------------------------------- when

  let line = Promise.resolve(), queued = null;
  /** Looks for games. `force` reads every folder again. Ready once everything that can be read has been. */
  function look({ force = false } = {}) {
    if (queued) { queued.force = queued.force || force; return queued.ready; }
    const mine = queued = { force };
    line = line.then(() => { queued = null; return stopped ? null : quick(mine.force); }).then(() => { state.failed = false; }, () => { state.failed = true; });
    mine.ready = line.then(() => work()).then(() => saving);
    return mine.ready;
  }

  let timers = [], forget = () => {};
  /** Looks by itself: soon, every now and then, when a drive is back, and when Steam's list of your games changes. Until stop(). */
  function start({ first = ms('AM_FOUND_DELAY', all() && lastLook ? 8000 : 1500), every = ms('AM_FOUND_MS', 18e5) } = {}) {
    if (timers.length) return;
    stopped = false;
    const each = (fn, t) => { const i = setInterval(fn, t); if (i.unref) i.unref(); timers.push(() => clearInterval(i)); };
    const t = setTimeout(look, first);
    if (t.unref) t.unref();
    timers.push(() => clearTimeout(t));
    each(() => look(), every);
    let at = false;
    const watch = async () => {
      if (at) return;
      at = true;
      let news = await listsChanged();
      // A drive that went silent is heard of when it answers again (see onChange). One that was unplugged has to be asked.
      for (const [drive, why] of reasons) if (why === 'gone' && !(await drives.why(spots.get(drive)))) news = true;
      at = false;
      if (news && !stopped) look();
    };
    watch();
    each(watch, WATCH);
    forget = drives.onChange((drive, answers) => { if (answers ? reasons.get(drive) === 'silent' : all().size) look(); });
  }
  async function stop() {
    stopped = true;
    timers.forEach((t) => t());
    timers = [];
    forget();
    await line;
    await working;
    await saving;
  }

  return { games: () => listed().map(view), look, start, stop, state: stateNow, away: (g) => awayOf(g.root) };
}

module.exports = { finder };
