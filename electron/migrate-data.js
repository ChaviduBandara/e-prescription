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

// -> { moved: boolean, reason }. `copy` is for tests (to simulate a bad copy).
function migrateDataDir({ from, to, copy = (src, dest) => fs.cpSync(src, dest, { recursive: true, errorOnExist: true }) }) {
  if (!fs.existsSync(from)) return { moved: false, reason: 'nothing to move' };
  if (fs.existsSync(to) && !isEmptyDir(to)) {
    console.warn(`Data folders exist in both ${from} and ${to}; using ${to} and leaving ${from} untouched.`);
    return { moved: false, reason: 'both exist' };
  }
  const staging = `${to}.moving`;
  fs.rmSync(staging, { recursive: true, force: true }); // an unfinished copy from an earlier try
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    const before = fingerprint(from);
    copy(from, staging);
    if (!sameFiles(before, fingerprint(staging))) throw new Error('the copy does not match the original');
    if (isEmptyDir(to)) fs.rmdirSync(to);
    fs.renameSync(staging, to);
  } catch (err) {
    fs.rmSync(staging, { recursive: true, force: true });
    console.error(`Could not move the data folder from ${from} to ${to}: ${err.message}. It stays where it was.`);
    return { moved: false, reason: err.message };
  }
  // Verified and in place: only now remove the old folder.
  fs.rmSync(from, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  console.log(`Moved the data folder from ${from} to ${to} (verified).`);
  return { moved: true, reason: 'moved' };
}

module.exports = { migrateDataDir, fingerprint };
