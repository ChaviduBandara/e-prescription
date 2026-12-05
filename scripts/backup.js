// Copies the data folder to a dated folder in the archive location
// (ARCHIVE_DIR/backups/data-YYYY-MM-DD_HHMMSS), so Google Drive keeps a
// copy off the PC. Run by deploy/backup.ps1:
//
//   node --env-file=.env scripts/backup.js
//
// Safe while the server is running: the database is copied with SQLite's
// online backup, which gives one consistent file even mid-write. Copied:
// the database and the handwriting PNGs. Not copied: the session secret
// (it signs login cookies and must not leave the PC; after a restore the
// screens just ask for the PIN again), logs and the archive folder itself.
'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { IMAGES_SUBDIR } = require('../src/prescriptions');

const DB_FILE = 'e-prescription.db';

function stamp(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

// -> { folder, prescriptions, images }. Builds the copy in a hidden
// ".partial" folder and renames it when complete and checked, so Drive
// never shows a half-made backup under a real name.
async function backupData({ dataDir, archiveDir, now = new Date() }) {
  const source = path.join(dataDir, DB_FILE);
  if (!fs.existsSync(source)) throw new Error(`No database at ${source}. Is DATA_DIR right?`);
  // Never create the archive folder (or Google Drive's "My Drive"): a backup
  // in a local folder that Drive does not sync would only look safe.
  if (!fs.existsSync(archiveDir)) {
    throw new Error(`The archive folder does not exist: ${archiveDir}. Is Google Drive for Desktop running?`);
  }
  const root = path.join(archiveDir, 'backups');
  const name = `data-${stamp(now)}`;
  const staging = path.join(root, `.${name}.${process.pid}.partial`);
  fs.mkdirSync(staging, { recursive: true });
  try {
    const db = new Database(source, { fileMustExist: true });
    try {
      await db.backup(path.join(staging, DB_FILE));
    } finally {
      db.close();
    }

    const images = path.join(dataDir, IMAGES_SUBDIR);
    if (fs.existsSync(images)) {
      // Finished PNGs only, not a temp file being written right now.
      fs.cpSync(images, path.join(staging, IMAGES_SUBDIR), {
        recursive: true,
        filter: (file) => fs.statSync(file).isDirectory() || file.endsWith('.png')
      });
    }

    // The copy keeps the source's WAL mode; a backup is one standalone file,
    // so switch it back to a plain journal (no -wal/-shm files beside it).
    const copy = new Database(path.join(staging, DB_FILE));
    let prescriptions;
    try {
      copy.pragma('journal_mode = DELETE');
      const check = copy.pragma('integrity_check', { simple: true });
      if (check !== 'ok') throw new Error(`The copied database failed its check: ${check}`);
      prescriptions = copy.prepare('SELECT COUNT(*) AS n FROM prescriptions').get().n;
    } finally {
      copy.close();
    }

    let folder = path.join(root, name);
    for (let n = 2; fs.existsSync(folder); n++) folder = path.join(root, `${name}_${n}`);
    fs.renameSync(staging, folder);
    const imageDir = path.join(folder, IMAGES_SUBDIR);
    return { folder, prescriptions, images: fs.existsSync(imageDir) ? fs.readdirSync(imageDir).length : 0 };
  } catch (err) {
    fs.rmSync(staging, { recursive: true, force: true });
    throw err;
  }
}

if (require.main === module) {
  const config = require('../src/config');
  backupData({ dataDir: config.DATA_DIR, archiveDir: config.ARCHIVE_DIR })
    .then(({ folder, prescriptions, images }) => {
      console.log(`Backup written to ${folder}`);
      console.log(`${prescriptions} prescriptions, ${images} handwriting images. Database check: OK.`);
    })
    .catch((err) => {
      console.error(`Backup FAILED: ${err.message}`);
      process.exit(1);
    });
}

module.exports = { backupData };
