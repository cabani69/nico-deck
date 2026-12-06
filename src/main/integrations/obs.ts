import crypto from 'node:crypto';
import WebSocket from 'ws';
import type { IntegrationRunner } from '../actions/executor';

/**
 * Integración opcional con OBS Studio mediante obs-websocket v5 (incluido en OBS 28+).
 * Se conecta bajo demanda y no bloquea el resto de Nico Deck si OBS no está abierto.
 */
export class ObsIntegration implements IntegrationRunner {
  private ws: WebSocket | null = null;
  private identified: Promise<void> | null = null;
  private seq = 0;
  private pending = new Map<string, { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void }>();

  constructor(private opts: () => { host: string; port: number; password: string | null }) {}

  disconnect(): void {
    this.ws?.close();
    this.ws = null;
    this.identified = null;
  }

  private connect(): Promise<void> {
    if (this.identified) return this.identified;
    const { host, port, password } = this.opts();
    this.identified = new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`ws://${host}:${port}`, { handshakeTimeout: 3000 });
      this.ws = ws;
      const fail = (e: Error) => { this.identified = null; reject(e); };
      ws.on('error', () => fail(new Error('No se pudo conectar con OBS. ¿Está abierto y con el servidor WebSocket activado?')));
      ws.on('close', () => {
        this.identified = null;
        for (const p of this.pending.values()) p.reject(new Error('Conexión con OBS cerrada'));
        this.pending.clear();
      });
      ws.on('message', (raw) => {
        let msg: { op: number; d: Record<string, any> };
        try { msg = JSON.parse(String(raw)); } catch { return; }
        if (msg.op === 0) {
          const d: Record<string, unknown> = { rpcVersion: 1, eventSubscriptions: 0 };
          const auth = msg.d.authentication;
          if (auth) {
            if (!password) return fail(new Error('OBS requiere contraseña'));
            const secret = crypto.createHash('sha256').update(password + auth.salt).digest('base64');
            d.authentication = crypto.createHash('sha256').update(secret + auth.challenge).digest('base64');
          }
          ws.send(JSON.stringify({ op: 1, d }));
        } else if (msg.op === 2) {
          resolve();
        } else if (msg.op === 7) {
          const p = this.pending.get(msg.d.requestId);
          if (!p) return;
          this.pending.delete(msg.d.requestId);
          if (msg.d.requestStatus?.result) p.resolve(msg.d.responseData ?? {});
          else p.reject(new Error(`OBS: ${msg.d.requestStatus?.comment ?? 'error'}`));
        }
      });
    });
    return this.identified;
  }

  private async request(requestType: string, requestData?: Record<string, unknown>): Promise<Record<string, unknown>> {
    await this.connect();
    const requestId = String(++this.seq);
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      this.ws!.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
      setTimeout(() => {
        if (this.pending.delete(requestId)) reject(new Error('OBS no respondió'));
      }, 5000);
    });
  }

  /** Comprueba la conexión sin modificar nada en OBS. */
  async test(): Promise<string> {
    const r = await this.request('GetVersion');
    return `OBS ${String(r.obsVersion ?? '')}`.trim();
  }

  async run(command: string, param?: string): Promise<void> {
    switch (command) {
      case 'scene':
        if (!param) throw new Error('Falta el nombre de la escena');
        await this.request('SetCurrentProgramScene', { sceneName: param });
        return;
      case 'toggleRecord': await this.request('ToggleRecord'); return;
      case 'toggleStream': await this.request('ToggleStream'); return;
      case 'toggleReplay': await this.request('ToggleReplayBuffer'); return;
      case 'saveReplay': await this.request('SaveReplayBuffer'); return;
      case 'toggleMute':
        if (!param) throw new Error('Falta el nombre de la fuente de audio');
        await this.request('ToggleInputMute', { inputName: param });
        return;
      default:
        throw new Error('Orden de OBS no válida');
    }
  }
}
