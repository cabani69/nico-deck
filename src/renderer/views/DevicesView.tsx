import { useEffect, useState } from 'react';
import { api } from '../api';
import { Empty, Icon, Modal } from '../components/ui';
import { useAsync, useStore } from '../store';

function timeAgo(t: number | null): string {
  if (!t) return 'nunca';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'hace unos segundos';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
}

function deviceIcon(ua: string | null): string {
  if (!ua) return 'Smartphone';
  if (/iPad|Tablet/i.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) return 'Tablet';
  if (/Windows NT|Macintosh|X11/.test(ua) && !/Mobile/.test(ua)) return 'Monitor';
  return 'Smartphone';
}

function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.round((until - now) / 1000));
  return <span className="countdown">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}

export function PairPanel() {
  const { state, toast } = useStore();
  const { run } = useAsync();
  const [showQr, setShowQr] = useState(false);
  if (!state) return null;
  const { pairing } = state;
  const copy = (t: string) => void navigator.clipboard.writeText(t).then(() => toast('Copiado', 'success'));

  return (
    <div className="pair-panel">
      <div className="pair-steps">
        <div className="pair-step">
          <span className="step-n">1</span>
          <div>
            <h4>En el móvil o tablet, abre el navegador y escribe esta dirección</h4>
            <div className="url-list">
              {pairing.urls.map((u) => (
                <div key={u.url} className="url-item">
                  <div>
                    <div className="url-label">{u.label}</div>
                    <code className="url">{u.url.replace('http://', '')}</code>
                    <div className="hint">{u.note}</div>
                  </div>
                  <button className="icon-btn" title="Copiar" onClick={() => copy(u.url)}><Icon name="Copy" /></button>
                </div>
              ))}
              {pairing.urls.length === 0 && <div className="error-text">No hay ninguna red conectada. Conecta el PC al Wi-Fi o por cable.</div>}
            </div>
          </div>
        </div>
        <div className="pair-step">
          <span className="step-n">2</span>
          <div>
            <h4>Introduce este código de vinculación</h4>
            <div className="big-code" aria-label={`Código ${pairing.code.split('').join(' ')}`}>
              {pairing.code.slice(0, 3)}<span className="code-gap" />{pairing.code.slice(3)}
            </div>
            <div className="code-meta">
              Caduca en <Countdown until={pairing.expiresAt} /> · se renueva solo
              <button className="link" onClick={() => void run(() => api({ op: 'newPairCode' }))}>Generar otro</button>
            </div>
          </div>
        </div>
        <div className="pair-step">
          <span className="step-n">3</span>
          <div>
            <h4>Acepta la solicitud que aparecerá aquí</h4>
            <p className="muted">Por seguridad, ningún dispositivo puede controlar el PC sin tu aprobación.</p>
          </div>
        </div>
      </div>
      <div className="qr-box">
        {showQr && pairing.qr ? (<>
          <img src={pairing.qr} alt="Código QR de vinculación" width={200} height={200} />
          <p className="hint center">Opcional: escanéalo con la cámara para abrir la dirección con el código ya escrito.</p>
          <button className="btn small ghost" onClick={() => setShowQr(false)}>Ocultar QR</button>
        </>) : (
          <button className="btn ghost" onClick={() => setShowQr(true)} disabled={!pairing.qr}><Icon name="Camera" /> Mostrar código QR (opcional)</button>
        )}
      </div>
    </div>
  );
}

export function PairRequestDialog() {
  const { pairRequests } = useStore();
  const { busy, run } = useAsync();
  const r = pairRequests[0];
  if (!r) return null;
  return (
    <Modal title="Nueva solicitud de vinculación" onClose={() => void run(() => api({ op: 'rejectPair', id: r.id }))} footer={<>
      <button className="btn ghost" disabled={busy} onClick={() => void run(() => api({ op: 'rejectPair', id: r.id }), 'Solicitud rechazada')}>Rechazar</button>
      <button className="btn primary" disabled={busy} onClick={() => void run(() => api({ op: 'approvePair', id: r.id }), `«${r.deviceName}» vinculado`)}><Icon name="Check" /> Permitir</button>
    </>}>
      <div className="pair-request">
        <div className="pair-request-icon"><Icon name={deviceIcon(r.userAgent)} size={30} /></div>
        <div>
          <div className="inspector-title">{r.deviceName}</div>
          <div className="muted">Dirección {r.ip}</div>
          {r.userAgent && <div className="hint ellipsis" title={r.userAgent}>{r.userAgent}</div>}
        </div>
      </div>
      <p>Este dispositivo ha introducido el código correcto y quiere controlar este PC con Nico Deck. Permítelo solo si es tuyo o de alguien de confianza.</p>
    </Modal>
  );
}

export function DevicesView() {
  const { state } = useStore();
  const { run } = useAsync();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [revoke, setRevoke] = useState<{ id: string; name: string } | null>(null);
  if (!state) return null;
  const devices = [...state.devices].sort((a, b) => Number(b.online) - Number(a.online) || (b.lastSeen ?? 0) - (a.lastSeen ?? 0));

  return (
    <div className="page-view">
      <header className="view-head">
        <div>
          <h1>Vincular dispositivo</h1>
          <p className="muted">Funciona con Android, iPhone, iPad y tablets desde el navegador. Sin cámara, sin cuentas y sin descargar apps.</p>
        </div>
      </header>
      <section className="card"><PairPanel /></section>

      <header className="view-head"><h2>Dispositivos vinculados <span className="muted">({devices.length})</span></h2></header>
      <section className="card">
        {devices.length === 0 ? (
          <Empty icon="Wifi" title="Aún no hay dispositivos">
            <p>Sigue los pasos de arriba para vincular tu primer móvil o tablet.</p>
          </Empty>
        ) : (
          <div className="device-list">
            {devices.map((d) => (
              <div key={d.id} className="device-row">
                <div className={`device-icon ${d.online ? 'online' : ''}`}><Icon name={deviceIcon(d.userAgent)} size={22} /></div>
                <div className="device-info">
                  {renaming === d.id ? (
                    <input autoFocus defaultValue={d.name} maxLength={40}
                      onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== d.name) void run(() => api({ op: 'renameDevice', id: d.id, name: v })); setRenaming(null); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                  ) : <div className="device-name">{d.name}</div>}
                  <div className="muted small">
                    {d.online ? <span className="online-text">● Conectado</span> : <>Última conexión: {timeAgo(d.lastSeen)}</>}
                    {d.lastIp && <> · {d.lastIp}</>} · vinculado {timeAgo(d.createdAt)}
                  </div>
                </div>
                <button className="icon-btn" title="Renombrar" onClick={() => setRenaming(d.id)}><Icon name="PenTool" /></button>
                <button className="btn small danger" onClick={() => setRevoke({ id: d.id, name: d.name })}>Revocar</button>
              </div>
            ))}
          </div>
        )}
      </section>

      {revoke && (
        <Modal title="Revocar acceso" onClose={() => setRevoke(null)} footer={<>
          <button className="btn ghost" onClick={() => setRevoke(null)}>Cancelar</button>
          <button className="btn danger" onClick={() => { void run(() => api({ op: 'revokeDevice', id: revoke.id }), 'Acceso revocado'); setRevoke(null); }}>Revocar</button>
        </>}>
          <p>«{revoke.name}» se desconectará al instante y no podrá volver a usar Nico Deck sin un nuevo código y tu aprobación.</p>
        </Modal>
      )}
    </div>
  );
}
