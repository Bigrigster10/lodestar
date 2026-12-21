'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const s = require('../../vault/src/scanner');
const { SERIES, GAME_BY_ID } = require('../../vault/src/series');
const { buildCommand, checkVersion } = require('../../vault/src/launcher');

test('catalog is consistent', () => {
  const { PLATFORMS } = require('../../vault/src/platforms');
  for (const sr of SERIES) {
    const eras = new Set(sr.eras.map(e => e.id));
    const ids = new Set();
    for (const g of sr.games) {
      assert.ok(!ids.has(g.id), `duplicate ${sr.id}/${g.id}`); ids.add(g.id);
      assert.ok(eras.has(g.era), `${g.key} era ${g.era}`);
      for (const p of g.platforms) assert.ok(PLATFORMS[p], `${g.key} platform ${p}`);
      if (g.requires) assert.ok(GAME_BY_ID[`${sr.id}/${g.requires}`], `${g.key} requires`);
    }
    // Every rule points at a real game.
    for (const [, id] of sr.rules) {
      const outs = typeof id === 'function' ? ['pc', 'ps1', 'xbox', 'ps3', 'gc', 'snes'].map(id) : [id];
      for (const o of outs) assert.ok(GAME_BY_ID[`${sr.id}/${o}`], `${sr.id} rule -> ${o}`);
    }
  }
});

test('every series has its own look', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../vault/ui/style.css'), 'utf8');
  for (const { id } of SERIES) {
    const t = `[data-theme="${id}"]`;
    assert.ok(css.includes(`${t} {`) && css.includes(`${t} .wordmark`) && css.includes(`${t} .gen`), `theme, wordmark and stand-in cover for ${id}`);
  }
});

test('names from every series', () => {
  const cases = [
    // Doom
    ['Doom (USA)', 'ps1', 'doom/doom1993'], ['DOOM', 'pc', 'doom/doom2016'], ['Final Doom (USA)', 'ps1', 'doom/finaldoom'],
    ['Doom 64 (USA)', 'n64', 'doom/doom64'], ['Doom 3 (USA)', 'xbox', 'doom/doom3'], ['DOOM Eternal', 'pc', 'doom/eternal'],
    ['DOOMEternalx64vk', 'pc', 'doom/eternal'], ['DOOM: The Dark Ages', 'pc', 'doom/darkages'], ['Doom II (USA)', 'gba', 'doom/doom2'],
    ['Doom 3 BFG Edition', 'pc', 'doom/doom3'], ['DOOM VFR', 'pc', 'doom/vfr'],
    // Assetto Corsa
    ['Assetto Corsa', 'pc', 'ac/ac'], ['Assetto Corsa Competizione', 'pc', 'ac/acc'], ['Assetto Corsa EVO', 'pc', 'ac/acevo'], ['Assetto Corsa Rally', 'pc', 'ac/acrally'],
    // Forza
    ['Forza Horizon (USA)', 'x360', 'fh/fh1'], ['Forza Horizon 2 (USA)', 'x360', 'fh/fh2'], ['Forza Horizon 2 Presents Fast & Furious', 'x360', 'fh/fh2ff'],
    ['ForzaHorizon5', 'pc', 'fh/fh5'], ['Forza Horizon 6', 'pc', 'fh/fh6'], ['Forza Horizon 4', 'pc', 'fh/fh4'],
    ['Forza Motorsport (USA)', 'xbox', 'fm/fm1'], ['Forza Motorsport 4 (USA)', 'x360', 'fm/fm4'], ['Forza Motorsport', 'pc', 'fm/fm2023'],
    ['Forza Motorsport 6: Apex', 'pc', 'fm/fm6apex'], ['Forza Motorsport 7', 'pc', 'fm/fm7'],
    // Halo
    ['Halo - Combat Evolved (USA)', 'xbox', 'halo/ce'], ['halo', 'pc', 'halo/ce'], ['Halo 2 (USA)', 'xbox', 'halo/h2'], ['halo2', 'pc', 'halo/h2'],
    ['Halo 3 (USA)', 'x360', 'halo/h3'], ['Halo 3 - ODST (USA)', 'x360', 'halo/odst'], ['Halo - Reach (USA)', 'x360', 'halo/reach'],
    ['Halo - Combat Evolved Anniversary (USA)', 'x360', 'halo/cea'], ['Halo 4 (USA)', 'x360', 'halo/h4'], ['Halo: The Master Chief Collection', 'pc', 'halo/mcc'],
    ['Halo Infinite', 'pc', 'halo/infinite'], ['Halo Wars: Definitive Edition', 'pc', 'halo/wars'], ['Halo Wars 2', 'pc', 'halo/wars2'],
    ['Halo: Campaign Evolved', 'pc', 'halo/campaignevolved'],
    // GTA
    ['Grand Theft Auto (USA)', 'ps1', 'gta/gta1'], ['Grand Theft Auto 2 (USA)', 'ps1', 'gta/gta2'], ['gta3', 'pc', 'gta/gta3'],
    ['Grand Theft Auto III (USA)', 'ps2', 'gta/gta3'], ['gta-vc', 'pc', 'gta/vc'], ['gta_sa', 'pc', 'gta/sa'], ['Grand Theft Auto - San Andreas (USA)', 'ps2', 'gta/sa'],
    ['GTAIV', 'pc', 'gta/gta4'], ['GTA5', 'pc', 'gta/gta5'], ['Grand Theft Auto V Enhanced', 'pc', 'gta/gta5'], ['PlayGTAV', 'pc', 'gta/gta5'],
    ['Grand Theft Auto - Liberty City Stories (USA)', 'psp', 'gta/lcs'], ['Grand Theft Auto - Vice City Stories (USA)', 'psp', 'gta/vcs'],
    ['Grand Theft Auto - Chinatown Wars (USA)', 'nds', 'gta/ctw'], ['Grand Theft Auto Advance (USA)', 'gba', 'gta/advance'],
    ['Grand Theft Auto: Episodes from Liberty City', 'pc', 'gta/eflc'], ['Grand Theft Auto: The Trilogy - The Definitive Edition', 'pc', 'gta/trilogyde'],
    ['Grand Theft Auto IV: The Complete Edition', 'pc', 'gta/gta4'],
    // Resident Evil
    ['Resident Evil - Director\'s Cut (USA)', 'ps1', 're/re1'], ['Resident Evil (USA)', 'ps1', 're/re1'], ['Resident Evil (USA)', 'gc', 're/remake'],
    ['Resident Evil 2 (USA)', 'n64', 're/re2'], ['Resident Evil 2', 'pc', 're/re2r'], ['Resident Evil 3 - Nemesis (USA)', 'ps1', 're/re3'],
    ['Resident Evil 3', 'pc', 're/re3r'], ['Resident Evil - Code - Veronica X (USA)', 'ps2', 're/cv'], ['Resident Evil 4 (USA)', 'gc', 're/re4'],
    ['Resident Evil 4', 'pc', 're/re4r'], ['Resident Evil 4 (2005)', 'pc', 're/re4'], ['Resident Evil 5', 'pc', 're/re5'], ['Resident Evil 6', 'pc', 're/re6'],
    ['Resident Evil 7 Biohazard', 'pc', 're/re7'], ['Resident Evil Village', 'pc', 're/village'], ['Resident Evil Requiem', 'pc', 're/requiem'],
    ['Biohazard 2 (Japan)', 'ps1', 're/re2'], ['Resident Evil Zero (USA)', 'gc', 're/zero'], ['Resident Evil Outbreak - File #2 (USA)', 'ps2', 're/outbreak2'],
    ['Resident Evil Outbreak (USA)', 'ps2', 're/outbreak'], ['Resident Evil Survivor 2 - Code - Veronica (Europe)', 'ps2', 're/survivor2'],
    ['Resident Evil - The Umbrella Chronicles (USA)', 'wii', 're/umbrellachron'], ['Resident Evil - Revelations 2', 'pc', 're/rev2'],
    ['Resident Evil - Deadly Silence (USA)', 'nds', 're/re1'], ['Resident Evil Gaiden (USA)', 'gbc', 're/gaiden'],
    // Need for Speed
    ['Need for Speed, The (USA)', '3do', 'nfs/tnfs'], ['Need for Speed II (USA)', 'ps1', 'nfs/nfs2'], ['Need for Speed III - Hot Pursuit (USA)', 'ps1', 'nfs/nfs3'],
    ['Need for Speed - High Stakes (USA)', 'ps1', 'nfs/hs'], ['Need for Speed - Porsche Unleashed (USA)', 'ps1', 'nfs/pu'],
    ['Need for Speed - Hot Pursuit 2 (USA)', 'ps2', 'nfs/hp2'], ['Need for Speed - Underground (USA)', 'gc', 'nfs/ug'], ['Need for Speed - Underground 2 (USA)', 'ps2', 'nfs/ug2'],
    ['Need for Speed - Most Wanted (USA)', 'ps2', 'nfs/mw'], ['Need for Speed - Most Wanted (USA)', 'ps3', 'nfs/mw2012'], ['Need for Speed - Carbon (USA)', 'wii', 'nfs/carbon'],
    ['Need for Speed - ProStreet (USA)', 'ps2', 'nfs/prostreet'], ['Need for Speed - Undercover (USA)', 'psp', 'nfs/undercover'], ['Need for Speed - Shift (USA)', 'psp', 'nfs/shift'],
    ['Shift 2 Unleashed', 'pc', 'nfs/shift2'], ['Need for Speed - Hot Pursuit (USA)', 'wii', 'nfs/hp2010'], ['Need for Speed - The Run (USA)', 'wii', 'nfs/therun'],
    ['Need for Speed Rivals', 'pc', 'nfs/rivals'], ['Need for Speed', 'pc', 'nfs/nfs2015'], ['Need for Speed Payback', 'pc', 'nfs/payback'],
    ['Need for Speed Heat', 'pc', 'nfs/heat'], ['Need for Speed Unbound', 'pc', 'nfs/unbound'], ['Need for Speed: Hot Pursuit Remastered', 'pc', 'nfs/hpr'],
    ['Need for Speed - Underground Rivals (USA)', 'psp', 'nfs/ugrivals'], ['Need for Speed - Nitro (USA)', 'nds', 'nfs/nitro'],
    ['NFSC', 'pc', 'nfs/carbon'],
    // Street Fighter
    ['Street Fighter II - The World Warrior (USA)', 'snes', 'sf/sf2'], ['Street Fighter II Turbo (USA)', 'snes', 'sf/sf2hf'],
    ['Street Fighter II\' - Special Champion Edition (USA)', 'genesis', 'sf/sf2ce'], ['Super Street Fighter II (USA)', 'snes', 'sf/ssf2'],
    ['Super Street Fighter II Turbo (USA)', '3do', 'sf/ssf2t'], ['Street Fighter Alpha - Warriors\' Dreams (USA)', 'ps1', 'sf/sfa'],
    ['Street Fighter Alpha 2 (USA)', 'snes', 'sf/sfa2'], ['Street Fighter Alpha 3 (USA)', 'ps1', 'sf/sfa3'], ['Street Fighter Alpha 3 MAX (USA)', 'psp', 'sf/sfa3'],
    ['Street Fighter III - 3rd Strike (USA)', 'dc', 'sf/sfiii3'], ['Street Fighter III - Double Impact (USA)', 'dc', 'sf/sfiii2'],
    ['Street Fighter EX Plus Alpha (USA)', 'ps1', 'sf/sfex'], ['Street Fighter EX2 Plus (USA)', 'ps1', 'sf/sfex2'], ['Street Fighter EX3 (USA)', 'ps2', 'sf/sfex3'],
    ['Street Fighter - The Movie (USA)', 'ps1', 'sf/movie'], ['StreetFighter6', 'pc', 'sf/sf6'], ['Street Fighter V', 'pc', 'sf/sfv'],
    ['Ultra Street Fighter IV', 'pc', 'sf/sf4'], ['Street Fighter X Tekken', 'pc', 'sf/sfxt'], ['Street Fighter Anniversary Collection (USA)', 'ps2', 'sf/anniversary'],
    ['Street Fighter 30th Anniversary Collection', 'pc', 'sf/collection30'], ['Street Fighter Alpha Anthology (USA)', 'ps2', 'sf/alphaanthology'],
    // Tekken
    ['Tekken (USA)', 'ps1', 'tekken/t1'], ['Tekken 2 (USA)', 'ps1', 'tekken/t2'], ['Tekken 3 (USA)', 'ps1', 'tekken/t3'],
    ['Tekken Tag Tournament (USA)', 'ps2', 'tekken/ttt'], ['Tekken 4 (USA)', 'ps2', 'tekken/t4'], ['Tekken 5 (USA)', 'ps2', 'tekken/t5'],
    ['Tekken 5 - Dark Resurrection (USA)', 'psp', 'tekken/t5dr'], ['Tekken 6 (USA)', 'x360', 'tekken/t6'], ['Tekken Tag Tournament 2 (USA)', 'ps3', 'tekken/ttt2'],
    ['TEKKEN 7', 'pc', 'tekken/t7'], ['TEKKEN 8', 'pc', 'tekken/t8'], ['Tekken Advance (USA)', 'gba', 'tekken/advance'],
    ['Tekken 3D - Prime Edition (USA)', '3ds', 'tekken/t3d'], ['Death by Degrees (USA)', 'ps2', 'tekken/dbd'],
    // Gran Turismo
    ['Gran Turismo (USA)', 'ps1', 'gt/gt1'], ['Gran Turismo 2 (USA) (Disc 1) (Arcade Mode)', 'ps1', 'gt/gt2'], ['Gran Turismo 3 - A-Spec (USA)', 'ps2', 'gt/gt3'],
    ['Gran Turismo 4 (USA)', 'ps2', 'gt/gt4'], ['Gran Turismo 4 - Prologue (Japan)', 'ps2', 'gt/gt4p'], ['Tourist Trophy (USA)', 'ps2', 'gt/tt'],
    ['Gran Turismo 5', 'ps3', 'gt/gt5'], ['Gran Turismo 6', 'ps3', 'gt/gt6'], ['Gran Turismo (USA)', 'psp', 'gt/psp'],
    ['Gran Turismo 5 Prologue', 'ps3', 'gt/gt5p'], ['Gran Turismo Concept - 2002 Tokyo-Geneva (Europe)', 'ps2', 'gt/concept'],
    // Call of Duty
    ['Call of Duty', 'pc', 'cod/cod1'], ['Call of Duty 2', 'pc', 'cod/cod2'], ['Call of Duty 3 (USA)', 'wii', 'cod/cod3'],
    ['Call of Duty 4: Modern Warfare', 'pc', 'cod/cod4'], ['Call of Duty - Finest Hour (USA)', 'ps2', 'cod/finesthour'],
    ['Call of Duty 2 - Big Red One (USA)', 'gc', 'cod/bigredone'], ['Call of Duty: World at War', 'pc', 'cod/waw'],
    ['Call of Duty: Modern Warfare 2', 'pc', 'cod/mw2'], ['Call of Duty: Black Ops', 'pc', 'cod/bo1'], ['Call of Duty: Black Ops II', 'pc', 'cod/bo2'],
    ['Call of Duty: Modern Warfare 3', 'pc', 'cod/mw3'], ['Call of Duty: Modern Warfare III', 'pc', 'cod/mw2023'], ['Call of Duty: Modern Warfare II', 'pc', 'cod/mw2022'],
    ['Call of Duty: Modern Warfare', 'pc', 'cod/mw2019'], ['Call of Duty: Modern Warfare Remastered', 'pc', 'cod/mwr'], ['Call of Duty: Black Ops III', 'pc', 'cod/bo3'],
    ['Call of Duty: WWII', 'pc', 'cod/ww2'], ['Call of Duty: Black Ops Cold War', 'pc', 'cod/coldwar'], ['Call of Duty - Roads to Victory (USA)', 'psp', 'cod/roadtovictory'],
    ['Call of Duty - Black Ops - Declassified (USA)', 'vita', 'cod/declassified'], ['Call of Duty: Infinite Warfare', 'pc', 'cod/iw'],
    // Sonic
    ['Sonic The Hedgehog (USA, Europe)', 'genesis', 'sonic/s1'], ['Sonic The Hedgehog 2 (World)', 'genesis', 'sonic/s2'], ['Sonic The Hedgehog 3 (USA)', 'genesis', 'sonic/s3'],
    ['Sonic & Knuckles (World)', 'genesis', 'sonic/sk'], ['Sonic CD (USA)', 'segacd', 'sonic/scd'], ['Knuckles\' Chaotix (Japan, USA)', 's32x', 'sonic/chaotix'],
    ['Sonic 3D Blast (USA)', 'genesis', 'sonic/s3dblast'], ['Sonic Adventure (USA)', 'dc', 'sonic/sa1'], ['Sonic Adventure 2 (USA)', 'dc', 'sonic/sa2'],
    ['Sonic Adventure 2 Battle (USA)', 'gc', 'sonic/sa2'], ['Sonic Heroes (USA)', 'gc', 'sonic/heroes'], ['Shadow the Hedgehog (USA)', 'ps2', 'sonic/shadow'],
    ['Sonic the Hedgehog (USA)', 'x360', 'sonic/s06'], ['Sonic Unleashed (USA)', 'wii', 'sonic/unleashed'], ['Sonic Colors (USA)', 'wii', 'sonic/colors'],
    ['SonicGenerations', 'pc', 'sonic/generations'], ['Sonic Mania', 'pc', 'sonic/mania'], ['SonicFrontiers', 'pc', 'sonic/frontiers'],
    ['Sonic Advance 2 (USA)', 'gba', 'sonic/advance2'], ['Sonic Rush Adventure (USA)', 'nds', 'sonic/rushadv'], ['Sonic R (USA)', 'saturn', 'sonic/sonicr'],
    ['Sonic Spinball (USA)', 'genesis', 'sonic/spinball'], ['Dr. Robotnik\'s Mean Bean Machine (USA)', 'genesis', 'sonic/meanbean'],
    ['Sonic & All-Stars Racing Transformed', 'pc', 'sonic/transformed'], ['Sonic X Shadow Generations', 'pc', 'sonic/sxsg'],
    ['Sonic The Hedgehog 4 - Episode II', 'pc', 'sonic/s4ep2'], ['Sonic Triple Trouble (USA)', 'gg', 'sonic/tripletrouble'],
    // Metal Gear
    ['Metal Gear (USA)', 'nes', 'mgs/mg1'], ['Metal Gear 2 - Solid Snake (Japan)', 'msx', 'mgs/mg2'], ['Snake\'s Revenge (USA)', 'nes', 'mgs/snakesrevenge'],
    ['Metal Gear Solid (USA) (Disc 1)', 'ps1', 'mgs/mgs1'], ['Metal Gear Solid (USA)', 'gbc', 'mgs/ghostbabel'], ['Metal Gear Solid 2 - Substance (USA)', 'xbox', 'mgs/mgs2'],
    ['Metal Gear Solid 3 - Snake Eater (USA)', 'ps2', 'mgs/mgs3'], ['Metal Gear Solid 3 - Subsistence (USA)', 'ps2', 'mgs/mgs3'],
    ['Metal Gear Solid - The Twin Snakes (USA)', 'gc', 'mgs/twinsnakes'], ['Metal Gear Solid 4 - Guns of the Patriots', 'ps3', 'mgs/mgs4'],
    ['Metal Gear Solid - Peace Walker (USA)', 'psp', 'mgs/peacewalker'], ['Metal Gear Acid 2 (USA)', 'psp', 'mgs/acid2'],
    ['METAL GEAR SOLID V: THE PHANTOM PAIN', 'pc', 'mgs/tpp'], ['Metal Gear Rising: Revengeance', 'pc', 'mgs/revengeance'],
    ['METAL GEAR SOLID Δ: SNAKE EATER', 'pc', 'mgs/delta'], ['Metal Gear Solid Delta: Snake Eater', 'pc', 'mgs/delta'],
    // Tony Hawk
    ['Tony Hawk\'s Pro Skater (USA)', 'ps1', 'thps/thps1'], ['Tony Hawk\'s Skateboarding (Europe)', 'ps1', 'thps/thps1'], ['Tony Hawk\'s Pro Skater 2 (USA)', 'n64', 'thps/thps2'],
    ['Tony Hawk\'s Pro Skater 3 (USA)', 'ps2', 'thps/thps3'], ['THPS3', 'pc', 'thps/thps3'], ['Tony Hawk\'s Pro Skater 4 (USA)', 'gc', 'thps/thps4'],
    ['Tony Hawk\'s Pro Skater 2x (USA)', 'xbox', 'thps/thps2x'], ['Tony Hawk\'s Underground (USA)', 'ps2', 'thps/thug'], ['Tony Hawk\'s Underground 2 (USA)', 'xbox', 'thps/thug2'],
    ['Tony Hawk\'s Underground 2 Remix (USA)', 'psp', 'thps/thug2remix'], ['Tony Hawk\'s American Wasteland (USA)', 'x360', 'thps/aw'],
    ['Tony Hawk\'s Project 8 (USA)', 'ps3', 'thps/p8'], ['Tony Hawk\'s Proving Ground (USA)', 'wii', 'thps/pg'], ['Tony Hawk\'s American Sk8land (USA)', 'nds', 'thps/sk8land'],
    // Assassin's Creed
    ["Assassin's Creed (USA)", 'x360', 'asc/ac1'], ["Assassin's Creed™: Director's Cut Edition", 'pc', 'asc/ac1'], ["Assassin's Creed 2", 'pc', 'asc/ac2'], ["Assassin's Creed II (USA)", 'ps3', 'asc/ac2'],
    ['Assassin’s Creed® Brotherhood', 'pc', 'asc/brotherhood'], ['AssassinsCreedRevelations', 'pc', 'asc/revelations'], ["Assassin's Creed II - Discovery (USA)", 'nds', 'asc/discovery'],
    ["Assassin's Creed - Altair's Chronicles (USA)", 'nds', 'asc/altair'], ["Assassin's Creed - Bloodlines (USA)", 'psp', 'asc/bloodlines'],
    ['Assassin’s Creed® III', 'pc', 'asc/ac3'], ["Assassin's Creed® III Remastered", 'pc', 'asc/ac3r'], ['Assassin’s Creed® Liberation HD', 'pc', 'asc/liberation'], ["Assassin's Creed III - Liberation (USA)", 'vita', 'asc/liberation'],
    ['Assassin’s Creed® IV Black Flag™', 'pc', 'asc/blackflag'], ["Assassin's Creed Black Flag Resynced", 'pc', 'asc/resynced'], ["Assassin's Creed Freedom Cry", 'pc', 'asc/freedomcry'],
    ['Assassin’s Creed® Rogue', 'pc', 'asc/rogue'], ["Assassin's Creed Unity", 'pc', 'asc/unity'], ["Assassin's Creed® Syndicate", 'pc', 'asc/syndicate'], ["Assassin's Creed® Origins", 'pc', 'asc/origins'],
    ["Assassin's Creed® Odyssey", 'pc', 'asc/odyssey'], ["Assassin's Creed Valhalla", 'pc', 'asc/valhalla'], ["Assassin's Creed Mirage", 'pc', 'asc/mirage'], ['Assassin’s Creed Shadows', 'pc', 'asc/shadows'],
    ['Assassin’s Creed® Chronicles: China', 'pc', 'asc/china'], ['Assassin’s Creed® Chronicles: India', 'pc', 'asc/india'], ['Assassin’s Creed® Chronicles: Russia', 'pc', 'asc/russia'],
    // Tomb Raider
    ['Tomb Raider (USA)', 'ps1', 'tr/tr1'], ['Tomb Raider (USA)', 'saturn', 'tr/tr1'], ['Tomb Raider I (1996)', 'pc', 'tr/tr1'], ['Tomb Raider II (USA)', 'ps1', 'tr/tr2'], ['Tomb Raider II - Starring Lara Croft (USA)', 'ps1', 'tr/tr2'],
    ['Tomb Raider III - Adventures of Lara Croft (USA)', 'ps1', 'tr/tr3'], ['Tomb Raider - The Last Revelation (USA)', 'dc', 'tr/tr4'], ['Tomb Raider IV: The Last Revelation (1999)', 'pc', 'tr/tr4'],
    ['Tomb Raider Chronicles (USA)', 'ps1', 'tr/tr5'], ['Tomb Raider V: Chronicles (2000)', 'pc', 'tr/tr5'], ['Lara Croft Tomb Raider - The Angel of Darkness (USA)', 'ps2', 'tr/aod'], ['Tomb Raider VI: The Angel of Darkness (2003)', 'pc', 'tr/aod'],
    ['Tomb Raider (USA, Europe)', 'gbc', 'tr/gbc1'], ['Tomb Raider - Curse of the Sword (USA)', 'gbc', 'tr/sword'], ['Lara Croft Tomb Raider - The Prophecy (USA)', 'gba', 'tr/prophecy'],
    ['Lara Croft Tomb Raider - Legend (USA)', 'ps2', 'tr/legend'], ['Tomb Raider: Anniversary', 'pc', 'tr/anniversary'], ['Tomb Raider - Underworld (USA)', 'wii', 'tr/underworld'],
    ['Tomb Raider Game of the Year', 'pc', 'tr/tr2013'], ['Tomb Raider', 'ps3', 'tr/tr2013'], ['Tomb Raider', 'pc', 'tr/tr2013'], ['Rise of the Tomb Raider™', 'pc', 'tr/rise'], ['Shadow of the Tomb Raider: Definitive Edition', 'pc', 'tr/shadow'],
    ['Lara Croft and the Guardian of Light', 'pc', 'tr/guardian'], ['LARA CROFT AND THE TEMPLE OF OSIRIS™', 'pc', 'tr/osiris'],
    ['Tomb Raider I-III Remastered Starring Lara Croft', 'pc', 'tr/remastered1'], ['Tomb Raider IV-VI Remastered', 'pc', 'tr/remastered2'], ['Tomb Raider: Legacy of Atlantis', 'pc', 'tr/atlantis'],
    ['Tony Hawk\'s Pro Skater 1 + 2', 'pc', 'thps/thps12'], ['Tony Hawk\'s Pro Skater 3 + 4', 'pc', 'thps/thps34'], ['Tony Hawk: Ride (USA)', 'wii', 'thps/ride'],
  ];
  const bad = cases.filter(([n, p, id]) => s.identifyTitle(n, p) !== id).map(([n, p, id]) => `${n} on ${p}: got ${s.identifyTitle(n, p)}, want ${id}`);
  assert.deepStrictEqual(bad, []);
  // Things that must not match anything.
  for (const n of ['Super Mario World', 'Hallowed Knight', 'Sonic Wings', 'Metal Slug', 'Tekkenhaus Racing', 'Assassin', 'Tomb of the Mask']) assert.strictEqual(s.identifyTitle(n, 'ps2'), null, n);
});

test('Doom WADs, add-ons and launch commands', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kvd-'));
  for (const f of ['DOOM.WAD', 'doom2.wad', 'tnt.wad', 'plutonia.wad', 'SIGIL_v1_21.wad', 'sigil_ii_v1_0.wad', 'nerve.wad', 'id1.wad', 'brutalv21.wad']) {
    fs.mkdirSync(path.join(root, 'Doom'), { recursive: true });
    fs.writeFileSync(path.join(root, 'Doom', f), 'IWAD');
  }
  const r = await s.scanLibrary({ xbox: false, folders: [root] });
  const got = r.matched.map(m => `${m.gameId}@${m.platform}`).sort();
  assert.deepStrictEqual(got, ['doom/doom1993@doomwad', 'doom/doom2@doomwad', 'doom/finaldoom@doomwad', 'doom/finaldoom@doomwad',
    'doom/legacyofrust@doompwad', 'doom/nerve@doompwad', 'doom/sigil2@doompwad', 'doom/sigil@doompwad'].sort());
  const cfg = { emulators: { gzdoom: '/emus/gzdoom.exe' }, platforms: {} };
  const sigil = r.matched.find(m => m.gameId === 'doom/sigil');
  const c = buildCommand(sigil, cfg, r.matched);
  assert.deepStrictEqual(c.args, ['-iwad', path.join(root, 'Doom', 'DOOM.WAD'), '-file', sigil.path]);
  // Without doom.wad in the library, SIGIL can't run and says why.
  const lonely = checkVersion(sigil, { emulators: { gzdoom: __filename }, platforms: {} }, [sigil]);
  assert.strictEqual(lonely.ok, false);
  assert.match(lonely.problem, /DOOM's WAD/);
});

test('Steam and Xbox app detection across series', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kvs-'));
  const apps = path.join(root, 'steamapps');
  fs.mkdirSync(apps);
  const add = (id, name) => fs.writeFileSync(path.join(apps, `appmanifest_${id}.acf`), `"AppState"\n{\n "appid" "${id}"\n "name" "${name}"\n}\n`);
  add(379720, 'DOOM'); add(2280, 'DOOM + DOOM II'); add(244210, 'Assetto Corsa'); add(976730, 'Halo: The Master Chief Collection');
  add(271590, 'Grand Theft Auto V Legacy'); add(2050650, 'Resident Evil 4'); add(1846380, 'Need for Speed™ Unbound'); add(999999, 'Forza Horizon 6');
  add(570, 'Dota 2'); add(424242, 'Halo Unrelated Thing That Is Not Halo');
  const got = (await s.scanSteam(root)).map(m => m.gameId).sort();
  assert.deepStrictEqual(got, ['ac/ac', 'doom/doom1993', 'doom/doom2016', 'fh/fh6', 'gta/gta5', 'halo/ce', 'halo/mcc', 'nfs/unbound', 're/re4r']);

  const x = s.matchXboxApps([
    { Name: 'Microsoft.624F8B84B80', Pfn: 'Microsoft.624F8B84B80_8wekyb3d8bbwe', App: 'ForzaHorizon5', Disp: 'ms-resource:AppName', Loc: 'C:\\XboxGames\\Forza Horizon 5\\Content' },
    { Name: 'Microsoft.Something', Pfn: 'Microsoft.Something_8wekyb3d8bbwe', App: 'Game', Disp: 'Halo Infinite', Loc: 'C:\\XboxGames\\Halo Infinite\\Content' },
    { Name: 'Microsoft.Other', Pfn: 'Microsoft.Other_8wekyb3d8bbwe', App: 'Game', Disp: 'ms-resource:x', Loc: 'C:\\XboxGames\\Forza Motorsport\\Content' },
    { Name: 'Microsoft.WindowsCalculator', Pfn: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe', App: 'App', Disp: 'Calculator', Loc: 'C:\\Program Files\\WindowsApps\\Calc' },
  ]);
  assert.deepStrictEqual(x.map(v => v.gameId), ['fh/fh5', 'halo/infinite', 'fm/fm2023']);
  const cmd = buildCommand(x[0], { emulators: {}, platforms: {} }, []);
  assert.deepStrictEqual([cmd.exe, ...cmd.args], ['explorer.exe', 'shell:AppsFolder\\Microsoft.624F8B84B80_8wekyb3d8bbwe!ForzaHorizon5']);
});

test('arcade sets and hosted games for new series', () => {
  const sets = { sf2: 'sf/sf2', sf2ce: 'sf/sf2ce', sf2ua: 'sf/sf2', sf2hf: 'sf/sf2hf', ssf2t: 'sf/ssf2t', ssf2xj: 'sf/ssf2t', ssf2: 'sf/ssf2',
    sfa3: 'sf/sfa3', sfz2al: 'sf/sfa2', sfa: 'sf/sfa', sfiii3: 'sf/sfiii3', sfiii2: 'sf/sfiii2', sfiii: 'sf/sfiii', sfex2p: 'sf/sfex2', sftm: 'sf/movie', sf: 'sf/sf1',
    tekken: 'tekken/t1', tekken2ub: 'tekken/t2', tekken3: 'tekken/t3', tektagt: 'tekken/ttt', sfrush: null, mslug: null };
  for (const [b, want] of Object.entries(sets)) assert.strictEqual(s.identifyMameSet(b), want, b);
  // Call of Duty HQ hosts the games released since 2022.
  for (const h of GAME_BY_ID['cod/hq'].hosts) assert.ok(GAME_BY_ID[`cod/${h}`], h);
});
