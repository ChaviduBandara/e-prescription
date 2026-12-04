// The QR code for "Connect doctor's iPad", as rows of modules ("1" dark,
// "0" light) for the page to draw. It encodes only the doctor-screen URL:
// never a PIN or a login token.
'use strict';

const qrcode = require('qrcode-generator');

function qrModules(text) {
  const qr = qrcode(0, 'M'); // smallest version that fits, medium error correction
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  const rows = [];
  for (let r = 0; r < size; r++) {
    let row = '';
    for (let c = 0; c < size; c++) row += qr.isDark(r, c) ? '1' : '0';
    rows.push(row);
  }
  return rows;
}

module.exports = { qrModules };
