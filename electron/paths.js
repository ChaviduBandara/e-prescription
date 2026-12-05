// Where the desktop app keeps its files, never in the install folder, so
// reinstalling or updating the app never touches prescriptions:
// - settings.json in the roaming app-data folder (%APPDATA%\e-Prescription);
// - the data folder (database, handwriting images, session secret), the
//   logs and the backup record in the local one (%LOCALAPPDATA%\e-Prescription),
//   because a roaming profile can copy a live SQLite database at sign-out.
'use strict';

const path = require('path');

function appPaths(userData, localData) {
  return {
    userData,
    localData,
    settingsFile: path.join(userData, 'settings.json'),
    oldDataDir: path.join(userData, 'data'), // where Part A kept it; moved once
    dataDir: path.join(localData, 'data'),
    logsDir: path.join(localData, 'logs'),
    backupStateFile: path.join(localData, 'backup-state.json'),
    windowStateFile: path.join(localData, 'window-state.json') // the pharmacy window's size and place
  };
}

module.exports = { appPaths };
