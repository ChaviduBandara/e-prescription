// Runs the existing server (server.js) inside the app: start, stop and
// restart it with the app's settings. Before starting it checks the port,
// so the app never runs next to another server, such as the PowerShell
// Windows-service install (deploy/install.ps1).
'use strict';

const fs = require('fs');
const http = require('http');
const net = require('net');
const { loadSecret } = require('../src/auth');
const { getOpenSession } = require('../src/sessions');

const STOP_TIMEOUT_MS = 10_000;

class PortInUseError extends Error {
  constructor(port, kind) {
    super(portInUseMessage(port, kind));
    this.name = 'PortInUseError';
    this.kind = kind;
    this.port = port;
  }
}

function portInUseMessage(port, kind) {
  if (kind === 'e-prescription') {
    return (
      `Port ${port} is already used by another e-Prescription server, probably the e-Prescription Windows service. ` +
      'Use one or the other, never both: either stop the service (run deploy\\uninstall.ps1 as administrator, ' +
      'or Stop-Service e-prescription) and then start this app again, or quit this app and keep using the service.'
    );
  }
  return (
    `Port ${port} is already used by another program, so the e-Prescription server cannot start. ` +
    'Close that program (or restart the PC), then choose Try again.'
  );
}

// GET http://127.0.0.1:<port>/health -> the JSON, or null.
function fetchHealth(port, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/health', timeout: timeoutMs }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
        if (body.length > 10_000) req.destroy();
      });
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch {
          resolve(null);
        }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  });
}

// -> 'free' | 'e-prescription' | 'other'. Binds the port the way the server
// does (all addresses) and lets it go at once.
async function portStatus(port) {
  const free = await new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, () => probe.close(() => resolve(true)));
  });
  if (free) return 'free';
  const health = await fetchHealth(port);
  return health && typeof health.version === 'string' && health.database ? 'e-prescription' : 'other';
}

// `startServer` is server.js start(); `onSessionChange(open)` is told when a
// clinic session opens or ends, including one already open at start (and
// false when the server stops). `onSessionEnded()` only when the pharmacist
// ends a session. `onDoctorConnect` and `desktop` go to the server as is.
function createServerHost({
  dataDir,
  startServer = require('../server').start,
  onSessionChange = () => {},
  onSessionEnded = () => {},
  onDoctorConnect = () => {},
  desktop = null
}) {
  let server = null;

  async function start(settings) {
    if (server) throw new Error('The server is already running.');
    const kind = await portStatus(settings.port);
    if (kind !== 'free') throw new PortInUseError(settings.port, kind);
    fs.mkdirSync(dataDir, { recursive: true });
    try {
      server = await startServer({
        port: settings.port,
        dataDir,
        archiveDir: settings.archiveDir,
        clinicName: settings.clinicName,
        pins: settings.pins,
        // Always the app's own secret file, never a SESSION_SECRET from the
        // environment, so a PIN change can log every device out.
        sessionSecret: loadSecret(dataDir, ''),
        onSessionChange: (open) => {
          onSessionChange(open);
          if (!open) onSessionEnded();
        },
        onDoctorConnect,
        desktop
      });
    } catch (err) {
      // Taken between the check and the start.
      if (err.code === 'EADDRINUSE') throw new PortInUseError(settings.port, await portStatus(settings.port));
      throw err;
    }
    onSessionChange(Boolean(getOpenSession(server.db)));
    console.log(`e-Prescription server listening on port ${server.port}`);
    return server;
  }

  // Closes connections, lets a PDF being written finish, closes the
  // database. -> true if it closed cleanly within the time limit.
  async function stop(timeoutMs = STOP_TIMEOUT_MS) {
    if (!server) return true;
    const closing = server;
    server = null;
    onSessionChange(false);
    let timer;
    const timedOut = new Promise((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    try {
      const clean = await Promise.race([closing.close().then(() => true), timedOut]);
      console.log(clean ? 'Server shut down cleanly.' : 'Server shutdown took too long.');
      return clean;
    } catch (err) {
      console.error('Server shutdown failed:', err.message);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function restart(settings) {
    await stop();
    return start(settings);
  }

  return { start, stop, restart, current: () => server };
}

module.exports = { createServerHost, portStatus, portInUseMessage, fetchHealth, PortInUseError };
