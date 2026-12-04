// Choosing this PC's address for the doctor's iPad (electron/network.js)
// and the QR code that carries it (electron/qr.js).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const jsQR = require('jsqr');
const { lanAddresses, doctorUrl, addressChanged } = require('../../electron/network');
const { qrModules } = require('../../electron/qr');

const v4 = (address, internal = false) => ({ address, family: 'IPv4', internal });

test('virtual adapters, link-local, loopback and IPv6 are skipped', () => {
  const found = lanAddresses({
    'vEthernet (Default Switch)': [v4('172.29.32.1')],
    'vEthernet (WSL)': [v4('172.20.16.1')],
    'VMware Network Adapter VMnet1': [v4('192.168.144.1')],
    'VirtualBox Host-Only Network': [v4('192.168.56.1')],
    'Docker Desktop': [v4('10.0.75.1')],
    'NordVPN TAP-Windows Adapter': [v4('10.8.0.2')],
    Ethernet: [v4('169.254.10.20'), { address: 'fe80::1', family: 'IPv6', internal: false }],
    'Loopback Pseudo-Interface 1': [v4('127.0.0.1', true)],
    'Wi-Fi': [v4('192.168.8.148')]
  });
  assert.deepEqual(found, [{ name: 'Wi-Fi', address: '192.168.8.148' }]);
});

test('private LAN addresses are preferred; several are all offered', () => {
  const found = lanAddresses({ 'Wi-Fi': [v4('192.168.1.20')], Ethernet: [v4('10.1.2.3')], 'Ethernet 2': [v4('203.0.113.5')] });
  assert.deepEqual(found.map((f) => f.address), ['192.168.1.20', '10.1.2.3']);
  // Only public addresses: still offered rather than nothing.
  assert.deepEqual(lanAddresses({ Ethernet: [v4('203.0.113.5')] }).map((f) => f.address), ['203.0.113.5']);
  assert.deepEqual(lanAddresses({}), []);
});

test('addressChanged: only when the remembered address is gone', () => {
  const now = [{ name: 'Wi-Fi', address: '192.168.1.21' }];
  assert.equal(addressChanged('192.168.1.20', now), true);
  assert.equal(addressChanged('192.168.1.21', now), false);
  assert.equal(addressChanged('', now), false, 'never connected yet: no warning');
});

test('the QR code decodes to the doctor URL, and only that', () => {
  const url = doctorUrl('192.168.1.20', 3000);
  assert.equal(url, 'http://192.168.1.20:3000/doctor/');
  const modules = qrModules(url);
  // Draw it like the page does: 4 px per module, 4 modules of white margin.
  const scale = 4;
  const size = (modules.length + 8) * scale;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  modules.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] !== '1') continue;
      for (let y = 0; y < scale; y++) {
        for (let x = 0; x < scale; x++) {
          const at = ((r + 4) * scale + y) * size * 4 + ((c + 4) * scale + x) * 4;
          pixels.fill(0, at, at + 3);
        }
      }
    }
  });
  const decoded = jsQR(pixels, size, size);
  assert.equal(decoded.data, url);
  assert.doesNotMatch(decoded.data, /pin|token|rx_|[?#]/i);
});
