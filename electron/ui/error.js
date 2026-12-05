// Why the server is not running (e.g. the data folder could not be moved,
// the port is in use), what is safe, and Try again / Quit.
const api = window.ePrescription;
const $ = (id) => document.getElementById(id);

const { error } = await api.getState();
$('error-text').textContent = error ? error.message : 'e-Prescription is not running.';
if (error && error.safe) $('error-safe').textContent = error.safe;
$('error-retry').addEventListener('click', () => {
  $('error-retry').disabled = true;
  api.retry();
});
$('error-quit').addEventListener('click', () => api.quit());
