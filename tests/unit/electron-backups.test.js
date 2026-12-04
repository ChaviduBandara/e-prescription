// The desktop app's backups (electron/backups.js): scripts/backup.js into
// <archive>\backups, newest 30 kept, nothing else ever deleted.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createBackups, pruneBackups, KEEP } = require('../../electron/backups');
const { tempDir, tempDb } = require('../helpers');

test('pruneBackups keeps the newest 30 backup folders and touches nothing else', (t) => {
  const dir = path.join(tempDir(t), 'backups');
  fs.mkdirSync(dir);
  const names = [];
  for (let day = 1; day <= 33; day++) names.push(`data-2026-01-${String(day).padStart(2, '0')}_090000`);
  names.push('data-2026-01-33_090000_2'); // same second as the newest: newer still
  for (const name of names) fs.mkdirSync(path.join(dir, name));
  // Not backups made by the app: never removed.
  const others = ['data-2026-01-01_090000.old', 'my notes', '.data-2026-01-01_090000.123.partial', 'data-old'];
  for (const name of others) fs.mkdirSync(path.join(dir, name));
  fs.writeFileSync(path.join(dir, 'data-2025-01-01_090000'), 'a file, not a backup folder');

  const removed = pruneBackups(dir);
  assert.deepEqual(removed, names.slice(0, names.length - KEEP));
  const left = fs.readdirSync(dir);
  for (const name of names.slice(-KEEP)) assert.ok(left.includes(name), name);
  for (const name of [...others, 'data-2025-01-01_090000']) assert.ok(left.includes(name), name);
  assert.equal(left.length, KEEP + others.length + 1);
});

test('a backup copies the data into <archive>\\backups and records the time', async (t) => {
  const root = tempDir(t);
  const { dir: dataDir } = tempDb(t); // closed before its folder is removed
  const archiveDir = path.join(root, 'My Drive', 'e-Prescription');
  fs.mkdirSync(archiveDir, { recursive: true });
  const stateFile = path.join(root, 'backup-state.json');
  const at = new Date(2026, 11, 4, 18, 20, 0);
  const backups = createBackups({ dataDir, getArchiveDir: () => archiveDir, stateFile, now: () => at });

  const [first, second] = await Promise.all([backups.run('test'), backups.run('test again')]);
  assert.equal(first, second, 'one backup at a time');
  assert.equal(first.ok, true);
  assert.equal(path.dirname(first.folder), path.join(archiveDir, 'backups'));
  assert.equal(fs.existsSync(path.join(first.folder, 'e-prescription.db')), true);
  assert.deepEqual(backups.state(), { lastBackupAt: at.toISOString(), lastFolder: first.folder, lastError: null });
});

test('a missing archive folder fails clearly and is never created', async (t) => {
  const root = tempDir(t);
  const { dir: dataDir } = tempDb(t);
  const archiveDir = path.join(root, 'My Drive', 'e-Prescription');
  const backups = createBackups({ dataDir, getArchiveDir: () => archiveDir, stateFile: path.join(root, 'state.json') });
  const result = await backups.run('test');
  assert.equal(result.ok, false);
  assert.match(result.error, /archive folder does not exist/);
  assert.equal(fs.existsSync(path.join(root, 'My Drive')), false);
  assert.match(backups.state().lastError, /archive folder does not exist/);
});
