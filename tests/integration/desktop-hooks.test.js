// Server options the desktop app (electron/) relies on: its own session
// secret, being told when a session opens or ends (to keep the PC awake),
// and a port clash that leaves the database closed.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const net = require('net');
const path = require('path');
const { io } = require('socket.io-client');
const { start } = require('../../server');
const { tempDir } = require('../helpers');

const PINS = { doctor: '1111', pharmacy: '2222' };

async function cookie(base, role) {
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role, pin: PINS[role] })
  });
  return res.headers.get('set-cookie').split(';')[0];
}

function connect(base, role, cookieValue) {
  const socket = io(base, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { role }, extraHeaders: { cookie: cookieValue } });
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

const emit = (socket, event, payload) => new Promise((resolve) => socket.emit(event, payload, resolve));

test('onSessionChange is told when a session starts and when it ends', async (t) => {
  const dataDir = path.join(tempDir(t), 'data');
  const changes = [];
  const server = await start({
    port: 0,
    dataDir,
    archiveDir: path.join(dataDir, 'archive'),
    pins: PINS,
    onSessionChange: (open) => changes.push(open)
  });
  const base = `http://localhost:${server.port}`;
  const doctor = await connect(base, 'doctor', await cookie(base, 'doctor'));
  const pharmacy = await connect(base, 'pharmacy', await cookie(base, 'pharmacy'));
  try {
    const started = await emit(doctor, 'session:start', {});
    assert.equal(started.ok, true);
    // Starting again while open is not a new session.
    await emit(doctor, 'session:start', {});
    assert.deepEqual(changes, [true]);
    const ended = await emit(pharmacy, 'session:end', { sessionId: started.session.id });
    assert.equal(ended.ok, true, JSON.stringify(ended));
    assert.deepEqual(changes, [true, false]);
  } finally {
    doctor.disconnect();
    pharmacy.disconnect();
    await server.close();
  }
});

test('a failing onSessionChange never breaks starting a session', async (t) => {
  const dataDir = path.join(tempDir(t), 'data');
  const server = await start({
    port: 0,
    dataDir,
    archiveDir: path.join(dataDir, 'archive'),
    pins: PINS,
    onSessionChange: () => {
      throw new Error('listener broke');
    }
  });
  const base = `http://localhost:${server.port}`;
  const doctor = await connect(base, 'doctor', await cookie(base, 'doctor'));
  try {
    const started = await emit(doctor, 'session:start', {});
    assert.equal(started.ok, true);
  } finally {
    doctor.disconnect();
    await server.close();
  }
});

test('sessionSecret, when given, signs logins instead of the secret file', async (t) => {
  const dataDir = path.join(tempDir(t), 'data');
  const options = { port: 0, dataDir, archiveDir: path.join(dataDir, 'archive'), pins: PINS };
  const first = await start({ ...options, sessionSecret: 'test-secret-one' });
  const base1 = `http://localhost:${first.port}`;
  const loginCookie = await cookie(base1, 'pharmacy');
  const ok = await fetch(`${base1}/api/session/current`, { headers: { cookie: loginCookie } });
  assert.equal(ok.status, 200);
  await first.close();
  assert.equal(fs.existsSync(path.join(dataDir, 'session-secret')), false, 'no secret file is written');

  // Same PINs, new secret: the old login no longer works (lost-tablet procedure).
  const second = await start({ ...options, sessionSecret: 'test-secret-two' });
  try {
    const res = await fetch(`http://localhost:${second.port}/api/session/current`, { headers: { cookie: loginCookie } });
    assert.equal(res.status, 401);
  } finally {
    await second.close();
  }
});

test('a port clash rejects start() and leaves the database closed', async (t) => {
  const blocker = net.createServer();
  await new Promise((resolve) => blocker.listen(0, resolve));
  t.after(() => new Promise((resolve) => blocker.close(resolve)));
  const dataDir = path.join(tempDir(t), 'data');
  await assert.rejects(
    start({ port: blocker.address().port, dataDir, archiveDir: path.join(dataDir, 'archive'), pins: PINS }),
    { code: 'EADDRINUSE' }
  );
  // On Windows an open database file cannot be renamed.
  const file = path.join(dataDir, 'e-prescription.db');
  assert.equal(fs.existsSync(file), true);
  fs.renameSync(file, `${file}.moved`);
});

// Resolves with the next `event` on `socket`.
const next = (socket, event) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event}`)), 2000);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

test('doctor presence: the pharmacy screen hears connect and disconnect; onDoctorConnect gets the address used', async (t) => {
  const dataDir = path.join(tempDir(t), 'data');
  const hosts = [];
  const server = await start({ port: 0, dataDir, archiveDir: path.join(dataDir, 'archive'), pins: PINS, onDoctorConnect: (h) => hosts.push(h) });
  const base = `http://127.0.0.1:${server.port}`;
  const pharmacyCookie = await cookie(base, 'pharmacy');
  const doctorCookie = await cookie(base, 'doctor');
  const sockets = [];
  try {
    // On connect the pharmacy screen is told the current state.
    const pharmacy = io(base, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { role: 'pharmacy' }, extraHeaders: { cookie: pharmacyCookie } });
    sockets.push(pharmacy);
    assert.deepEqual(await next(pharmacy, 'presence:doctor'), { connected: false });

    const connected = next(pharmacy, 'presence:doctor');
    const doctor = await connect(base, 'doctor', doctorCookie);
    sockets.push(doctor);
    assert.deepEqual(await connected, { connected: true });
    assert.deepEqual(hosts, ['127.0.0.1']);

    // A second doctor screen (a reload) changes nothing; presence ends with the last one.
    const doctor2 = await connect(base, 'doctor', doctorCookie);
    sockets.push(doctor2);
    doctor.disconnect();
    const gone = next(pharmacy, 'presence:doctor');
    doctor2.disconnect();
    assert.deepEqual(await gone, { connected: false });
    // The service install has no desktop app: no desktop status is sent.
    let desktopStatus = null;
    pharmacy.on('desktop:status', (s) => (desktopStatus = s));
    const ack = await emit(pharmacy, 'desktop:open-connect', {});
    assert.equal(ack.ok, false);
    assert.equal(desktopStatus, null);
  } finally {
    sockets.forEach((s) => s.disconnect());
    await server.close();
  }
});

test('desktop app: the pharmacy screen gets the address status and may open the QR code; the doctor may not', async (t) => {
  const dataDir = path.join(tempDir(t), 'data');
  let status = { addressChanged: false };
  let opened = 0;
  const desktop = { getStatus: () => status, openConnect: () => (opened += 1) };
  const server = await start({ port: 0, dataDir, archiveDir: path.join(dataDir, 'archive'), pins: PINS, desktop });
  const base = `http://localhost:${server.port}`;
  const sockets = [];
  try {
    const pharmacy = io(base, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { role: 'pharmacy' }, extraHeaders: { cookie: await cookie(base, 'pharmacy') } });
    sockets.push(pharmacy);
    assert.deepEqual(await next(pharmacy, 'desktop:status'), { addressChanged: false });
    const doctor = await connect(base, 'doctor', await cookie(base, 'doctor'));
    sockets.push(doctor);
    let doctorHeard = false;
    doctor.on('desktop:status', () => (doctorHeard = true));

    status = { addressChanged: true };
    const pushed = next(pharmacy, 'desktop:status');
    server.pushDesktopStatus();
    assert.deepEqual(await pushed, { addressChanged: true });

    assert.equal((await emit(pharmacy, 'desktop:open-connect', {})).ok, true);
    assert.equal((await emit(doctor, 'desktop:open-connect', {})).ok, false);
    assert.equal(opened, 1);
    assert.equal(doctorHeard, false, 'only pharmacy screens get desktop status');
  } finally {
    sockets.forEach((s) => s.disconnect());
    await server.close();
  }
});
