import net from 'node:net';

/** ¿Pertenece la dirección remota a una red local/privada? */
export function isPrivateAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  let a = addr;
  if (a.startsWith('::ffff:')) a = a.slice(7);
  if (net.isIPv4(a)) {
    const [x, y] = a.split('.').map(Number);
    return x === 10 || x === 127 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) || (x === 169 && y === 254);
  }
  if (net.isIPv6(a)) {
    const l = a.toLowerCase();
    return l === '::1' || l.startsWith('fe80:') || l.startsWith('fc') || l.startsWith('fd');
  }
  return false;
}

export function normalizeIp(addr: string | undefined): string {
  if (!addr) return '';
  return addr.startsWith('::ffff:') ? addr.slice(7) : addr;
}

/**
 * Protección frente a DNS rebinding: la cabecera Host debe ser una IP local del
 * equipo, localhost o el nombre mDNS del PC (nombre.local), con el puerto correcto.
 */
export function isAllowedHost(hostHeader: string | undefined, allowedHosts: Set<string>, port: number): boolean {
  if (!hostHeader) return false;
  const m = /^([A-Za-z0-9.-]+|\[[0-9a-fA-F:]+\])(?::(\d{1,5}))?$/.exec(hostHeader.trim());
  if (!m) return false;
  const host = m[1].toLowerCase();
  const p = m[2] ? Number(m[2]) : 80;
  if (p !== port) return false;
  return allowedHosts.has(host);
}

/** Protección CSRF / WebSocket entre sitios: el Origin debe coincidir con el Host. */
export function isSameOrigin(origin: string | undefined, hostHeader: string | undefined): boolean {
  if (!origin || !hostHeader) return false;
  try {
    const u = new URL(origin);
    return u.protocol === 'http:' && u.host.toLowerCase() === hostHeader.trim().toLowerCase();
  } catch {
    return false;
  }
}
