'use strict';
// Connects the Steam games adder to the window: "adder:*" calls in, "adder" events out.
// The adder starts the first time the window asks for it, so the achievement side starts as fast as before.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { AdderService, ApiError } = require('./service');
const { AdderConfig, importLegacy, legacyFile } = require('./config');
const sgdb = require('./sgdb');
const drives = require('../disk/drives');

function registerAdder({ ipcMain, app, dialog, shell, getWin, getKey, saveKey, isWatched, log = () => {}, onJobDone = () => {}, listing }) {
  let svc = null;
  const idleWaiters = [];
  const runningJobs = new Set();

  // The taskbar button shows how far an add or undo is, so it can be followed with the window minimized.
  const taskbar = (w, job) => {
    try { w.setProgressBar(job && job.running ? Math.max(0.02, Math.min(1, Number(job.progress) || 0)) : -1); } catch { /* no taskbar */ }
  };

  const appPath = (name) => { try { return app.getPath(name); } catch { return null; } };
  function service() {
    if (svc) return svc;
    const dir = app.getPath('userData');
    const config = new AdderConfig(path.join(dir, 'adder.json'));
    // One-time import from the earlier, separate Steam games adder.
    try {
      const got = importLegacy(config, legacyFile(), { hasKey: () => !!getKey(), saveKey });
      if (got && (got.key || got.recent || got.undo)) log(`Imported the earlier Steam games adder's settings (key: ${got.key}, recent folders: ${got.recent}, undo: ${got.undo}).`);
    } catch { /* nothing to import */ }
    sgdb.setUserAgent(`Lodestar/${app.getVersion()}`);
    svc = new AdderService({
      config,
      dataDir: path.join(dir, 'adder-cache'),
      version: app.getVersion(),
      getKey,
      saveKey,
      emit: (ev) => {
        const w = getWin();
        const job = ev.type === 'job' ? ev.job : ev.type === 'state' ? ev.state.job : undefined;
        if (w && !w.isDestroyed()) {
          w.webContents.send('adder', ev);
          if (job !== undefined) taskbar(w, job);
        }
        if (job && job.running) runningJobs.add(job.id);
        else if (job && runningJobs.delete(job.id)) { try { onJobDone(job); } catch { /* only a notice */ } }
        if (ev.type === 'job' && !ev.job.running) while (idleWaiters.length) idleWaiters.shift()();
      },
      openUrl: (u) => shell.openExternal(u),
      openPath: (p) => shell.openPath(p),
      isWatched,
      listing,
      knownFolders: { desktop: appPath('desktop'), downloads: appPath('downloads'), documents: appPath('documents') },
    });
    return svc;
  }

  const handle = (name, fn) => ipcMain.handle('adder:' + name, async (_e, ...args) => {
    try { return { ok: true, data: await fn(...args) }; } catch (e) {
      const known = e instanceof ApiError;
      return { ok: false, error: known ? e.message : `Something went wrong: ${e && e.message ? e.message : e}`, status: known ? e.status : 500 };
    }
  });
  const ready = async () => { const s = service(); await s.ready; return s; };
  const str = (v) => (typeof v === 'string' ? v : '');
  const nums = (v) => (Array.isArray(v) ? v.map(Number).filter(Number.isFinite) : []);

  handle('state', async () => (await ready()).state());
  handle('poll', async () => (await ready()).poll());
  // Home screen: game count, newest covers (as file addresses the window can show) and the last add.
  handle('summary', async () => {
    const out = await (await ready()).homeSummary(6);
    out.covers = out.covers.map((c) => {
      let v = 0;
      try { v = Math.round(fs.statSync(c.file).mtimeMs); } catch { /* shown without a version */ }
      return { name: c.name, url: `${pathToFileURL(c.file).href}?v=${v}` };
    });
    return out;
  });
  handle('refresh', async () => { const s = await ready(); await s.refreshAccounts(); await s.updateSteamRunning(); s.publishState(); return { ok: true }; });
  handle('avatar', async (id) => (await ready()).avatar(str(id)));
  handle('account', async (id) => (await ready()).setAccount(str(id)));
  handle('key', async (key) => (await ready()).setApiKey(str(key)));
  handle('key-check', async () => (await ready()).recheckKey());
  handle('scan', async (folder) => (await ready()).scan(str(folder)));
  handle('add-exe', async (exe) => (await ready()).addExe(str(exe)));
  handle('remove', async (gid) => (await ready()).removeGame(str(gid)));
  handle('update', async (gid, patch) => (await ready()).updateGame(str(gid), patch));
  handle('include', async (ids, include) => (await ready()).setInclude(Array.isArray(ids) ? ids.map(String) : [], !!include));
  handle('match', async (gid, sgdbId) => (await ready()).setMatch(str(gid), sgdbId == null ? null : sgdbId));
  handle('rematch', async (gid, query) => (await ready()).rematch(str(gid), query == null ? null : String(query)));
  handle('search', async (query) => (await ready()).search(str(query)));
  handle('cover', async (sgdbId) => (await ready()).coverPreview(sgdbId));
  handle('art-options', async (gid, kind) => (await ready()).artOptions(str(gid), str(kind)));
  // confirmed: the user said yes to restarting Steam. okGames: ids of the games open in Steam they said yes to as well.
  handle('add', async (ids, confirmed, okGames) => (await ready()).startAdd(Array.isArray(ids) ? ids.map(String) : [], !!confirmed, nums(okGames)));
  handle('undo', async (confirmed, okGames) => (await ready()).startUndo(!!confirmed, nums(okGames)));
  handle('dismiss', async () => (await ready()).dismissJob());
  handle('open-steam', async () => (await ready()).openSteam());
  handle('open-url', async (url) => (await ready()).openUrl(str(url)));
  handle('show-backups', async () => (await ready()).showBackups());
  handle('places', async () => (await ready()).places());
  handle('list', async (dir, mode) => (await ready()).listDir(str(dir), mode === 'exe' ? 'exe' : 'folder'));
  // Windows' own picker would wait for a drive that isn't answering, so it doesn't start there.
  const startIn = async (p) => (str(p) && (await drives.ok(str(p), 1500)) ? str(p) : undefined);
  handle('pick-folder', async (start) => {
    const w = getWin();
    const r = await dialog.showOpenDialog(w, { title: 'Choose your games folder', defaultPath: await startIn(start), properties: ['openDirectory'] });
    return r.canceled || !r.filePaths || !r.filePaths[0] ? null : r.filePaths[0];
  });
  handle('pick-exe', async (start) => {
    const w = getWin();
    const r = await dialog.showOpenDialog(w, { title: "Choose the game's program", defaultPath: await startIn(start), properties: ['openFile'], filters: [{ name: 'Programs', extensions: ['exe'] }] });
    return r.canceled || !r.filePaths || !r.filePaths[0] ? null : r.filePaths[0];
  });

  return {
    /** The SteamGridDB key changed elsewhere in Lodestar. */
    keyChanged() { if (svc) svc.keyChanged(); },
    /** An add or undo is running (Steam may be closed by us right now). */
    busy() { return !!(svc && svc.job && svc.job.running); },
    whenIdle() { return this.busy() ? new Promise((r) => idleWaiters.push(r)) : Promise.resolve(); },
    get service() { return svc; },
  };
}

module.exports = { registerAdder };
