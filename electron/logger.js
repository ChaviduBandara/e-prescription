// Copies console output to logs\app.log in the user-data folder, so there
// is something to read when support is called. Rotates at 5 MB (one old
// file kept). The server never logs PINs or patient data.
'use strict';

const fs = require('fs');
const path = require('path');
const util = require('util');

const MAX_BYTES = 5 * 1024 * 1024;

function startLogFile(logsDir) {
  fs.mkdirSync(logsDir, { recursive: true });
  const file = path.join(logsDir, 'app.log');

  function write(level, args) {
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, `${file}.1`);
      fs.appendFileSync(file, `${new Date().toISOString()} ${level} ${util.format(...args)}\n`);
    } catch {
      // Logging must never stop the app.
    }
  }

  for (const [method, level] of [['log', 'INFO'], ['warn', 'WARN'], ['error', 'ERROR']]) {
    const original = console[method].bind(console);
    console[method] = (...args) => {
      original(...args);
      write(level, args);
    };
  }
  return file;
}

module.exports = { startLogFile };
