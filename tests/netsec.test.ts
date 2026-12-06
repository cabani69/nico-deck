import { describe, expect, it } from 'vitest';
import { isAllowedHost, isPrivateAddress, isSameOrigin } from '../src/main/netsec';
import { RateLimiter } from '../src/main/ratelimit';

describe('restricción a la red local', () => {
  it.each(['192.168.1.5', '10.0.0.3', '172.16.4.1', '172.31.255.1', '127.0.0.1', '::1', '::ffff:192.168.1.7', 'fe80::1', 'fd00::5', '169.254.3.3'])('%s es local', (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });
  it.each(['8.8.8.8', '172.32.0.1', '100.64.0.1', '2001:db8::1', '::ffff:1.1.1.1', ''])('%s no es local', (ip) => {
    expect(isPrivateAddress(ip)).toBe(false);
  });
});

describe('protección DNS rebinding (cabecera Host)', () => {
  const hosts = new Set(['127.0.0.1', 'localhost', '192.168.1.50', 'mi-pc.local']);
  it('acepta las direcciones del propio PC con el puerto correcto', () => {
    expect(isAllowedHost('192.168.1.50:39001', hosts, 39001)).toBe(true);
    expect(isAllowedHost('MI-PC.local:39001', hosts, 39001)).toBe(true);
  });
  it('rechaza dominios ajenos, puertos distintos y valores mal formados', () => {
    expect(isAllowedHost('evil.com:39001', hosts, 39001)).toBe(false);
    expect(isAllowedHost('192.168.1.50:80', hosts, 39001)).toBe(false);
    expect(isAllowedHost('192.168.1.50', hosts, 39001)).toBe(false);
    expect(isAllowedHost('192.168.1.50:39001@evil', hosts, 39001)).toBe(false);
    expect(isAllowedHost(undefined, hosts, 39001)).toBe(false);
  });
});

describe('protección CSRF / WebSocket entre sitios (Origin)', () => {
  it('solo acepta el mismo origen', () => {
    expect(isSameOrigin('http://192.168.1.50:39001', '192.168.1.50:39001')).toBe(true);
    expect(isSameOrigin('http://evil.com', '192.168.1.50:39001')).toBe(false);
    expect(isSameOrigin('https://192.168.1.50:39001', '192.168.1.50:39001')).toBe(false);
    expect(isSameOrigin('null', '192.168.1.50:39001')).toBe(false);
    expect(isSameOrigin(undefined, '192.168.1.50:39001')).toBe(false);
  });
});

describe('limitador de solicitudes', () => {
  it('permite ráfagas hasta la capacidad y luego limita', () => {
    let t = 0;
    const rl = new RateLimiter(3, 1, () => t);
    expect([rl.take('a'), rl.take('a'), rl.take('a'), rl.take('a')]).toEqual([true, true, true, false]);
    expect(rl.take('b')).toBe(true);
    t += 1000;
    expect(rl.take('a')).toBe(true);
    expect(rl.take('a')).toBe(false);
  });
});
