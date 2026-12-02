// The small server status line at the foot of the pharmacy screen, from
// GET /health: version, how long the server has run, database and archive
// folder. Checked on load, on every reconnect and once a minute.

const POLL_MS = 60_000;

// 90 -> "1 min", 7500 -> "2 h 5 min", 200000 -> "2 d 7 h".
export function formatUptime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) return `${days} d ${hours % 24} h`;
  if (hours > 0) return `${hours} h ${minutes % 60} min`;
  return `${minutes} min`;
}

// -> { text, problem } where problem is null or a short "what to do".
export function describeHealth(health) {
  const parts = [
    `Server ${health.version}`,
    `running ${formatUptime(health.uptimeSeconds)}`,
    health.database.ok ? 'database OK' : 'database NOT OK',
    health.archive.writable ? 'archive folder OK' : 'archive folder NOT writable'
  ];
  let problem = null;
  if (!health.database.ok) problem = 'Restart the e-Prescription service, then call support.';
  else if (!health.archive.writable) problem = 'Check that Google Drive for Desktop is running. Prescriptions still work.';
  return { text: parts.join(' · '), problem };
}

export function startHealthLine(lineEl, socket) {
  async function refresh() {
    try {
      const res = await fetch('/health', { cache: 'no-store' });
      const { text, problem } = describeHealth(await res.json());
      lineEl.textContent = problem ? `${text}. ${problem}` : text;
      lineEl.classList.toggle('health-line--problem', Boolean(problem));
    } catch {
      lineEl.textContent = 'Server status: not reachable';
      lineEl.classList.add('health-line--problem');
    }
  }
  socket.on('connect', refresh);
  setInterval(refresh, POLL_MS);
  refresh();
}
