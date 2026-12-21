'use strict';
// The adder's own settings: recent folders and the last change (for Undo). The SteamGridDB key is shared
// with the achievement side and lives in its encrypted sign-in store, not here.
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_RECENT = 6;
// Where the earlier, separate Steam games adder kept its settings. Tests point this somewhere harmless.
const legacyFile = () => process.env.LODESTAR_LEGACY_ADDER_CONFIG || path.join(os.homedir(), '.steam_shortcut_adder.json');
const folderKey = (p) => path.win32.normalize(String(p)).replace(/[\\/]+$/, '').toLowerCase();

function validOp(op) {
  if (!op || typeof op !== 'object' || Array.isArray(op)) return null;
  const appids = Array.isArray(op.appids) ? op.appids.map(Number).filter((n) => Number.isInteger(n) && n !== 0) : [];
  if (!appids.length || op.account == null || !/^\d+$/.test(String(op.account))) return null;
  return {
    kind: 'add',
    account: String(op.account),
    appids: appids.map((n) => n >>> 0),
    time: Number.isFinite(Number(op.time)) ? Number(op.time) : null,
    names: Array.isArray(op.names) ? op.names.filter((n) => typeof n === 'string') : [],
  };
}

class AdderConfig {
  constructor(file) {
    this.file = file;
    this.recentFolders = [];
    this.lastOp = null;
    this.imported = false;
    this.load();
  }

  load() {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { return; }
    if (!raw || typeof raw !== 'object') return;
    if (Array.isArray(raw.recentFolders)) this.recentFolders = raw.recentFolders.filter((p) => typeof p === 'string' && p).slice(0, MAX_RECENT);
    this.lastOp = validOp(raw.lastOp);
    this.imported = raw.imported === true;
  }

  save() {
    const data = JSON.stringify({ recentFolders: this.recentFolders.slice(0, MAX_RECENT), lastOp: this.lastOp, imported: this.imported }, null, 2);
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, data);
      fs.renameSync(tmp, this.file);
    } catch { /* settings are a convenience; never let saving break a job */ }
  }

  addRecent(folder) {
    const key = folderKey(folder);
    this.recentFolders = [folder, ...this.recentFolders.filter((f) => folderKey(f) !== key)].slice(0, MAX_RECENT);
  }
}

/**
 * One-time import from the earlier, separate Steam games adder (its settings file in the home folder):
 * its SteamGridDB key (only when Lodestar has none yet), recent folders and the last change, so Undo keeps
 * working after the upgrade. Returns what was imported, for the log. The old file is left untouched.
 */
function importLegacy(config, legacyFile, { hasKey, saveKey }) {
  if (config.imported) return null;
  const got = { key: false, recent: 0, undo: false };
  let raw = null;
  try { raw = JSON.parse(fs.readFileSync(legacyFile, 'utf8')); } catch { /* nothing to import */ }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const key = String(raw.api_key || '').trim();
    if (key && /^[A-Za-z0-9_-]{16,128}$/.test(key) && !hasKey()) { saveKey(key); got.key = true; }
    let recent = Array.isArray(raw.recent_folders) ? raw.recent_folders.filter((p) => typeof p === 'string' && p) : [];
    if (!recent.length && typeof raw.last_folder === 'string' && raw.last_folder) recent = [path.win32.normalize(raw.last_folder)];
    for (const f of recent.slice(0, MAX_RECENT)) {   // newest first, after any folders Lodestar already knows
      if (!config.recentFolders.some((x) => folderKey(x) === folderKey(f))) { config.recentFolders.push(f); got.recent++; }
    }
    config.recentFolders = config.recentFolders.slice(0, MAX_RECENT);
    const op = validOp(raw.last_op);
    if (op && !config.lastOp) { config.lastOp = op; got.undo = true; }
  }
  config.imported = true;
  config.save();
  return got;
}

/** The earlier adder's animation switch: on, off, or null when there is nothing to go by. */
function legacyMotion() {
  try {
    const { motion } = JSON.parse(fs.readFileSync(legacyFile(), 'utf8'));
    return typeof motion === 'boolean' ? motion : null;
  } catch { return null; }
}

module.exports = { AdderConfig, importLegacy, legacyFile, legacyMotion, folderKey };
