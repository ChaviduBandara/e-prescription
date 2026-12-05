// Moves the data folder (database, handwriting images, session secret) from
// the roaming %APPDATA% folder, where early versions kept it, to the local
// %LOCALAPPDATA% folder. A roaming profile can copy a live SQLite database
// at sign-out; the local folder is never roamed.
//
// Runs once at startup, before the server opens the database. It copies to
// a staging folder, checks every file (same names, sizes and SHA-256), and
// only then renames the copy into place and removes the old folder. If
// anything fails, the old folder is left exactly as it was.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Relative path -> { size, sha256 } for every file under `dir`.
function fingerprint(dir) {
  const files = {};
  const walk = (sub) => {
    for (const entry of fs.readdirSync(path.join(dir, sub), { withFileTypes: true })) {
      const rel = path.join(sub, entry.name);
      if (entry.isDirectory()) walk(rel);
      else {
        const bytes = fs.readFileSync(path.join(dir, rel));
        files[rel] = { size: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
      }
    }
  };
  walk('');
  return files;
}

function sameFiles(a, b) {
  const names = Object.keys(a);
  if (names.length !== Object.keys(b).length) return false;
  return names.every((name) => b[name] && b[name].size === a[name].size && b[name].sha256 === a[name].sha256);
}

const isEmptyDir = (dir) => fs.existsSync(dir) && fs.readdirSync(dir).length === 0;

const defaultCopy = (src, dest) => fs.cpSync(src, dest, { recursive: true, errorOnExist: true });
const defaultRemove = (dir) => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });

// -> { moved, failed, reason, leftover? }.
// - failed: true means the move was needed but did not happen. The old
//   folder is exactly as it was, and the app must NOT start: the new folder
//   would be empty, so the prescriptions would seem to be gone.
// - leftover: the data was moved and verified, but the old folder could not
//   be removed (e.g. a file Windows has locked). The app can start.
// `copy` and `remove` are for tests (a bad copy, a locked file).
function migrateDataDir({ from, to, copy = defaultCopy, remove = defaultRemove }) {
  if (!fs.existsSync(from)) return { moved: false, failed: false, reason: 'nothing to move' };
  if (fs.existsSync(to) && !isEmptyDir(to)) {
    console.warn(`Data folders exist in both ${from} and ${to}; using ${to} and leaving ${from} untouched.`);
    return { moved: false, failed: false, reason: 'both exist' };
  }
  const staging = `${to}.moving`;
  try {
    fs.rmSync(staging, { recursive: true, force: true }); // an unfinished copy from an earlier try
    fs.mkdirSync(path.dirname(to), { recursive: true });
    const before = fingerprint(from);
    copy(from, staging);
    if (!sameFiles(before, fingerprint(staging))) throw new Error('the copy does not match the original');
    if (isEmptyDir(to)) fs.rmdirSync(to);
    fs.renameSync(staging, to);
  } catch (err) {
    try {
      fs.rmSync(staging, { recursive: true, force: true });
    } catch {
      // a half copy left in the staging folder is removed on the next try
    }
    console.error(`Could not move the data folder from ${from} to ${to}: ${err.message}. It stays where it was.`);
    return { moved: false, failed: true, reason: err.message };
  }
  // Verified and in place: only now remove the old folder.
  try {
    remove(from);
  } catch (err) {
    console.warn(`Moved the data folder from ${from} to ${to} (verified), but the old folder could not be removed: ${err.message}. Remove it by hand.`);
    return { moved: true, failed: false, reason: 'moved', leftover: err.message };
  }
  console.log(`Moved the data folder from ${from} to ${to} (verified).`);
  return { moved: true, failed: false, reason: 'moved' };
}

module.exports = { migrateDataDir, fingerprint, defaultCopy };
