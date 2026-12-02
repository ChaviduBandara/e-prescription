'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const path = require('path');
const { startTestServer } = require('./server-harness');

test('GET /health returns 200 with status ok, version, uptime, database and archive folder, and needs no login', async (t) => {
  const { base } = await startTestServer(t);
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.json();
  assert.deepEqual(Object.keys(body).sort(), ['archive', 'database', 'status', 'uptimeSeconds', 'version']);
  assert.equal(body.status, 'ok');
  assert.equal(body.version, require('../../package.json').version);
  assert.ok(Number.isInteger(body.uptimeSeconds) && body.uptimeSeconds >= 0);
  assert.deepEqual(body.database, { ok: true });
  assert.deepEqual(body.archive, { writable: true });
});

test('GET /health says "degraded" when the archive folder cannot be used', async (t) => {
  const missing = path.join(os.tmpdir(), `e-prescription-no-such-${process.pid}`, 'My Drive', 'e-Prescription');
  const { base } = await startTestServer(t, { archiveDir: missing });
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'degraded');
  assert.deepEqual(body.archive, { writable: false });
  assert.doesNotMatch(JSON.stringify(body), /e-prescription-no-such/, 'no paths in the answer');
});

test('browser libraries are served locally from /vendor/', async (t) => {
  const { base } = await startTestServer(t);
  for (const file of ['socket.io.min.js', 'signature_pad.umd.min.js']) {
    const res = await fetch(`${base}/vendor/${file}`);
    assert.equal(res.status, 200, `${file} should be served`);
    assert.match(res.headers.get('content-type'), /javascript/);
  }
});
