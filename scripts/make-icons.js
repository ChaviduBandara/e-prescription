// Generates the desktop app's icons: electron/assets/icon.png (256x256,
// window and installer) and tray.png (32x32, system tray). A white cross
// on a blue rounded square. Run once with `node scripts/make-icons.js`; the
// output is committed, so nothing is fetched from the internet.
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const BLUE = [0x0b, 0x6b, 0xcb];
const WHITE = [0xff, 0xff, 0xff];
const SUPERSAMPLE = 4;

// Colour of point (x, y) in a unit square, or null for transparent.
function shade(x, y) {
  const r = 0.2; // corner radius
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) return null;
  const arm = 0.13; // half the cross bar's width
  const reach = 0.32; // half the cross's length
  const inCross =
    (Math.abs(x - 0.5) < arm && Math.abs(y - 0.5) < reach) || (Math.abs(y - 0.5) < arm && Math.abs(x - 0.5) < reach);
  return inCross ? WHITE : BLUE;
}

function render(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let py = 0; py < size; py++) {
    const row = py * (size * 4 + 1);
    for (let px = 0; px < size; px++) {
      let red = 0;
      let green = 0;
      let blue = 0;
      let alpha = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const colour = shade((px + (sx + 0.5) / SUPERSAMPLE) / size, (py + (sy + 0.5) / SUPERSAMPLE) / size);
          if (!colour) continue;
          red += colour[0];
          green += colour[1];
          blue += colour[2];
          alpha += 1;
        }
      }
      const at = row + 1 + px * 4;
      if (alpha) {
        raw[at] = Math.round(red / alpha);
        raw[at + 1] = Math.round(green / alpha);
        raw[at + 2] = Math.round(blue / alpha);
        raw[at + 3] = Math.round((255 * alpha) / SUPERSAMPLE ** 2);
      }
    }
  }
  return png(size, raw);
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8); // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const out = path.join(__dirname, '..', 'electron', 'assets');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon.png'), render(256));
fs.writeFileSync(path.join(out, 'tray.png'), render(32));
console.log(`wrote icon.png and tray.png to ${out}`);
