import { describe, expect, it } from 'vitest';
import { DeviceRegistry, hashToken } from '../src/main/devices';
import { IP_LOCK_MS, MAX_FAILS_PER_CODE, MAX_FAILS_PER_IP, PAIR_CODE_TTL_MS, PAIR_REQUEST_TTL_MS, PairingManager } from '../src/main/pairing';

function setup() {
  let now = 1_000_000;
  const saved: unknown[] = [];
  const reg = new DeviceRegistry([], (d) => saved.push(structuredClone(d)));
  const pm = new PairingManager(reg, () => now);
  return { reg, pm, saved, tick: (ms: number) => { now += ms; } };
}
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');

describe('vinculación con código de 6 dígitos', () => {
  it('genera códigos de 6 dígitos con caducidad', () => {
    const { pm } = setup();
    const { code, expiresAt } = pm.current();
    expect(code).toMatch(/^\d{6}$/);
    expect(expiresAt).toBe(1_000_000 + PAIR_CODE_TTL_MS);
  });

  it('flujo completo: código correcto → aprobación en el PC → token entregado una sola vez', () => {
    const { pm, reg } = setup();
    const r = pm.submit(pm.current().code, 'Mi móvil', '192.168.1.20', 'UA');
    expect(r.ok).toBe(true);
    const id = (r as any).requestId;
    expect(pm.pending()).toHaveLength(1);
    expect(pm.status(id, '192.168.1.20').status).toBe('pending');
    expect(pm.approve(id)).toBe(true);
    const s = pm.status(id, '192.168.1.20');
    expect(s.status).toBe('approved');
    expect(s.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(reg.verify(s.token!)?.name).toBe('Mi móvil');
    expect(pm.status(id, '192.168.1.20')).toEqual({ status: 'unknown' });
  });

  it('el código es de un solo uso', () => {
    const { pm } = setup();
    const code = pm.current().code;
    expect(pm.submit(code, 'A', '192.168.1.2', null).ok).toBe(true);
    expect(pm.submit(code, 'B', '192.168.1.3', null).ok).toBe(false);
  });

  it('el token solo se entrega a la misma IP que hizo la solicitud', () => {
    const { pm } = setup();
    const r = pm.submit(pm.current().code, 'A', '192.168.1.2', null) as any;
    pm.approve(r.requestId);
    expect(pm.status(r.requestId, '192.168.1.66')).toEqual({ status: 'unknown' });
  });

  it('una solicitud rechazada no recibe token', () => {
    const { pm, reg } = setup();
    const r = pm.submit(pm.current().code, 'A', '192.168.1.2', null) as any;
    pm.reject(r.requestId);
    expect(pm.approve(r.requestId)).toBe(false);
    expect(pm.status(r.requestId, '192.168.1.2').status).toBe('rejected');
    expect(reg.list()).toHaveLength(0);
  });

  it('el código caduca y se renueva', () => {
    const { pm, tick } = setup();
    const first = pm.current();
    tick(PAIR_CODE_TTL_MS + 1);
    const second = pm.current();
    expect(second.expiresAt).toBeGreaterThan(first.expiresAt);
    if (second.code !== first.code) expect(pm.submit(first.code, 'A', '192.168.1.2', null).ok).toBe(false);
  });

  it('las solicitudes pendientes caducan y ya no se pueden aprobar', () => {
    const { pm, tick } = setup();
    const r = pm.submit(pm.current().code, 'A', '192.168.1.2', null) as any;
    tick(PAIR_REQUEST_TTL_MS + 1);
    expect(pm.approve(r.requestId)).toBe(false);
  });

  it(`bloquea una IP tras ${MAX_FAILS_PER_IP} intentos fallidos durante ${IP_LOCK_MS / 60000} minutos`, () => {
    const { pm, tick } = setup();
    for (let i = 0; i < MAX_FAILS_PER_IP - 1; i++) expect(pm.submit(wrong(pm.current().code), 'X', '192.168.1.9', null)).toMatchObject({ ok: false, error: 'invalidCode' });
    expect(pm.submit(wrong(pm.current().code), 'X', '192.168.1.9', null)).toMatchObject({ ok: false, error: 'locked' });
    expect(pm.submit(pm.current().code, 'X', '192.168.1.9', null)).toMatchObject({ ok: false, error: 'locked' });
    expect(pm.submit(pm.current().code, 'Y', '192.168.1.10', null).ok).toBe(true);
    tick(IP_LOCK_MS + 1);
    expect(pm.submit(pm.current().code, 'X', '192.168.1.9', null).ok).toBe(true);
  });

  it(`regenera el código tras ${MAX_FAILS_PER_CODE} fallos globales (frena ataques desde varias IPs)`, () => {
    const { pm } = setup();
    const first = pm.current().code;
    let rotated = false;
    for (let i = 0; i < MAX_FAILS_PER_CODE; i++) {
      pm.submit(wrong(pm.current().code), 'X', `192.168.2.${i}`, null);
      if (pm.current().code !== first) rotated = true;
    }
    expect(rotated).toBe(true);
  });
});

describe('registro de dispositivos', () => {
  it('guarda solo el hash del token, nunca el token', () => {
    const { reg, saved } = setup();
    const { token } = reg.add('Tablet', '192.168.1.4', null);
    const json = JSON.stringify(saved);
    expect(json).not.toContain(token);
    expect(json).toContain(hashToken(token));
  });

  it('verifica tokens válidos y rechaza los demás', () => {
    const { reg } = setup();
    const { token, device } = reg.add('Tablet', null, null);
    expect(reg.verify(token)?.id).toBe(device.id);
    expect(reg.verify(token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A'))).toBeNull();
    expect(reg.verify('')).toBeNull();
  });

  it('un dispositivo revocado deja de ser válido', () => {
    const { reg } = setup();
    const { token, device } = reg.add('Tablet', null, null);
    expect(reg.revoke(device.id)).toBe(true);
    expect(reg.verify(token)).toBeNull();
  });
});
