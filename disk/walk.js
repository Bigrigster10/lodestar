'use strict';
// The long searches. For folders on other drives they run here, in a process of their own (see outside in drives.js):
// a drive that hangs halfway then only holds up this process, and Lodestar carries on.
const fsp = require('fs/promises');

const jobs = {
  /** [folder, those known from before] -> folders with emulator or Steam files */
  roots: async ([dir, known], onProgress) => require('./roots').walkRoots(dir, onProgress, known),
  /** [folder] -> the files in it that could be saved progress */
  saves: async ([dir]) => require('./roots').walkSaves([dir]),
  /** [folder] -> the games in it */
  games: async ([dir], onProgress) => require('../adder/scan').scanFolder(dir, onProgress),
  /** [program] -> the game it belongs to */
  program: async ([exe]) => require('../adder/scan').gameFromExe(exe),
  /** For the games Lodestar finds by itself: [a folder on the drive, …], see games.js */
  check: ([, files, dirs], onProgress) => require('./games').check(files, dirs, onProgress),
  shelf: ([dir, known, others], onProgress) => require('./games').shelf(dir, known, others, onProgress),
  shelves: ([, where, known, others], onProgress) => require('./games').shelves(where, known, others, onProgress),
  inspect: ([, games], onProgress) => require('./games').inspect(games, onProgress),
};
const LATER = /^(check|shelf|shelves|inspect)$/;   // nobody waits for these, so everything else goes first
module.exports = { jobs };

if (require.main === module && process.send) {
  const say = (m) => { try { process.send(m, () => {}); } catch { process.exit(); } };
  process.on('disconnect', () => process.exit());
  // Every folder or file that answers is a sign of life. Twice a second is often enough to tell.
  let said = 0;
  const alive = () => { const now = Date.now(); if (now - said >= 500) { said = now; say({ alive: true }); } };
  for (const k of ['readdir', 'stat']) { const real = fsp[k]; fsp[k] = (...a) => real.apply(fsp, a).finally(alive); }
  let shown = 0;
  const progress = (done, total) => { const now = Date.now(); if (now - shown >= 60 || done === total) { shown = said = now; say({ progress: [done, total] }); } };
  process.once('message', async ({ job, args }) => {
    if (LATER.test(job)) { const os = require('os'); try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* then it goes first, too */ } }
    try { say({ value: await jobs[job](args, progress) }); } catch (e) { say({ error: e.message, known: e instanceof require('../adder/scan').ScanError }); }
  });
}
