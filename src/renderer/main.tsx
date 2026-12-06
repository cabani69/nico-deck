import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { KEY } from './api';
import { Icon } from './components/ui';
import { StoreProvider, useStore, type View } from './store';
import { DevicesView, PairRequestDialog } from './views/DevicesView';
import { EditorView } from './views/EditorView';
import { SettingsView } from './views/SettingsView';

const NAV: { id: View; label: string; icon: string }[] = [
  { id: 'editor', label: 'Botones', icon: 'LayoutGrid' },
  { id: 'devices', label: 'Dispositivos', icon: 'Wifi' },
  { id: 'settings', label: 'Ajustes', icon: 'Settings' },
];

function Shell() {
  const { state, config, online, view, setView, saving, saveError, toasts, pairRequests } = useStore();
  const onlineCount = state?.devices.filter((d) => d.online).length ?? 0;

  if (!KEY) {
    return <div className="fatal"><img src="/logo.svg" alt="" width={72} /><h2>Abre Nico Deck desde su icono</h2><p>Esta ventana necesita una sesión válida. Usa el acceso directo o el icono de la bandeja del sistema.</p></div>;
  }
  if (!state || !config) {
    return <div className="fatal"><img src="/logo.svg" alt="" width={72} className="breathe" /><p>{online ? 'Cargando…' : 'Conectando con Nico Deck…'}</p></div>;
  }
  return (
    <div className="shell">
      <nav className="sidebar">
        <div className="brand"><img src="/logo.svg" alt="" width={34} height={34} /><span>Nico <b>Deck</b></span></div>
        {NAV.map((n) => (
          <button key={n.id} className={`nav-item ${view === n.id ? 'on' : ''}`} onClick={() => setView(n.id)}>
            <Icon name={n.icon} /> {n.label}
            {n.id === 'devices' && pairRequests.length > 0 && <span className="badge">{pairRequests.length}</span>}
          </button>
        ))}
        <div className="sidebar-spacer" />
        <div className="status-card">
          <div className={`status-line ${state.system.serverError ? 'err' : 'ok'}`}>
            <span className="led" /> {state.system.serverError ? 'Servidor detenido' : 'Servidor activo'}
          </div>
          <div className="muted small">{onlineCount === 0 ? 'Ningún dispositivo conectado' : `${onlineCount} dispositivo${onlineCount > 1 ? 's' : ''} conectado${onlineCount > 1 ? 's' : ''}`}</div>
          {state.pairing.urls[0] && <code className="small">{state.pairing.urls[0].url.replace('http://', '')}</code>}
          <button className="btn small primary" onClick={() => setView('devices')}><Icon name="Plus" /> Vincular dispositivo</button>
        </div>
        <div className={`save-state ${saving}`}>
          {saving === 'pending' && 'Guardando…'}
          {saving === 'saved' && <><Icon name="Check" size={14} /> Cambios guardados y sincronizados</>}
          {saving === 'error' && <span title={saveError ?? ''}><Icon name="X" size={14} /> No se pudo guardar</span>}
        </div>
      </nav>
      <main className="main">
        {!online && <div className="banner error">Se ha perdido la conexión con Nico Deck. Reintentando…</div>}
        {state.notices.map((n) => <div key={n} className="banner warn">{n}</div>)}
        {saving === 'error' && saveError && <div className="banner error">Cambio no guardado: {saveError}</div>}
        {view === 'editor' && <EditorView />}
        {view === 'devices' && <DevicesView />}
        {view === 'settings' && <SettingsView />}
      </main>
      <PairRequestDialog />
      <div className="toasts">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <Shell />
    </StoreProvider>
  </StrictMode>,
);
