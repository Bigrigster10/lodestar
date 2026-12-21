'use strict';
module.exports = {
  id: 'ac', name: 'Assetto Corsa', tagline: 'Your racing simulator.', hero: 244210,
  eras: [{ id: 'main', name: 'Simulators', range: 'Kunos Simulazioni' }],
  gate: /assetto|competizione/,
  rules: [
    [/competizione/, 'acc'],
    [/ evo /, 'acevo'],
    [/rally/, 'acrally'],
    [/assetto/, 'ac'],
  ],
  // Launchers found in the emulators folder that start one of these games.
  apps: [{ emu: 'contentmanager', gameId: 'ac', label: 'Content Manager' }],
  games: [
    { id: 'ac', title: 'Assetto Corsa', year: 2014, era: 'main', steam: [244210],
      blurb: 'The modders\' favourite. Laser-scanned tracks, a deep physics model and a vast mod scene through Content Manager.',
      platforms: ['pc', 'ps4', 'xone'] },
    { id: 'acc', title: 'Assetto Corsa Competizione', year: 2019, era: 'main', steam: [805550],
      blurb: 'The official GT World Challenge game. GT3 and GT4 racing in obsessive detail.',
      platforms: ['pc', 'ps4', 'xone', 'ps5', 'xsx'] },
    { id: 'acevo', title: 'Assetto Corsa EVO', year: 2025, era: 'main', steam: [3058630],
      blurb: 'The next generation of the original, focused on road cars, with an open-world mode in the works.',
      platforms: ['pc'] },
    { id: 'acrally', title: 'Assetto Corsa Rally', year: 2025, era: 'main', steam: [3917090],
      blurb: 'Kunos physics on gravel, tarmac and snow stages.',
      platforms: ['pc'] },
  ],
};
