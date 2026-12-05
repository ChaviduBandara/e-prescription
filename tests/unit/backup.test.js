// Phase 8: scripts/backup.js copies the data folder into the archive
// location (Google Drive) in a dated folder.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { backupData } = require('../../scripts/backup');
const { startSession } = require('../../src/sessions');
const { createTypedPrescription, createHandwrittenPrescription } = require('../../src/prescriptions');
const { loadSecret } = require('../../src/auth');
const { tempDb, fakeTyped, fakeHandwritten, makePng } = require('../helpers');

function setUp(t) {
  const { db, dir } = tempDb(t);
  startSession(db);
  createTypedPrescription(db, fakeTyped({ patientRef: 'TOKEN-001' }));
  const image = makePng({ width: 300, height: 400 });
  const drawn = createHandwrittenPrescription(db, dir, fakeHandwritten({ patientRef: 'TOKEN-002', image }));
  loadSecret(dir, ''); // creates DATA_DIR/session-secret
  // The default layout: the archive folder inside the data folder.
  const archiveDir = path.join(dir, 'archive');
  fs.mkdirSync(archiveDir);
  fs.writeFileSync(path.join(archiveDir, '2026-01-02_session-1.pdf'), '%PDF-1.3 test');
  return { db, dir, archiveDir, image, drawn };
}

test('a backup holds a checked copy of the database and every handwriting image, dated, while the server is running', async (t) => {
  const { db, dir, archiveDir, image, drawn } = setUp(t);
  // The server's connection is still open, as when the service is running.
  const result = await backupData({ dataDir: dir, archiveDir, now: new Date(2026, 11, 2, 18, 5, 9) });

  assert.equal(result.folder, path.join(archiveDir, 'backups', 'data-2026-12-02_180509'));
  assert.equal(result.prescriptions, 2);
  assert.equal(result.images, 1);
  assert.deepEqual(fs.readdirSync(result.folder).sort(), ['e-prescription.db', 'images']);
  assert.deepEqual(fs.readFileSync(path.join(result.folder, 'images', `${drawn.id}.png`)), image);

  const copy = new Database(path.join(result.folder, 'e-prescription.db'), { readonly: true });
  const copied = copy.prepare('SELECT * FROM prescriptions ORDER BY id').all();
  const journal = copy.pragma('journal_mode', { simple: true });
  copy.close();
  assert.equal(journal, 'delete', 'a standalone file, not WAL (opens read-only anywhere)');
  assert.deepEqual(copied, db.prepare('SELECT * FROM prescriptions ORDER BY id').all());
  // Nothing half-made left, no copy of the archive inside the backup.
  assert.deepEqual(fs.readdirSync(path.join(archiveDir, 'backups')), ['data-2026-12-02_180509']);
});

test('the session secret, logs and temp files are not copied', async (t) => {
  const { dir, archiveDir } = setUp(t);
  fs.writeFileSync(path.join(dir, 'images', 'RX-20260102-0099.png.tmp'), 'half');
  const { folder } = await backupData({ dataDir: dir, archiveDir });
  const all = fs.readdirSync(folder, { recursive: true }).map(String);
  assert.ok(!all.some((f) => /session-secret|\.tmp$|-wal$|-shm$|archive/.test(f)), all.join(', '));
});

test('two backups in the same second do not overwrite each other', async (t) => {
  const { dir, archiveDir } = setUp(t);
  const now = new Date(2026, 11, 2, 18, 5, 9);
  const a = await backupData({ dataDir: dir, archiveDir, now });
  const b = await backupData({ dataDir: dir, archiveDir, now });
  assert.notEqual(a.folder, b.folder);
  assert.match(b.folder, /data-2026-12-02_180509_2$/);
});

test('a wrong data folder fails clearly and leaves nothing behind', async (t) => {
  const { dir, archiveDir } = setUp(t);
  await assert.rejects(backupData({ dataDir: path.join(dir, 'nope'), archiveDir }), /No database at/);
  assert.equal(fs.existsSync(path.join(archiveDir, 'backups')), false);
});

test('a missing archive folder (Google Drive not set up) fails clearly and is never created', async (t) => {
  const { dir } = setUp(t);
  const myDrive = path.join(dir, 'My Drive');
  await assert.rejects(backupData({ dataDir: dir, archiveDir: path.join(myDrive, 'e-Prescription') }), /archive folder does not exist/);
  assert.equal(fs.existsSync(myDrive), false);
});

test('a backup that fails part-way leaves no half-made folder', async (t) => {
  const { dir, archiveDir } = setUp(t);
  const broken = path.join(dir, 'broken');
  fs.mkdirSync(broken);
  fs.writeFileSync(path.join(broken, 'e-prescription.db'), 'this is not a database file at all, just text');
  await assert.rejects(backupData({ dataDir: broken, archiveDir }));
  assert.deepEqual(fs.readdirSync(path.join(archiveDir, 'backups')), []);
});
