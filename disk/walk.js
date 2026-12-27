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
  // Save backups, see saves.js. What comes first is always a folder on the drive that could hang.
  saveList: async ([raw, out, more, least]) => {
    const fs = fsp, list = require('./savelist').parse(await fs.readFile(raw, 'utf8'));
    if (list.games.length < least) throw new Error('That is not the list.');
    await fs.writeFile(out + '.new', JSON.stringify({ ...more, ...list })); await fs.rename(out + '.new', out); return list.games.length;
  },
  savesList: ([dest]) => require('./saves').list(dest),
  savesRun: ([, dest, targets, why], onProgress) => require('./saves').run(dest, targets, why, onProgress),
  savesOf: ([dest, dir, only]) => require('./saves').versionsOf(dest, dir, only),
  savesBack: ([, dest, t, from, only], onProgress) => require('./saves').restore(dest, t, from, { only, alive: () => onProgress(0, 1) }),
  savesKeep: ([dest, dir, file, on]) => require('./saves').keep(dest, dir, file, on),
  /** [folder] -> how much is in it, in bytes */
  bytes: ([dir]) => require('./space').bytesOf(dir),
  savesMove: ([, from, to], onProgress) => require('./saves').move(from, to, () => onProgress(0, 1)),
};
const LATER = /^(check|shelf|shelves|inspect|bytes|savesRun|saveList)$/;   // nobody waits for these, so everything else goes first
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
