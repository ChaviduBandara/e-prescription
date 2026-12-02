// src/health.js: what GET /health reports, and how often it touches the
// archive folder (a Google Drive sync folder).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createHealth, OK_TTL_MS, FAIL_TTL_MS } = require('../../src/health');
const { prepareArchiveDir } = require('../../src/archive');
const { tempDb, tempDir } = require('../helpers');
const { version } = require('../../package.json');

function setUp(t, { archive = true } = {}) {
  const { db, dir } = tempDb(t);
  const archiveDir = path.join(dir, 'archive');
  if (archive) fs.mkdirSync(archiveDir);
  const clock = { t: 1_000_000 };
  const health = createHealth({ db, archiveDir, now: () => clock.t });
  return { db, archiveDir, clock, health };
}

test('reports ok with version, uptime, database and archive folder', (t) => {
  const { archiveDir, clock, health } = setUp(t);
  clock.t += 90_500;
  assert.deepEqual(health.check(), {
    httpStatus: 200,
    body: { status: 'ok', version, uptimeSeconds: 90, database: { ok: true }, archive: { writable: true } }
  });
  assert.deepEqual(fs.readdirSync(archiveDir), [], 'the probe file is removed');
});

test('a missing archive folder is "degraded" (HTTP 200) and is not created by the check', (t) => {
  const { archiveDir, health } = setUp(t, { archive: false });
  const { httpStatus, body } = health.check();
  assert.equal(httpStatus, 200, 'prescriptions still flow');
  assert.equal(body.status, 'degraded');
  assert.deepEqual(body.archive, { writable: false });
  assert.equal(fs.existsSync(archiveDir), false);
});

test('a database that does not answer is "error" with HTTP 503', (t) => {
  const { db, health } = setUp(t);
  db.close();
  const { httpStatus, body } = health.check();
  assert.equal(httpStatus, 503);
  assert.equal(body.status, 'error');
  assert.deepEqual(body.database, { ok: false });
});

test('the archive folder is probed at most every 5 minutes when fine, every 30 s when not', (t) => {
  const { archiveDir, clock, health } = setUp(t);
  const writes = [];
  const writeFileSync = fs.writeFileSync;
  fs.writeFileSync = (file, ...rest) => {
    if (String(file).startsWith(archiveDir)) writes.push(clock.t);
    return writeFileSync(file, ...rest);
  };
  t.after(() => (fs.writeFileSync = writeFileSync));

  health.check();
  clock.t += OK_TTL_MS - 1;
  health.check();
  assert.equal(writes.length, 1);
  clock.t += 1;
  health.check();
  assert.equal(writes.length, 2);

  // The folder goes away: noticed at the next probe, then rechecked sooner.
  fs.rmSync(archiveDir, { recursive: true });
  clock.t += OK_TTL_MS;
  assert.equal(health.check().body.archive.writable, false);
  fs.mkdirSync(archiveDir);
  clock.t += FAIL_TTL_MS;
  assert.equal(health.check().body.archive.writable, true, 'back within 30 s');
});

test('startup creates the archive folder only inside a folder that exists', (t) => {
  const dir = tempDir(t);
  assert.equal(prepareArchiveDir(path.join(dir, 'archive')), true);
  assert.ok(fs.statSync(path.join(dir, 'archive')).isDirectory());
  // e.g. Google Drive is not installed, so "My Drive" is missing.
  assert.equal(prepareArchiveDir(path.join(dir, 'My Drive', 'e-Prescription')), false);
  assert.equal(fs.existsSync(path.join(dir, 'My Drive')), false);
});
