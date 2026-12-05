// Checks the settings the server will run with and prints them as JSON, for
// deploy/install.ps1. Run it the way the service runs the server, so it
// reads .env exactly as the server does:
//
//   node --env-file=.env scripts/check-config.js
//
// Never prints the PINs or the session secret.
'use strict';

const fs = require('fs');
const path = require('path');
const { pinProblems } = require('../src/auth');

// -> { ok, port, dataDir, archiveDir, clinicName, doctorPinSet,
//      pharmacyPinSet, problems, warnings }.
// Problems stop the install; warnings are shown.
function checkConfig(config, env) {
  const problems = [...pinProblems({ doctor: config.DOCTOR_PIN, pharmacy: config.PHARMACY_PIN })];
  const warnings = [];

  if (config.DEVELOPMENT) problems.push('NODE_ENV is "development", which allows the default PINs. Set NODE_ENV=production.');
  if (env.PORT !== undefined && env.PORT !== '' && !/^\d+$/.test(env.PORT.trim())) problems.push(`PORT must be a number, not "${env.PORT}".`);
  if (!(config.PORT >= 1 && config.PORT <= 65535)) problems.push('PORT must be between 1 and 65535.');
  for (const [name, value] of [['DATA_DIR', config.DATA_DIR], ['ARCHIVE_DIR', config.ARCHIVE_DIR]]) {
    // e.g. ARCHIVE_DIR="C:\new folder": inside double quotes "\n" becomes a line break.
    if (/[\u0000-\u001f]/.test(value)) problems.push(`${name} contains a line break or tab. Remove the quotes around the path in .env.`);
    else if (!path.isAbsolute(value)) problems.push(`${name} must be a full path such as C:\\..., not "${value}".`);
  }

  if (!env.ARCHIVE_DIR) {
    warnings.push('ARCHIVE_DIR is not set: session PDFs go to the data folder, not to Google Drive.');
  } else if (!fs.existsSync(path.dirname(config.ARCHIVE_DIR))) {
    warnings.push(`The folder that should hold ARCHIVE_DIR does not exist yet: ${path.dirname(config.ARCHIVE_DIR)}. Is Google Drive for Desktop installed and signed in?`);
  }

  return {
    ok: problems.length === 0,
    port: config.PORT,
    dataDir: config.DATA_DIR,
    archiveDir: config.ARCHIVE_DIR,
    clinicName: config.CLINIC_NAME,
    doctorPinSet: Boolean(config.DOCTOR_PIN),
    pharmacyPinSet: Boolean(config.PHARMACY_PIN),
    problems,
    warnings
  };
}

if (require.main === module) {
  process.stdout.write(`${JSON.stringify(checkConfig(require('../src/config'), process.env), null, 2)}\n`);
}

module.exports = { checkConfig };

// this is a test commit
