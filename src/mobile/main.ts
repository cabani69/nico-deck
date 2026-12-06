import './style.css';
import { iconSvg } from '../shared/icons';

// ---------------------------------------------------------------- Tipos
interface PubIcon { kind: 'builtin' | 'emoji' | 'image'; name?: string; value?: string; data?: string }
interface PubButton {
  id: string; label: string; showLabel: boolean; icon: PubIcon | null; bgColor: string; fgColor: string;
  confirm: boolean; kind: string; folderId?: string; target?: string; profileId?: string;
}
interface PubPage { id: string; name: string; slots: (PubButton | null)[] }
interface PubProfile { id: string; name: string; icon: string; grid: { rows: number; cols: number }; pages: PubPage[]; folders: { id: string; name: string; pages: PubPage[] }[] }
interface PubConfig { activeProfileId: string; haptic: boolean; profiles: PubProfile[] }

// ---------------------------------------------------------------- Almacenamiento (tolerante a modo privado)
const store = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string): void { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
  del(k: string): void { try { localStorage.removeItem(k); } catch { /* idem */ } },
};
const K = { token: 'nd.token', name: 'nd.deviceName', profile: 'nd.profile', awake: 'nd.keepAwake' };

// ---------------------------------------------------------------- Utilidades DOM
type Attrs = Record<string, string | number | boolean | undefined | ((e: Event) => void)>;
function h(tag: string, attrs: Attrs = {}, ...children: (Node | string | null | undefined | false)[]): HTMLElement {
  const el = document.createElement(tag);
  for (const k of Object.keys(attrs)) {
    const v = attrs[k];
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, '').toLowerCase(), v);
    else if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}
/** Solo para SVG estáticos de la propia app (nunca datos recibidos). */
function svgIcon(name: string, size = 22): HTMLElement {
  const span = h('span', { class: 'ico', 'aria-hidden': 'true' });
  span.innerHTML = iconSvg(name, size);
  return span;
}
const $app = document.getElementById('app')!;

const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(ua);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

function guessDeviceName(): string {
  if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  const m = /Android[^;]*;\s*([^;)]+?)(?:\s+Build|\))/.exec(ua);
  if (m && m[1] && !/^(K|wv)$/.test(m[1].trim())) return m[1].trim().slice(0, 40);
  if (isAndroid) return /Mobile/.test(ua) ? 'Móvil Android' : 'Tablet Android';
  return 'Mi dispositivo';
}

// Altura real del viewport (iOS Safari: 100vh incluye las barras del navegador).
function setVh(): void {
  document.documentElement.style.setProperty('--vh', `${window.innerHeight * 0.01}px`);
}
setVh();
window.addEventListener('resize', setVh);
window.addEventListener('orientationchange', () => setTimeout(() => { setVh(); if (config) renderDeck(); }, 250));

// ---------------------------------------------------------------- Toasts y diálogos
let toastTimer = 0;
function toast(text: string, kind: 'info' | 'error' | 'ok' = 'info'): void {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast', role: 'status' }); document.body.appendChild(t); }
  t.textContent = text;
  t.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { t!.className = `toast ${kind}`; }, 2600);
}

function modal(title: string, body: (Node | string)[], actions: { label: string; kind?: 'primary' | 'danger' | 'ghost'; onClick?: () => void }[]): () => void {
  const close = () => { overlay.classList.remove('show'); setTimeout(() => overlay.remove(), 200); };
  const overlay = h('div', { class: 'overlay', onClick: (e) => { if (e.target === overlay) close(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('h2', {}, title),
      h('div', { class: 'sheet-body' }, ...body),
      h('div', { class: 'sheet-actions' }, ...actions.map((a) => h('button', {
        class: `btn ${a.kind ?? 'ghost'}`, onClick: () => { close(); a.onClick?.(); },
      }, a.label))),
    ));
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('show'));
  return close;
}

// ================================================================= VINCULACIÓN
let pcName = '';
async function fetchInfo(): Promise<void> {
  try {
    const r = await fetch('/api/info', { cache: 'no-store' });
    const j = await r.json();
    pcName = String(j.pc ?? '');
  } catch { /* sin conexión */ }
}

function codeFromHash(): string {
  const m = /[#&]code=(\d{6})/.exec(location.hash);
  if (m) history.replaceState(null, '', location.pathname);
  return m ? m[1] : '';
}

function renderPair(message?: string, prefill = codeFromHash()): void {
  document.body.className = 'mode-pair';
  const nameInput = h('input', {
    id: 'devname', type: 'text', maxlength: 40, autocomplete: 'off', autocapitalize: 'sentences', value: store.get(K.name) ?? guessDeviceName(),
  }) as HTMLInputElement;
  const codeInput = h('input', {
    id: 'code', type: 'text', inputmode: 'numeric', pattern: '[0-9]*', maxlength: 6, autocomplete: 'one-time-code',
    placeholder: '······', value: prefill, 'aria-label': 'Código de 6 dígitos',
  }) as HTMLInputElement;
  const err = h('p', { class: 'form-error', role: 'alert' }, message ?? '');
  const submit = h('button', { class: 'btn primary block', type: 'submit' }, 'Vincular') as HTMLButtonElement;
  codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 6); });

  const form = h('form', {
    class: 'pair-form', novalidate: true, onSubmit: (e) => {
      e.preventDefault();
      const name = nameInput.value.trim().replace(/[<>\u0000-\u001f]/g, '').slice(0, 40) || guessDeviceName();
      const code = codeInput.value.trim();
      if (!/^\d{6}$/.test(code)) { err.textContent = 'El código tiene 6 números. Lo verás en la pantalla «Vincular» de Nico Deck en tu PC.'; codeInput.focus(); return; }
      store.set(K.name, name);
      submit.disabled = true;
      submit.textContent = 'Enviando…';
      void requestPair(code, name).then((m) => {
        if (m) { err.textContent = m; submit.disabled = false; submit.textContent = 'Vincular'; }
      });
    },
  },
    h('label', { for: 'devname' }, 'Nombre de este dispositivo'), nameInput,
    h('label', { for: 'code' }, 'Código de vinculación'), codeInput,
    err, submit,
  );

  $app.replaceChildren(h('main', { class: 'pair' },
    h('div', { class: 'brand' }, h('img', { src: '/icons/logo.svg', alt: '', width: 64, height: 64 }),
      h('div', {}, h('h1', {}, 'Nico Deck'), h('p', { class: 'muted' }, pcName ? `Conectar con «${pcName}»` : 'Panel táctil para tu PC'))),
    h('section', { class: 'card' }, form),
    h('details', { class: 'help' },
      h('summary', {}, '¿Dónde encuentro el código?'),
      h('ol', {},
        h('li', {}, 'En el PC, abre Nico Deck y entra en «Vincular dispositivo».'),
        h('li', {}, 'Escribe aquí el código de 6 números que aparece en grande.'),
        h('li', {}, 'Confirma la solicitud en el PC. ¡Listo!')),
      h('p', { class: 'muted' }, 'No hace falta cámara, cuenta ni descargar ninguna app. El código caduca a los 5 minutos y se renueva solo.')),
  ));
  if (!prefill) setTimeout(() => codeInput.focus(), 300);
}

async function requestPair(code: string, deviceName: string): Promise<string | null> {
  let r: Response;
  try {
    r = await fetch('/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, deviceName }) });
  } catch {
    return 'No se pudo contactar con el PC. Comprueba que ambos estáis en la misma red Wi-Fi.';
  }
  const j = await r.json().catch(() => ({}));
  if (j.ok) { waitApproval(j.requestId); return null; }
  if (j.error === 'locked') return `Demasiados intentos fallidos. Espera ${Math.ceil((j.retryAfterMs ?? 600000) / 60000)} minutos y vuelve a intentarlo.`;
  if (j.error === 'tooManyPending') return 'Hay demasiadas solicitudes pendientes en el PC. Revísalas allí.';
  if (j.error === 'rateLimited') return 'Demasiados intentos. Espera un momento.';
  return 'Código incorrecto o caducado. Revisa el código que aparece ahora mismo en el PC.';
}

function waitApproval(requestId: string): void {
  let cancelled = false;
  $app.replaceChildren(h('main', { class: 'pair waiting' },
    h('div', { class: 'pulse' }, h('img', { src: '/icons/logo.svg', alt: '', width: 84, height: 84 })),
    h('h1', {}, 'Confirma en el PC'),
    h('p', { class: 'muted' }, `Acepta la solicitud de «${store.get(K.name) ?? ''}» en la ventana de Nico Deck de tu ordenador.`),
    h('button', { class: 'btn ghost', onClick: () => { cancelled = true; renderPair(); } }, 'Cancelar'),
  ));
  const started = Date.now();
  const poll = async () => {
    if (cancelled) return;
    if (Date.now() - started > 3.2 * 60_000) return renderPair('La solicitud ha caducado. Vuelve a intentarlo con el código actual.');
    try {
      const r = await fetch('/api/pair/status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId }) });
      const j = await r.json();
      if (j.status === 'approved' && j.token) {
        store.set(K.token, j.token);
        toast('Dispositivo vinculado', 'ok');
        connect();
        return;
      }
      if (j.status === 'rejected') return renderPair('El PC ha rechazado la solicitud.');
      if (j.status === 'expired' || j.status === 'unknown') return renderPair('La solicitud ha caducado. Vuelve a intentarlo.');
    } catch { /* reintentar */ }
    setTimeout(poll, 1500);
  };
  setTimeout(poll, 1000);
}

// ================================================================= CONEXIÓN
let ws: WebSocket | null = null;
let config: PubConfig | null = null;
let connected = false;
let retry = 0;
let retryTimer = 0;
let disconnectedSince = 0;
let nonce = 1;
const pendingPress = new Map<number, { el: HTMLElement; button: PubButton }>();

function connect(): void {
  const token = store.get(K.token);
  if (!token) { renderPair(); return; }
  clearTimeout(retryTimer);
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  if (!config) renderConnecting();
  const sock = new WebSocket(`ws://${location.host}/ws`);
  ws = sock;
  sock.onopen = () => sock.send(JSON.stringify({ t: 'auth', token }));
  sock.onmessage = (ev) => {
    let m: { t: string; [k: string]: unknown };
    try { m = JSON.parse(String(ev.data)); } catch { return; }
    switch (m.t) {
      case 'authOk':
        connected = true; retry = 0; disconnectedSince = 0;
        setStatus();
        break;
      case 'authFail':
        if (m.reason === 'invalid' || m.reason === 'revoked') { store.del(K.token); config = null; renderPair('Este dispositivo ya no está autorizado. Vuelve a vincularlo.'); }
        break;
      case 'revoked':
        store.del(K.token); config = null; renderPair('El PC ha revocado el acceso de este dispositivo.');
        break;
      case 'config':
        applyConfig(m.config as PubConfig);
        break;
      case 'result':
        onResult(m as unknown as { nonce: number; ok: boolean; error?: string; needsConfirm?: boolean });
        break;
    }
  };
  sock.onclose = (ev) => {
    if (ws !== sock) return;
    connected = false;
    ws = null;
    if (!disconnectedSince) disconnectedSince = Date.now();
    if (ev.code === 4003) { store.del(K.token); config = null; renderPair('Este dispositivo ya no está autorizado. Vuelve a vincularlo.'); return; }
    if (!store.get(K.token)) return;
    setStatus();
    const delay = Math.min(5000, 400 * Math.pow(1.6, retry++));
    retryTimer = window.setTimeout(connect, delay);
  };
  sock.onerror = () => { /* onclose gestiona el reintento */ };
}

// Reconexión inmediata al volver a la app o recuperar la red.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { retry = 0; if (!connected) connect(); void requestWakeLock(); }
});
window.addEventListener('online', () => { retry = 0; if (!connected) connect(); });
window.addEventListener('pageshow', (e) => { if ((e as PageTransitionEvent).persisted && !connected) connect(); });
// Mantener viva la conexión (algunos routers cierran conexiones inactivas).
setInterval(() => { if (ws && connected) ws.send('{"t":"ping"}'); }, 25_000);

function renderConnecting(): void {
  document.body.className = 'mode-pair';
  $app.replaceChildren(h('main', { class: 'pair waiting' },
    h('div', { class: 'pulse' }, h('img', { src: '/icons/logo.svg', alt: '', width: 84, height: 84 })),
    h('h1', {}, 'Conectando…'),
    h('p', { class: 'muted' }, pcName ? `con «${pcName}»` : ''),
  ));
}

// ================================================================= PANEL
interface NavEntry { folderId: string | null; page: number }
let profileId = '';
let nav: NavEntry[] = [{ folderId: null, page: 0 }];

function currentProfile(): PubProfile | null {
  if (!config) return null;
  return config.profiles.find((p) => p.id === profileId) ?? config.profiles.find((p) => p.id === config!.activeProfileId) ?? config.profiles[0] ?? null;
}
function currentPages(p: PubProfile): PubPage[] {
  const top = nav[nav.length - 1];
  if (top.folderId) {
    const f = p.folders.find((x) => x.id === top.folderId);
    if (f) return f.pages;
    nav = [{ folderId: null, page: 0 }];
  }
  return p.pages;
}

function applyConfig(c: PubConfig): void {
  const first = !config;
  config = c;
  if (first) profileId = store.get(K.profile) ?? c.activeProfileId;
  if (!c.profiles.some((p) => p.id === profileId)) { profileId = c.activeProfileId; nav = [{ folderId: null, page: 0 }]; }
  renderDeck();
}

function setStatus(): void {
  const dot = document.getElementById('status');
  if (dot) {
    dot.className = `status ${connected ? 'on' : 'off'}`;
    dot.setAttribute('aria-label', connected ? 'Conectado' : 'Reconectando');
  }
  const bar = document.getElementById('reconnect');
  if (bar) {
    bar.className = `reconnect ${connected ? '' : 'show'}`;
    const longTime = disconnectedSince && Date.now() - disconnectedSince > 12_000;
    const hint = document.getElementById('reconnect-hint');
    if (hint) hint.style.display = longTime ? '' : 'none';
  }
}
setInterval(() => { if (!connected && config) setStatus(); }, 3000);

function renderDeck(): void {
  const p = currentProfile();
  if (!p) return;
  document.body.className = 'mode-deck';
  const pages = currentPages(p);
  const top = nav[nav.length - 1];
  if (top.page >= pages.length) top.page = Math.max(0, pages.length - 1);
  const page = pages[top.page];
  const folderName = top.folderId ? p.folders.find((f) => f.id === top.folderId)?.name : null;

  // Cuadrícula adaptada a la orientación: en vertical se transpone si hay más columnas que filas.
  let { rows, cols } = p.grid;
  const portrait = window.innerHeight > window.innerWidth;
  if ((portrait && cols > rows) || (!portrait && rows > cols)) [rows, cols] = [cols, rows];

  const header = h('header', { class: 'topbar' },
    nav.length > 1
      ? h('button', { class: 'icon-btn', 'aria-label': 'Atrás', onClick: goBack }, svgIcon('ChevronLeft'))
      : h('span', { id: 'status', class: `status ${connected ? 'on' : 'off'}`, role: 'img', 'aria-label': connected ? 'Conectado' : 'Reconectando' }),
    h('button', { class: 'profile-btn', onClick: showProfiles, 'aria-label': 'Cambiar perfil' },
      svgIcon(p.icon, 18), h('span', {}, folderName ?? p.name), svgIcon('ChevronRight', 14)),
    pages.length > 1 ? h('div', { class: 'dots', role: 'tablist' }, ...pages.map((pg, i) => h('button', {
      class: `dot ${i === top.page ? 'active' : ''}`, 'aria-label': `Página ${i + 1}: ${pg.name}`, onClick: () => goPage(i),
    }))) : h('span', { class: 'page-name' }, page?.name ?? ''),
    h('button', { class: 'icon-btn', 'aria-label': 'Menú', onClick: showMenu }, svgIcon('LayoutGrid')),
  );

  const grid = h('section', { class: 'grid', role: 'grid' });
  const slots = page ? page.slots : [];
  const total = rows * cols;
  for (let i = 0; i < total; i++) {
    const b = slots[i] ?? null;
    grid.appendChild(b ? renderButton(b) : h('div', { class: 'key empty', 'aria-hidden': 'true' }));
  }

  const reconnect = h('div', { id: 'reconnect', class: `reconnect ${connected ? '' : 'show'}` },
    h('span', { class: 'spinner' }), h('span', {}, 'Reconectando con el PC…'),
    h('button', { id: 'reconnect-hint', class: 'link', style: 'display:none', onClick: showAddressHelp }, '¿Ha cambiado la dirección?'));

  $app.replaceChildren(header, grid, reconnect);
  layoutGrid(grid, rows, cols);
  attachSwipe(grid, pages.length);
  setStatus();
}

function layoutGrid(grid: HTMLElement, rows: number, cols: number): void {
  const gap = Math.max(6, Math.min(14, Math.round(Math.min(window.innerWidth, window.innerHeight) / 50)));
  const topbar = 52;
  const padX = 12, padY = 10;
  const safeBottom = 8;
  const availW = window.innerWidth - padX * 2;
  const availH = window.innerHeight - topbar - padY * 2 - safeBottom;
  const size = Math.floor(Math.min((availW - gap * (cols - 1)) / cols, (availH - gap * (rows - 1)) / rows));
  grid.style.gridTemplateColumns = `repeat(${cols}, ${size}px)`;
  grid.style.gridTemplateRows = `repeat(${rows}, ${size}px)`;
  grid.style.gridGap = `${gap}px`;
  grid.style.setProperty('--key', `${size}px`);
}

function renderButton(b: PubButton): HTMLElement {
  const content: Node[] = [];
  if (b.icon?.kind === 'image' && b.icon.data && /^data:image\/(png|jpeg|webp);base64,/.test(b.icon.data)) {
    content.push(h('img', { class: 'key-img', src: b.icon.data, alt: '', draggable: 'false' }));
  } else if (b.icon?.kind === 'emoji' && b.icon.value) {
    content.push(h('span', { class: 'key-emoji' }, b.icon.value));
  } else if (b.icon?.kind === 'builtin' && b.icon.name) {
    content.push(svgIcon(b.icon.name, 40));
  }
  if (b.showLabel && b.label) content.push(h('span', { class: 'key-label' }, b.label));
  const el = h('button', {
    class: `key ${b.kind === 'folder' ? 'is-folder' : ''} ${b.confirm ? 'is-guarded' : ''} ${!b.showLabel || !b.label ? 'no-label' : ''}`,
    'aria-label': b.label || 'Botón',
  }, ...content);
  el.style.background = b.bgColor;
  el.style.color = b.fgColor;
  el.addEventListener('click', () => onKey(b, el));
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  return el;
}

function haptic(ms = 12): void {
  if (config?.haptic && 'vibrate' in navigator) try { navigator.vibrate(ms); } catch { /* no soportado */ }
}

function onKey(b: PubButton, el: HTMLElement): void {
  haptic();
  el.classList.remove('pressed');
  void el.offsetWidth;
  el.classList.add('pressed');
  if (b.kind === 'folder' && b.folderId) { nav.push({ folderId: b.folderId, page: 0 }); renderDeck(); return; }
  if (b.kind === 'navigate') {
    if (b.target === 'back') goBack();
    else if (b.target === 'nextPage') goPage(nav[nav.length - 1].page + 1);
    else if (b.target === 'prevPage') goPage(nav[nav.length - 1].page - 1);
    else if (b.target === 'profile' && b.profileId) switchProfile(b.profileId);
    return;
  }
  if (b.kind === 'none') return;
  if (b.confirm) {
    modal(`¿${b.label || 'Ejecutar acción'}?`, ['Esta acción necesita confirmación para evitar pulsaciones accidentales.'], [
      { label: 'Cancelar', kind: 'ghost' },
      { label: 'Confirmar', kind: 'danger', onClick: () => sendPress(b, el, true) },
    ]);
    return;
  }
  sendPress(b, el, false);
}

function sendPress(b: PubButton, el: HTMLElement, confirmed: boolean): void {
  if (!ws || !connected) { toast('Sin conexión con el PC', 'error'); el.classList.add('fail'); setTimeout(() => el.classList.remove('fail'), 500); return; }
  const n = nonce++;
  pendingPress.set(n, { el, button: b });
  el.classList.add('busy');
  ws.send(JSON.stringify({ t: 'press', buttonId: b.id, confirmed, nonce: n }));
  setTimeout(() => { if (pendingPress.delete(n)) el.classList.remove('busy'); }, 15_000);
}

function onResult(r: { nonce: number; ok: boolean; error?: string; needsConfirm?: boolean }): void {
  const p = pendingPress.get(r.nonce);
  if (!p) return;
  pendingPress.delete(r.nonce);
  p.el.classList.remove('busy');
  if (r.ok) {
    p.el.classList.add('ok');
    setTimeout(() => p.el.classList.remove('ok'), 450);
  } else if (r.needsConfirm) {
    onKey({ ...p.button, confirm: true }, p.el);
  } else {
    haptic(60);
    p.el.classList.add('fail');
    setTimeout(() => p.el.classList.remove('fail'), 500);
    toast(r.error ?? 'No se pudo ejecutar', 'error');
  }
}

function goBack(): void {
  if (nav.length > 1) nav.pop();
  renderDeck();
}
function goPage(i: number): void {
  const p = currentProfile();
  if (!p) return;
  const n = currentPages(p).length;
  const top = nav[nav.length - 1];
  const next = Math.max(0, Math.min(n - 1, i));
  if (next === top.page) return;
  top.page = next;
  renderDeck();
}
function switchProfile(id: string): void {
  profileId = id;
  store.set(K.profile, id);
  nav = [{ folderId: null, page: 0 }];
  renderDeck();
}

function attachSwipe(el: HTMLElement, pages: number): void {
  if (pages < 2) return;
  let x0 = 0, y0 = 0, t0 = 0;
  el.addEventListener('touchstart', (e) => { const t = (e as TouchEvent).touches[0]; x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); }, { passive: true });
  el.addEventListener('touchend', (e) => {
    const t = (e as TouchEvent).changedTouches[0];
    const dx = t.clientX - x0, dy = t.clientY - y0;
    if (Date.now() - t0 < 600 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) goPage(nav[nav.length - 1].page + (dx < 0 ? 1 : -1));
  }, { passive: true });
}

function showProfiles(): void {
  if (!config) return;
  const list = h('div', { class: 'list' }, ...config.profiles.map((p) => h('button', {
    class: `list-item ${p.id === currentProfile()?.id ? 'active' : ''}`,
    onClick: () => { close(); switchProfile(p.id); },
  }, svgIcon(p.icon, 20), h('span', {}, p.name))));
  const close = modal('Perfiles', [list], [{ label: 'Cerrar', kind: 'ghost' }]);
}

// ================================================================= MENÚ / PANTALLA
function fullscreenSupported(): boolean {
  const d = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  return !!(d.requestFullscreen || d.webkitRequestFullscreen);
}
function toggleFullscreen(): void {
  const doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  if (doc.fullscreenElement || doc.webkitFullscreenElement) {
    (doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.());
    return;
  }
  try {
    const r = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions) : el.webkitRequestFullscreen?.();
    if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => showInstallHelp());
  } catch {
    showInstallHelp();
  }
}

// --- Mantener la pantalla encendida: Wake Lock (contexto seguro) o vídeo silencioso en bucle.
let wakeLock: { release(): Promise<void> } | null = null;
let awakeVideo: HTMLVideoElement | null = null;
async function requestWakeLock(): Promise<boolean> {
  if (store.get(K.awake) !== '1') return false;
  const nav2 = navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } };
  if (nav2.wakeLock && window.isSecureContext) {
    try { wakeLock = await nav2.wakeLock.request('screen'); return true; } catch { /* seguir con vídeo */ }
  }
  if (!awakeVideo) {
    awakeVideo = h('video', { class: 'awake-video', muted: true, playsinline: true, 'webkit-playsinline': true, loop: true, 'aria-hidden': 'true' }) as HTMLVideoElement;
    awakeVideo.muted = true;
    awakeVideo.src = '/media/keepawake.mp4';
    document.body.appendChild(awakeVideo);
  }
  try { await awakeVideo.play(); return true; } catch { return false; }
}
function releaseWakeLock(): void {
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  awakeVideo?.pause();
}

function showMenu(): void {
  const awake = store.get(K.awake) === '1';
  const items: HTMLElement[] = [];
  if (fullscreenSupported() && !isStandalone()) items.push(h('button', { class: 'list-item', onClick: () => { close(); toggleFullscreen(); } }, svgIcon('MonitorUp', 20), h('span', {}, 'Pantalla completa')));
  items.push(h('button', {
    class: 'list-item', onClick: () => {
      close();
      if (awake) { store.del(K.awake); releaseWakeLock(); toast('La pantalla podrá apagarse'); return; }
      store.set(K.awake, '1');
      void requestWakeLock().then((ok) => ok ? toast('Pantalla siempre encendida', 'ok') : showAwakeHelp());
    },
  }, svgIcon(awake ? 'Moon' : 'Sun', 20), h('span', {}, awake ? 'Permitir que la pantalla se apague' : 'Mantener pantalla encendida')));
  if (!isStandalone()) items.push(h('button', { class: 'list-item', onClick: () => { close(); showInstallHelp(); } }, svgIcon('Download', 20), h('span', {}, 'Añadir a la pantalla de inicio')));
  items.push(h('button', { class: 'list-item', onClick: () => { close(); showAddressHelp(); } }, svgIcon('Wifi', 20), h('span', {}, 'Dirección del PC y reconexión')));
  items.push(h('button', {
    class: 'list-item danger', onClick: () => {
      close();
      modal('¿Desvincular este dispositivo?', ['Tendrás que introducir un nuevo código para volver a usarlo.'], [
        { label: 'Cancelar' },
        { label: 'Desvincular', kind: 'danger', onClick: () => { store.del(K.token); ws?.close(); config = null; renderPair(); } },
      ]);
    },
  }, svgIcon('X', 20), h('span', {}, 'Desvincular')));
  const close = modal('Nico Deck', [h('div', { class: 'list' }, ...items), h('p', { class: 'muted small' }, `${pcName ? `Conectado a ${pcName} · ` : ''}${location.host}`)], [{ label: 'Cerrar' }]);
}

function showInstallHelp(): void {
  const steps = isIOS
    ? ['Abre esta página en Safari.', 'Pulsa el botón Compartir (cuadrado con flecha).', 'Elige «Añadir a pantalla de inicio» y confirma.', 'Abre Nico Deck desde el nuevo icono: se verá a pantalla completa. La primera vez tendrás que vincularlo de nuevo con un código.']
    : isAndroid
      ? ['Abre el menú del navegador (⋮).', 'Pulsa «Añadir a pantalla de inicio» o «Instalar aplicación».', 'Abre Nico Deck desde el nuevo icono.']
      : ['Usa la opción «Añadir a pantalla de inicio» o «Instalar» del menú de tu navegador.'];
  modal('Añadir a la pantalla de inicio', [h('ol', { class: 'steps' }, ...steps.map((s) => h('li', {}, s))),
    h('p', { class: 'muted small' }, 'No necesitas App Store ni Google Play.')], [{ label: 'Entendido', kind: 'primary' }]);
}

function showAwakeHelp(): void {
  const tip = isIOS
    ? 'Ajustes › Pantalla y brillo › Bloqueo automático › Nunca (recuerda volver a activarlo después).'
    : 'Ajustes › Pantalla › Tiempo de espera de la pantalla, y elige el máximo.';
  modal('Mantener la pantalla encendida', [
    'Tu navegador no permite que una página mantenga la pantalla encendida en una red local sin HTTPS.',
    h('p', { class: 'muted' }, `Alternativa: ${tip}`),
  ], [{ label: 'Entendido', kind: 'primary' }]);
}

function showAddressHelp(): void {
  const input = h('input', { type: 'text', inputmode: 'url', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: '192.168.1.50:39001', value: location.host }) as HTMLInputElement;
  modal('Dirección del PC', [
    h('p', {}, 'Si el ordenador ha cambiado de dirección IP, escribe la nueva dirección que aparece en Nico Deck (pantalla «Vincular»).'),
    input,
    h('p', { class: 'muted small' }, 'Consejo: usa la dirección con el nombre del equipo (…​.local) si tu dispositivo la admite; no cambia aunque cambie la IP. En una dirección nueva tendrás que introducir de nuevo el código de vinculación.'),
  ], [
    { label: 'Cancelar' },
    {
      label: 'Ir', kind: 'primary', onClick: () => {
        const v = input.value.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
        if (/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(v)) location.href = `http://${v}/`;
        else toast('Dirección no válida', 'error');
      },
    },
  ]);
}

// ================================================================= ARRANQUE
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* opcional */ });
}
void fetchInfo().then(() => {
  const hashCode = /[#&]code=\d{6}/.test(location.hash);
  if (store.get(K.token) && !hashCode) connect();
  else renderPair();
  void requestWakeLock();
});
// Primer toque: algunos navegadores exigen un gesto para reproducir el vídeo de "pantalla encendida".
document.addEventListener('touchend', () => { if (store.get(K.awake) === '1' && !wakeLock) void requestWakeLock(); }, { once: true, passive: true });
