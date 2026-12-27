'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { SERIES } = require('../../vault/src/series'), { identifyTitle } = require('../../vault/src/scanner'), { PLATFORMS } = require('../../vault/src/platforms');
const pc = (n) => identifyTitle(n, 'pc'), of = (k) => { const [s, g] = k.split('/'); return SERIES.find((x) => x.id === s).games.find((x) => x.id === g); };
test('old Need for Speed games by their many names', () => {
  for (const [n, k] of [['The Need for Speed', 'tnfs'], ['Need for Speed Special Edition', 'tnfs'], ['TNFSSE', 'tnfs'], ['Road & Track Presents - The Need for Speed_2', 'tnfs'], ['Need for Speed', 'nfs2015'], ['Need for Speed™', 'nfs2015'], ['NFS II', 'nfs2'], ['Need for Speed II Special Edition', 'nfs2'],
    ['NFS III', 'nfs3'], ['Need for Speed 4', 'hs'], ['NFS v1.2', 'nfs2015'], ['Need for Speed The Run', 'therun'], ['Need for Speed Hot Pursuit', 'hp2010'], ['Shift 2 Unleashed', 'shift2'], ['The Need for Speed Heat', 'heat']]) assert.equal(pc(n), 'nfs/' + k, n);
});
test('unofficial PC versions by their own names', () => {
  for (const [n, k] of [['Spirited Drive', 'nfs/tnfs'], ['Unleashed Recompiled', 'sonic/unleashed'], ['UnleashedRecomp-Windows', 'sonic/unleashed'], ['Marathon Recompiled v1.0', 'sonic/s06'], ['Sonic 3 A.I.R.', 'sonic/s3'], ['OpenShao', 'mk/shaolin'], ['Pinyon Shift 0.9.5', 'fh/fh1'], ['Umbrella Corps', 're/umbrellacorps']]) assert.equal(pc(n), k, n);
  assert.equal(pc('Spirited Drive Simulator'), null);
});
test('games that came out for the PC say so, and Steam numbers belong to one game', () => {
  for (const k of ['nfs/tnfs', 'mk/mk3', 'sf/sfa', 'sf/sfa2', 'sonic/s1', 'sonic/s2', 'sonic/s3', 'sonic/sk']) assert.ok(of(k).platforms.includes('pc'), k);
  assert.deepEqual([of('nfs/mw2012').steam, of('nfs/payback').steam, of('sf/sfxt').steam], [[1262560], [1262580], [209120]]);
  assert.ok(of('cod/mw3').steam.includes(42680)); assert.ok(!(of('thps/hd').steam || []).includes(215710));
  const seen = new Map(); for (const s of SERIES) for (const g of s.games) { for (const p of g.platforms) assert.ok(PLATFORMS[p], p); if (g.fan) assert.ok(Array.isArray(g.fan) && !(g.steam || []).length || g.platforms.includes('pc'), g.id); for (const id of g.steam || []) seen.set(id, [...(seen.get(id) || []), s.id + '/' + g.id]); }
  assert.ok(of('gta/gta6').fan && of('halo/h5').fan);
  for (const id of ['fh/fh2', 'fh/fh2ff', 'fm/fm5', 'fm/fm6']) assert.deepEqual(of(id).fan, ['Azimuth']);
  const { identifyTitle } = require('../../vault/src/scanner'); assert.ok(!identifyTitle('Azimuth', 'pc'));   // it runs several games, so its name is none of them
  for (const [name, id] of [['Forza Horizon 2 Presents Fast & Furious', 'fh/fh2ff'], ['Forza Horizon 2', 'fh/fh2'], ['Forza Motorsport 5', 'fm/fm5'], ['Forza Motorsport 6', 'fm/fm6']]) assert.equal(identifyTitle(name, 'pc'), id);
});
test('what the folder says counts more than a vague shortcut', () => {
  const H = require('../../vault/have.js')(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lodestar-names-')), 'h.json'));
  const is = (name, dir) => { H.take([{ keys: ['local:D:\\Games\\' + dir], name, from: 'Local', source: 'local', play: { type: 'local', root: 'D:\\Games\\' + dir }, pc: true }]); return (H.join([], () => false)[0] || {}).gameId; };
  assert.equal(is('Need For Speed Hot Pursuit', 'NFS III'), 'nfs/nfs3'); assert.equal(is('Need For Speed Shift Unleashed', 'Shift 2 Unleashed'), 'nfs/shift2'); assert.equal(is('Need For Speed Tickle Run', 'Need For Speed The Run'), 'nfs/therun');
  assert.equal(is('Need for Speed Heat', 'Need for Speed'), 'nfs/heat'); assert.equal(is('Need for Speed Heat', 'Game'), 'nfs/heat');
  const g3 = is('Grand Theft Auto III', 'GTA III'); assert.equal(is('Grand Theft Auto III', 'GTA The Trilogy Definitive Edition'), g3);
});
