// Quitting a game is noticed at once, not at the next look at the running programs (see t_play.js).
if (process.platform === 'win32') { Object.assign(process.env, { AM_PLAY_MS: '999999', ONLY_QUIT: '1' }); require('./t_play'); } else console.log('ok   only on Windows');
