/* The emulated games of ES-DE (EmulationStation Desktop Edition), a frontend many people keep their ROMs in. Read from its own files:
   which consoles there are and what runs them (es_systems.xml, es_find_rules.xml), what it knows about the games (gamelist.xml) and the
   pictures it downloaded. Nothing in its folders is ever changed. A game's id is its console and where its file is in there. */
const fs = require('fs'), path = require('path'), { execFile, spawn } = require('child_process'), { pathToFileURL } = require('url');
const fsp = fs.promises, low = (s) => String(s).toLowerCase();
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const text = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, k) => (k[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, parseInt(k.slice(/x/i.test(k[1]) ? 2 : 1), /x/i.test(k[1]) ? 16 : 10) || 32)) : ENT[k] || m)).trim();
const tag = (x, n) => { const m = x.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`)); return m ? text(m[1]) : ''; };
const blocks = (x, n) => [...x.matchAll(new RegExp(`<${n}(?:\\s([^>]*))?>([\\s\\S]*?)</${n}>`, 'g'))].map((m) => [m[1] || '', m[2]]);
const attr = (a, n) => { const m = a.match(new RegExp(`${n}="([^"]*)"`)); return m ? text(m[1]) : ''; };
const read = async (f) => { try { return (await fsp.readFile(f, 'utf8')).replace(/<!--[\s\S]*?-->/g, ''); } catch { return ''; } };
const dir = async (d) => { try { return await fsp.readdir(d, { withFileTypes: true }); } catch { return []; } };
const is = async (p, what = 'isFile') => { try { return (await fsp.stat(p))[what](); } catch { return false; } };
const isDir = (p) => is(p, 'isDirectory');
const ext = (n) => { const e = path.extname(n); return e && !/\s/.test(e) ? low(e) : ''; }, stem = (n) => (ext(n) ? n.slice(0, -ext(n).length) : n);
// Its genres in the words of the Library's filters
const GENRES = [[/platform/i, 'Platformer'], [/role.?play|\brpg/i, 'RPG'], [/shoot/i, 'Shooter'], [/beat.?em|hack/i, 'Hack and Slash'], [/fight/i, 'Fighting'], [/rac(e|ing)|driving/i, 'Racing'], [/sport/i, 'Sports'], [/puzzle/i, 'Puzzle'], [/strateg/i, 'Strategy'],
  [/simulat/i, 'Simulation'], [/adventure/i, 'Adventure'], [/action/i, 'Action'], [/horror/i, 'Horror'], [/music|rhythm|dance/i, 'Rhythm'], [/party/i, 'Party Game'], [/card/i, 'Card Game'], [/stealth/i, 'Stealth'], [/sandbox/i, 'Sandbox'], [/family/i, 'Family Friendly']];
const tagsOf = (s) => [...new Set(s.split(/[,/]/).map((g) => (GENRES.find(([r]) => r.test(g)) || [])[1]).filter(Boolean))];
const timeOf = (s) => { const m = s.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)/); return m ? Math.max(0, Math.floor(new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000)) : 0; };
const KINDS = { covers: 'cover', fanart: 'hero', marquees: 'logo', screenshots: 'shot', titlescreens: 'title', videos: 'video', manuals: 'manual' };
const DISC = /\s*\((?:disc|disk|cd)\s*\w+(?:\s+of\s+\d+)?\)/i, PARTS = new Set(['.bin', '.img', '.sub', '.raw', '.wav']), WHOLE = new Set(['.cue', '.gdi', '.ccd', '.mds', '.toc', '.m3u']);
const BIOS = /^((neogeo|neocdz?|aes|pgm|qsound|naomi|awbios|decocass|skns|konamigx|isgsm|midssio|nmk004|ym2608)\.(zip|7z)|.*\[bios\].*)$/i;   // what emulators need next to the games
const VERSION = 1;

module.exports = ({ file, home, env = process.env, picked, es, sw, art, reach, shell, changed, notes, ended }) => {
  let state = null, looking = null, again = false, paths = null;
  const may = () => es() || sw(), OWN = 'SWITCH-EMU';
  const found = new Map(), playing = new Map();
  const none = () => ({ v: VERSION, dir: '', app: '', roms: '', media: '', systems: [], games: [], more: {} });
  const known = () => { if (!state) { try { state = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { /* none yet */ } if (!state || state.v !== VERSION) state = none(); state.rev = 1; } return state; };

  /** Where ES-DE could be. Its own folder is ~/ES-DE, unless it's a portable copy or EmuDeck put it somewhere. */
  const places = () => {
    const p = picked(), deck = path.join(env.APPDATA || home, 'EmuDeck', 'EmulationStation-DE');
    return p ? [p, path.join(p, 'ES-DE'), path.join(p, '.emulationstation')] : [env.ESDE_APPDATA_DIR, path.join(home, 'ES-DE'), path.join(home, 'ES-DE', 'ES-DE'), path.join(deck, 'ES-DE'), path.join(deck, '.emulationstation'), path.join(home, '.emulationstation')].filter(Boolean);
  };
  const isEs = async (d) => (await reach(d)) && ((await is(path.join(d, 'settings', 'es_settings.xml'))) || (await isDir(path.join(d, 'gamelists'))));
  const configs = (app) => path.join(app, 'resources', 'systems', 'windows');
  async function program(d) {
    const deck = path.join(env.APPDATA || home, 'EmuDeck', 'EmulationStation-DE'), pf = env.ProgramFiles || 'C:\\Program Files';
    for (const a of [d, path.dirname(d), path.join(pf, 'ES-DE'), path.join(pf, 'EmulationStation-DE'), env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs', 'ES-DE'), deck]) if (a && await is(path.join(configs(a), 'es_systems.xml'))) return a;
    return '';
  }
  const fill = (s, m) => s.replace(/^~(?=[\\/]|$)/, () => home).replace(/%(\w+)%/g, (all, k) => (k in m ? m[k] : all));

  async function systemsOf(d, app) {
    const out = new Map();
    for (const f of [app && path.join(configs(app), 'es_systems.xml'), path.join(d, 'custom_systems', 'es_systems.xml')]) if (f) for (const [, x] of blocks(await read(f), 'system')) {
      const id = tag(x, 'name'); if (!/^[\w.+-]+$/.test(id)) continue;
      out.set(id, { id, name: tag(x, 'fullname') || id, path: tag(x, 'path') || `%ROMPATH%\\${id}`, ext: new Set(low(tag(x, 'extension')).split(/\s+/).filter(Boolean)), run: blocks(x, 'command').map(([a, c]) => ({ label: attr(a, 'label'), cmd: text(c) })) });
    }
    return out;
  }
  /** What ES-DE knows about the games of a console, by their place in it. */
  async function listOf(d, id) {
    const x = await read(path.join(d, 'gamelists', id, 'gamelist.xml')), by = new Map(), key = (b) => low(tag(b, 'path').replace(/\\/g, '/').replace(/^\.\//, ''));
    for (const [, b] of blocks(x, 'game')) by.set(key(b), b);
    for (const [, b] of blocks(x, 'folder')) by.set(key(b), b);
    return { by, runs: tag(tag(x, 'alternativeEmulator') ? (x.match(/<alternativeEmulator>[\s\S]*?<\/alternativeEmulator>/) || [''])[0] : '', 'label') };
  }
  async function picsOf(media, id) {
    const out = new Map();
    const into = async (kind, rel, depth) => {
      for (const e of await dir(path.join(media, id, kind, rel))) {
        const r = rel ? rel + '/' + e.name : e.name;
        if (e.isDirectory()) { if (depth < 4) await into(kind, r, depth + 1); continue; }
        const k = low(r.slice(0, r.length - path.extname(r).length)); if (!out.has(k)) out.set(k, {});
        out.get(k)[KINDS[kind]] = [id, kind, ...r.split('/')].map((p) => encodeURIComponent(p).replace(/%26/g, '&')).join('/');
      }
    };
    await Promise.all(Object.keys(KINDS).map((k) => into(k, '', 0)));
    return out;
  }
  /** The games in a console's folder: [{ rel: the file, as: what its art is called after, b: what ES-DE knows }] */
  async function filesOf(root, sys, by) {
    const out = [];
    const into = async (rel, depth) => {
      const all = await dir(path.join(root, rel)), files = [], dirs = [];
      if (all.some((e) => low(e.name) === 'noload.txt')) return;
      for (const e of all) { let d = e.isDirectory(); if (e.isSymbolicLink()) d = await isDir(path.join(root, rel, e.name)); (d ? dirs : files).push(e.name); }
      const at = (n) => (rel ? rel + '/' + n : n), main = depth && files.find((n) => /^default\.(xex|xbe)$/i.test(n));
      if (main) { out.push({ rel: at(main), as: rel, b: by.get(low(at(main))) || by.get(low(rel)) }); return; }   // an extracted game: the rest of its files are no games
      const mine = files.filter((n) => (ext(n) ? sys.ext.has(ext(n)) : sys.ext.has('.') && by.has(low(at(n)))) && !/^(systeminfo|metadata)\.txt$/i.test(n));
      const lists = new Set(mine.filter((n) => ext(n) === '.m3u').map((n) => low(stem(n)))), whole = new Set(mine.filter((n) => WHOLE.has(ext(n))).map((n) => low(stem(n))));
      const cues = whole.size && [...whole];
      for (const n of mine) {
        const s = low(stem(n)), m3u = ext(n) === '.m3u';
        if (!m3u && (lists.has(s) || lists.has(s.replace(DISC, '')))) continue;   // a disc of a game that has a list of its discs
        if (PARTS.has(ext(n)) && cues && cues.some((c) => s === c || s.startsWith(c + ' (track'))) continue;
        out.push({ rel: at(n), as: at(stem(n)), b: by.get(low(at(n))) });
      }
      for (const n of dirs) {
        const b = by.get(low(at(n))), link = b && tag(b, 'folderlink').replace(/\\/g, '/').replace(/^\.\//, '');
        if (link) { const to = [at(n) + '/' + link, link].find((r) => !r.split('/').includes('..') && fs.existsSync(path.join(root, r))); if (to) { out.push({ rel: to, as: at(n), b }); continue; } }
        if (ext(n) && sys.ext.has(ext(n))) out.push({ rel: at(n), as: at(stem(n)), b });
        else if (depth < 5 && !/^(media|images|videos|manuals|downloaded_media)$/i.test(n) && n[0] !== '.') await into(at(n), depth + 1);
      }
    };
    await into('', 0);
    return out;
  }

  const namesOf = (d, app) => ({ ESPATH: app || path.dirname(d) }), homeOf = (sys, names, roms) => path.resolve(fill(sys.path, { ...names, ROMPATH: roms }));
  /** Every console ES-DE knows, also those without a game, and where their games belong: [{ id, name, ext, root, n }] */
  async function consoles() {
    const s = known(), all = es() && s.dir && s.roms && await reach(s.dir) ? await systemsOf(s.dir, s.app) : new Map(), out = [];
    for (const sys of all.values()) out.push({ id: sys.id, name: sys.name, ext: sys.ext, root: homeOf(sys, namesOf(s.dir, s.app), s.roms), n: s.games.filter((g) => g.sys === sys.id).length });
    // Citron's games are where you told it to look, and that's where new ones belong
    const own = sw() ? s.games.filter((g) => g.own).map((g) => path.dirname(s.more[g.id].file)) : [], most = own.sort((a, b) => own.filter((x) => x === b).length - own.filter((x) => x === a).length)[0];
    if (most) { let x = out.find((c) => c.id === 'switch'); if (!x) out.push(x = { id: 'switch', name: 'Nintendo Switch', ext: new Set(['.nsp', '.xci', '.nsz', '.xcz', '.nro', '.nca']), n: own.length }); if (!s.systems.some((c) => c.id === 'switch' && c.root)) x.root = most; }
    return out;
  }
  async function scan(d) {
    const s = await read(path.join(d, 'settings', 'es_settings.xml')), set = (n) => { const m = s.match(new RegExp(`name="${n}" value="([^"]*)"`)); return m ? text(m[1]) : ''; };
    const app = await program(d), names = { ESPATH: app || path.dirname(d) }, portable = app && await is(path.join(app, 'portable.txt'));
    const roms = path.resolve(fill(set('ROMDirectory'), names) || path.join(portable ? app : home, 'ROMs')), media = path.resolve(fill(set('MediaDirectory'), names) || path.join(d, 'downloaded_media'));
    const out = { ...none(), dir: d, app, roms, media }, all = await systemsOf(d, app);
    if (!all.size || !(await reach(roms))) return out;
    const pics = await reach(media);
    for (const sys of all.values()) {
      const root = homeOf(sys, names, roms);
      if (!(await reach(root)) || !(await isDir(root))) continue;
      const { by, runs } = await listOf(d, sys.id), files = await filesOf(root, sys, by);
      const art = files.length && pics ? await picsOf(media, sys.id) : new Map();
      let n = 0;
      for (const { rel, as, b = '' } of files) {
        if (/<hidden>true/.test(b) || (!b && BIOS.test(path.basename(rel)))) continue;
        const id = sys.id + '/' + rel, pic = art.get(low(as)), players = tag(b, 'players'), most = Math.max(0, ...(players.match(/\d+/g) || []).map(Number));
        const g = { id, sys: sys.id, name: tag(b, 'name') || path.basename(as).replace(/\s*[([][^)\]]*[)\]]/g, '').trim() || path.basename(as) };
        const put = (k, v) => { if (v && (!Array.isArray(v) || v.length)) g[k] = v; };
        put('tags', tagsOf(tag(b, 'genre'))); put('can', most ? (most > 1 ? ['single', 'couch'] : ['single']) : null); if (most > 1) g.most = Math.min(most, 16); put('year', Number(tag(b, 'releasedate').slice(0, 4)) || 0);
        put('last', timeOf(tag(b, 'lastplayed'))); put('pic', pic);
        out.games.push(g); n++;
        const m = { file: path.join(root, rel) }, tell = (k, v) => { if (v) m[k] = v; };
        tell('text', tag(b, 'desc').slice(0, 4000)); tell('dev', tag(b, 'developer')); tell('pub', tag(b, 'publisher')); tell('players', players); tell('runs', tag(b, 'altemulator'));
        out.more[id] = m;
      }
      if (n) out.systems.push({ id: sys.id, name: sys.name, n, root, runs, run: sys.run });
    }
    return out;
  }
  /** The Switch games of Citron and the like (see switch.js), next to what ES-DE has. */
  async function withSwitch(out) {
    const was = known(), s = await switches.find(notes().sw || '', out.app, was.sw && { ...was.sw, games: was.games.filter((g) => g.own).map((g) => ({ key: g.id.slice(7), file: was.more[g.id].file, name: g.name, secs: g.secs || 0 })) });
    if (!s) return out;
    let sys = out.systems.find((x) => x.id === 'switch'); const by = new Map();
    for (const g of out.games) if (g.sys === 'switch') { by.set(low(out.more[g.id].file), g); const id = (path.basename(g.id).match(/01[0-9a-f]{14}(?![0-9a-f])/i) || [])[0]; if (id) by.set(id.toUpperCase(), g); }
    for (const { key, file: f, name, secs } of s.games) {
      const there = by.get(low(f)) || by.get(key); if (there) { if (secs) there.secs = secs; continue; }
      const id = 'switch/' + key; out.games.push({ id, sys: 'switch', name, own: true, ...(secs ? { secs } : {}) }); out.more[id] = { file: f, runs: s.name };
    }
    const n = out.games.filter((g) => g.sys === 'switch').length; if (!n) return { ...out, sw: { name: s.name, exe: s.exe } };
    if (!sys) out.systems.push(sys = { id: 'switch', name: 'Nintendo Switch', n, root: '', runs: '', run: [] });
    sys.n = n; sys.run = [...sys.run, { label: s.name, cmd: `%EMULATOR_${OWN}% -f -g %ROM%` }];
    return { ...out, sw: { name: s.name, exe: s.exe } };
  }
  function take(next) {
    const was = known(), { rev, ...old } = was, same = JSON.stringify(old) === JSON.stringify(next);
    if (same) return;
    state = { ...next, rev: rev + 1 };
    try { fs.writeFileSync(file(), JSON.stringify(next)); } catch { /* it's read again next time */ }
    changed();
  }
  function look() {
    if (looking) { again = true; return looking; }
    looking = (async () => {
      do {
        again = false; found.clear(); paths = null;
        if (!may()) break;
        let best = null, away = false;
        if (es()) for (const d of places()) { if (!(await reach(d))) { away = away || d === known().dir; continue; } if (!(await isEs(d))) continue; const s = await scan(d); if (!best || s.games.length > best.games.length) best = s; if (best.games.length) break; }
        const was = known();   // a drive that isn't answering doesn't mean the games are gone
        if (es() && was.games.length && (away || (was.roms && !(await reach(was.roms))))) break;
        best = best || none(); take(sw() ? await withSwitch(best) : best);
      } while (again);
    })().finally(() => { looking = null; });
    return looking;
  }

  /* ---- starting a game */
  const reg = (key, value) => new Promise((res) => execFile('reg', ['query', key, ...(value ? ['/v', value] : ['/ve'])], { windowsHide: true, timeout: 5000 }, (err, out) => { const m = !err && String(out).match(/REG_(?:EXPAND_)?SZ\s+(.*)/); res(m ? m[1].trim().replace(/^"|"$/g, '') : ''); }));
  /** An entry can have a * in it: the newest that fits. */
  async function match(p) {
    if (!p.includes('*')) return (await is(p)) ? p : '';
    const parts = path.normalize(p).split('\\'); let at = [parts.shift() + '\\'];
    for (const part of parts) {
      if (!part.includes('*')) { at = at.map((a) => path.join(a, part)); continue; }
      const like = new RegExp('^' + part.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
      at = (await Promise.all(at.map(async (a) => (await dir(a)).filter((e) => like.test(e.name)).map((e) => path.join(a, e.name)).reverse()))).flat();
    }
    for (const a of at) if (await is(a)) return a;
    return '';
  }
  async function rules() {
    if (paths) return paths;
    const s = known(), out = { emu: new Map(), core: new Map() };
    for (const f of [path.join(s.dir, 'custom_systems', 'es_find_rules.xml'), s.app && path.join(configs(s.app), 'es_find_rules.xml')]) if (f) {
      const x = await read(f);
      for (const [kind, n] of [['emu', 'emulator'], ['core', 'core']]) for (const [a, b] of blocks(x, n)) if (!out[kind].has(attr(a, 'name'))) out[kind].set(attr(a, 'name'), blocks(b, 'rule').flatMap(([t, r]) => blocks(r, 'entry').map(([, e]) => [attr(t, 'type'), text(e)])));
    }
    return paths = out;
  }
  async function findEmu(name) {
    if (name === OWN) { const { exe } = known().sw || {}; return exe && await reach(exe) && await is(exe) ? exe : ''; }
    if (found.has(name)) return found.get(name);
    const s = known(), names = { ESPATH: s.app || path.dirname(s.dir), ROMPATH: s.roms }; let hit = '';
    for (const [type, e] of (await rules()).emu.get(name) || []) {
      if (type === 'staticpath') { const p = fill(e, names); if (await reach(p)) hit = await match(p); }
      else if (type === 'systempath') { for (const d of (env.PATH || env.Path || '').split(';')) if (path.isAbsolute(d) && await reach(d) && await is(path.join(d, e))) { hit = path.join(d, e); break; } }
      else if (type === 'winregistrypath') { for (const h of ['HKCU', 'HKLM']) { const p = await reg(`${h}\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${e}`); if (p && await reach(p) && await is(p)) { hit = p; break; } } }
      else if (type === 'winregistryvalue') { const [k, add = ''] = e.split('|'), i = k.lastIndexOf('\\'); for (const h of ['HKCU', 'HKLM']) { const v = await reg(`${h}\\${k.slice(0, i)}`, k.slice(i + 1)); if (v && await reach(v + add) && await is(v + add)) { hit = v + add; break; } } }
      if (hit) break;
    }
    if (hit) hit = path.resolve(hit);
    found.set(name, hit); return hit;
  }
  /** What one of ES-DE's commands comes down to for a game: { exe, args, cwd, hide }, { open } for a shortcut, or { missing } */
  async function command(run, rom, sys) {
    const words = [...run.cmd.matchAll(/(?:[^\s"]|"[^"]*")+/g)].map((m) => m[0].replace(/"/g, '')), s = known(), from = path.dirname(rom), base = path.basename(rom), isdir = await isDir(rom);
    const emu = words.findIndex((x) => /^%EMULATOR_.+%$/.test(x)), name = emu < 0 ? '' : words[emu].slice(10, -1);
    if (!name) return { missing: run.label };
    if (name === 'OS-SHELL') return { open: rom };
    const exe = await findEmu(name); if (!exe) return { missing: run.label };
    const m = { ROM: rom, ROMRAW: rom, BASENAME: isdir && !ext(base) ? base : stem(base), FILENAME: base, GAMEDIR: from, GAMEDIRRAW: from, GAMEENTRYDIR: isdir ? rom : from, ROMPATH: s.roms, EMUDIR: path.dirname(exe), EMUPATH: path.dirname(exe), ESPATH: s.app };
    const out = { exe, args: [], cwd: path.dirname(exe), hide: words.includes('%HIDEWINDOW%') };
    for (const [i, w0] of words.entries()) {
      if (i === emu || /^%(HIDEWINDOW|ESCAPESPECIALS|RUNINBACKGROUND|ENABLESHORTCUTS)%$/.test(w0)) continue;
      let w = w0;
      if (w.startsWith('%STARTDIR%=')) { out.cwd = fill(w.slice(11), m); continue; }
      const core = w.match(/^%CORE_([^%]+)%[\\/](.+)$/);
      if (core) { let at = ''; for (const [, e] of (await rules()).core.get(core[1]) || []) { const p = path.join(fill(e, m), core[2]); if (await is(p)) { at = p; break; } } if (!at) return { missing: run.label, core: true }; w = at; }
      const inj = w.match(/^(.*)%INJECT%=(.+)$/);
      if (inj) { const f = path.resolve(from, fill(inj[2], m)); let got = ''; try { if ((await fsp.stat(f)).size <= 4096) got = (await fsp.readFile(f, 'utf8')).trim(); } catch { /* without it, then */ } if (!got && inj[1]) return { missing: run.label }; if (inj[1]) out.args.push(inj[1] + got.split(/\r?\n/)[0]); else if (got) out.args.push(...[...got.replace(/\r?\n/g, ' ').matchAll(/(?:[^\s"]|"[^"]*")+/g)].map((x) => x[0].replace(/"/g, ''))); continue; }
      out.args.push(core ? w : fill(w, m));
    }
    return out;
  }
  const switches = require('./switch')({ home, env, reach, match, exec: execFile });
  const sysOf = (id) => known().systems.find((s) => s.id === id.split('/')[0]), shown = (g) => (g.own ? sw() : es()), has = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(known().more, id);
  /** Everything that can run a game: the one chosen here or in ES-DE first, then in ES-DE's order. */
  function runsFor(id, want) {
    const sys = sysOf(id), m = known().more[id], first = [want, notes().emu[id], m.runs, sys.runs].filter(Boolean), of = (x) => { const i = first.indexOf(x.label); return i < 0 ? first.length : i; };
    let l = sys.run.map((r, i) => [r, i]).sort((a, b) => of(a[0]) - of(b[0]) || a[1] - b[1]).map(([r]) => r);
    if (/\.(lnk|bat|cmd)$/i.test(m.file)) l = [...l.filter((r) => /OS-SHELL/.test(r.cmd)), ...l.filter((r) => !/OS-SHELL/.test(r.cmd))]; else l = l.filter((r) => !/OS-SHELL/.test(r.cmd));
    return l;
  }
  function stopped(id) {
    const p = playing.get(id); if (!p) return;
    if (ended && p.exe) ended(p.exe);
    playing.delete(id); tally(id, p); notes.save(); changed();
    if (sw() && id.startsWith('switch/')) look();   // the emulator counts the time, too
  }
  function tally(id, p) { const now = Date.now(), t = notes().play[id] = notes().play[id] || { secs: 0, last: 0, n: 0 }; t.secs += Math.max(0, now - p.at) / 1000; t.last = Math.floor(now / 1000); p.at = now; }
  async function play(id, want) {
    if (!may() || !has(id)) throw new Error("Lodestar doesn't know that game.");
    const sys = sysOf(id), rom = known().more[id].file;
    if (!(await reach(rom))) throw new Error("The drive this game is on isn't answering.");
    if (!fs.existsSync(rom)) { look(); throw new Error("This game's file isn't there any more."); }
    // "Game.m3u\Game.m3u": ES-DE shows such a folder as one game, and starts the file in it
    const l = runsFor(id, want), it = ext(rom) && await isDir(rom) && await is(path.join(rom, path.basename(rom))) ? path.join(rom, path.basename(rom)) : rom; let first = null;
    for (const r of l) {
      const c = await command(r, it, sys); if (c.missing) { first = first || c; continue; }
      if (want && r.label === want) { notes().emu[id] = want; notes.save(); }
      if (c.open) { const err = await shell.openPath(c.open); if (err) throw new Error(err); return { with: r.label }; }
      const child = spawn(c.exe, c.args, { cwd: (await isDir(c.cwd)) ? c.cwd : path.dirname(c.exe), detached: true, stdio: 'ignore', windowsHide: c.hide });
      await new Promise((res, rej) => { child.once('error', () => rej(new Error(`${path.basename(c.exe)} didn't start.`))); child.once('spawn', res); });
      const p = { at: Date.now(), child, exe: c.exe }; stopped(id); playing.set(id, p);
      const t = notes().play[id] = notes().play[id] || { secs: 0, last: 0, n: 0 }; t.n++; t.last = Math.floor(Date.now() / 1000); notes.save();
      child.once('exit', () => { if (playing.get(id) === p) stopped(id); }); child.unref(); changed();
      return { with: r.label };
    }
    const need = first ? first.missing : 'one';
    if (known().games.some((g) => g.id === id && g.own)) throw new Error(`${need} isn't where it was any more. Choose it in Settings, Your library.`);
    throw new Error(!first ? `ES-DE has no emulator for ${sys.name}.` : first.core ? `RetroArch is there, but its core for ${sys.name} (${need}) isn't. Get it in RetroArch: Online Updater, Core Downloader.` : `No emulator for ${sys.name} was found. ES-DE would use ${need}: put it in ES-DE's Emulators folder.`);
  }
  async function more(id) {
    if (!may() || !has(id)) return null;
    const { file: rom, runs, ...m } = known().more[id], g = known().games.find((x) => x.id === id), l = [];
    if (await reach(rom)) for (const r of runsFor(id)) if (!(await command(r, rom, sysOf(id))).missing) l.push(r.label);
    const all = sysOf(id).run.map((r) => r.label);
    return { ...m, manual: !!(g.pic && g.pic.manual), runs: l[0] || '', with: l.slice().sort((a, b) => all.indexOf(a) - all.indexOf(b)) };
  }
  async function open(id, what) {
    if (!has(id)) throw new Error("Lodestar doesn't know that game.");
    const g = known().games.find((x) => x.id === id);
    if (what !== 'manual') { if (await reach(known().more[id].file)) shell.showItemInFolder(known().more[id].file); return true; }
    if (!g.pic || !g.pic.manual) throw new Error('It has no manual.');
    const f = path.join(known().media, ...g.pic.manual.split('/').map(decodeURIComponent)), err = (await reach(f)) ? await shell.openPath(f) : "Its drive isn't answering.";
    if (err) throw new Error(err);
    return true;
  }
  /** For save backups: the emulators there are, the one a game runs in, and where the ROMs are. */
  async function emus() {
    if (!may()) return [];
    const names = new Set(known().systems.flatMap((s) => s.run.map((r) => (/%EMULATOR_([^%]+)%/.exec(r.cmd) || [])[1])).filter((n) => n && n !== 'OS-SHELL')), out = [];
    for (const n of names) { const exe = await findEmu(n); if (exe) out.push(exe); }
    return out;
  }
  async function uses(id) {
    if (!may() || !has(id)) return null;
    const file = known().more[id].file; if (!(await reach(file))) return null;
    for (const r of runsFor(id)) { const c = await command(r, file, sysOf(id)); if (c.exe) return { exe: c.exe, file }; }
    return null;
  }
  return {
    playing: () => [...playing.keys()],
    look, play, more, open, consoles, isEs, isSwitch: switches.kind, emus, uses, folder: () => (may() ? known().roms : ''),
    flush: () => { for (const [id, p] of playing) tally(id, p); if (playing.size) notes.save(); },
    list: (since) => {
      const s = known(), games = s.games.filter(shown), on = es() || games.length > 0, play = { ...notes().play }, pics = {};
      for (const g of games) if (g.sys === 'switch') { const t = play[g.id]; if (g.secs > ((t && t.secs) || 0)) play[g.id] = { last: 0, n: 0, ...t, secs: g.secs }; const a = !(g.pic && g.pic.cover) && art(g.id, g.name); if (a) pics[g.id] = a; }
      const rest = { rev: on ? s.rev + (es() ? 0 : 0.25) + (sw() ? 0 : 0.5) : 0, on, playing: [...playing.keys()], play, art: pics, busy: !!looking };
      return on && since === rest.rev ? rest : { ...rest, dir: on ? s.dir : '', media: on && s.media ? pathToFileURL(s.media).href + '/' : '', systems: s.systems.map(({ id, name }) => ({ id, name, n: games.filter((g) => g.sys === id).length })).filter((x) => x.n), games: games.map((g) => (g.secs ? { ...g, played: true } : g)), sw: sw() && s.sw ? { ...s.sw, n: games.filter((g) => g.sys === 'switch').length } : null };
    },
  };
};
