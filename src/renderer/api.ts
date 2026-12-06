import type { AdminEvent, AdminRequest } from '../shared/admin';

/** La clave de sesión llega en el fragmento (#k=...) y nunca se envía en la URL al servidor. */
function readKey(): string {
  const m = /[#&]k=([A-Za-z0-9_-]{43})/.exec(location.hash);
  if (m) {
    try { sessionStorage.setItem('nd.key', m[1]); } catch { /* sin almacenamiento */ }
    history.replaceState(null, '', location.pathname);
    return m[1];
  }
  try { return sessionStorage.getItem('nd.key') ?? ''; } catch { return ''; }
}
export const KEY = readKey();

export class ApiError extends Error {}

export async function api<T = unknown>(req: AdminRequest): Promise<T> {
  const r = await fetch('/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Nico-Key': KEY },
    body: JSON.stringify(req),
  });
  if (r.status === 401) throw new ApiError('Sesión caducada. Abre Nico Deck desde el icono de la bandeja.');
  const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }));
  if (!j.ok) throw new ApiError(j.error ?? 'Error desconocido');
  return j.data as T;
}

export function connectEvents(onEvent: (e: AdminEvent) => void, onStatus: (connected: boolean) => void): () => void {
  let ws: WebSocket | null = null;
  let stopped = false;
  let retry = 0;
  const open = () => {
    ws = new WebSocket(`ws://${location.host}/events`);
    ws.onopen = () => ws!.send(KEY);
    ws.onmessage = (m) => {
      const d = JSON.parse(String(m.data));
      if (d.t === 'ready') { retry = 0; onStatus(true); return; }
      onEvent(d as AdminEvent);
    };
    ws.onclose = () => {
      onStatus(false);
      if (!stopped) setTimeout(open, Math.min(4000, 500 * ++retry));
    };
  };
  open();
  return () => { stopped = true; ws?.close(); };
}
