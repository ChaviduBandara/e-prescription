// Backups for the desktop app: "Back up now" in the tray and one after each
// End Session. Uses scripts/backup.js (the same copy as deploy\backup.ps1)
// into <archive folder>\backups, keeps the newest 30 backups, and never
// deletes anything that is not one of those backup folders.
'use strict';

const fs = require('fs');
const path = require('path');
const { backupData } = require('../scripts/backup');

const KEEP = 30;
// Exactly the names backup.js gives: data-YYYY-MM-DD_HHMMSS, maybe _2, _3...
const BACKUP_NAME = /^data-\d{4}-\d{2}-\d{2}_\d{6}(_\d+)?$/;

// Oldest first: by date in the name, then by the _N suffix.
function backupOrder(a, b) {
  const key = (name) => {
    const [, stamp, n] = /^data-(.{17})(?:_(\d+))?$/.exec(name);
    return [stamp, Number(n || 1)];
  };
  const [sa, na] = key(a);
  const [sb, nb] = key(b);
  return sa < sb ? -1 : sa > sb ? 1 : na - nb;
}

// Removes the oldest backup folders beyond `keep`. -> names removed.
function pruneBackups(backupsDir, keep = KEEP) {
  if (!fs.existsSync(backupsDir)) return [];
  const backups = fs
    .readdirSync(backupsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && BACKUP_NAME.test(entry.name))
    .map((entry) => entry.name)
    .sort(backupOrder);
  const old = backups.slice(0, Math.max(0, backups.length - keep));
  for (const name of old) fs.rmSync(path.join(backupsDir, name), { recursive: true, force: true });
  return old;
}

function readState(stateFile) {
  try {
    return JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  } catch {
    return {};
  }
}

// `getArchiveDir()` is read at each backup, so a Settings change applies.
// The last result is kept in `stateFile` for the Settings window.
function createBackups({ dataDir, getArchiveDir, stateFile, keep = KEEP, now = () => new Date() }) {
  let running = null;

  async function runOnce(reason) {
    const archiveDir = getArchiveDir();
    const at = now();
    try {
      // Never create the archive folder (or Google Drive's My Drive) here:
      // a missing folder is a problem to report.
      if (!archiveDir || !fs.existsSync(archiveDir)) throw new Error(`The archive folder does not exist: ${archiveDir}`);
      const result = await backupData({ dataDir, archiveDir, now: at });
      const removed = pruneBackups(path.join(archiveDir, 'backups'), keep);
      const state = { ...readState(stateFile), lastBackupAt: at.toISOString(), lastFolder: result.folder, lastError: null };
      fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
      console.log(`Backup (${reason}) written to ${result.folder}: ${result.prescriptions} prescriptions, ${result.images} images.${removed.length ? ` Removed ${removed.length} old backup(s).` : ''}`);
      return { ok: true, ...result, removed };
    } catch (err) {
      const state = { ...readState(stateFile), lastError: err.message, lastErrorAt: at.toISOString() };
      fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
      console.error(`Backup (${reason}) FAILED: ${err.message}`);
      return { ok: false, error: err.message };
    }
  }

  // One at a time: a second request while one runs gets the same result.
  function run(reason) {
    if (!running) running = runOnce(reason).finally(() => (running = null));
    return running;
  }

  return { run, state: () => readState(stateFile) };
}

module.exports = { createBackups, pruneBackups, BACKUP_NAME, KEEP };
