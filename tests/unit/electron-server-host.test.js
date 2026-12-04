// Running the server inside the desktop app (electron/server-host.js):
// the port check that keeps the app from running next to the Windows
// service, and start/stop/restart around the real server.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');
const { createServerHost, portStatus, PortInUseError } = require('../../electron/server-host');
const { tempDir } = require('../helpers');

const PINS = { doctor: '1111', pharmacy: '2222' };

function listen(server) {
  return new Promise((resolve) => server.listen(0, () => resolve(server.address().port)));
}
const close = (server) => new Promise((resolve) => server.close(resolve));

test('portStatus: free, another e-Prescription server, or another program', async (t) => {
  const freeProbe = net.createServer();
  const freePort = await listen(freeProbe);
  await close(freeProbe);
  assert.equal(await portStatus(freePort), 'free');

  const service = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ status: 'ok', version: '1.0.0', uptimeSeconds: 5, database: { ok: true }, archive: { writable: true } }));
  });
  const servicePort = await listen(service);
  t.after(() => close(service));
  assert.equal(await portStatus(servicePort), 'e-prescription');

  const other = http.createServer((req, res) => res.end('<html>some other program</html>'));
  const otherPort = await listen(other);
  t.after(() => close(other));
  assert.equal(await portStatus(otherPort), 'other');
});

test('start refuses a busy port with a message naming what to stop', async (t) => {
  const service = http.createServer((req, res) => res.end(JSON.stringify({ version: '1.0.0', database: { ok: true } })));
  const port = await listen(service);
  t.after(() => close(service));
  const dataDir = path.join(tempDir(t), 'data');
  const host = createServerHost({ dataDir });
  await assert.rejects(host.start({ port, archiveDir: path.join(dataDir, 'archive'), clinicName: 'Test Clinic', pins: PINS }), (err) => {
    assert.ok(err instanceof PortInUseError);
    assert.match(err.message, /probably the e-Prescription Windows service/);
    assert.match(err.message, /Stop-Service e-prescription/);
    return true;
  });
  assert.equal(host.current(), null);
  assert.equal(fs.existsSync(path.join(dataDir, 'e-prescription.db')), false, 'no database opened');
});

test('start, restart and stop the real server; the session callback follows', async (t) => {
  const dataDir = path.join(tempDir(t), 'data');
  const changes = [];
  const host = createServerHost({ dataDir, onSessionChange: (open) => changes.push(open) });
  const settings = { port: 0, archiveDir: path.join(dataDir, 'archive'), clinicName: 'Test Clinic', pins: PINS };
  const first = await host.start(settings);
  t.after(() => host.stop());
  assert.equal((await fetch(`http://localhost:${first.port}/health`)).status, 200);
  assert.deepEqual(changes, [false], 'no session open at start');
  assert.equal(fs.existsSync(path.join(dataDir, 'session-secret')), true, "the app's own login secret");

  const second = await host.restart(settings);
  assert.notEqual(second, first);
  assert.equal(await host.stop(), true, 'closed cleanly');
  assert.equal(host.current(), null);
  assert.equal(await host.stop(), true, 'stopping twice is fine');
});
