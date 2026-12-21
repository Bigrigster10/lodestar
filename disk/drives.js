'use strict';
/*
  Looking at your drives without getting stuck.

  A drive can stop answering while Windows still lists it: a failing disk, an external drive that hung, a network
  drive whose PC is off. Any program that looks at it then waits, for minutes or for good, and can't even be closed.
  In Lodestar every such look would also take one of the four workers Node reads files with (with all four gone,
  nothing loads any more), or freeze everything if it was a quick look on the main thread.

  So Lodestar never goes first. A small helper process takes a look, and while it hasn't come back the drive counts
  as silent and is left alone. When the helper does come back, whoever listens hears about it. There is never more
  than one helper waiting per drive, so nothing piles up. Long searches run in a process of their own (outside),
  because a drive can also hang halfway.

  The drive that Windows and Lodestar run from is taken for granted: without it there is no Lodestar either.
*/
const { spawn, execFile, fork } = require('child_process');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const LATE = Number(process.env.AM_DRIVE_LATE_MS) || 3000;      // no answer after this long: the drive is silent
const FRESH = Number(process.env.AM_DRIVE_FRESH_MS) || 9000;    // how long one answer counts
const PAUSE = Number(process.env.AM_DRIVE_PAUSE_MS) || 10000;   // between looks at a drive that does answer, but too late
const STALL = Number(process.env.AM_DRIVE_STALL_MS) || 15000;   // a search without a sign of life for this long has hung

// LODESTAR_FAKE_DRIVE="<folder>|<file>" makes a folder count as a drive of its own (Q:). It doesn't answer while the
// file exists, and isn't connected while the folder doesn't (tests).
const [fakeDir, fakeFlag] = String(process.env.LODESTAR_FAKE_DRIVE || '').split('|').map((x) => x && path.resolve(x));
const inside = (dir, p) => (path.resolve(p) + path.sep).toLowerCase().startsWith(dir.toLowerCase() + path.sep);
const isFake = (p) => !!fakeDir && (/^q:/i.test(p) || inside(fakeDir, p));

const plain = (p) => String(p || '').replace(/^\\\\\?\\(UNC\\)?/i, (_, unc) => (unc ? '\\\\' : ''));
const links = new Map();   // folders that lead to another drive (see follow): in lower case -> { dir, drive }

function lexicalDrive(p) {
  if (process.platform !== 'win32') return '';
  const { root } = path.win32.parse(path.win32.normalize(plain(p)));
  if (/^[a-z]:/i.test(root)) return root.slice(0, 2).toUpperCase();
  return root.startsWith('\\\\') ? root.replace(/\\+$/, '').toLowerCase() : '';
}

/** The drive a path is on: 'D:' or '\\\\pc\\share'. Empty when it has none of its own. */
function driveOf(p) {
  if (isFake(p)) return 'Q:';
  if (links.size) for (const { dir, drive } of links.values()) if (inside(dir, plain(p))) return drive;
  return lexicalDrive(p);
}
const rootOf = (p) => (fakeDir && driveOf(p) === 'Q:' ? fakeDir : driveOf(p) + '\\');

const OWN = new Set([process.env.SystemDrive, process.env.windir, process.env.APPDATA, os.homedir(), process.execPath, __dirname].filter(Boolean).map(lexicalDrive));
/** Is this path on the drive Windows and Lodestar run from? */
const own = (p) => { const d = driveOf(p); return !d || OWN.has(d); };

const known = new Map();   // drive -> { okAt, silent, out (the helper that's on its way), again (timer for the next one), waiting }
const listeners = new Set();

function at(p) {
  if (own(p)) return null;
  const name = driveOf(p);
  if (!known.has(name)) known.set(name, { name, okAt: 0, silent: false, out: null, again: null, slow: false, waiting: [] });
  return known.get(name);
}

function settle(d, answers) {
  const changed = d.silent === answers;
  d.silent = !answers;
  for (const done of d.waiting.splice(0)) done(answers);
  if (changed) for (const fn of listeners) { try { fn(d.name, answers); } catch { /* the next one still hears it */ } }
}

// The helper ends as soon as the drive has said anything at all, even "no such folder".
function sendHelper(folder) {
  const quiet = { windowsHide: true, stdio: 'ignore' };
  if (fakeDir && driveOf(folder) === 'Q:') {
    const wait = 'const f=process.argv[1],go=()=>require("fs").existsSync(f)?setTimeout(go,40):process.exit(0);go()';
    return spawn(process.execPath, ['-e', wait, fakeFlag], { ...quiet, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
  }
  // The folder travels in the environment, so nothing in its name can mean anything to cmd.
  return spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/v:on', '/c', 'if exist "!LODESTAR_LOOK!\\*" exit 0'],
    { ...quiet, windowsVerbatimArguments: true, env: { ...process.env, LODESTAR_LOOK: folder } });
}

function look(d, folder) {
  if (d.out) return;
  clearTimeout(d.again);
  d.again = null;
  let child = null, late = false;
  const back = () => {
    if (d.out !== child) return;
    clearTimeout(timer);
    d.out = null;
    if (late) return retry(d, folder);   // it did answer, but only a prompt answer is worth something
    d.slow = false;
    d.okAt = Date.now();
    settle(d, true);
  };
  // One extra round, so that an answer that arrived while Lodestar itself was busy still counts.
  const timer = setTimeout(() => setImmediate(() => { if (d.out === child) { late = true; settle(d, false); } }), LATE);
  try {
    child = sendHelper(folder);
    d.out = child;
    child.on('exit', back);
    child.on('error', back);   // no helper to be had: carry on as if the drive answers
    child.unref();
  } catch { d.out = child; back(); }
}
function retry(d, folder) {
  d.again = setTimeout(() => look(d, folder), d.slow ? PAUSE : 0);
  if (d.again.unref) d.again.unref();
  d.slow = true;
}

/** May Lodestar look at this path now? Waits for the helper when nobody asked lately, `ms` at most. */
async function ok(p, ms = LATE) {
  await follow(p);
  const d = at(p);
  if (!d) return true;
  if (d.silent) { if (!d.out && !d.again) look(d, plain(p)); return false; }
  if (!d.out && Date.now() - d.okAt < FRESH) return true;
  return new Promise((done) => {
    d.waiting.push(done);
    if (ms < LATE) setTimeout(done, ms, false);
    look(d, plain(p));
  });
}

/** The same for code that can't wait: yes only if the drive answered within the last minute. Otherwise a helper goes out. */
function safe(p) {
  const d = at(p);
  if (!d) return true;
  if (!d.silent && Date.now() - d.okAt < 60000) return true;
  if (!d.again) look(d, plain(p));
  return false;
}

/**
 * C:\Games can be a link to a folder on D:, and then it's D: that has to answer. Finds out whether a path on Lodestar's
 * own drive leads to another one, and remembers it for driveOf. Reading a link doesn't touch what it leads to, but
 * everything below it does. So this goes from the top down and stops at the first link to another drive.
 */
async function follow(p, depth = 5) {
  if (process.platform !== 'win32' || isFake(p) || !OWN.has(lexicalDrive(p))) return '';
  const full = path.resolve(plain(p));
  let dir = path.parse(full).root;
  for (const name of full.slice(dir.length).split(path.sep).filter(Boolean)) {
    dir = path.join(dir, name);
    let to = '';
    try { to = await fsp.readlink(dir); } catch { /* an ordinary folder */ }
    let drive = to ? driveOf(to) : '';
    if (OWN.has(drive)) drive = depth > 0 ? await follow(to, depth - 1) : '';
    if (drive) { links.set(dir.toLowerCase(), { dir, drive }); return drive; }
    links.delete(dir.toLowerCase());
  }
  return '';
}

/** Why a folder can't be looked into right now: 'silent' (its drive isn't answering), 'gone' (its drive isn't connected), or null when it can. */
async function why(p) {
  if (!(await ok(p))) return 'silent';
  if (!at(p)) return null;
  try { await fsp.stat(rootOf(p)); return null; } catch (e) { return e.code === 'EPERM' || e.code === 'EACCES' ? null : 'gone'; }
}

/** "D: isn't answering" or "D: isn't connected", for messages. */
const says = (p, reason) => `${driveOf(p)} ${reason === 'gone' ? "isn't connected" : "isn't answering"}`;

/** What to do about it, to go before ", then try again." */
const advice = (p, reason) => (driveOf(p).startsWith('\\\\') ? "Check that the PC it's on is turned on" : reason === 'gone' ? 'Plug it in' : 'Check its cable, or unplug it and plug it back in');

/** Every drive letter Windows has right now ('C:', 'D:', …), found without touching the drives. */
async function letters() {
  const out = await new Promise((done) => execFile('fsutil', ['fsinfo', 'drives'], { windowsHide: true, timeout: 5000 }, (_e, text) => done(String(text || ''))));
  const found = [...new Set([...out.matchAll(/([A-Z]):\\/gi)].map((m) => m[1].toUpperCase() + ':'))];
  if (!found.length) found.push(...'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => c + ':'));
  return fakeDir ? [...found, 'Q:'] : found;
}

/** Address patterns for the files the page could ask for that aren't on Lodestar's own drive. */
function filePatterns() {
  const other = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter((c) => !OWN.has(c + ':')).map((c) => `file:///${c}:/*`);
  const folders = [...links.values()].map((l) => l.dir);
  if (fakeDir) folders.push(fakeDir);
  return [...other, ...folders.map((dir) => pathToFileURL(dir).href + '/*')];
}

/**
 * Runs one of walk.js' searches in a process of its own and returns its answer. If the drive hangs halfway, only that
 * process is stuck with it: the drive counts as silent from then on, and the error says so (silent: true).
 */
function outside(job, args, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    let child = null, timer = null, over = false;
    const finish = (how, value) => {
      if (over) return false;
      over = true;
      clearTimeout(timer);
      how(value);
      return true;
    };
    const here = () => { if (finish(() => {})) require('./walk').jobs[job](args, onProgress).then(resolve, reject); };   // no second process to be had
    const hung = () => {
      const folder = plain(args[0]), d = at(folder);
      if (!finish(reject, Object.assign(new Error(`${driveOf(folder)} stopped answering.`), { silent: true }))) return;
      if (d) {
        if (!d.out) {   // this process comes free when the drive does, so it takes the helper's place
          clearTimeout(d.again);
          d.again = null;
          d.out = child;
          child.once('exit', () => { if (d.out === child) { d.out = null; look(d, folder); } });
        }
        settle(d, false);
      }
      child.kill();
    };
    const alive = () => { clearTimeout(timer); timer = setTimeout(hung, STALL); };
    try { child = fork(path.join(__dirname, 'walk.js'), [], { stdio: 'ignore', windowsHide: true }); } catch { here(); return; }
    child.on('error', here);
    child.on('exit', here);
    child.on('message', (m) => {
      if (over) return;
      alive();
      if (m.progress) onProgress(...m.progress);
      else if ('value' in m) finish(resolve, m.value);
      else if ('error' in m) finish(reject, Object.assign(new Error(m.error), { known: !!m.known }));
      if (over && child.connected) child.disconnect();   // that lets it end
    });
    child.unref();
    if (child.channel) child.channel.unref();
    alive();
    child.send({ job, args }, () => {});
  });
}

module.exports = {
  ok, safe, why, says, advice, own, follow, driveOf, letters, filePatterns, outside,
  /** fn(drive, answers) runs whenever a drive goes silent or comes back. */
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
