process.env.AM_LOCAL_MS = '999999'; process.env.AM_ONLINE_MS = '999999'; process.env.AM_PLAY_MS = '999999'; process.env.AM_EMU_MS = '999999'; process.env.AM_EMU_FAST_MS = '999999';
process.env.LODESTAR_STEAM_DIR = require('path').join(__dirname, 'no-steam');   // not there: never look at a real one
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path'), EE = require('events');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'am-')), H = {}, sent = [], ovs = [];
process.env.APPDATA = path.join(tmp, 'appdata'); process.env.USERPROFILE = path.join(tmp, 'home'); fs.mkdirSync(process.env.APPDATA, { recursive: true });
function BW(o) { const w = { o, webContents: { send: (...a) => (o.transparent ? ovs : sent).push(a), isLoading: () => false, once() {} }, on() {}, loadFile() {}, isDestroyed: () => false, isVisible: () => true, isFocused: () => false, hide() {}, show() {}, focus() {}, isMinimized: () => false, setAlwaysOnTop() {}, setIgnoreMouseEvents() {}, setBounds() {}, showInactive() {} }; return w; }
const electron = { app: { commandLine: { appendSwitch() {} }, requestSingleInstanceLock: () => true, setName() {}, setPath() {}, on() {}, getPath: () => tmp, whenReady: () => Promise.resolve(), setAppUserModelId() {}, setLoginItemSettings() {}, isPackaged: true },
  ipcMain: { handle: (n, f) => { H[n] = (...a) => f({}, ...a); } }, BrowserWindow: BW, dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [electron._pick] }) }, shell: {},
  safeStorage: { isEncryptionAvailable: () => false }, Tray: function () { this.setToolTip = () => {}; this.on = () => {}; this.setContextMenu = () => {}; }, Menu: { buildFromTemplate: (t) => t },
  Notification: class extends EE { static isSupported() { return false; } }, nativeImage: { createFromPath: () => ({ resize: () => ({}) }) }, clipboard: {}, screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1000, height: 800 } }) } };
const orig = Module._load; Module._load = function (r, ...a) { return r === 'electron' ? electron : orig.call(this, r, ...a); };
global.fetch = async () => ({ ok: false, status: 404, text: async () => '{}' });
require(require('path').join(__dirname, '..', '..', 'main.js'));
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) process.exitCode = 1; };
const w = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); };
const call = async (n, ...a) => { const r = await H[n](...a); if (r && r.ok === false) throw new Error(r.error); return r && 'data' in r ? r.data : r; };
const PSEPOCH = 62135596800n;
// ---- build a TROPUSR.DAT exactly like RPCS3's structs: 48-byte header, 32-byte table headers, type-6 entries of 0x60+16 bytes
function tropusr(states) {
  const n = states.length, t4 = 48 + 2 * 32, e4 = 0x50 + 16, t6 = t4 + n * e4, e6 = 0x60 + 16;
  const b = Buffer.alloc(t6 + n * e6);
  b.writeUInt32BE(0x818f54ad, 0); b.writeUInt32BE(2, 8);
  b.writeUInt32BE(4, 48); b.writeUInt32BE(0x50, 52); b.writeUInt32BE(1, 56); b.writeUInt32BE(n, 60); b.writeBigUInt64BE(BigInt(t4), 64);
  b.writeUInt32BE(6, 80); b.writeUInt32BE(0x60, 84); b.writeUInt32BE(1, 88); b.writeUInt32BE(n, 92); b.writeBigUInt64BE(BigInt(t6), 96);
  states.forEach(([on, unix], i) => {
    const p4 = t4 + i * e4; b.writeUInt32BE(4, p4); b.writeUInt32BE(0x50, p4 + 4); b.writeUInt32BE(i, p4 + 16);
    const p = t6 + i * e6; b.writeUInt32BE(6, p); b.writeUInt32BE(0x60, p + 4); b.writeUInt32BE(i, p + 8); b.writeUInt32BE(i, p + 16); b.writeUInt32BE(on ? 1 : 0, p + 20);
    if (on) b.writeBigUInt64BE((BigInt(unix) + PSEPOCH) * 1000000n, p + 32);
  });
  return b;
}
const conf = (extra) => Buffer.concat([Buffer.from([0xde, 0xad, 0xbe, 0xef, 0, 0, 0, 0x40]), Buffer.alloc(56), Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<trophyconf version="1.0" policy="large"><npcommid>NPWR00123_00</npcommid><title-name>Demon&apos;s Souls</title-name>
<trophy id="000" hidden="no" ttype="P" pid="000"><name>Platinum</name><detail>All of them</detail></trophy>
<trophy id="001" hidden="no" ttype="B" pid="000"><name>Tutorial</name><detail>Finish it</detail></trophy>
<trophy id="002" hidden="yes" ttype="G" pid="000"><name>Secret End</name><detail>See the end</detail></trophy>${extra || ''}</trophyconf>`)]);
// ---- an XDBF/GPD file like Xbox 360 profiles use
function u16(s) { const b = Buffer.alloc(s.length * 2 + 2); for (let i = 0; i < s.length; i++) b.writeUInt16BE(s.charCodeAt(i), i * 2); return b; }
function gpd(achs, title, img) {
  const datas = [], ents = [];
  let off = 0;
  const add = (ns, id, buf) => { ents.push([ns, id, off, buf.length]); datas.push(buf); off += buf.length; };
  for (const a of achs) {
    const h = Buffer.alloc(0x1c); h.writeUInt32BE(0x1c, 0); h.writeUInt32BE(a.id, 4); h.writeUInt32BE(a.img, 8); h.writeInt32BE(a.gs, 12); h.writeUInt32BE(a.flags, 16);
    if (a.unix) h.writeBigUInt64BE((BigInt(a.unix) + 11644473600n) * 10000000n, 20);
    add(1, BigInt(a.id), Buffer.concat([h, u16(a.name), u16(a.desc), u16(a.locked)]));
  }
  add(1, 0x100000000n, Buffer.alloc(16));   // sync entry to ignore
  add(5, 0x8000n, u16(title));
  add(2, BigInt(img.id), img.data);
  const tableLen = ents.length + 2, freeLen = 1, hdr = Buffer.alloc(24);
  hdr.write('XDBF', 0, 'latin1'); hdr.writeUInt32BE(0x10000, 4); hdr.writeUInt32BE(tableLen, 8); hdr.writeUInt32BE(ents.length, 12); hdr.writeUInt32BE(freeLen, 16); hdr.writeUInt32BE(1, 20);
  const table = Buffer.alloc(tableLen * 18); ents.forEach(([ns, id, o, l], i) => { table.writeUInt16BE(ns, i * 18); table.writeBigUInt64BE(id, i * 18 + 2); table.writeUInt32BE(o, i * 18 + 10); table.writeUInt32BE(l, i * 18 + 14); });
  return Buffer.concat([hdr, table, Buffer.alloc(freeLen * 8), ...datas]);
}
(async () => {
  await new Promise((r) => setTimeout(r, 30));
  const emu = path.join(tmp, 'emus');
  // RPCS3 (one user)
  const tdir = path.join(emu, 'RPCS3', 'dev_hdd0', 'home', '00000001', 'trophy', 'NPWR00123_00');
  w(path.join(tdir, 'TROPUSR.DAT'), tropusr([[false], [true, 1700000000], [true, 1710000000]]));
  w(path.join(tdir, 'TROPCONF.SFM'), conf());
  w(path.join(tdir, 'TROP001.PNG'), 'png'); w(path.join(tdir, 'ICON0.PNG'), 'png');
  // shadPS4: names in game_data, unlock state in the per-user copy (10-digit seconds), an old-style copy with 17-digit ticks
  const sdata = path.join(emu, 'shadPS4', 'user', 'game_data', 'CUSA00900', 'TrophyFiles', 'trophy00');
  w(path.join(sdata, 'Xml', 'TROP.XML'), `<?xml version="1.0"?><trophyconf version="1.1" platform="ps4"><npcommid>NPWR06221_00</npcommid><title-name>Bloodborne</title-name>
<trophy id="000" hidden="no" ttype="P"><name>Bloodborne</name><detail>All</detail></trophy><trophy id="001" hidden="no" ttype="B"><name>Yharnam, Pthumerian Birthplace</name><detail>Arrive</detail></trophy><trophy id="002" hidden="yes" ttype="S"><name>Old Hunters</name><detail>x</detail></trophy></trophyconf>`);
  w(path.join(sdata, 'Icons', 'ICON0.PNG'), 'png'); w(path.join(sdata, 'Icons', 'TROP001.PNG'), 'png');
  w(path.join(emu, 'shadPS4', 'user', 'home', '1000', 'trophy', 'NPWR06221_00.xml'), `<trophyconf><npcommid>NPWR06221_00</npcommid>
<trophy id="000" ttype="P" unlockstate="false"><name></name></trophy><trophy id="001" ttype="B" unlockstate="true" timestamp="1720000000"><name></name></trophy><trophy id="002" ttype="S" unlockstate="true" timestamp="${(1730000000n + PSEPOCH) * 1000000n}"></trophy></trophyconf>`);
  // Xenia profile GPD for Halo 3 (4D5307E6)
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  w(path.join(emu, 'Xenia', 'content', 'E0300000AAAAAAAA', 'FFFE07D1', '00010000', 'E0300000AAAAAAAA', '4D5307E6.gpd'),
    gpd([{ id: 1, img: 0x8000, gs: 10, flags: 0x20008 | 0x2, unix: 1690000000, name: 'Landfall', desc: 'Done it', locked: 'Do it' },
         { id: 2, img: 1, gs: 50, flags: 0x2, name: 'Vidmaster', desc: 'You did it', locked: 'Something secret' }], 'Halo 3', { id: 0x8000, data: png }));
  w(path.join(emu, 'Xenia', 'content', 'E0300000AAAAAAAA', 'FFFE07D1', '00010000', 'E0300000AAAAAAAA', 'FFFE07D1.gpd'), 'XDBF junk');
  electron._pick = emu;
  await call('emu-add');
  const r = await call('emu-scan');
  const by = (e) => r.games.find((g) => g.emulator === e);
  const ps3 = by('RPCS3');
  ok(ps3 && ps3.name === "Demon's Souls" && ps3.achievements.length === 3, 'RPCS3: game + trophy names from TROPCONF.SFM (binary header skipped)');
  ok(ps3 && !ps3.achievements[0].earned && ps3.achievements[1].earned && ps3.achievements[1].time === 1700000000 && ps3.achievements[2].time === 1710000000, 'RPCS3: TROPUSR.DAT unlocks + exact times');
  ok(ps3 && /\(Platinum\)/.test(ps3.achievements[0].desc) && ps3.achievements[2].hidden && /TROP001\.PNG$/.test(ps3.achievements[1].icon) && !ps3.achievements[0].icon && /ICON0/.test(ps3.thumb), 'RPCS3: grade, hidden, icons');
  const ps4 = by('shadPS4');
  ok(ps4 && ps4.name === 'Bloodborne' && ps4.achievements.length === 3 && ps4.achievements[1].name.startsWith('Yharnam'), 'shadPS4: names from game_data TROP.XML');
  ok(ps4 && !ps4.achievements[0].earned && ps4.achievements[1].earned && ps4.achievements[1].time === 1720000000 && ps4.achievements[2].time === 1730000000, 'shadPS4: per-user unlocks, both 10-digit and 17-digit times');
  ok(ps4 && /TROP001\.PNG$/.test(ps4.achievements[1].icon) && /ICON0/.test(ps4.thumb), 'shadPS4: icons');
  const x = by('Xenia');
  ok(x && x.name === 'Halo 3' && x.achievements.length === 2, 'Xenia: title name + achievements from GPD (sync entry ignored, dashboard GPD skipped)');
  ok(x && x.achievements[0].earned && x.achievements[0].time === 1690000000 && /Done it \(10 G\)/.test(x.achievements[0].desc), 'Xenia: unlocked, FILETIME time, gamerscore');
  ok(x && !x.achievements[1].earned && x.achievements[1].hidden && /Something secret/.test(x.achievements[1].desc), 'Xenia: secret locked one shows locked text');
  ok(x && /^file:/.test(x.achievements[0].icon) && fs.readFileSync(new URL(x.achievements[0].icon)).equals(png) && /^file:/.test(x.thumb), 'Xenia: icons pulled out of the GPD');
  ok(r.games.length === 3, 'exactly three emulator games found: ' + r.games.map((g) => g.emulator).join(','));
  // background: new unlock -> popup + library
  H['set-dirs']([]);
  const lib0 = await call('library'); ok(true, '');
  const trackEmuRun = async () => { await H['emu-remove'](''); await new Promise((r) => setTimeout(r, 60)); };
  await trackEmuRun();
  let L = await call('library');
  ok(L.games.filter((g) => g.source === 'emu').length === 3, 'emulator games appear in the library (Home/history/export)');
  w(path.join(tdir, 'TROPUSR.DAT'), tropusr([[true, 1763500000], [true, 1700000000], [true, 1710000000]]));
  await trackEmuRun();
  for (let i = 0; i < 100 && !ovs.some((x) => x[1].items[0].name === 'Platinum'); i++) await new Promise((r) => setTimeout(r, 50));   // a busy PC takes longer
  ok(ovs.some((x) => x[1].items[0].name === 'Platinum'), 'new emulator unlock pops up over the game');
  ok(/^data:image/.test(String(await call('image-data', ps3.achievements[1].icon))), 'share image can read emulator icons');
  await call('emu-remove', emu); await new Promise((r) => setTimeout(r, 80));
  L = await call('library'); ok(!L.games.some((g) => g.source === 'emu'), 'removing the emulator folder removes its games');
  process.exit(process.exitCode || 0);
})().catch((e) => { console.log('ERR', e.stack); process.exit(1); });
