// Preload for the app's own pages (electron/ui/: setup, Settings, connect,
// error). Only these calls; no Node.js, no general IPC. The pharmacy window
// has no preload at all. The main process also checks that each call comes
// from one of these pages.
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('ePrescription', {
  getState: call('ui:get-state'),
  chooseFolder: call('ui:choose-folder'),
  saveSetup: call('ui:save-setup'),
  unlockSettings: call('ui:unlock-settings'),
  saveSettings: call('ui:save-settings'),
  getQr: call('ui:qr'),
  openConnect: call('ui:open-connect'),
  // The connect window hides the QR code when a doctor screen connects.
  onDoctorConnected: (callback) => ipcRenderer.on('ui:doctor-connected', () => callback()),
  retry: call('ui:retry'),
  quit: call('ui:quit'),
  close: call('ui:close')
});
