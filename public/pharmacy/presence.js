// Doctor presence ("Doctor's iPad connected" / "not connected") and, in the
// desktop app only, the warning that this PC's address changed, with a
// button that opens the app's QR code window.

const CONNECTED = "Doctor's iPad connected";
const NOT_CONNECTED = "Doctor's iPad not connected";

export function startPresence(socket, { badge, warning, showQr }) {
  socket.on('presence:doctor', ({ connected }) => {
    badge.textContent = connected ? CONNECTED : NOT_CONNECTED;
    badge.classList.toggle('presence--on', connected);
    badge.hidden = false;
  });
  // Unknown while this screen itself is offline.
  socket.on('disconnect', () => {
    badge.hidden = true;
  });
  socket.on('desktop:status', ({ addressChanged }) => {
    warning.hidden = !addressChanged;
  });
  showQr.addEventListener('click', () => socket.emit('desktop:open-connect', {}, () => {}));
}
