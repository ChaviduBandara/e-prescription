// Phase 8c: where the pharmacy window opens (electron/window-state.js).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fitInside, initialBounds, loadWindowState, saveWindowState } = require('../../electron/window-state');
const { tempDir } = require('../helpers');

// A 1366x768 PC with a 40 px taskbar at the bottom.
const SMALL_PC = { x: 0, y: 0, width: 1366, height: 728 };
const inside = (b, area) =>
  b.x >= area.x && b.y >= area.y && b.x + b.width <= area.x + area.width && b.y + b.height <= area.y + area.height;

test('a 1366x768 window plus title bar is fitted above the taskbar of a 1366x768 PC', () => {
  const fitted = fitInside({ x: 0, y: 0, width: 1366, height: 800 }, SMALL_PC);
  assert.deepEqual(fitted, { x: 0, y: 0, width: 1366, height: 728 });
  assert.ok(inside(fitted, SMALL_PC));
});

test('a window left on a monitor that is gone, or off any edge, comes back inside', () => {
  for (const lost of [
    { x: -1920, y: 100, width: 1200, height: 700 }, // a monitor to the left, unplugged
    { x: 3000, y: 2000, width: 1000, height: 600 }, // far right and below
    { x: 600, y: -300, width: 1000, height: 600 }, // title bar above the screen
    { x: 100, y: 100, width: 4000, height: 3000 } // bigger than the screen
  ]) {
    assert.ok(inside(fitInside(lost, SMALL_PC), SMALL_PC), JSON.stringify(lost));
  }
  // A work area that does not start at 0,0 (taskbar at the top or left).
  const area = { x: 60, y: 40, width: 1860, height: 1040 };
  assert.deepEqual(fitInside({ x: 0, y: 0, width: 900, height: 600 }, area), { x: 60, y: 40, width: 900, height: 600 });
});

test('a remembered size that fits is kept exactly; a tiny one is made usable', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  assert.deepEqual(fitInside({ x: 200, y: 100, width: 1000, height: 700 }, area), { x: 200, y: 100, width: 1000, height: 700 });
  assert.deepEqual(fitInside({ x: 10, y: 10, width: 50, height: 40 }, area), { x: 10, y: 10, width: 800, height: 600 });
  // On a screen smaller than that minimum, the screen wins.
  assert.deepEqual(fitInside({ x: 0, y: 0, width: 50, height: 40 }, { x: 0, y: 0, width: 700, height: 500 }), { x: 0, y: 0, width: 700, height: 500 });
});

test('with nothing remembered: 1366x768 in the middle, or the whole work area on a small screen', () => {
  const big = { x: 0, y: 0, width: 1920, height: 1040 };
  assert.deepEqual(initialBounds(null, big), { x: 277, y: 136, width: 1366, height: 768 });
  assert.deepEqual(initialBounds({ bounds: null, maximized: true }, SMALL_PC), SMALL_PC);
  assert.deepEqual(initialBounds({ bounds: { x: 'a' } }, SMALL_PC), SMALL_PC, 'damaged bounds are ignored');
  assert.deepEqual(initialBounds({ bounds: { x: 5000, y: 5000, width: 900, height: 600 } }, SMALL_PC), { x: 466, y: 128, width: 900, height: 600 });
});

test('the window state is saved and loaded; missing or damaged means maximized', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'window-state.json');
  assert.deepEqual(loadWindowState(file), { bounds: null, maximized: true });

  const bounds = { x: 100, y: 80, width: 1000, height: 700 };
  assert.equal(saveWindowState(file, { bounds, maximized: false }), true);
  assert.deepEqual(loadWindowState(file), { bounds, maximized: false });
  assert.deepEqual(fs.readdirSync(dir), ['window-state.json'], 'no temp file left');

  fs.writeFileSync(file, '{ not json');
  assert.deepEqual(loadWindowState(file), { bounds: null, maximized: true });
  fs.writeFileSync(file, JSON.stringify({ bounds: { x: 1 }, maximized: false }));
  assert.deepEqual(loadWindowState(file), { bounds: null, maximized: false });
});

test('saving never throws, even into a folder that does not exist', (t) => {
  const file = path.join(tempDir(t), 'missing', 'window-state.json');
  const warn = t.mock.method(console, 'warn', () => {});
  assert.equal(saveWindowState(file, { bounds: { x: 0, y: 0, width: 900, height: 600 }, maximized: true }), false);
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(saveWindowState(file, { bounds: null, maximized: true }), false, 'nothing to save');
});

test('the app\'s own windows fit above the taskbar of a 1366x768 PC; the page scrolls instead', () => {
  const { fitUiWindow, TITLE_BAR_ROOM } = require('../../electron/window-state');
  // Setup (620x820) and Settings (620x920) as electron/main.js asks for them.
  assert.deepEqual(fitUiWindow({ width: 620, height: 820 }, SMALL_PC), { width: 620, height: 728 - TITLE_BAR_ROOM });
  assert.deepEqual(fitUiWindow({ width: 620, height: 920 }, SMALL_PC), { width: 620, height: 728 - TITLE_BAR_ROOM });
  // Small enough already: unchanged.
  assert.deepEqual(fitUiWindow({ width: 620, height: 560 }, SMALL_PC), { width: 620, height: 560 });
  // Content plus title bar is inside the work area.
  const { height } = fitUiWindow({ width: 620, height: 920 }, SMALL_PC);
  assert.ok(height + TITLE_BAR_ROOM <= SMALL_PC.height);
});
