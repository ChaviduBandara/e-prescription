// What the desktop app's windows may load (electron/security.js).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { isAllowedUrl, isUiUrl, webPreferences, UI_DIR } = require('../../electron/security');

const PORT = 3000;
const ui = (name) => pathToFileURL(path.join(UI_DIR, name)).href;

test('the app server on localhost and the app\'s own pages are allowed', () => {
  for (const url of [
    'http://localhost:3000/pharmacy/',
    'http://127.0.0.1:3000/doctor/',
    'http://localhost:3000/health',
    ui('setup.html'),
    `${ui('setup.html')}?mode=settings`,
    ui('connect.html')
  ]) {
    assert.equal(isAllowedUrl(url, PORT), true, url);
  }
});

test('everything else is refused', () => {
  for (const url of [
    'https://localhost:3000/pharmacy/',
    'http://localhost:3001/pharmacy/',
    'http://localhost/pharmacy/',
    'http://192.168.1.20:3000/pharmacy/',
    'http://example.com/',
    'http://localhost.example.com:3000/',
    'http://user:pass@localhost:3000/',
    'javascript:alert(1)',
    'data:text/html,<p>x</p>',
    'about:blank',
    pathToFileURL(path.join(UI_DIR, '..', 'main.js')).href,
    pathToFileURL(path.join(UI_DIR, '..', '..', 'public', 'pharmacy', 'index.html')).href,
    pathToFileURL(path.join(UI_DIR, 'setup.js')).href,
    'file:///C:/Windows/win.ini',
    'not a url'
  ]) {
    assert.equal(isAllowedUrl(url, PORT), false, url);
  }
});

test('isUiUrl is only the ui folder', () => {
  assert.equal(isUiUrl(ui('error.html')), true);
  assert.equal(isUiUrl('http://localhost:3000/pharmacy/'), false);
});

test('windows run sandboxed, isolated and without Node.js', () => {
  assert.deepEqual(webPreferences(), {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webviewTag: false,
    spellcheck: false
  });
  assert.equal(webPreferences('preload.js').preload, 'preload.js');
});
