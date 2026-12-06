import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { WebSocketServer, WebSocket } from 'ws';
import { APP_VERSION, clientMessageSchema, pairRequestSchema, pairStatusSchema, WS_PATH, type ServerMessage } from '../shared/protocol';
import type { DeviceRegistry } from './devices';
import type { PairingManager } from './pairing';
import { isAllowedHost, isPrivateAddress, isSameOrigin, normalizeIp } from './netsec';
import { RateLimiter } from './ratelimit';
import { log } from './log';

export interface PressResult { ok: boolean; error?: string; needsConfirm?: boolean }

export interface DeckServerDeps {
  staticDir: string;
  devices: DeviceRegistry;
  pairing: PairingManager;
  getPublicConfig(): unknown;
  onPress(deviceId: string, buttonId: string, confirmed: boolean): Promise<PressResult>;
  allowedHosts(): Set<string>;
  pcName(): string;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2',
};

interface Client { ws: WebSocket; deviceId: string | null; ip: string; alive: boolean }

/**
 * Servidor de red local para los móviles.
 * - Solo acepta IPs privadas, Host válido (anti DNS rebinding) y Origin propio (anti CSRF/CSWSH).
 * - El WebSocket exige autenticación con token en los primeros 5 s.
 * - El móvil solo puede pedir "pulsar el botón X"; la acción la decide el PC.
 */
export class DeckServer extends EventEmitter {
  private http: http.Server;
  private wss: WebSocketServer;
  private clients = new Set<Client>();
  private httpLimiter = new RateLimiter(120, 4);
  private pairLimiter = new RateLimiter(10, 0.2);
  private authLimiter = new RateLimiter(10, 0.1);
  private pressLimiter = new RateLimiter(20, 10);
  private heartbeat: NodeJS.Timeout | null = null;
  port = 0;

  constructor(readonly deps: DeckServerDeps) {
    super();
    this.http = http.createServer((req, res) => this.handle(req, res).catch((e) => {
      log.error('HTTP', e);
      if (!res.headersSent) this.json(res, 500, { error: 'internal' });
    }));
    this.http.headersTimeout = 10_000;
    this.http.requestTimeout = 15_000;
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
    this.http.on('upgrade', (req, socket, head) => {
      const ip = normalizeIp(req.socket.remoteAddress);
      const ok = req.url === WS_PATH && isPrivateAddress(ip) &&
        isAllowedHost(req.headers.host, this.deps.allowedHosts(), this.port) &&
        isSameOrigin(req.headers.origin, req.headers.host) && this.httpLimiter.take(ip);
      if (!ok) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => this.onSocket(ws, ip));
    });
  }

  listen(port: number, host = '0.0.0.0'): Promise<number> {
    return new Promise((resolve, reject) => {
      const onErr = (e: Error) => { this.http.off('listening', onOk); reject(e); };
      const onOk = () => {
        this.http.off('error', onErr);
        this.port = (this.http.address() as { port: number }).port;
        this.heartbeat = setInterval(() => this.ping(), 20_000);
        resolve(this.port);
      };
      this.http.once('error', onErr);
      this.http.once('listening', onOk);
      this.http.listen(port, host);
    });
  }

  close(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const c of this.clients) c.ws.terminate();
    this.wss.close();
    return new Promise((r) => this.http.close(() => r()));
  }

  // ------------------------------------------------------------------ HTTP
  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const ip = normalizeIp(req.socket.remoteAddress);
    const host = req.headers.host;
    if (!isPrivateAddress(ip)) return this.reject(res, 403);
    if (!isAllowedHost(host, this.deps.allowedHosts(), this.port)) return this.reject(res, 421);
    if (!this.httpLimiter.take(ip)) return this.json(res, 429, { error: 'rateLimited' });

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      if (url.pathname === '/api/info' && req.method === 'GET') {
        return this.json(res, 200, { name: 'Nico Deck', version: APP_VERSION, pc: this.deps.pcName() });
      }
      if (req.method !== 'POST') return this.json(res, 405, { error: 'method' });
      if (!isSameOrigin(req.headers.origin, host)) return this.json(res, 403, { error: 'origin' });
      if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) return this.json(res, 415, { error: 'contentType' });
      const body = await this.readBody(req).catch(() => null);
      if (body === null) return this.json(res, 400, { error: 'body' });

      if (url.pathname === '/api/pair') {
        if (!this.pairLimiter.take(ip)) return this.json(res, 429, { error: 'rateLimited' });
        const p = pairRequestSchema.safeParse(body);
        if (!p.success) return this.json(res, 400, { error: 'invalid' });
        const r = this.deps.pairing.submit(p.data.code, p.data.deviceName, ip, String(req.headers['user-agent'] ?? '').slice(0, 256) || null);
        return this.json(res, r.ok ? 200 : r.error === 'locked' ? 429 : 400, r);
      }
      if (url.pathname === '/api/pair/status') {
        const p = pairStatusSchema.safeParse(body);
        if (!p.success) return this.json(res, 400, { error: 'invalid' });
        return this.json(res, 200, this.deps.pairing.status(p.data.requestId, ip));
      }
      return this.json(res, 404, { error: 'notFound' });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return this.reject(res, 405);
    return this.serveStatic(url.pathname, res, host!);
  }

  private serveStatic(pathname: string, res: http.ServerResponse, host: string): void {
    let rel = decodeURIComponent(pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    if (!/^\/[A-Za-z0-9._/-]+$/.test(rel) || rel.includes('..')) return this.reject(res, 404);
    const root = path.resolve(this.deps.staticDir);
    const file = path.resolve(root, '.' + rel);
    const ext = path.extname(file).toLowerCase();
    if (!file.startsWith(root + path.sep) || !MIME[ext]) return this.reject(res, 404);
    fs.readFile(file, (err, data) => {
      if (err) return this.reject(res, 404);
      res.setHeader('Content-Type', MIME[ext]);
      res.setHeader('Cache-Control', ext === '.html' || rel === '/sw.js' ? 'no-cache' : 'public, max-age=3600');
      if (ext === '.html') {
        res.setHeader('Content-Security-Policy', [
          "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:",
          `connect-src 'self' ws://${host}`, "media-src 'self' data: blob:", "manifest-src 'self'", "worker-src 'self'",
          "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'none'",
        ].join('; '));
      }
      res.writeHead(200);
      res.end(data);
    });
  }

  private readBody(req: http.IncomingMessage): Promise<unknown> {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > 4096) { reject(new Error('too large')); req.destroy(); return; }
        chunks.push(c);
      });
      req.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(e); }
      });
      req.on('error', reject);
    });
  }

  private json(res: http.ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  }

  private reject(res: http.ServerResponse, status: number): void {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(String(status));
  }

  // ------------------------------------------------------------- WebSocket
  private onSocket(ws: WebSocket, ip: string): void {
    const client: Client = { ws, deviceId: null, ip, alive: true };
    this.clients.add(client);
    const authTimer = setTimeout(() => { if (!client.deviceId) ws.close(4001, 'auth timeout'); }, 5000);
    this.send(ws, { t: 'hello', server: 'Nico Deck', version: APP_VERSION });

    ws.on('pong', () => { client.alive = true; });
    ws.on('close', () => {
      clearTimeout(authTimer);
      this.clients.delete(client);
      if (client.deviceId) this.emit('clients');
    });
    ws.on('error', () => ws.terminate());
    ws.on('message', (raw, isBinary) => {
      if (isBinary) return ws.close(1003);
      let parsed: unknown;
      try { parsed = JSON.parse(String(raw)); } catch { return ws.close(1007); }
      const m = clientMessageSchema.safeParse(parsed);
      if (!m.success) return ws.close(1008, 'invalid');
      const msg = m.data;

      if (!client.deviceId) {
        if (msg.t !== 'auth') return ws.close(4001, 'auth required');
        if (!this.authLimiter.take(ip)) {
          this.send(ws, { t: 'authFail', reason: 'rateLimited' });
          return ws.close(4029);
        }
        const dev = this.deps.devices.verify(msg.token);
        if (!dev) {
          this.send(ws, { t: 'authFail', reason: 'invalid' });
          return ws.close(4003, 'invalid token');
        }
        clearTimeout(authTimer);
        client.deviceId = dev.id;
        this.deps.devices.touch(dev.id, ip);
        this.send(ws, { t: 'authOk', deviceName: dev.name });
        this.send(ws, { t: 'config', config: this.deps.getPublicConfig() });
        this.emit('clients');
        return;
      }

      if (msg.t === 'ping') return this.send(ws, { t: 'pong' });
      if (msg.t === 'press') {
        if (!this.pressLimiter.take(client.deviceId)) {
          return this.send(ws, { t: 'result', nonce: msg.nonce, ok: false, error: 'Demasiadas pulsaciones seguidas' });
        }
        const deviceId = client.deviceId;
        this.deps.onPress(deviceId, msg.buttonId, msg.confirmed === true)
          .then((r) => this.send(ws, { t: 'result', nonce: msg.nonce, ...r }))
          .catch((e: Error) => this.send(ws, { t: 'result', nonce: msg.nonce, ok: false, error: e.message }));
      }
    });
  }

  private ping(): void {
    for (const c of this.clients) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      c.ws.ping();
    }
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }

  broadcastConfig(): void {
    const msg: ServerMessage = { t: 'config', config: this.deps.getPublicConfig() };
    for (const c of this.clients) if (c.deviceId) this.send(c.ws, msg);
  }

  /** Expulsa inmediatamente las conexiones de un dispositivo revocado. */
  disconnectDevice(deviceId: string): void {
    for (const c of this.clients) {
      if (c.deviceId === deviceId) {
        this.send(c.ws, { t: 'revoked' });
        c.ws.close(4003, 'revoked');
      }
    }
  }

  onlineDevices(): Map<string, string> {
    const m = new Map<string, string>();
    for (const c of this.clients) if (c.deviceId) m.set(c.deviceId, c.ip);
    return m;
  }
}
