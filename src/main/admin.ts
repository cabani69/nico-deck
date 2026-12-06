import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { adminRequestSchema, type AdminEvent, type AdminRequest } from '../shared/admin';
import { isSameOrigin } from './netsec';
import { log } from './log';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

/**
 * Servidor del panel de administración. Solo escucha en 127.0.0.1 y exige:
 * Host exacto, Origin propio y la clave aleatoria de esta ejecución (X-Nico-Key).
 */
export class AdminServer {
  readonly key = crypto.randomBytes(32).toString('base64url');
  private http: http.Server;
  private wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  private sockets = new Set<WebSocket>();
  port = 0;

  constructor(private staticDir: string, private handler: (req: AdminRequest) => Promise<unknown>) {
    this.http = http.createServer((req, res) => this.handle(req, res).catch((e) => {
      log.error('admin', e);
      if (!res.headersSent) this.json(res, 500, { error: (e as Error).message });
    }));
    this.http.on('upgrade', (req, socket, head) => {
      if (req.url !== '/events' || !this.hostOk(req.headers.host) || !isSameOrigin(req.headers.origin, req.headers.host)) {
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        let authed = false;
        const t = setTimeout(() => !authed && ws.close(), 5000);
        ws.on('message', (raw) => {
          if (authed) return;
          if (this.keyOk(String(raw))) {
            authed = true;
            clearTimeout(t);
            this.sockets.add(ws);
            ws.send(JSON.stringify({ t: 'ready' }));
          } else ws.close(4003);
        });
        ws.on('close', () => this.sockets.delete(ws));
        ws.on('error', () => ws.terminate());
      });
    });
  }

  async listen(preferredPort: number): Promise<number> {
    for (const p of [preferredPort, 0]) {
      try {
        await new Promise<void>((resolve, reject) => {
          this.http.once('error', reject);
          this.http.listen(p, '127.0.0.1', () => { this.http.off('error', reject); resolve(); });
        });
        this.port = (this.http.address() as { port: number }).port;
        return this.port;
      } catch { /* probar puerto libre */ }
    }
    throw new Error('No se pudo abrir el panel local');
  }

  url(): string {
    return `http://127.0.0.1:${this.port}/#k=${this.key}`;
  }

  hasClients(): boolean {
    return this.sockets.size > 0;
  }

  broadcast(ev: AdminEvent): void {
    const s = JSON.stringify(ev);
    for (const ws of this.sockets) if (ws.readyState === WebSocket.OPEN) ws.send(s);
  }

  close(): void {
    for (const ws of this.sockets) ws.terminate();
    this.http.close();
  }

  private hostOk(host: string | undefined): boolean {
    return host === `127.0.0.1:${this.port}` || host === `localhost:${this.port}`;
  }

  private keyOk(k: string | undefined): boolean {
    if (!k || k.length !== this.key.length) return false;
    return crypto.timingSafeEqual(Buffer.from(k), Buffer.from(this.key));
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const ra = req.socket.remoteAddress ?? '';
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ra) || !this.hostOk(req.headers.host)) {
      res.writeHead(403).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const url = new URL(req.url ?? '/', 'http://x');

    if (url.pathname === '/api') {
      res.setHeader('Cache-Control', 'no-store');
      if (req.method !== 'POST') return this.json(res, 405, { error: 'method' });
      if (!isSameOrigin(req.headers.origin, req.headers.host)) return this.json(res, 403, { error: 'origin' });
      if (!this.keyOk(req.headers['x-nico-key'] as string | undefined)) return this.json(res, 401, { error: 'key' });
      if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) return this.json(res, 415, { error: 'contentType' });
      const body = await readBody(req, 25 * 1024 * 1024);
      const parsed = adminRequestSchema.safeParse(body);
      if (!parsed.success) {
        return this.json(res, 400, { error: 'Datos no válidos: ' + parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
      }
      try {
        return this.json(res, 200, { ok: true, data: await this.handler(parsed.data) });
      } catch (e) {
        return this.json(res, 200, { ok: false, error: (e as Error).message });
      }
    }

    if (req.method !== 'GET') return void res.writeHead(405).end();
    let rel = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    if (!/^\/[A-Za-z0-9._/-]+$/.test(rel) || rel.includes('..')) rel = '/index.html';
    const root = path.resolve(this.staticDir);
    const file = path.resolve(root, '.' + rel);
    const ext = path.extname(file);
    if (!file.startsWith(root + path.sep) || !MIME[ext] || !fs.existsSync(file)) return void res.writeHead(404).end();
    res.setHeader('Content-Type', MIME[ext]);
    res.setHeader('Cache-Control', 'no-cache');
    if (ext === '.html') {
      res.setHeader('Content-Security-Policy', [
        "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
        `connect-src 'self' ws://127.0.0.1:${this.port} ws://localhost:${this.port}`,
        "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'none'",
      ].join('; '));
    }
    res.writeHead(200);
    fs.createReadStream(file).pipe(res);
  }

  private json(res: http.ServerResponse, status: number, body: unknown): void {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  }
}

function readBody(req: http.IncomingMessage, max: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > max) { reject(new Error('Solicitud demasiado grande')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}
