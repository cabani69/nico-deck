import crypto from 'node:crypto';
import { z } from 'zod';

export const deviceSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  name: z.string().max(40),
  tokenHash: z.string().regex(/^[0-9a-f]{64}$/),
  createdAt: z.number(),
  lastSeen: z.number().nullable(),
  lastIp: z.string().max(64).nullable(),
  userAgent: z.string().max(256).nullable(),
}).strict();
export const devicesFileSchema = z.object({ devices: z.array(deviceSchema).max(100) }).strict();

export type Device = z.infer<typeof deviceSchema>;
export type PublicDevice = Omit<Device, 'tokenHash'> & { online: boolean };

export const hashToken = (token: string) => crypto.createHash('sha256').update(token, 'utf8').digest('hex');

/**
 * Dispositivos autorizados. Solo se guarda el hash SHA-256 del token (32 bytes
 * aleatorios); el token en claro solo existe en el móvil.
 */
export class DeviceRegistry {
  private devices: Device[];
  constructor(initial: Device[], private persist: (devices: Device[]) => void) {
    this.devices = [...initial];
  }

  list(): Device[] {
    return [...this.devices];
  }

  add(name: string, ip: string | null, userAgent: string | null): { device: Device; token: string } {
    const token = crypto.randomBytes(32).toString('base64url');
    const device: Device = {
      id: crypto.randomBytes(9).toString('base64url'),
      name, tokenHash: hashToken(token), createdAt: Date.now(), lastSeen: null, lastIp: ip,
      userAgent: userAgent ? userAgent.slice(0, 256) : null,
    };
    this.devices.push(device);
    if (this.devices.length > 100) this.devices.shift();
    this.persist(this.devices);
    return { device, token };
  }

  /** Comparación en tiempo constante sobre los hashes. */
  verify(token: string): Device | null {
    if (typeof token !== 'string' || token.length !== 43) return null;
    const h = Buffer.from(hashToken(token), 'hex');
    let found: Device | null = null;
    for (const d of this.devices) {
      if (crypto.timingSafeEqual(h, Buffer.from(d.tokenHash, 'hex'))) found = d;
    }
    return found;
  }

  touch(id: string, ip: string): void {
    const d = this.devices.find((x) => x.id === id);
    if (!d) return;
    d.lastSeen = Date.now();
    d.lastIp = ip;
    this.persist(this.devices);
  }

  rename(id: string, name: string): boolean {
    const d = this.devices.find((x) => x.id === id);
    if (!d) return false;
    d.name = name.slice(0, 40);
    this.persist(this.devices);
    return true;
  }

  revoke(id: string): boolean {
    const n = this.devices.length;
    this.devices = this.devices.filter((d) => d.id !== id);
    if (this.devices.length === n) return false;
    this.persist(this.devices);
    return true;
  }
}
