'use strict';
/*
  Save backups. This runs in the helper process (walk.js), so a drive that hangs can't hold up Lodestar.

  A target says whose saves they are and where to look:
    { key, name, places: { Label: folder }, find: ["<Label>/a/*.sav"], reg: [registry keys], steam: { lib, app } }
  Each target has a folder of its own in the backup folder, and each version is a zip in it. In there files are filed under
  the label of their place ("Documents/My Games/x"), so they find their way back on a PC where those places are elsewhere.
  Two rules: a version is only kept once it has been read back, and nothing is put back before what's there now has been backed up.
*/
const fsp = require('fs/promises'), path = require('path'), os = require('os'), crypto = require('crypto');
const { execFile } = require('child_process');
const zip = require('./zip');

const MOST = Number(process.env.LODESTAR_SAVES_MOST) || 2e9, FILES = 20000;
const NOTE = 'lodestar.json', REG = 'registry/';
const low = (s) => String(s).toLowerCase(), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Written on every start, and no use to anybody
const JUNK = /^(player(-prev)?\.log|output_log\.txt|.*\.(log|tmp|dmp|mdmp|lodestar-new)|thumbs\.db|desktop\.ini|steam_autocloud\.vdf)$/i;
const JUNK_DIR = /^(crashes|crashdumps|crashreports?|logs?|cache|code cache|gpucache|dawncache|shadercache|d3dscache|unity|temp)$/i;
// Folders of everybody. A place in the list that comes down to one of them is a mistake in it.
const SHARED = /^(my games|saved games|packages|microsoft|temp|programs|appdata|steam|common|steamapps|userdata|documents|desktop|downloads)$/i;
// What you've unlocked only ever grows, so going back to an older save leaves these alone.
const UNLOCKED = /(^|\/)achievements\.(json|ini)$/i;
const plainRe = (s) => s.replace(/[.+^${}()|[\]\\]/g, '\\$&');
const segRe = (s) => new RegExp('^' + s.split('').map((c) => (c === '*' ? '.*' : c === '?' ? '.' : plainRe(c))).join('') + '$', 'i');
const inside = (dir, p) => low(p).startsWith(low(dir).replace(/\\+$/, '') + path.sep);
const slash = (p) => p.split(path.sep).join('/');

/** Where a file belongs: "Label/rest", under the innermost place it's in. Outside of all: "Drive C/rest". */
function filed(places, p) {
  let best = null;
  for (const [label, dir] of Object.entries(places)) if (dir && inside(dir, p) && (!best || dir.length > best[1].length)) best = [label, dir];
  if (best) return best[0] + '/' + slash(p.slice(best[1].replace(/\\+$/, '').length + 1));
  const root = path.parse(p).root;
  return /^[a-z]:\\$/i.test(root) ? `Drive ${root[0].toUpperCase()}/${slash(p.slice(root.length))}` : null;
}
/** And back: null when it leads anywhere it shouldn't. */
function unfiled(places, rel) {
  const [label, ...rest] = rel.split('/');
  if (!rest.length || rest.some((s) => !s || /^\.+$/.test(s) || /[\\:*?"<>|\0]/.test(s) || /[. ]$/.test(s))) return null;
  const drive = /^Drive ([A-Z])$/.exec(label), dir = drive ? drive[1] + ':\\' : Object.prototype.hasOwnProperty.call(places, label) ? places[label] : null;
  if (!dir) return null;
  const p = path.join(dir, ...rest);
  return /\\start menu\\programs\\startup\\/i.test(p) ? null : p;   // nothing that would start with Windows
}

/** A Steam game's folder, from Steam's own note about it. */
async function steamDir({ lib, app }) {
  try {
    const m = /"installdir"\s+"([^"]+)"/i.exec(await fsp.readFile(path.join(lib, 'steamapps', `appmanifest_${app}.acf`), 'utf8'));
    const dir = m && path.join(lib, 'steamapps', 'common', m[1]);
    return dir && inside(path.join(lib, 'steamapps', 'common'), dir) && (await fsp.stat(dir)).isDirectory() ? dir : null;
  } catch { return null; }
}

/** The target's saves right now: { files: [{ p, rel, size, at }], roots, bytes, big } */
async function look(t) {
  if (t.steam && !t.places.Game) { const dir = await steamDir(t.steam); if (dir) t.places = { ...t.places, Game: dir }; }
  const files = new Map(), roots = new Set(); let bytes = 0, big = false;
  const add = (p, s) => {
    const rel = filed(t.places, p);
    if (!rel || files.has(low(rel)) || big) return;
    files.set(low(rel), { p, rel, size: s.size, at: Math.floor(s.mtimeMs) }); bytes += s.size;
    if (bytes > MOST || files.size > FILES) big = true;
  };
  const walk = async (dir, deep) => {
    if (big || deep > 24) return;
    let l; try { l = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of l) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!JUNK_DIR.test(e.name)) await walk(p, deep + 1); }
      else if (e.isFile() && !JUNK.test(e.name)) { const s = await fsp.stat(p).catch(() => null); if (s) add(p, s); }
    }
  };
  const hit = async (p, s) => {
    if (s.isFile()) { if (!JUNK.test(path.basename(p))) add(p, s); return; }
    if (!s.isDirectory() || SHARED.test(path.basename(p)) || path.parse(p).root === p) return;
    if (Object.values(t.places).some((d) => d && (low(d) === low(p) || inside(p, d)))) return;   // a whole place is never one game's saves
    const rel = filed(t.places, p); if (rel) roots.add(rel);
    await walk(p, 0);
  };
  const go = async (dir, segs, deep = 0) => {
    if (big) return;
    let i = 0; while (i < segs.length && !/[*?]/.test(segs[i])) i++;
    const here = path.join(dir, ...segs.slice(0, i));
    if (i === segs.length) { const s = await fsp.stat(here).catch(() => null); if (s) await hit(here, s); return; }
    let l; try { l = await fsp.readdir(here, { withFileTypes: true }); } catch { return; }
    const rest = segs.slice(i + 1);
    if (segs[i] === '**') {
      await go(here, rest, deep);
      if (deep < 6) for (const e of l) if (e.isDirectory() && !JUNK_DIR.test(e.name)) await go(path.join(here, e.name), segs.slice(i), deep + 1);
      return;
    }
    const re = segRe(segs[i]);
    for (const e of l) if (re.test(e.name) && (rest.length ? e.isDirectory() : true)) await go(path.join(here, e.name), rest, deep);
  };
  for (const f of t.find) {
    const segs = f.split('/'), m = /^<(.+)>$/.exec(segs[0]), drive = /^[a-z]:$/i.test(segs[0]), dir = m ? t.places[m[1]] : drive ? segs[0].toUpperCase() + '\\' : null;
    const rest = segs.slice(1).filter(Boolean);
    if (!dir || !rest.length || rest.includes('..') || rest.every((s) => /^[*?.]+$/.test(s))) continue;
    if (/[*?]/.test(rest[rest.length - 1])) roots.add((m ? m[1] : `Drive ${segs[0][0].toUpperCase()}`) + '/' + rest.join('/'));
    await go(dir, rest);
  }
  return { files: [...files.values()].sort((a, b) => (a.rel < b.rel ? -1 : 1)), roots: [...roots], bytes, big };
}

const reg = (args) => new Promise((res) => execFile('reg', args, { windowsHide: true, timeout: 10000 }, (e) => res(!e)));
const mine = (k) => /^HKEY_CURRENT_USER\\Software\\[^\\]+/i.test(k) && !/^HKEY_CURRENT_USER\\Software\\(Microsoft|Classes|Policies|WOW6432Node|Valve)(\\|$)/i.test(k);
const keysOf = (t) => (t.reg || []).map((k) => k.replace(/\//g, '\\').replace(/\\+$/, '')).filter(mine);
/** The games that keep their saves in the registry: [[name, Buffer]] */
async function regNow(t) {
  const out = [];
  for (const k of keysOf(t)) {
    const f = path.join(os.tmpdir(), `lodestar-${process.pid}-${crypto.randomBytes(4).toString('hex')}.reg`);
    if (await reg(['export', k, f, '/y'])) { try { out.push([`${REG}${out.length + 1}.reg`, await fsp.readFile(f)]); } catch { /* it isn't there, then */ } }
    await fsp.unlink(f).catch(() => {});
  }
  return out;
}

// ------------------------------------------------------------------ the backup folder

const tidy = (s) => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '') || 'Game';
const folderOf = (t) => `${tidy(t.name)} [${crypto.createHash('sha1').update(low(t.key)).digest('hex').slice(0, 6)}]`;
const FOLDER = /^[^\\/:]+ \[[0-9a-f]{6}\]$/;
const VERSION = /^\d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d( \(\d+\))?\.zip$/;
const stamp = (ms) => { const d = new Date(ms), z = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}`; };
async function writeJson(f, o) { const n = f + '.new'; await fsp.writeFile(n, JSON.stringify(o)); await fsp.rename(n, f); }
const noteIn = async (f) => { const z = await zip.open(f); try { return JSON.parse((await z.read(NOTE)).toString('utf8')); } finally { await z.close(); } };

/** One target's versions, oldest first. The zips count: what the note next to them doesn't know is read from them. */
async function shelf(dir) {
  let names, kept = {};
  try { names = (await fsp.readdir(dir)).filter((n) => VERSION.test(n)).sort(); } catch { return null; }
  try { kept = JSON.parse(await fsp.readFile(path.join(dir, NOTE), 'utf8')); } catch { /* made again below */ }
  const known = new Map((Array.isArray(kept.versions) ? kept.versions : []).map((v) => [v.file, v])), versions = [];
  for (const n of names) {
    let v = known.get(n);
    if (!v) { try { const j = await noteIn(path.join(dir, n)); kept.key = kept.key || j.key; kept.name = kept.name || j.name; v = { file: n, at: j.at, why: j.why, n: j.files.length, bytes: j.bytes, zip: (await fsp.stat(path.join(dir, n))).size, hash: j.hash, keep: !!j.keep }; } catch { continue; } }
    versions.push(v);
  }
  return kept.key && versions.length ? { key: kept.key, name: kept.name, sig: kept.sig || '', versions: versions.sort((a, b) => a.at - b.at) } : null;
}
const saveShelf = (dir, s) => writeJson(path.join(dir, NOTE), { v: 1, ...s });

/** Which versions stay: the newest five, the last one of each of seven days and of each of six months, and those you keep. */
function thin(versions) {
  const l = [...versions].sort((a, b) => b.at - a.at), stay = new Set(l.slice(0, 5)), day = new Set(), month = new Set();
  for (const v of l) {
    const d = stamp(v.at).slice(0, 10), m = d.slice(0, 7);
    if (!day.has(d) && day.size < 7) { day.add(d); stay.add(v); }
    if (!month.has(m) && month.size < 6) { month.add(m); stay.add(v); }
    if (v.keep) stay.add(v);
  }
  // Big saves: past 1 GB for one game the oldest go, down to the newest three.
  let sum = 0;
  [...stay].sort((a, b) => b.at - a.at).forEach((v, i) => { sum += v.zip || 0; if (sum > 1e9 && i > 2 && !v.keep) stay.delete(v); });
  return versions.filter((v) => !stay.has(v));
}

/** Copies a target's saves into the backup folder, if they changed. -> { made } | { same } | { none } | { big } | { busy } */
async function backup(dest, t, { why = 'played', alive = () => {} } = {}) {
  const now = await look(t);
  if (now.big) return { big: now.bytes };
  const keys = await regNow(t);
  if (!now.files.length && !keys.length) return { none: true };
  const sha = (x) => crypto.createHash('sha1').update(x).digest('hex');
  const sig = sha(JSON.stringify([now.files.map((f) => [f.rel, f.size, f.at]), keys.map(([, b]) => sha(b))]));
  const dir = path.join(dest, folderOf(t)), s = (await shelf(dir)) || { key: t.key, name: t.name, sig: '', versions: [] }, last = s.versions[s.versions.length - 1];
  if (last && s.sig === sig) return { same: true, last };
  await fsp.mkdir(dir, { recursive: true });
  for (const n of await fsp.readdir(dir)) if (n.endsWith('.part')) await fsp.unlink(path.join(dir, n)).catch(() => {});   // left by a run that was cut off
  const at = Date.now(), part = path.join(dir, `${stamp(at)}-${process.pid}.part`), z = await zip.create(part, alive), list = [], hashes = [];
  const drop = async () => { await z.drop(); if (!s.versions.length) await fsp.rmdir(dir).catch(() => {}); };
  try {
    for (const f of now.files) {
      let done = false;
      for (let i = 0; i < 4 && !done; i++) {   // a game that's still saving: once more in a moment
        if (i) await sleep(400);
        let h = null;
        try {
          h = await fsp.open(f.p, 'r');
          const a = await h.stat();
          if (Date.now() - a.mtimeMs < 300 && Date.now() >= a.mtimeMs) continue;
          const r = await z.add(f.rel, h, a.mtimeMs), b = await h.stat();
          if (a.size !== b.size || a.mtimeMs !== b.mtimeMs || r.size !== a.size) { await drop(); return { busy: path.basename(f.p) }; }
          list.push([f.rel, a.size, Math.floor(a.mtimeMs)]); hashes.push([f.rel, r.sha]); done = true;
        } catch (e) { if (!/^(EBUSY|EPERM|EACCES|ENOENT|UNKNOWN)$/.test(e.code)) throw e; } finally { if (h) await h.close().catch(() => {}); }
      }
      if (!done) { await drop(); return { busy: path.basename(f.p) }; }
    }
    for (const [n, b] of keys) hashes.push([n, (await z.add(n, b, at)).sha]);
    const hash = sha(JSON.stringify(hashes)), bytes = list.reduce((n, f) => n + f[1], 0);
    if (last && last.hash === hash) { await z.drop(); s.sig = sig; await saveShelf(dir, s); return { same: true, last }; }
    const note = { v: 1, key: t.key, name: t.name, at, why, bytes, hash, files: list, roots: now.roots };
    await z.add(NOTE, Buffer.from(JSON.stringify(note)), at);
    const size = await z.end();
    const back = await zip.open(part, alive); try { for (const n of back.names) await back.check(n); if (back.names.length !== list.length + keys.length + 1) throw new Error('This backup is damaged.'); } finally { await back.close(); }
    let file = stamp(at) + '.zip'; for (let i = 2; await fsp.stat(path.join(dir, file)).then(() => true, () => false); i++) file = `${stamp(at)} (${i}).zip`;
    await fsp.rename(part, path.join(dir, file));
    const v = { file, at, why, n: list.length + keys.length, bytes, zip: size, hash, keep: false };
    s.name = t.name; s.sig = sig; s.versions.push(v);
    const old = thin(s.versions); s.versions = s.versions.filter((x) => !old.includes(x));
    await saveShelf(dir, s);
    for (const x of old) await fsp.unlink(path.join(dir, x.file)).catch(() => {});
    return { made: v };
  } catch (e) { await drop(); if (e.code === 'ENOSPC') throw new Error('The drive with your backups is full.'); throw e; }
}

/** Is a file of today part of what that version covered? Only those make way for it. */
const covered = (rel, roots) => roots.some((r) => (/[*?]/.test(r) ? new RegExp('^' + r.split('/').map((s) => (s === '**' ? '.*' : segRe(s).source.slice(1, -1).replace(/\.\*/g, '[^/]*'))).join('/') + '(/|$)', 'i').test(rel) : low(rel).startsWith(low(r) + '/')));

/** Puts a version back. `only`: just the files of one emulated game, by the name of its ROM. */
async function restore(dest, t, from, { only = '', alive = () => {} } = {}) {
  const dir = path.join(dest, from.dir), file = path.join(dir, from.file);
  if (!FOLDER.test(from.dir) || !VERSION.test(from.file)) throw new Error('No such backup.');
  const pick = (rel) => !only || low(path.posix.basename(rel)).startsWith(low(only) + '.');
  const z = await zip.open(file, alive), fresh = [];
  try {
    const note = JSON.parse((await z.read(NOTE)).toString('utf8')), names = z.names.filter((n) => n !== NOTE && !n.startsWith(REG)).filter(pick), keys = only ? [] : z.names.filter((n) => n.startsWith(REG));
    for (const n of z.names) await z.check(n);   // all of it is good, or nothing is touched
    await look(t);   // finds the folder of a Steam game
    const to = names.map((n) => [n, unfiled(t.places, n)]);
    const lost = to.filter(([, p]) => !p); if (lost.length) throw new Error(lost[0][0].startsWith('Game/') ? "These saves are in the game's own folder. Install the game first." : `Lodestar doesn't know where "${lost[0][0]}" goes on this PC.`);
    if (!names.length && !keys.length) throw new Error('There is nothing of this game in that backup.');
    const allowed = keysOf(t), texts = [];
    for (const k of keys) {
      const b = await z.read(k), text = b.toString(b[0] === 0xff ? 'utf16le' : 'utf8'), heads = [...text.matchAll(/^\[(-?)([^\]\r\n]+)\]/gm)];
      if (heads.some((h) => h[1] || !allowed.some((a) => low(h[2]) === low(a) || low(h[2]).startsWith(low(a) + '\\')))) throw new Error("Its registry part isn't this game's.");
      texts.push(b);
    }
    // What's there now goes first, into a version that stays.
    const safe = await backup(dest, t, { why: 'before', alive });
    if (safe.busy) throw new Error(`${safe.busy} is in use. Close the game, then try again.`);
    if (safe.big) throw new Error("Lodestar couldn't back up the saves you have now, so it left them alone.");
    const had = safe.made || safe.last; if (had) await keep(dest, folderOf(t), had.file, true);
    const now = (await look(t)).files, want = new Set(names.map(low)), done = [];
    try {
      for (const [n, p] of to) {
        if (UNLOCKED.test(n) && now.some((f) => low(f.rel) === low(n))) continue;
        await fsp.mkdir(path.dirname(p), { recursive: true });
        const tmp = p + '.lodestar-new'; fresh.push(tmp); await z.copy(n, tmp);
        const m = note.files.find((f) => f[0] === n); if (m) await fsp.utimes(tmp, m[2] / 1000, m[2] / 1000);
        done.push([tmp, p]);
      }
      for (const [tmp, p] of done) for (let i = 0; ; i++) { try { await fsp.rename(tmp, p); break; } catch (e) { if (i > 5) throw e; await fsp.chmod(p, 0o666).catch(() => {}); await sleep(200); } }
      for (const f of now) if (pick(f.rel) && !want.has(low(f.rel)) && !UNLOCKED.test(f.rel) && covered(f.rel, note.roots || [])) await fsp.unlink(f.p);
      for (const b of texts) {
        const f = path.join(os.tmpdir(), `lodestar-${process.pid}-${crypto.randomBytes(4).toString('hex')}.reg`);
        await fsp.writeFile(f, b); const ok = await reg(['import', f]); await fsp.unlink(f).catch(() => {}); if (!ok) throw new Error("Windows didn't take the registry part.");
      }
    } catch (e) { throw new Error(`${/^E[A-Z]+$/.test(e.code || '') ? `Windows wouldn't let Lodestar write a file (${e.code}).` : e.message}${had ? ` Some files may be the older ones now. The saves you had are in the backup from ${new Date(had.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : ''}`); }
    return { put: names.length + keys.length, before: had ? had.file : '' };
  } finally { for (const f of fresh) await fsp.unlink(f).catch(() => {}); await z.close(); }
}

async function keep(dest, folder, file, on) {
  if (!FOLDER.test(folder) || !VERSION.test(file)) throw new Error('No such backup.');
  const dir = path.join(dest, folder), s = await shelf(dir), v = s && s.versions.find((x) => x.file === file); if (!v) throw new Error("That backup isn't there any more.");
  if (v.keep !== !!on) { v.keep = !!on; await saveShelf(dir, s); }
  return true;
}
/** The versions that differ for one emulated game, with only its files counted. */
async function versionsOf(dest, dir, only) {
  if (!FOLDER.test(dir)) return [];
  const s = await shelf(path.join(dest, dir)), out = []; let was = '';
  for (const v of s ? s.versions : []) {
    let j; try { j = await noteIn(path.join(dest, dir, v.file)); } catch { continue; }
    const l = j.files.filter((f) => low(path.posix.basename(f[0])).startsWith(low(only) + '.')), is = JSON.stringify(l);
    if (l.length && is !== was) out.push({ ...v, n: l.length, bytes: l.reduce((n, f) => n + f[1], 0) });
    was = is;
  }
  return out;
}
/** Everything in the backup folder: [{ dir, key, name, versions }] */
async function list(dest) {
  let l; try { l = await fsp.readdir(dest, { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const out = [];
  for (const e of l) if (e.isDirectory() && FOLDER.test(e.name)) { const s = await shelf(path.join(dest, e.name)).catch(() => null); if (s) out.push({ dir: e.name, key: s.key, name: s.name, versions: s.versions }); }
  return out;
}
/** Copies the backups to another folder. The old ones stay where they are. */
async function move(from, to, alive = () => {}) {
  let n = 0;
  for (const s of await list(from)) {
    const a = path.join(from, s.dir), b = path.join(to, s.dir); await fsp.mkdir(b, { recursive: true });
    for (const v of s.versions) { const f = path.join(b, v.file); if (await fsp.stat(f).then(() => true, () => false)) continue; await fsp.copyFile(path.join(a, v.file), f + '.part'); const z = await zip.open(f + '.part', alive); try { for (const x of z.names) await z.check(x); } finally { await z.close(); } await fsp.rename(f + '.part', f); n++; alive(); }
    const there = await shelf(b); if (there) { for (const v of there.versions) { const o = s.versions.find((x) => x.file === v.file); if (o) v.keep = o.keep; } await saveShelf(b, there); }
  }
  return n;
}
/** Many targets, one after the other: [[key, answer]]. One that goes wrong doesn't stop the rest. */
async function run(dest, targets, why, onProgress = () => {}) {
  const out = [];
  let up = dest; while (!(await fsp.stat(up).catch(() => null)) && path.dirname(up) !== up) up = path.dirname(up);
  const room = await fsp.statfs(up).catch(() => null);   // a full drive is worse for a PC than a missing backup
  if (room && room.bavail * room.bsize < 2e9) throw new Error('The drive with your backups is almost full, so nothing was copied.');
  for (const [i, t] of targets.entries()) {
    const alive = () => onProgress(i, targets.length);
    try { out.push([t.key, await backup(dest, t, { why, alive })]); } catch (e) { out.push([t.key, { error: e.code && !/ /.test(e.message.split(':')[0]) ? `Windows says ${e.code}.` : e.message }]); if (/ is full\.$/.test(e.message)) break; }
    onProgress(i + 1, targets.length);
  }
  return out;
}
module.exports = { look, backup, restore, list, versionsOf, keep, move, run, thin, filed, unfiled, folderOf, covered };
