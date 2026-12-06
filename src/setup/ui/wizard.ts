// Lógica del asistente de instalación (se ejecuta en la ventana de Edge).
const m = /[#&]k=([A-Za-z0-9_-]+)/.exec(location.hash);
const KEY = m ? m[1] : '';
history.replaceState(null, '', '/');

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
let mode: 'install' | 'uninstall' = 'install';

async function api<T = any>(body: object): Promise<T> {
  const r = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Setup-Key': KEY }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function show(step: string): void {
  document.querySelectorAll<HTMLElement>('.step').forEach((s) => { s.hidden = s.id !== `step-${step}`; });
}

async function close(): Promise<void> {
  try { await api({ op: 'close' }); } catch { /* ya cerrado */ }
  window.close();
}

async function poll(): Promise<void> {
  const p = await api<{ step: string; percent: number; done: boolean; error: string | null; log: string[] }>({ op: 'progress' });
  $('bar-fill').style.width = `${p.percent}%`;
  $('progress-step').textContent = p.step;
  if (p.error) {
    $('error-text').textContent = p.error;
    show('error');
    return;
  }
  if (p.done) {
    $('done-title').textContent = mode === 'install' ? '¡Nico Deck está instalado!' : 'Desinstalación completada';
    $('done-text').textContent = p.step;
    const ul = $('done-log');
    ul.replaceChildren(...p.log.filter((l) => /firewall|regla|conserva/i.test(l)).map((l) => { const li = document.createElement('li'); li.textContent = l; return li; }));
    $('next-steps').hidden = mode !== 'install';
    show('done');
    return;
  }
  setTimeout(() => void poll(), 400);
}

async function start(op: 'install' | 'uninstall'): Promise<void> {
  show('progress');
  $('progress-title').textContent = op === 'install' ? 'Instalando Nico Deck…' : 'Desinstalando Nico Deck…';
  const payload = op === 'install'
    ? { op, options: { desktop: $<HTMLInputElement>('o-desktop').checked, autostart: $<HTMLInputElement>('o-autostart').checked, firewall: $<HTMLInputElement>('o-firewall').checked, launch: $<HTMLInputElement>('o-launch').checked } }
    : { op, keepData: $<HTMLInputElement>('o-keep').checked };
  await api(payload);
  void poll();
}

async function init(): Promise<void> {
  const info = await api<{ mode: 'install' | 'uninstall'; version: string; target: string; existing: boolean }>({ op: 'info' });
  mode = info.mode;
  document.title = mode === 'install' ? 'Instalar Nico Deck' : 'Desinstalar Nico Deck';
  $('subtitle').textContent = `${mode === 'install' ? 'Asistente de instalación' : 'Desinstalación'} · versión ${info.version}`;
  $('target').textContent = info.target;
  $('existing').hidden = !info.existing;
  show(mode === 'install' ? 'welcome' : 'uninstall');
  // Latido: si la ventana se cierra, el instalador termina solo.
  setInterval(() => void api({ op: 'progress' }).catch(() => {}), 5000);
}

document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('[data-close]')) void close();
});
$('go-options').addEventListener('click', () => show('options'));
$('back-welcome').addEventListener('click', () => show('welcome'));
$('do-install').addEventListener('click', () => void start('install'));
$('do-uninstall').addEventListener('click', () => void start('uninstall'));
$('retry').addEventListener('click', () => show(mode === 'install' ? 'options' : 'uninstall'));
void init().catch((e) => { $('error-text').textContent = String(e); show('error'); });
