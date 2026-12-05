// First-run setup and Settings. Talks to the main process only through
// window.ePrescription (electron/preload-ui.js). The main process checks
// every value again and never sends a PIN back to this page.
const api = window.ePrescription;
const $ = (id) => document.getElementById(id);
const mode = new URLSearchParams(location.search).get('mode') === 'settings' ? 'settings' : 'setup';

function showProblems(list, problems) {
  list.replaceChildren(
    ...problems.map((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      return li;
    })
  );
  list.hidden = problems.length === 0;
  if (problems.length) list.scrollIntoView({ block: 'nearest' });
}

// Folder picker; the path can also be typed or pasted.
function wireChooser(button, input) {
  button.addEventListener('click', async () => {
    const chosen = await api.chooseFolder(input.value.trim());
    if (chosen) input.value = chosen;
  });
}

// "Last backup: 4 Dec 2026, 18:20" plus the last failure, if newer.
function describeBackup({ at, error, errorAt }) {
  const when = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const last = at ? `Last backup: ${when(at)}.` : 'No backup yet.';
  if (error && (!at || errorAt > at)) return `${last} The last backup FAILED (${when(errorAt)}): ${error}`;
  return `${last} Backups are made after every End Session (tray: Back up now).`;
}

function clearPins(...ids) {
  for (const id of ids) $(id).value = '';
}

async function startSetup(state) {
  $('setup').hidden = false;
  $('setup-clinic-name').value = state.defaultClinicName;
  $('setup-archive-dir').value = state.suggestedArchive;
  wireChooser($('setup-choose'), $('setup-archive-dir'));
  $('setup-doctor-pin').focus();
  $('setup-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    $('setup-save').disabled = true;
    const result = await api.saveSetup({
      doctorPin: $('setup-doctor-pin').value,
      doctorPinAgain: $('setup-doctor-pin-again').value,
      pharmacyPin: $('setup-pharmacy-pin').value,
      pharmacyPinAgain: $('setup-pharmacy-pin-again').value,
      clinicName: $('setup-clinic-name').value,
      archiveDir: $('setup-archive-dir').value
    });
    $('setup-save').disabled = false;
    if (result.ok) {
      $('setup-save').textContent = 'Starting…';
      $('setup-save').disabled = true;
      return;
    }
    showProblems($('setup-problems'), result.problems);
  });
}

function startSettings() {
  $('unlock').hidden = false;
  $('unlock-pin').focus();
  $('unlock-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const result = await api.unlockSettings($('unlock-pin').value);
    $('unlock-pin').value = '';
    if (!result.ok) {
      $('unlock-error').textContent = result.error;
      return;
    }
    $('unlock').hidden = true;
    $('settings').hidden = false;
    $('settings-clinic-name').value = result.clinicName;
    $('settings-archive-dir').value = result.archiveDir;
    $('settings-backup').textContent = describeBackup(result.lastBackup);
    $('settings-backup').classList.toggle('msg--error', Boolean(result.lastBackup.error));
    $('settings-clinic-name').focus();
  });
  wireChooser($('settings-choose'), $('settings-archive-dir'));
  $('settings-close').addEventListener('click', () => api.close());
  $('settings-connect').addEventListener('click', () => api.openConnect());
  $('settings-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    $('settings-done').textContent = '';
    $('settings-save').disabled = true;
    $('settings-save').textContent = 'Saving…';
    const result = await api.saveSettings({
      clinicName: $('settings-clinic-name').value,
      archiveDir: $('settings-archive-dir').value,
      doctorPin: $('settings-doctor-pin').value,
      doctorPinAgain: $('settings-doctor-pin-again').value,
      pharmacyPin: $('settings-pharmacy-pin').value,
      pharmacyPinAgain: $('settings-pharmacy-pin-again').value
    });
    $('settings-save').disabled = false;
    $('settings-save').textContent = 'Save';
    showProblems($('settings-problems'), result.ok ? [] : result.problems);
    if (!result.ok) return;
    clearPins('settings-doctor-pin', 'settings-doctor-pin-again', 'settings-pharmacy-pin', 'settings-pharmacy-pin-again');
    $('settings-done').textContent = result.loggedOut
      ? 'Saved. The new PIN is in use: every screen, including the iPad, must log in again.'
      : 'Saved.';
  });
}

const state = await api.getState();
$('app-version').textContent = `e-Prescription ${state.version}`;
if (mode === 'setup') startSetup(state);
else startSettings();
