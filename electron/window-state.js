// Where the pharmacy window opens. It opens maximized by default, so the
// whole screen, including the status line at the bottom, is always visible
// (a 1366x768 window plus its title bar does not fit above the taskbar of a
// 1366x768 PC). Its size, place and whether it was maximized are remembered
// in window-state.json (local app-data, per PC), but a restored window is
// always fitted inside the screen's work area, so a changed or unplugged
// monitor never leaves it off screen.
'use strict';

const fs = require('fs');

const DEFAULT_SIZE = { width: 1366, height: 768 };
const MIN_SIZE = { width: 800, height: 600 };

const isNumber = (n) => typeof n === 'number' && Number.isFinite(n);
const validBounds = (b) => Boolean(b) && ['x', 'y', 'width', 'height'].every((k) => isNumber(b[k])) && b.width > 0 && b.height > 0;

// The window's outer bounds (title bar included), moved and shrunk to lie
// inside `area` (screen.getPrimaryDisplay().workArea: the screen without
// the taskbar).
function fitInside(bounds, area) {
  const width = Math.round(Math.min(Math.max(bounds.width, Math.min(MIN_SIZE.width, area.width)), area.width));
  const height = Math.round(Math.min(Math.max(bounds.height, Math.min(MIN_SIZE.height, area.height)), area.height));
  const clamp = (value, low, high) => Math.round(Math.min(Math.max(value, low), high));
  return {
    x: clamp(bounds.x, area.x, area.x + area.width - width),
    y: clamp(bounds.y, area.y, area.y + area.height - height),
    width,
    height
  };
}

// The bounds for a new window: the remembered ones if any, else 1366x768
// in the middle of the screen. Always inside the work area.
function initialBounds(saved, area) {
  if (saved && validBounds(saved.bounds)) return fitInside(saved.bounds, area);
  const width = Math.min(DEFAULT_SIZE.width, area.width);
  const height = Math.min(DEFAULT_SIZE.height, area.height);
  return fitInside({ x: area.x + (area.width - width) / 2, y: area.y + (area.height - height) / 2, width, height }, area);
}

// The content size for one of the app's own windows (setup, Settings, QR,
// error): what the page asks for, but never taller or wider than the work
// area, leaving room for the title bar. Setup (820 px) and Settings (920 px)
// are taller than a 1366x768 PC's screen above the taskbar; a smaller
// window scrolls instead of putting the Save button off screen.
const TITLE_BAR_ROOM = 48;
function fitUiWindow({ width, height }, area) {
  return {
    width: Math.min(width, area.width),
    height: Math.max(200, Math.min(height, area.height - TITLE_BAR_ROOM))
  };
}

// -> { bounds | null, maximized }. No file, or a damaged one: maximized.
function loadWindowState(file) {
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { bounds: validBounds(saved.bounds) ? saved.bounds : null, maximized: saved.maximized !== false };
  } catch {
    return { bounds: null, maximized: true };
  }
}

// Never throws: losing the window's place must never stop the app.
function saveWindowState(file, { bounds, maximized }) {
  if (!validBounds(bounds)) return false;
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, `${JSON.stringify({ bounds, maximized: Boolean(maximized) }, null, 2)}\n`);
    fs.renameSync(tmp, file);
    return true;
  } catch (err) {
    console.warn(`Could not save the window position: ${err.message}`);
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      // a temp file left behind is harmless
    }
    return false;
  }
}

module.exports = { fitInside, initialBounds, fitUiWindow, loadWindowState, saveWindowState, DEFAULT_SIZE, MIN_SIZE, TITLE_BAR_ROOM };
