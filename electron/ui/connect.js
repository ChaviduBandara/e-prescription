// "Connect doctor's iPad": a QR code of the doctor-screen address, with the
// same address as text. The QR code holds only that URL (never a PIN or a
// login). It hides after 2 minutes, or as soon as a doctor screen connects.
const api = window.ePrescription;
const $ = (id) => document.getElementById(id);
const QUIET_ZONE = 4; // modules of white around the code, as the standard asks

let hideTimer = null;

function draw(modules) {
  const canvas = $('connect-qr');
  const size = modules.length + QUIET_ZONE * 2;
  const scale = Math.floor(canvas.width / size);
  const offset = Math.floor((canvas.width - size * scale) / 2) + QUIET_ZONE * scale;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  modules.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) if (row[c] === '1') ctx.fillRect(offset + c * scale, offset + r * scale, scale, scale);
  });
}

function hideQr(message) {
  clearTimeout(hideTimer);
  $('connect-qr-box').hidden = true;
  $('connect-hidden').hidden = false;
  $('connect-hidden-text').textContent = message;
}

async function showQr(address, timeoutMs) {
  const qr = await api.getQr(address);
  if (!qr) return;
  draw(qr.modules);
  $('connect-url').textContent = qr.url;
  $('connect-hidden').hidden = true;
  $('connect-qr-box').hidden = false;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => hideQr('The QR code was hidden after 2 minutes.'), timeoutMs);
}

const { running, connect } = await api.getState();
let chosen = connect.chosen;

if (!running || connect.addresses.length === 0) {
  $('connect-none').textContent = running
    ? 'This PC is not connected to a network. Connect it to the clinic WiFi, then open this window again.'
    : 'The server is not running, so the iPad cannot connect yet.';
  $('connect-none').hidden = false;
} else {
  $('connect-some').hidden = false;
  if (connect.addresses.length > 1) {
    $('connect-choice').hidden = false;
    $('connect-addresses').replaceChildren(
      ...connect.addresses.map(({ name, address }) => {
        const label = document.createElement('label');
        label.className = 'choice__item';
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'address';
        radio.value = address;
        radio.checked = address === chosen;
        radio.addEventListener('change', () => {
          chosen = address;
          showQr(chosen, connect.qrTimeoutMs);
        });
        label.append(radio, ` ${address} (${name})`);
        return label;
      })
    );
  }
  await showQr(chosen, connect.qrTimeoutMs);
  api.onDoctorConnected(() => hideQr("The doctor's iPad is connected."));
  $('connect-show-again').addEventListener('click', () => showQr(chosen, connect.qrTimeoutMs));
}
$('connect-close').addEventListener('click', () => api.close());
