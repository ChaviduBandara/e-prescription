// Which of this PC's addresses the doctor's iPad should use. Skips the
// virtual adapters Windows PCs often have (Hyper-V, WSL, VPNs, VirtualBox,
// VMware, Docker) and link-local addresses, and prefers private LAN ranges
// (the clinic WiFi).
'use strict';

const VIRTUAL_ADAPTER = /vEthernet|Hyper-V|Default Switch|WSL|VirtualBox|VMware|VMnet|Docker|VPN|TAP-|Tailscale|ZeroTier|WireGuard|OpenVPN|Npcap|Loopback|Bluetooth|Teredo|isatap/i;

function isPrivate(address) {
  const [a, b] = address.split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

// os.networkInterfaces() -> [{ name, address }], best first. If any private
// LAN address remains, only private ones are returned.
function lanAddresses(interfaces) {
  const found = [];
  for (const [name, entries] of Object.entries(interfaces || {})) {
    if (VIRTUAL_ADAPTER.test(name)) continue;
    for (const entry of entries || []) {
      const ipv4 = entry.family === 'IPv4' || entry.family === 4;
      if (!ipv4 || entry.internal || entry.address.startsWith('169.254.')) continue;
      if (!found.some((f) => f.address === entry.address)) found.push({ name, address: entry.address });
    }
  }
  const lan = found.filter((f) => isPrivate(f.address));
  return lan.length ? lan : found;
}

// The page the iPad opens. Only the address: never a PIN or a login.
const doctorUrl = (address, port) => `http://${address}:${port}/doctor/`;

// The address the iPad is set up with, if this PC no longer has it.
function addressChanged(rememberedAddress, addresses) {
  return Boolean(rememberedAddress) && !addresses.some((a) => a.address === rememberedAddress);
}

module.exports = { lanAddresses, doctorUrl, addressChanged, isPrivate, VIRTUAL_ADAPTER };
