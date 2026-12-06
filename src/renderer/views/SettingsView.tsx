import { useRef, useState } from 'react';
import type { DiagnosticItem } from '../../shared/admin';
import { api } from '../api';
import { Field, Icon, Modal, Toggle } from '../components/ui';
import { useAsync, useStore } from '../store';

interface Backup { name: string; mtime: number; size: number }

export function SettingsView() {
  const { state, config, update, toast } = useStore();
  const { busy, run } = useAsync();
  const [diag, setDiag] = useState<DiagnosticItem[] | null>(null);
  const [backups, setBackups] = useState<Backup[] | null>(null);
  const [obsPass, setObsPass] = useState('');
  const [confirm, setConfirm] = useState<null | 'reset' | 'quit' | { restore: string }>(null);
  const [port, setPort] = useState(String(config?.settings.port ?? 39001));
  const importRef = useRef<HTMLInputElement>(null);
  if (!state || !config) return null;
  const s = config.settings;

  const exportAll = () => {
    const blob = new Blob([JSON.stringify({ nicoDeckExport: 1, exportedAt: new Date().toISOString(), config }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `nico-deck-configuracion-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  return (
    <div className="page-view">
      <header className="view-head"><div><h1>Ajustes</h1><p className="muted">Nico Deck {state.system.version} · {state.system.pcName}</p></div></header>

      <div className="settings-grid">
        <section className="card">
          <h3><Icon name="Power" /> Inicio y segundo plano</h3>
          <Toggle label="Iniciar Nico Deck con Windows" hint="Arranca en segundo plano (icono junto al reloj) para que el móvil siempre pueda conectarse."
            checked={state.system.autostart} onChange={(v) => void run(() => api({ op: 'setAutostart', enabled: v }), v ? 'Se iniciará con Windows' : 'Inicio automático desactivado')} />
          <p className="hint">Al cerrar esta ventana, Nico Deck sigue funcionando en la bandeja del sistema. Para salir del todo, usa «Salir» en el icono de la bandeja o el botón de abajo.</p>
          <Toggle label="Vibración al pulsar (Android)" checked={s.hapticFeedback} onChange={(v) => update((d) => { d.settings.hapticFeedback = v; })} />
        </section>

        <section className="card">
          <h3><Icon name="Wifi" /> Red</h3>
          <Field label="Dirección IP que se muestra para vincular" hint="Normalmente «Automática». Elige otra si el PC tiene varias redes (VPN, máquinas virtuales…).">
            <select value={s.preferredIp ?? ''} onChange={(e) => update((d) => { d.settings.preferredIp = e.target.value || null; })}>
              <option value="">Automática</option>
              {state.addresses.map((a) => <option key={a.ip} value={a.ip}>{a.ip} — {a.iface}{a.virtual ? ' (virtual)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Puerto" hint="Cambia el puerto solo si otro programa usa el 39001. Los móviles tendrán que usar la nueva dirección.">
            <div className="input-row">
              <input type="number" min={1024} max={65534} value={port} onChange={(e) => setPort(e.target.value)} />
              <button className="btn" disabled={+port === s.port || !(+port >= 1024 && +port <= 65534)} onClick={() => update((d) => { d.settings.port = +port; })}>Aplicar</button>
            </div>
          </Field>
          {state.system.serverError && <p className="error-text">{state.system.serverError}</p>}
          <div className="btn-row">
            <button className="btn" disabled={busy} onClick={() => void run(async () => setDiag(await api<DiagnosticItem[]>({ op: 'diagnostics' })))}><Icon name="Activity" /> Diagnosticar conexión</button>
            <button className="btn" disabled={busy || state.system.firewallRule === true} onClick={() => void run(async () => {
              const ok = await api<boolean>({ op: 'firewallAdd' });
              toast(ok ? 'Regla de firewall creada' : 'No se creó la regla (permiso denegado o cancelado)', ok ? 'success' : 'error');
            })}><Icon name="Lock" /> {state.system.firewallRule ? 'Firewall configurado' : 'Configurar firewall'}</button>
          </div>
          {diag && (
            <div className="diag">
              {diag.map((d) => (
                <div key={d.id} className={`diag-item ${d.status}`}>
                  <Icon name={d.status === 'ok' ? 'Check' : d.status === 'warn' ? 'Bell' : 'X'} />
                  <div><b>{d.label}</b><div className="small">{d.detail}</div></div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <h3><Icon name="Save" /> Copias de seguridad</h3>
          <p className="hint">Se crean automáticamente antes de restaurar, importar o restablecer, y periódicamente mientras editas.</p>
          <div className="btn-row">
            <button className="btn" onClick={exportAll}><Icon name="Download" /> Exportar configuración</button>
            <button className="btn" onClick={() => importRef.current?.click()}><Icon name="Upload" /> Importar…</button>
            <button className="btn" onClick={() => void run(async () => { await api({ op: 'createBackup' }); setBackups(await api<Backup[]>({ op: 'listBackups' })); }, 'Copia creada')}><Icon name="Plus" /> Crear copia</button>
            <button className="btn" onClick={() => void run(async () => setBackups(await api<Backup[]>({ op: 'listBackups' })))}><Icon name="Clock" /> Ver copias</button>
          </div>
          <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              const j = JSON.parse(await f.text());
              await api({ op: 'importConfig', config: j, mode: 'replace' });
              toast('Configuración importada (se guardó una copia de la anterior)', 'success');
            } catch (x) { toast(`Archivo no válido: ${(x as Error).message}`, 'error'); }
          }} />
          {backups && (
            <div className="backup-list">
              {backups.length === 0 && <p className="muted">No hay copias todavía.</p>}
              {backups.map((b) => (
                <div key={b.name} className="backup-row">
                  <span>{new Date(b.mtime).toLocaleString('es-ES')}</span>
                  <span className="muted small">{b.name.includes('manual') ? 'manual' : b.name.includes('antes') ? 'automática (antes de un cambio)' : 'automática'} · {(b.size / 1024).toFixed(0)} KB</span>
                  <button className="btn small" onClick={() => setConfirm({ restore: b.name })}>Restaurar</button>
                </div>
              ))}
            </div>
          )}
          <div className="btn-row">
            <button className="btn ghost danger" onClick={() => setConfirm('reset')}><Icon name="RotateCcw" /> Restablecer perfiles predefinidos</button>
            <button className="btn ghost" onClick={() => void run(() => api({ op: 'openDataDir' }))}><Icon name="Folder" /> Abrir carpeta de datos</button>
          </div>
        </section>

        <section className="card">
          <h3><Icon name="Radio" /> OBS Studio <span className="pill">opcional</span></h3>
          <Toggle label="Activar integración con OBS" hint="En OBS: Herramientas › Ajustes del servidor WebSocket › Activar." checked={s.obs.enabled} onChange={(v) => update((d) => { d.settings.obs.enabled = v; })} />
          {s.obs.enabled && (<>
            <div className="input-row">
              <Field label="Equipo"><input value={s.obs.host} onChange={(e) => update((d) => { d.settings.obs.host = e.target.value.replace(/[^A-Za-z0-9.-]/g, '') || '127.0.0.1'; })} /></Field>
              <Field label="Puerto"><input type="number" value={s.obs.port} onChange={(e) => update((d) => { d.settings.obs.port = Math.max(1, Math.min(65535, +e.target.value || 4455)); })} /></Field>
            </div>
            <Field label="Contraseña del servidor WebSocket" hint={state.system.obsHasPassword ? 'Hay una contraseña guardada (cifrada con la protección de datos de Windows).' : 'Se guarda cifrada con la protección de datos de Windows (DPAPI).'}>
              <div className="input-row">
                <input type="password" value={obsPass} placeholder={state.system.obsHasPassword ? '••••••••' : ''} onChange={(e) => setObsPass(e.target.value)} autoComplete="off" />
                <button className="btn" onClick={() => void run(async () => { await api({ op: 'setObsPassword', password: obsPass }); setObsPass(''); }, 'Contraseña guardada')}>Guardar</button>
              </div>
            </Field>
            <button className="btn" disabled={busy} onClick={() => void run(async () => toast(`Conectado: ${await api<string>({ op: 'testObs' })}`, 'success'))}><Icon name="Activity" /> Probar conexión</button>
          </>)}
        </section>

        <section className="card">
          <h3><Icon name="Lock" /> Seguridad</h3>
          <ul className="sec-list">
            <li>Solo los dispositivos que apruebas pueden conectarse; puedes revocarlos en cualquier momento.</li>
            <li>El móvil solo puede pulsar los botones que configuras aquí: no existe ningún acceso a una terminal ni a comandos libres.</li>
            <li>El servidor solo acepta conexiones de tu red local y rechaza peticiones de otras webs (CSRF / DNS rebinding).</li>
            <li>Los tokens se guardan como hash; las contraseñas, cifradas con DPAPI.</li>
          </ul>
        </section>

        <section className="card">
          <h3><Icon name="Bot" /> Acerca de</h3>
          <p>Nico Deck {state.system.version} — licencia MIT. Iconos de Lucide (ISC).</p>
          <p className="muted small">Datos: {state.system.dataDir}</p>
          <button className="btn danger" onClick={() => setConfirm('quit')}><Icon name="Power" /> Salir de Nico Deck</button>
        </section>
      </div>

      {confirm && (
        <Modal title={confirm === 'reset' ? 'Restablecer perfiles' : confirm === 'quit' ? 'Salir de Nico Deck' : 'Restaurar copia'} onClose={() => setConfirm(null)} footer={<>
          <button className="btn ghost" onClick={() => setConfirm(null)}>Cancelar</button>
          <button className="btn danger" onClick={() => {
            const c = confirm;
            setConfirm(null);
            if (c === 'reset') void run(() => api({ op: 'resetDefaults' }), 'Perfiles restablecidos');
            else if (c === 'quit') void api({ op: 'quit' }).then(() => window.close());
            else void run(() => api({ op: 'restoreBackup', name: c.restore }), 'Copia restaurada');
          }}>Continuar</button>
        </>}>
          <p>{confirm === 'reset'
            ? 'Se sustituirán todos los perfiles por los predefinidos (General, Gaming, Productividad y Streaming). Antes se guardará una copia de seguridad.'
            : confirm === 'quit'
              ? 'Los móviles dejarán de poder controlar el PC hasta que vuelvas a abrir Nico Deck.'
              : 'Se sustituirá la configuración actual por la de la copia. Antes se guardará una copia de la actual.'}</p>
        </Modal>
      )}
    </div>
  );
}
