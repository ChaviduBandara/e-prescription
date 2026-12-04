// What the app's windows may load. The pharmacy window shows this app's own
// server on localhost; the setup, Settings and connect windows are local
// files in electron/ui/. Anything else (other sites, other ports, other
// files, javascript:, data:) is refused, and no window may open another.
'use strict';

const path = require('path');
const { fileURLToPath } = require('url');

const UI_DIR = path.join(__dirname, 'ui');

// The app's own pages in electron/ui/.
function isUiUrl(url, uiDir = UI_DIR) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'file:' || !parsed.pathname.endsWith('.html')) return false;
  const relative = path.relative(uiDir, fileURLToPath(parsed));
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
}

// This app's server: http on localhost or 127.0.0.1, on its own port.
function isServerUrl(url, port) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
    parsed.port === String(port) &&
    !parsed.username &&
    !parsed.password
  );
}

const isAllowedUrl = (url, port, uiDir = UI_DIR) => isServerUrl(url, port) || isUiUrl(url, uiDir);

// Every window's webPreferences. The pharmacy window gets no preload.
function webPreferences(preload) {
  return {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webviewTag: false,
    spellcheck: false,
    ...(preload ? { preload } : {})
  };
}

// Applied to every web page the app creates (app 'web-contents-created').
// `getPort` returns the server's port now, so a port change takes effect.
function guardContents(contents, getPort) {
  const refuse = (event, url) => {
    if (!isAllowedUrl(url, getPort())) {
      event.preventDefault();
      console.warn('blocked navigation to an outside page');
    }
  };
  contents.on('will-navigate', refuse);
  contents.on('will-redirect', refuse);
  contents.on('will-frame-navigate', (event) => {
    if (!isAllowedUrl(event.url, getPort())) event.preventDefault();
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

// No camera, microphone, notifications, location and so on.
function denyPermissions(session) {
  session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.setPermissionCheckHandler(() => false);
}

module.exports = { isUiUrl, isServerUrl, isAllowedUrl, webPreferences, guardContents, denyPermissions, UI_DIR };
