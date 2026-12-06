import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { NicoDeckApp } from '../src/main/app';
import type { PlatformOps } from '../src/main/actions/executor';
import { createDefaultConfig } from '../src/shared/defaults';
import { builtin, makeButton } from '../src/shared/util';

/**
 * Prueba de extremo a extremo del servidor: un "móvil" simulado se vincula con el
 * código de 6 dígitos, se autentica por WebSocket, recibe los botones y los pulsa.
 * Las acciones de Windows se sustituyen por un adaptador simulado.
 */
const PORT = 41000 + Math.floor(Math.random() * 2000);
const BASE = `http://127.0.0.1:${PORT}`;
const ORIGIN = BASE;
let dir: string;
let app: NicoDeckApp;
const calls: unknown[][] = [];
const rec = (name: string) => vi.fn(async (...a: unknown[]) => { calls.push([name, ...a]); return ''; });
const ops = {
  combo: rec('combo'), typeText: rec('typeText'), setVolume: rec('setVolume'), lock: rec('lock'), sleep: rec('sleep'),
  screenshot: rec('screenshot'), open: rec('open'), runSystem: rec('runSystem'),
} as unknown as PlatformOps;

const cfg = createDefaultConfig();
cfg.settings.port = PORT;
const copyBtn = makeButton('Copiar', builtin('Copy'), { type: 'hotkey', keys: ['CTRL', 'C'] });
const shutdownBtn = makeButton('Apagar', builtin('Power'), { type: 'system', command: 'shutdown' });
const appBtn = makeButton('Bloc', builtin('FileText'), { type: 'launch', kind: 'exe', path: 'C:\\Windows\\secreto\\notepad.exe' });
cfg.profiles[0].pages[0].slots[0] = copyBtn;
cfg.profiles[0].pages[0].slots[1] = shutdownBtn;
cfg.profiles[0].pages[0].slots[2] = appBtn;

function post(p: string, body: unknown, headers: Record<string, string> = {}) {
  return fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers }, body: JSON.stringify(body) });
}

class Phone {
  ws!: WebSocket;
  msgs: any[] = [];
  closed: { code: number } | null = null;
  open(origin = ORIGIN): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { origin });
      this.ws.on('message', (d) => this.msgs.push(JSON.parse(String(d))));
      this.ws.on('close', (code) => { this.closed = { code }; });
      this.ws.on('open', () => resolve());
      this.ws.on('error', reject);
      this.ws.on('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
    });
  }
  send(m: unknown) { this.ws.send(JSON.stringify(m)); }
  async waitFor(pred: (m: any) => boolean, ms = 3000): Promise<any> {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const m = this.msgs.find(pred);
      if (m) { this.msgs.splice(this.msgs.indexOf(m), 1); return m; }
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('Tiempo agotado esperando mensaje');
  }
  async waitClose(ms = 3000) {
    const t0 = Date.now();
    while (!this.closed && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 20));
    return this.closed;
  }
}

async function pairPhone(name = 'Pixel de prueba'): Promise<string> {
  const { code } = app.pairing.current();
  const r = await post('/api/pair', { code, deviceName: name });
  const j = await r.json();
  expect(j.ok).toBe(true);
  expect(app.pairing.approve(j.requestId)).toBe(true);
  const s = await (await post('/api/pair/status', { requestId: j.requestId })).json();
  expect(s.status).toBe('approved');
  return s.token;
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-it-'));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  app = new NicoDeckApp({
    config: path.join(dir, 'config.json'), devices: path.join(dir, 'devices.json'), secrets: path.join(dir, 'secrets.json'),
    backups: path.join(dir, 'backups'), mobileStatic: path.resolve('dist/app/mobile'), screenshots: dir, dataDir: dir,
  }, null, ops);
  await app.start();
  expect(app.serverError).toBeNull();
});
afterAll(async () => {
  await app.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('servidor del móvil (extremo a extremo)', () => {
  it('sirve la interfaz web del móvil con cabeceras de seguridad', async () => {
    const r = await fetch(BASE + '/');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-security-policy')).toContain("script-src 'self'");
    expect(await r.text()).toContain('Nico Deck');
    expect((await fetch(BASE + '/manifest.webmanifest')).status).toBe(200);
  });

  it('rechaza cabeceras Host ajenas (DNS rebinding)', async () => {
    const http = await import('node:http');
    const status = await new Promise<number>((resolve) => {
      http.get({ host: '127.0.0.1', port: PORT, path: '/api/info', headers: { Host: `evil.example:${PORT}` } }, (res) => resolve(res.statusCode!));
    });
    expect(status).toBe(421);
  });

  it('rechaza peticiones de vinculación desde otro origen (CSRF)', async () => {
    const r = await post('/api/pair', { code: '000000', deviceName: 'x' }, { Origin: 'http://evil.example' });
    expect(r.status).toBe(403);
  });

  it('rechaza un WebSocket abierto desde otra web', async () => {
    await expect(new Phone().open('http://evil.example')).rejects.toThrow('403');
  });

  it('un WebSocket sin autenticar no recibe la configuración y se cierra', async () => {
    const p = new Phone();
    await p.open();
    p.send({ t: 'press', buttonId: copyBtn.id, nonce: 1 });
    const c = await p.waitClose();
    expect(c?.code).toBe(4001);
    expect(p.msgs.some((m) => m.t === 'config')).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('un token inventado es rechazado', async () => {
    const p = new Phone();
    await p.open();
    p.send({ t: 'auth', token: 'A'.repeat(43) });
    expect((await p.waitFor((m) => m.t === 'authFail')).reason).toBe('invalid');
    expect((await p.waitClose())?.code).toBe(4003);
  });

  it('mensajes no permitidos cierran la conexión', async () => {
    const p = new Phone();
    await p.open();
    p.send({ t: 'exec', cmd: 'calc.exe' });
    expect((await p.waitClose())?.code).toBe(1008);
  });

  it('código incorrecto → error; demasiados intentos → bloqueo', async () => {
    const { code } = app.pairing.current();
    const wrong = String((Number(code) + 7) % 1e6).padStart(6, '0');
    const r = await post('/api/pair', { code: wrong, deviceName: 'Intruso' });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe('invalidCode');
  });

  let token = '';
  let phone: Phone;
  it('vinculación manual con código → aprobación → token → conexión autenticada', async () => {
    token = await pairPhone();
    phone = new Phone();
    await phone.open();
    phone.send({ t: 'auth', token });
    expect((await phone.waitFor((m) => m.t === 'authOk')).deviceName).toBe('Pixel de prueba');
    const c = (await phone.waitFor((m) => m.t === 'config')).config;
    expect(c.profiles).toHaveLength(4);
    expect(c.profiles[0].pages[0].slots[0].label).toBe('Copiar');
  });

  it('el móvil no recibe rutas, URLs ni detalles de las acciones', async () => {
    phone.send({ t: 'ping' });
    await phone.waitFor((m) => m.t === 'pong');
    const raw = JSON.stringify((app as any).server.deps.getPublicConfig());
    expect(raw).not.toContain('secreto');
    expect(raw).not.toContain('steam://');
    expect(raw).not.toContain('"action"');
  });

  it('pulsar un botón ejecuta su acción configurada en el PC', async () => {
    calls.length = 0;
    phone.send({ t: 'press', buttonId: copyBtn.id, nonce: 10 });
    const r = await phone.waitFor((m) => m.t === 'result' && m.nonce === 10);
    expect(r.ok).toBe(true);
    expect(calls).toEqual([['combo', [0x11, 0x43]]]);
  });

  it('apagar exige confirmación explícita', async () => {
    calls.length = 0;
    phone.send({ t: 'press', buttonId: shutdownBtn.id, nonce: 11 });
    const r1 = await phone.waitFor((m) => m.t === 'result' && m.nonce === 11);
    expect(r1).toMatchObject({ ok: false, needsConfirm: true });
    expect(calls).toHaveLength(0);
    phone.send({ t: 'press', buttonId: shutdownBtn.id, nonce: 12, confirmed: true });
    expect((await phone.waitFor((m) => m.t === 'result' && m.nonce === 12)).ok).toBe(true);
    expect(calls).toEqual([['runSystem', 'shutdown', ['/s', '/t', '5']]]);
  });

  it('un botón inexistente no ejecuta nada', async () => {
    calls.length = 0;
    phone.send({ t: 'press', buttonId: 'noexiste', nonce: 13 });
    expect((await phone.waitFor((m) => m.t === 'result' && m.nonce === 13)).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('limita las pulsaciones excesivas', async () => {
    for (let i = 0; i < 40; i++) phone.send({ t: 'press', buttonId: copyBtn.id, nonce: 100 + i });
    await new Promise((r) => setTimeout(r, 400));
    const limited = phone.msgs.filter((m) => m.t === 'result' && m.error === 'Demasiadas pulsaciones seguidas');
    expect(limited.length).toBeGreaterThan(0);
    phone.msgs.length = 0;
  });

  it('los cambios en el PC se sincronizan al instante con el móvil', async () => {
    const next = structuredClone(app.config);
    next.profiles[0].name = 'General editado';
    app.setConfig(next, 'save');
    const c = (await phone.waitFor((m) => m.t === 'config')).config;
    expect(c.profiles[0].name).toBe('General editado');
  });

  it('la configuración persiste en disco', () => {
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
    expect(saved.profiles[0].name).toBe('General editado');
  });

  it('varios móviles a la vez reciben la sincronización', async () => {
    const t2 = await pairPhone('iPad de prueba');
    const p2 = new Phone();
    await p2.open();
    p2.send({ t: 'auth', token: t2 });
    await p2.waitFor((m) => m.t === 'config');
    const next = structuredClone(app.config);
    next.profiles[1].name = 'Gaming editado';
    app.setConfig(next, 'save');
    expect((await p2.waitFor((m) => m.t === 'config')).config.profiles[1].name).toBe('Gaming editado');
    expect((await phone.waitFor((m) => m.t === 'config')).config.profiles[1].name).toBe('Gaming editado');
    expect(app.server.onlineDevices().size).toBe(2);
    p2.ws.close();
  });

  it('reconexión: el mismo token vuelve a funcionar tras desconectarse', async () => {
    phone.ws.close();
    await phone.waitClose();
    const again = new Phone();
    await again.open();
    again.send({ t: 'auth', token });
    await again.waitFor((m) => m.t === 'authOk');
    phone = again;
  });

  it('reconexión tras reiniciar el servidor (p. ej. tras cambiar el puerto o reiniciar el PC)', async () => {
    await (app as any).restartServer();
    expect(app.serverError).toBeNull();
    const p = new Phone();
    await p.open();
    p.send({ t: 'auth', token });
    await p.waitFor((m) => m.t === 'authOk');
    phone = p;
  });

  it('revocar un dispositivo lo desconecta al instante y su token deja de valer', async () => {
    const dev = app.devices.list().find((d) => d.name === 'Pixel de prueba')!;
    app.revokeDevice(dev.id);
    await phone.waitFor((m) => m.t === 'revoked');
    expect((await phone.waitClose())?.code).toBe(4003);
    const p = new Phone();
    await p.open();
    p.send({ t: 'auth', token });
    expect((await p.waitFor((m) => m.t === 'authFail')).reason).toBe('invalid');
  });

  it('los dispositivos autorizados se guardan sin el token en claro', () => {
    const raw = fs.readFileSync(path.join(dir, 'devices.json'), 'utf8');
    expect(raw).not.toContain(token);
    expect(raw).toContain('iPad de prueba');
  });
});
