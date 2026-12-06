import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { DeviceRegistry } from './devices';

export const PAIR_CODE_TTL_MS = 5 * 60_000;
export const PAIR_REQUEST_TTL_MS = 3 * 60_000;
export const MAX_FAILS_PER_CODE = 8;
export const MAX_FAILS_PER_IP = 5;
export const IP_LOCK_MS = 10 * 60_000;

export interface PairRequest {
  id: string;
  deviceName: string;
  ip: string;
  userAgent: string | null;
  createdAt: number;
  status: 'pending' | 'approved' | 'rejected' | 'expired';
  token?: string;
}

export type PairResult =
  | { ok: true; requestId: string }
  | { ok: false; error: 'invalidCode' | 'expired' | 'locked' | 'tooManyPending'; retryAfterMs?: number };

/**
 * Emparejamiento con código de 6 dígitos (o el mismo código dentro del QR).
 * - El código caduca y es de un solo uso.
 * - Tras MAX_FAILS_PER_CODE fallos globales el código se regenera.
 * - Cada IP queda bloqueada tras MAX_FAILS_PER_IP fallos.
 * - Un código correcto solo crea una solicitud: el PC debe aprobarla.
 */
export class PairingManager extends EventEmitter {
  private code = '';
  private expiresAt = 0;
  private failsForCode = 0;
  private ipFails = new Map<string, { count: number; lockedUntil: number }>();
  private requests = new Map<string, PairRequest>();

  constructor(private registry: DeviceRegistry, private now: () => number = Date.now) {
    super();
    this.rotate();
  }

  rotate(): void {
    this.code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    this.expiresAt = this.now() + PAIR_CODE_TTL_MS;
    this.failsForCode = 0;
    this.emit('code', this.current());
  }

  current(): { code: string; expiresAt: number } {
    if (this.now() >= this.expiresAt) {
      this.code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      this.expiresAt = this.now() + PAIR_CODE_TTL_MS;
      this.failsForCode = 0;
    }
    return { code: this.code, expiresAt: this.expiresAt };
  }

  submit(code: string, deviceName: string, ip: string, userAgent: string | null): PairResult {
    const t = this.now();
    const rec = this.ipFails.get(ip);
    if (rec && rec.lockedUntil > t) return { ok: false, error: 'locked', retryAfterMs: rec.lockedUntil - t };
    this.cleanup();
    if ([...this.requests.values()].filter((r) => r.status === 'pending').length >= 5) {
      return { ok: false, error: 'tooManyPending' };
    }
    const cur = this.current();
    const valid = typeof code === 'string' && code.length === 6 &&
      crypto.timingSafeEqual(Buffer.from(code.padEnd(6).slice(0, 6)), Buffer.from(cur.code));
    if (!valid) {
      // Un bloqueo ya cumplido reinicia el contador.
      const r = !rec || (rec.lockedUntil > 0 && rec.lockedUntil <= t) ? { count: 0, lockedUntil: 0 } : rec;
      r.count++;
      if (r.count >= MAX_FAILS_PER_IP) r.lockedUntil = t + IP_LOCK_MS;
      this.ipFails.set(ip, r);
      if (++this.failsForCode >= MAX_FAILS_PER_CODE) this.rotate();
      return r.lockedUntil > t ? { ok: false, error: 'locked', retryAfterMs: IP_LOCK_MS } : { ok: false, error: 'invalidCode' };
    }
    this.ipFails.delete(ip);
    this.rotate(); // un solo uso
    const req: PairRequest = {
      id: crypto.randomBytes(16).toString('base64url'),
      deviceName, ip, userAgent, createdAt: t, status: 'pending',
    };
    this.requests.set(req.id, req);
    this.emit('request', this.publicRequest(req));
    return { ok: true, requestId: req.id };
  }

  approve(requestId: string): boolean {
    const r = this.requests.get(requestId);
    if (!r || r.status !== 'pending' || this.now() - r.createdAt > PAIR_REQUEST_TTL_MS) return false;
    const { token } = this.registry.add(r.deviceName, r.ip, r.userAgent);
    r.status = 'approved';
    r.token = token;
    this.emit('changed');
    return true;
  }

  reject(requestId: string): boolean {
    const r = this.requests.get(requestId);
    if (!r || r.status !== 'pending') return false;
    r.status = 'rejected';
    this.emit('changed');
    return true;
  }

  /** Consulta desde el móvil. El token se entrega una única vez y solo a la misma IP. */
  status(requestId: string, ip: string): { status: PairRequest['status'] | 'unknown'; token?: string } {
    this.cleanup();
    const r = this.requests.get(requestId);
    if (!r || r.ip !== ip) return { status: 'unknown' };
    if (r.status === 'approved' && r.token) {
      const token = r.token;
      this.requests.delete(requestId);
      return { status: 'approved', token };
    }
    if (r.status !== 'pending') this.requests.delete(requestId);
    return { status: r.status };
  }

  pending(): ReturnType<PairingManager['publicRequest']>[] {
    this.cleanup();
    return [...this.requests.values()].filter((r) => r.status === 'pending').map((r) => this.publicRequest(r));
  }

  private publicRequest(r: PairRequest) {
    return { id: r.id, deviceName: r.deviceName, ip: r.ip, userAgent: r.userAgent, createdAt: r.createdAt };
  }

  private cleanup(): void {
    const t = this.now();
    for (const [id, r] of this.requests) {
      if (t - r.createdAt > PAIR_REQUEST_TTL_MS) {
        if (r.status === 'pending') { r.status = 'expired'; this.emit('changed'); }
        if (t - r.createdAt > PAIR_REQUEST_TTL_MS * 2) this.requests.delete(id);
      }
    }
  }
}
