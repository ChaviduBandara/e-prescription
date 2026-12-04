// Why the server is not running (e.g. the port is in use), with Try again.
const api = window.ePrescription;
const $ = (id) => document.getElementById(id);

const { error } = await api.getState();
$('error-text').textContent = error;
$('error-retry').addEventListener('click', () => {
  $('error-retry').disabled = true;
  api.retry();
});
$('error-quit').addEventListener('click', () => api.quit());
