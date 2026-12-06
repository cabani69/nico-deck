import os from 'node:os';

export interface NetAddress { ip: string; iface: string; virtual: boolean }

const VIRTUAL_RE = /(vEthernet|VirtualBox|VMware|Hyper-V|WSL|Loopback|Bluetooth|Docker|ZeroTier|Tailscale|TAP|Npcap|VPN|Radmin|Hamachi)/i;

/** Direcciones IPv4 locales; las de adaptadores virtuales se marcan y se ordenan al final. */
export function listAddresses(): NetAddress[] {
  const out: NetAddress[] = [];
  for (const [iface, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      out.push({ ip: a.address, iface, virtual: VIRTUAL_RE.test(iface) });
    }
  }
  const score = (a: NetAddress) => (a.virtual ? 10 : 0) + (a.ip.startsWith('192.168.') ? 0 : a.ip.startsWith('10.') ? 1 : 2);
  return out.sort((a, b) => score(a) - score(b));
}

export function primaryAddress(preferred: string | null): string | null {
  const list = listAddresses();
  if (preferred && list.some((a) => a.ip === preferred)) return preferred;
  return list[0]?.ip ?? null;
}

/** Nombre mDNS del PC (Windows 10/11 responde a <equipo>.local). Estable aunque cambie la IP. */
export function mdnsName(): string | null {
  const h = os.hostname().toLowerCase();
  return /^[a-z0-9-]{1,63}$/.test(h) ? `${h}.local` : null;
}

export function allowedHosts(): Set<string> {
  const s = new Set<string>(['localhost', '127.0.0.1']);
  for (const a of listAddresses()) s.add(a.ip);
  const m = mdnsName();
  if (m) s.add(m);
  return s;
}
