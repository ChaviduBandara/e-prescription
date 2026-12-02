// GET /health: is the server fit for a clinic day? Shown as a status line on
// the pharmacy screen and used by the install script and the e2e runner.
//
// - status "ok": database and archive folder both fine.
// - status "degraded" (HTTP 200): prescriptions still flow, but session
//   PDFs cannot be written to the archive folder (e.g. Google Drive's
//   folder is gone). Nothing is lost; the archiver retries.
// - status "error" (HTTP 503): the database does not answer.
//
// No paths, PINs or patient data: the endpoint needs no login.
'use strict';

const fs = require('fs');
const path = require('path');
const { version } = require('../package.json');

// The archive folder is a Google Drive sync folder, so it is not written to
// on every request: a good result is reused for 5 minutes, a bad one for
// 30 seconds (so a fix shows up quickly).
const OK_TTL_MS = 5 * 60 * 1000;
const FAIL_TTL_MS = 30 * 1000;

function createHealth({ db, archiveDir, now = Date.now, startedAt = now() }) {
  let probe = null; // { writable, at }

  function databaseOk() {
    try {
      db.prepare('SELECT COUNT(*) AS n FROM sessions').get();
      return true;
    } catch {
      return false;
    }
  }

  // Writes and removes a tiny hidden file. Does not create the folder: a
  // missing archive folder is a problem to report, not to hide.
  function archiveWritable() {
    const t = now();
    if (probe && t - probe.at < (probe.writable ? OK_TTL_MS : FAIL_TTL_MS)) return probe.writable;
    const file = path.join(archiveDir, `.health-check-${process.pid}.tmp`);
    let writable = false;
    try {
      if (fs.statSync(archiveDir).isDirectory()) {
        fs.writeFileSync(file, 'ok');
        writable = true;
      }
    } catch {
      writable = false;
    } finally {
      fs.rmSync(file, { force: true });
    }
    probe = { writable, at: t };
    return writable;
  }

  function check() {
    const database = { ok: databaseOk() };
    const archive = { writable: archiveWritable() };
    const status = !database.ok ? 'error' : archive.writable ? 'ok' : 'degraded';
    return {
      httpStatus: database.ok ? 200 : 503,
      body: { status, version, uptimeSeconds: Math.floor((now() - startedAt) / 1000), database, archive }
    };
  }

  return { check };
}

module.exports = { createHealth, OK_TTL_MS, FAIL_TTL_MS };
