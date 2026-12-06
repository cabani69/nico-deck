import { useEffect, useMemo, useState } from 'react';
import { KEY_CODES, keyFromDomCode, keyLabel, MODIFIERS } from '../../shared/keys';
import type { Action, PcAction, Profile } from '../../shared/schema';
import { MEDIA_COMMANDS, OBS_COMMANDS, SYSTEM_COMMANDS } from '../../shared/schema';
import { api } from '../api';
import { useAsync } from '../store';
import { Field, Icon, Modal } from './ui';

export const ACTION_TYPES: { type: Action['type']; label: string; group: string; icon: string }[] = [
  { type: 'app', label: 'Abrir aplicación instalada', group: 'Aplicaciones', icon: 'AppWindow' },
  { type: 'launch', label: 'Abrir programa, archivo o carpeta', group: 'Aplicaciones', icon: 'FolderOpen' },
  { type: 'url', label: 'Abrir página web o enlace', group: 'Aplicaciones', icon: 'Globe' },
  { type: 'hotkey', label: 'Atajo de teclado', group: 'Teclado', icon: 'Keyboard' },
  { type: 'keySequence', label: 'Secuencia de teclas', group: 'Teclado', icon: 'Command' },
  { type: 'text', label: 'Escribir texto', group: 'Teclado', icon: 'Type' },
  { type: 'media', label: 'Control multimedia', group: 'Multimedia', icon: 'Music' },
  { type: 'volumeSet', label: 'Fijar volumen', group: 'Multimedia', icon: 'Volume2' },
  { type: 'system', label: 'Acción del sistema', group: 'Sistema', icon: 'Monitor' },
  { type: 'macro', label: 'Macro (varias acciones)', group: 'Avanzado', icon: 'Zap' },
  { type: 'delay', label: 'Esperar', group: 'Avanzado', icon: 'Timer' },
  { type: 'folder', label: 'Abrir carpeta de botones', group: 'Navegación', icon: 'Folder' },
  { type: 'navigate', label: 'Navegar (página / perfil / atrás)', group: 'Navegación', icon: 'ArrowLeftRight' },
  { type: 'obs', label: 'OBS Studio', group: 'Streaming', icon: 'Radio' },
  { type: 'none', label: 'Sin acción', group: 'Otros', icon: 'Square' },
];

export const MEDIA_LABELS: Record<string, string> = {
  volumeUp: 'Subir volumen', volumeDown: 'Bajar volumen', mute: 'Silenciar / activar sonido', playPause: 'Reproducir / pausar',
  next: 'Siguiente canción', previous: 'Canción anterior', stop: 'Detener',
};
export const SYSTEM_LABELS: Record<string, string> = {
  lock: 'Bloquear el ordenador', sleep: 'Suspender', shutdown: 'Apagar', restart: 'Reiniciar', showDesktop: 'Mostrar escritorio',
  screenshot: 'Captura de pantalla (guardar en Imágenes)', screenshotRegion: 'Recorte de pantalla', taskManager: 'Administrador de tareas',
  settings: 'Configuración de Windows', switchApp: 'Cambiar de aplicación (Alt+Tab)', taskView: 'Vista de tareas', explorer: 'Explorador de archivos',
};
export const OBS_LABELS: Record<string, string> = {
  scene: 'Cambiar de escena', toggleRecord: 'Iniciar/detener grabación', toggleStream: 'Iniciar/detener emisión',
  toggleMute: 'Silenciar/activar fuente de audio', toggleReplay: 'Activar/desactivar búfer de repetición', saveReplay: 'Guardar repetición',
};

export function defaultAction(type: Action['type']): Action {
  switch (type) {
    case 'app': return { type: 'app', appId: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', name: 'Calculadora' };
    case 'launch': return { type: 'launch', kind: 'exe', path: 'C:\\Windows\\notepad.exe' };
    case 'url': return { type: 'url', url: 'https://' };
    case 'hotkey': return { type: 'hotkey', keys: ['CTRL', 'C'] };
    case 'keySequence': return { type: 'keySequence', combos: [['CTRL', 'A'], ['CTRL', 'C']], intervalMs: 100 };
    case 'text': return { type: 'text', text: 'Hola' };
    case 'media': return { type: 'media', command: 'playPause' };
    case 'volumeSet': return { type: 'volumeSet', level: 50 };
    case 'system': return { type: 'system', command: 'lock' };
    case 'macro': return { type: 'macro', steps: [{ type: 'delay', ms: 1000 }] };
    case 'delay': return { type: 'delay', ms: 1000 };
    case 'folder': return { type: 'folder', folderId: '__new__' };
    case 'navigate': return { type: 'navigate', target: 'back' };
    case 'obs': return { type: 'obs', command: 'toggleRecord' };
    default: return { type: 'none' };
  }
}

export function describeAction(a: Action): string {
  switch (a.type) {
    case 'app': return a.name ?? a.appId;
    case 'launch': return a.path;
    case 'url': return a.url;
    case 'hotkey': return a.keys.map(keyLabel).join(' + ');
    case 'keySequence': return a.combos.map((c) => c.map(keyLabel).join('+')).join(', ');
    case 'text': return `«${a.text.slice(0, 40)}${a.text.length > 40 ? '…' : ''}»`;
    case 'media': return MEDIA_LABELS[a.command];
    case 'volumeSet': return `Volumen al ${a.level} %`;
    case 'system': return SYSTEM_LABELS[a.command];
    case 'macro': return `${a.steps.length} pasos`;
    case 'delay': return `Esperar ${a.ms / 1000} s`;
    case 'folder': return 'Abrir carpeta';
    case 'navigate': return { nextPage: 'Página siguiente', prevPage: 'Página anterior', back: 'Atrás', profile: 'Cambiar de perfil' }[a.target];
    case 'obs': return `${OBS_LABELS[a.command]}${a.param ? `: ${a.param}` : ''}`;
    default: return 'Sin acción';
  }
}

/** Divide argumentos respetando comillas. */
function splitArgs(s: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(m[1] ?? m[2]);
  return out;
}
const joinArgs = (a: string[] = []) => a.map((x) => (/\s/.test(x) ? `"${x}"` : x)).join(' ');

// ------------------------------------------------------------------ Captura de atajos
export function KeyCapture({ keys, onChange }: { keys: string[]; onChange: (k: string[]) => void }) {
  const [rec, setRec] = useState(false);
  useEffect(() => {
    if (!rec) return;
    const held = new Set<string>();
    const down = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const k = keyFromDomCode(e.code);
      if (!k) return;
      held.add(k);
      if (!(MODIFIERS as readonly string[]).includes(k)) {
        const mods = (MODIFIERS as readonly string[]).filter((m) => held.has(m));
        onChange([...mods, k].slice(0, 6));
        setRec(false);
      }
    };
    const up = (e: KeyboardEvent) => {
      const k = keyFromDomCode(e.code);
      if (k && (MODIFIERS as readonly string[]).includes(k) && held.size === 1 && held.has(k)) { onChange([k]); setRec(false); }
      if (k) held.delete(k);
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); };
  }, [rec, onChange]);

  const mainKey = keys.find((k) => !(MODIFIERS as readonly string[]).includes(k)) ?? '';
  const setMod = (m: string, on: boolean) => {
    const mods = (MODIFIERS as readonly string[]).filter((x) => (x === m ? on : keys.includes(x)));
    onChange(mainKey ? [...mods, mainKey] : mods.length ? mods : keys);
  };
  return (
    <div className="keycap">
      <div className="keycap-row">
        <button type="button" className={`keycap-display ${rec ? 'recording' : ''}`} onClick={() => setRec(!rec)}>
          {rec ? 'Pulsa la combinación…' : keys.map((k) => <kbd key={k}>{keyLabel(k)}</kbd>)}
        </button>
      </div>
      <div className="keycap-row mods">
        {MODIFIERS.map((m) => (
          <label key={m} className="chip-check">
            <input type="checkbox" checked={keys.includes(m)} onChange={(e) => setMod(m, e.target.checked)} /> {keyLabel(m)}
          </label>
        ))}
        <select value={mainKey} onChange={(e) => onChange([...(MODIFIERS as readonly string[]).filter((x) => keys.includes(x)), e.target.value].filter(Boolean))} aria-label="Tecla">
          <option value="">(solo modificadores)</option>
          {Object.keys(KEY_CODES).filter((k) => !(MODIFIERS as readonly string[]).includes(k)).map((k) => <option key={k} value={k}>{keyLabel(k)}</option>)}
        </select>
      </div>
      <div className="hint">Pulsa el recuadro y teclea la combinación, o elígela con los controles (útil para teclas que Windows reserva, como Win).</div>
    </div>
  );
}

// ------------------------------------------------------------------ Selector de apps
interface StartApp { name: string; appId: string }
let appsCache: StartApp[] | null = null;
const iconCache = new Map<string, string>();
export const appIconTarget = (appId: string) => `shell:::{4234d49b-0245-4df3-b780-3893943456e1}\\${appId}`;

export async function loadIcon(target: string): Promise<string | null> {
  if (iconCache.has(target)) return iconCache.get(target)!;
  try {
    const d = await api<string>({ op: 'icon', target });
    iconCache.set(target, d);
    return d;
  } catch {
    return null;
  }
}

function AppIcon({ appId }: { appId: string }) {
  const [src, setSrc] = useState<string | null>(iconCache.get(appIconTarget(appId)) ?? null);
  useEffect(() => {
    let alive = true;
    if (!src) void loadIcon(appIconTarget(appId)).then((s) => alive && setSrc(s));
    return () => { alive = false; };
  }, [appId, src]);
  return src ? <img src={src} alt="" width={32} height={32} /> : <span className="app-icon-ph"><Icon name="AppWindow" /></span>;
}

export function AppPicker({ onPick, onClose }: { onPick: (app: StartApp, icon: string | null) => void; onClose: () => void }) {
  const [apps, setApps] = useState<StartApp[] | null>(appsCache);
  const [q, setQ] = useState('');
  const { run } = useAsync();
  useEffect(() => {
    if (!appsCache) void run(() => api<StartApp[]>({ op: 'listApps' })).then((a) => { appsCache = a ?? []; setApps(appsCache); });
  }, [run]);
  const filtered = useMemo(() => (apps ?? []).filter((a) => a.name.toLowerCase().includes(q.toLowerCase())), [apps, q]);
  return (
    <Modal title="Elegir aplicación instalada" onClose={onClose} wide>
      <input className="search" autoFocus placeholder="Buscar aplicación…" value={q} onChange={(e) => setQ(e.target.value)} />
      {!apps ? <div className="loading">Buscando aplicaciones instaladas…</div> : (
        <div className="app-grid">
          {filtered.slice(0, 300).map((a) => (
            <button key={a.appId} className="app-item" onClick={async () => onPick(a, await loadIcon(appIconTarget(a.appId)))} title={a.appId}>
              <AppIcon appId={a.appId} />
              <span>{a.name}</span>
            </button>
          ))}
          {filtered.length === 0 && <div className="muted">No hay resultados.</div>}
        </div>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ Editor de acciones
interface Props {
  action: Action;
  onChange: (a: Action) => void;
  profile: Profile;
  profiles: Profile[];
  /** En una macro solo se permiten acciones del PC. */
  inMacro?: boolean;
  onAppPicked?: (name: string, icon: string | null) => void;
}

export function ActionEditor({ action, onChange, profile, profiles, inMacro, onAppPicked }: Props) {
  const [picker, setPicker] = useState(false);
  const { run } = useAsync();
  const types = ACTION_TYPES.filter((t) => (inMacro ? !['macro', 'folder', 'navigate', 'none'].includes(t.type) : t.type !== 'delay'));
  const groups = [...new Set(types.map((t) => t.group))];

  return (
    <div className="action-editor">
      <Field label={inMacro ? 'Tipo de paso' : 'Acción'}>
        <select value={action.type} onChange={(e) => onChange(defaultAction(e.target.value as Action['type']))}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {types.filter((t) => t.group === g).map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
            </optgroup>
          ))}
        </select>
      </Field>

      {action.type === 'app' && (
        <Field label="Aplicación" hint={<span className="mono">{action.appId}</span>}>
          <button className="btn wide" onClick={() => setPicker(true)}><Icon name="AppWindow" /> {action.name ?? 'Elegir aplicación…'}</button>
          {picker && <AppPicker onClose={() => setPicker(false)} onPick={(a, icon) => {
            setPicker(false);
            onChange({ type: 'app', appId: a.appId, name: a.name.slice(0, 120) });
            onAppPicked?.(a.name, icon);
          }} />}
        </Field>
      )}

      {action.type === 'launch' && (<>
        <Field label="Tipo">
          <div className="seg">
            {([['exe', 'Programa'], ['file', 'Archivo'], ['folder', 'Carpeta'], ['shortcut', 'Acceso directo']] as const).map(([k, l]) => (
              <button key={k} className={action.kind === k ? 'on' : ''} onClick={() => onChange({ ...action, kind: k })}>{l}</button>
            ))}
          </div>
        </Field>
        <Field label="Ruta">
          <div className="input-row">
            <input value={action.path} onChange={(e) => onChange({ ...action, path: e.target.value })} spellCheck={false} />
            <button className="btn" onClick={() => void run(async () => {
              const p = await api<string>({ op: 'pick', kind: action.kind === 'folder' ? 'folder' : action.kind === 'file' ? 'file' : 'exe' });
              if (!p) return;
              const kind = action.kind === 'folder' ? 'folder' : /\.lnk$/i.test(p) ? 'shortcut' : /\.exe$/i.test(p) ? 'exe' : action.kind;
              onChange({ ...action, path: p, kind });
              const name = p.split('\\').pop()!.replace(/\.(exe|lnk|url)$/i, '');
              onAppPicked?.(name, await loadIcon(p));
            })}>Examinar…</button>
          </div>
        </Field>
        {action.kind !== 'folder' && (
          <Field label="Argumentos (opcional)" hint="Se pasan al programa tal cual. Usa comillas para valores con espacios.">
            <input value={joinArgs(action.args)} onChange={(e) => {
              const args = splitArgs(e.target.value);
              onChange({ ...action, args: args.length ? args : undefined });
            }} spellCheck={false} />
          </Field>
        )}
      </>)}

      {action.type === 'url' && (
        <Field label="Dirección" hint="Webs (https://…) y enlaces de apps como steam://, discord://, spotify:, ms-settings:…">
          <input value={action.url} onChange={(e) => onChange({ ...action, url: e.target.value })} spellCheck={false} />
        </Field>
      )}

      {action.type === 'hotkey' && (
        <Field label="Combinación">
          <KeyCapture keys={action.keys} onChange={(keys) => keys.length && onChange({ ...action, keys })} />
        </Field>
      )}

      {action.type === 'keySequence' && (<>
        <Field label="Combinaciones (en orden)">
          <div className="seq-list">
            {action.combos.map((c, i) => (
              <div key={i} className="seq-item">
                <span className="step-n">{i + 1}</span>
                <KeyCapture keys={c} onChange={(keys) => {
                  if (!keys.length) return;
                  const combos = action.combos.slice(); combos[i] = keys; onChange({ ...action, combos });
                }} />
                <button className="icon-btn" aria-label="Quitar" disabled={action.combos.length < 2}
                  onClick={() => onChange({ ...action, combos: action.combos.filter((_, j) => j !== i) })}><Icon name="Trash2" /></button>
              </div>
            ))}
          </div>
          <button className="btn" disabled={action.combos.length >= 50} onClick={() => onChange({ ...action, combos: [...action.combos, ['ENTER']] })}><Icon name="Plus" /> Añadir combinación</button>
        </Field>
        <Field label={`Pausa entre teclas: ${action.intervalMs} ms`}>
          <input type="range" min={0} max={2000} step={50} value={action.intervalMs} onChange={(e) => onChange({ ...action, intervalMs: +e.target.value })} />
        </Field>
      </>)}

      {action.type === 'text' && (<>
        <Field label="Texto a escribir" hint="Se escribe en la ventana activa del PC. Admite acentos, emojis y saltos de línea.">
          <textarea rows={4} maxLength={4000} value={action.text} onChange={(e) => onChange({ ...action, text: e.target.value || ' ' })} />
        </Field>
        <label className="chip-check"><input type="checkbox" checked={!!action.pressEnter} onChange={(e) => onChange({ ...action, pressEnter: e.target.checked || undefined })} /> Pulsar Intro al terminar</label>
      </>)}

      {action.type === 'media' && (
        <Field label="Orden" hint="Compatible con Spotify, navegadores y la mayoría de reproductores.">
          <select value={action.command} onChange={(e) => onChange({ ...action, command: e.target.value as typeof action.command })}>
            {MEDIA_COMMANDS.map((c) => <option key={c} value={c}>{MEDIA_LABELS[c]}</option>)}
          </select>
        </Field>
      )}

      {action.type === 'volumeSet' && (
        <Field label={`Volumen: ${action.level} %`}>
          <input type="range" min={0} max={100} value={action.level} onChange={(e) => onChange({ ...action, level: +e.target.value })} />
        </Field>
      )}

      {action.type === 'system' && (
        <Field label="Acción" hint={['shutdown', 'restart', 'sleep'].includes(action.command) ? 'El móvil pedirá confirmación antes de ejecutarla. Apagar y reiniciar dan 5 segundos de margen.' : undefined}>
          <select value={action.command} onChange={(e) => onChange({ ...action, command: e.target.value as typeof action.command })}>
            {SYSTEM_COMMANDS.map((c) => <option key={c} value={c}>{SYSTEM_LABELS[c]}</option>)}
          </select>
        </Field>
      )}

      {action.type === 'delay' && (
        <Field label={`Esperar ${(action.ms / 1000).toFixed(1)} s`}>
          <input type="range" min={100} max={30000} step={100} value={action.ms} onChange={(e) => onChange({ ...action, ms: +e.target.value })} />
        </Field>
      )}

      {action.type === 'obs' && (<>
        <Field label="Orden de OBS" hint="Requiere OBS Studio 28+ con el servidor WebSocket activo y la integración habilitada en Ajustes.">
          <select value={action.command} onChange={(e) => onChange({ type: 'obs', command: e.target.value as typeof action.command, param: action.param })}>
            {OBS_COMMANDS.map((c) => <option key={c} value={c}>{OBS_LABELS[c]}</option>)}
          </select>
        </Field>
        {(action.command === 'scene' || action.command === 'toggleMute') && (
          <Field label={action.command === 'scene' ? 'Nombre exacto de la escena' : 'Nombre exacto de la fuente de audio'}>
            <input value={action.param ?? ''} onChange={(e) => onChange({ ...action, param: e.target.value || undefined })} />
          </Field>
        )}
      </>)}

      {action.type === 'folder' && (
        <Field label="Carpeta" hint="Las carpetas agrupan botones en submenús. El móvil muestra un botón para volver.">
          <select value={action.folderId} onChange={(e) => onChange({ type: 'folder', folderId: e.target.value })}>
            <option value="__new__">➕ Crear carpeta nueva</option>
            {profile.folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </Field>
      )}

      {action.type === 'navigate' && (<>
        <Field label="Destino">
          <select value={action.target} onChange={(e) => onChange({ type: 'navigate', target: e.target.value as typeof action.target, profileId: e.target.value === 'profile' ? profiles[0].id : undefined })}>
            <option value="back">Atrás (salir de la carpeta)</option>
            <option value="nextPage">Página siguiente</option>
            <option value="prevPage">Página anterior</option>
            <option value="profile">Cambiar a otro perfil</option>
          </select>
        </Field>
        {action.target === 'profile' && (
          <Field label="Perfil">
            <select value={action.profileId} onChange={(e) => onChange({ ...action, profileId: e.target.value })}>
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        )}
      </>)}

      {action.type === 'macro' && <MacroEditor steps={action.steps} onChange={(steps) => onChange({ type: 'macro', steps })} profile={profile} profiles={profiles} />}
    </div>
  );
}

function MacroEditor({ steps, onChange, profile, profiles }: { steps: PcAction[]; onChange: (s: PcAction[]) => void; profile: Profile; profiles: Profile[] }) {
  const [open, setOpen] = useState<number | null>(steps.length === 1 ? 0 : null);
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= steps.length) return;
    const s = steps.slice();
    [s[i], s[j]] = [s[j], s[i]];
    onChange(s);
    setOpen(j);
  };
  return (
    <div className="macro">
      <div className="macro-title">Pasos de la macro <span className="muted">({steps.length}/50)</span></div>
      {steps.map((s, i) => {
        const t = ACTION_TYPES.find((x) => x.type === s.type)!;
        return (
          <div key={i} className={`macro-step ${open === i ? 'open' : ''}`}>
            <div className="macro-step-head" onClick={() => setOpen(open === i ? null : i)}>
              <span className="step-n">{i + 1}</span>
              <Icon name={t.icon} />
              <span className="macro-step-text"><b>{t.label}</b><span className="muted">{describeAction(s)}</span></span>
              <button className="icon-btn" aria-label="Subir" disabled={i === 0} onClick={(e) => { e.stopPropagation(); move(i, -1); }}><Icon name="ChevronLeft" className="rot90" /></button>
              <button className="icon-btn" aria-label="Bajar" disabled={i === steps.length - 1} onClick={(e) => { e.stopPropagation(); move(i, 1); }}><Icon name="ChevronRight" className="rot90" /></button>
              <button className="icon-btn" aria-label="Eliminar paso" disabled={steps.length < 2} onClick={(e) => { e.stopPropagation(); onChange(steps.filter((_, j) => j !== i)); setOpen(null); }}><Icon name="Trash2" /></button>
            </div>
            {open === i && (
              <div className="macro-step-body">
                <ActionEditor inMacro action={s} profile={profile} profiles={profiles}
                  onChange={(a) => { const n = steps.slice(); n[i] = a as PcAction; onChange(n); }} />
              </div>
            )}
          </div>
        );
      })}
      <div className="macro-add">
        <button className="btn" disabled={steps.length >= 50} onClick={() => { onChange([...steps, { type: 'delay', ms: 1000 }]); setOpen(steps.length); }}><Icon name="Timer" /> Añadir espera</button>
        <button className="btn" disabled={steps.length >= 50} onClick={() => { onChange([...steps, defaultAction('app') as PcAction]); setOpen(steps.length); }}><Icon name="Plus" /> Añadir acción</button>
      </div>
    </div>
  );
}
