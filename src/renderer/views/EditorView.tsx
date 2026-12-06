import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Action, AppConfig, DeckButton, Page, Profile } from '../../shared/schema';
import { MAX_COLS, MAX_ROWS, isPcAction } from '../../shared/schema';
import { builtin, cloneButton, cloneProfile, makeButton, makePage, newId, resizeProfileGrid } from '../../shared/util';
import { api } from '../api';
import { ActionEditor, appIconTarget, describeAction, loadIcon } from '../components/ActionEditor';
import { IconPicker } from '../components/IconPicker';
import { DeckKey, Empty, Field, Icon, Modal, Toggle } from '../components/ui';
import { useAsync, useStore } from '../store';

const COLORS = ['#1c1c28', '#2a2a3d', '#6d28d9', '#7c3aed', '#4338ca', '#1d4ed8', '#0e7490', '#15803d', '#b45309', '#b91c1c', '#be185d', '#0f172a', '#ffffff'];
const PROFILE_ICONS = ['Home', 'Gamepad2', 'Briefcase', 'Radio', 'Music', 'Code', 'PenTool', 'Film', 'Star', 'Zap', 'Coffee', 'Rocket'];

interface Sel { profileId: string; folderId: string | null; page: number; slot: number | null }

function pagesOf(p: Profile, folderId: string | null): Page[] {
  if (!folderId) return p.pages;
  return p.folders.find((f) => f.id === folderId)?.pages ?? p.pages;
}

function download(name: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Elimina carpetas que ya no referencia ningún botón (tras borrar un botón de carpeta). */
function pruneFolders(p: Profile): void {
  const refs = new Set<string>();
  const walk = (pages: Page[]) => pages.forEach((pg) => pg.slots.forEach((b) => b?.action.type === 'folder' && refs.add(b.action.folderId)));
  walk(p.pages);
  // Iterar hasta estabilizar (carpetas dentro de carpetas).
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of p.folders) if (refs.has(f.id)) {
      const before = refs.size;
      walk(f.pages);
      if (refs.size !== before) changed = true;
    }
  }
  p.folders = p.folders.filter((f) => refs.has(f.id));
}

export function EditorView() {
  const { config, update, toast, state } = useStore();
  const [sel, setSel] = useState<Sel>(() => ({ profileId: config!.activeProfileId, folderId: null, page: 0, slot: null }));
  const [preview, setPreview] = useState(true);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; text: string; ok: () => void } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const cfg = config!;
  const profile = cfg.profiles.find((p) => p.id === sel.profileId) ?? cfg.profiles[0];
  const pages = pagesOf(profile, sel.folderId);
  const pageIdx = Math.min(sel.page, pages.length - 1);
  const page = pages[pageIdx];
  const folder = sel.folderId ? profile.folders.find((f) => f.id === sel.folderId) : null;
  const selected = sel.slot !== null ? page.slots[sel.slot] ?? null : null;

  useEffect(() => {
    if (!cfg.profiles.some((p) => p.id === sel.profileId)) setSel({ profileId: cfg.profiles[0].id, folderId: null, page: 0, slot: null });
    else if (sel.folderId && !profile.folders.some((f) => f.id === sel.folderId)) setSel({ ...sel, folderId: null, page: 0, slot: null });
  }, [cfg, sel, profile]);

  /** Modifica la página actual (o cualquier parte del perfil) dentro de un update. */
  const editProfile = (fn: (p: Profile, d: AppConfig) => void) => update((d) => {
    const p = d.profiles.find((x) => x.id === profile.id)!;
    fn(p, d);
  });
  const editPage = (fn: (pg: Page, p: Profile) => void) => editProfile((p) => fn(pagesOf(p, sel.folderId)[pageIdx], p));

  const setButton = (slot: number, fn: (b: DeckButton, p: Profile) => void) => editPage((pg, p) => {
    const b = pg.slots[slot];
    if (b) fn(b, p);
  });

  const createButton = (slot: number) => {
    editPage((pg) => { pg.slots[slot] = makeButton('Nuevo botón', builtin('Zap'), { type: 'none' }, { bgColor: '#2a2a3d' }); });
    setSel({ ...sel, slot });
  };

  const deleteButton = (slot: number) => {
    editPage((pg, p) => {
      const wasFolder = pg.slots[slot]?.action.type === 'folder';
      pg.slots[slot] = null;
      if (wasFolder) pruneFolders(p);
    });
    setSel({ ...sel, slot: null });
  };

  const duplicateButton = (slot: number) => {
    const free = page.slots.findIndex((b, i) => !b && i > slot) >= 0 ? page.slots.findIndex((b, i) => !b && i > slot) : page.slots.findIndex((b) => !b);
    if (free < 0) { toast('No hay huecos libres en esta página. Crea una página nueva o amplía la cuadrícula.', 'error'); return; }
    editPage((pg) => { pg.slots[free] = cloneButton(pg.slots[slot]!); });
    setSel({ ...sel, slot: free });
  };

  const moveToPage = (slot: number, target: number) => {
    const dest = pages[target];
    const free = dest.slots.findIndex((b) => !b);
    if (free < 0) { toast('La página de destino está llena', 'error'); return; }
    editProfile((p) => {
      const ps = pagesOf(p, sel.folderId);
      ps[target].slots[free] = ps[pageIdx].slots[slot];
      ps[pageIdx].slots[slot] = null;
    });
    setSel({ ...sel, page: target, slot: free });
  };

  const swap = (a: number, b: number) => {
    if (a === b) return;
    editPage((pg) => { [pg.slots[a], pg.slots[b]] = [pg.slots[b], pg.slots[a]]; });
    setSel({ ...sel, slot: b });
  };

  const setAction = (slot: number, a: Action) => editPage((pg, p) => {
    const b = pg.slots[slot];
    if (!b) return;
    const wasFolder = b.action.type === 'folder';
    if (a.type === 'folder' && a.folderId === '__new__') {
      const size = p.grid.rows * p.grid.cols;
      const f = { id: newId(), name: (b.label || 'Carpeta').slice(0, 40), pages: [makePage('Página 1', size, [makeButton('Atrás', builtin('ArrowLeft'), { type: 'navigate', target: 'back' })])] };
      p.folders.push(f);
      b.action = { type: 'folder', folderId: f.id };
      if (!b.icon || b.icon.kind === 'builtin') b.icon = builtin('Folder');
    } else b.action = a;
    if (wasFolder && a.type !== 'folder') pruneFolders(p);
  });

  // Atajos de teclado del editor.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable || sel.slot === null || !selected) return;
      if (e.key === 'Delete') { e.preventDefault(); deleteButton(sel.slot); }
      if (e.key.toLowerCase() === 'd' && e.ctrlKey) { e.preventDefault(); duplicateButton(sel.slot); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // ---------------- Perfiles
  const addProfile = () => {
    const id = newId();
    update((d) => { d.profiles.push({ id, name: 'Nuevo perfil', icon: 'Star', grid: { rows: 3, cols: 5 }, pages: [makePage('Página 1', 15)], folders: [] }); });
    setSel({ profileId: id, folderId: null, page: 0, slot: null });
    setRenaming(id);
  };
  const deleteProfile = (id: string) => {
    if (cfg.profiles.length < 2) { toast('Debe quedar al menos un perfil', 'error'); return; }
    setConfirm({
      title: 'Eliminar perfil', text: `Se eliminará «${cfg.profiles.find((p) => p.id === id)?.name}» con todos sus botones. Podrás recuperarlo desde una copia de seguridad.`,
      ok: () => update((d) => {
        d.profiles = d.profiles.filter((p) => p.id !== id);
        if (d.activeProfileId === id) d.activeProfileId = d.profiles[0].id;
      }),
    });
  };

  return (
    <div className="editor">
      {/* ------------------------------------------------ Perfiles */}
      <aside className="panel profiles">
        <div className="panel-head">
          <h3>Perfiles</h3>
          <button className="icon-btn" title="Nuevo perfil" onClick={addProfile}><Icon name="Plus" /></button>
        </div>
        <div className="profile-list">
          {cfg.profiles.map((p) => (
            <div key={p.id} className={`profile-item ${p.id === profile.id ? 'active' : ''}`} onClick={() => setSel({ profileId: p.id, folderId: null, page: 0, slot: null })}>
              <Icon name={p.icon} />
              {renaming === p.id ? (
                <input autoFocus defaultValue={p.name} maxLength={40} onClick={(e) => e.stopPropagation()}
                  onBlur={(e) => { const v = e.target.value.trim(); if (v) update((d) => { d.profiles.find((x) => x.id === p.id)!.name = v; }); setRenaming(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }} />
              ) : <span className="profile-name" onDoubleClick={() => setRenaming(p.id)}>{p.name}</span>}
              {cfg.activeProfileId === p.id && <span className="pill" title="Perfil inicial en el móvil">inicio</span>}
            </div>
          ))}
        </div>
        <div className="profile-tools">
          <button className="btn small" onClick={() => setRenaming(profile.id)}><Icon name="PenTool" /> Renombrar</button>
          <button className="btn small" onClick={() => { const c = cloneProfile(profile); update((d) => { d.profiles.push(c); }); setSel({ profileId: c.id, folderId: null, page: 0, slot: null }); }}><Icon name="Copy" /> Duplicar</button>
          <button className="btn small" disabled={cfg.activeProfileId === profile.id} onClick={() => update((d) => { d.activeProfileId = profile.id; })}><Icon name="Home" /> Usar al inicio</button>
          <button className="btn small" onClick={() => download(`nico-deck-perfil-${profile.name.replace(/[^\w-]+/g, '_')}.json`, { nicoDeckProfile: 1, profile })}><Icon name="Download" /> Exportar</button>
          <button className="btn small" onClick={() => importRef.current?.click()}><Icon name="Upload" /> Importar</button>
          <button className="btn small danger" onClick={() => deleteProfile(profile.id)}><Icon name="Trash2" /> Eliminar</button>
          <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              const j = JSON.parse(await f.text());
              if (j.nicoDeckProfile) await api({ op: 'importProfile', profile: j.profile });
              else await api({ op: 'importConfig', config: j, mode: 'merge' });
              toast('Importado correctamente', 'success');
            } catch (x) { toast(`No se pudo importar: ${(x as Error).message}`, 'error'); }
          }} />
        </div>
        <div className="profile-icon-row">
          {PROFILE_ICONS.map((n) => (
            <button key={n} className={`icon-btn ${profile.icon === n ? 'on' : ''}`} title="Icono del perfil" onClick={() => editProfile((p) => { p.icon = n; })}><Icon name={n} /></button>
          ))}
        </div>
      </aside>

      {/* ------------------------------------------------ Lienzo */}
      <section className="canvas">
        <div className="toolbar">
          <div className="crumbs">
            <button className={!folder ? 'on' : ''} onClick={() => setSel({ ...sel, folderId: null, page: 0, slot: null })}><Icon name={profile.icon} /> {profile.name}</button>
            {folder && <>
              <Icon name="ChevronRight" size={14} />
              <button className="on"><Icon name="Folder" /> {folder.name}</button>
            </>}
          </div>
          <div className="toolbar-right">
            <label className="grid-size" title="Tamaño de la cuadrícula">
              <Icon name="LayoutGrid" />
              <select value={profile.grid.rows} onChange={(e) => editProfile((p) => Object.assign(p, resizeProfileGrid(p, +e.target.value, p.grid.cols)))}>
                {Array.from({ length: MAX_ROWS }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} filas</option>)}
              </select>
              ×
              <select value={profile.grid.cols} onChange={(e) => editProfile((p) => Object.assign(p, resizeProfileGrid(p, p.grid.rows, +e.target.value)))}>
                {Array.from({ length: MAX_COLS }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} columnas</option>)}
              </select>
            </label>
            <button className={`btn small ${preview ? 'on' : ''}`} onClick={() => setPreview(!preview)}><Icon name="Monitor" /> Vista móvil</button>
          </div>
        </div>

        <div className="page-tabs">
          {pages.map((pg, i) => (
            <div key={pg.id} className={`page-tab ${i === pageIdx ? 'on' : ''}`} onClick={() => setSel({ ...sel, page: i, slot: null })}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { const from = Number(e.dataTransfer.getData('text/slot')); if (!Number.isNaN(from) && i !== pageIdx) moveToPage(from, i); }}>
              {renaming === pg.id ? (
                <input autoFocus defaultValue={pg.name} maxLength={40}
                  onBlur={(e) => { const v = e.target.value.trim(); if (v) editProfile((p) => { pagesOf(p, sel.folderId)[i].name = v; }); setRenaming(null); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              ) : <span onDoubleClick={() => setRenaming(pg.id)}>{pg.name}</span>}
            </div>
          ))}
          <button className="icon-btn" title="Nueva página" disabled={pages.length >= 20} onClick={() => {
            editProfile((p) => { pagesOf(p, sel.folderId).push(makePage(`Página ${pages.length + 1}`, p.grid.rows * p.grid.cols)); });
            setSel({ ...sel, page: pages.length, slot: null });
          }}><Icon name="Plus" /></button>
          <span className="spacer" />
          <button className="icon-btn" title="Mover página a la izquierda" disabled={pageIdx === 0} onClick={() => { editProfile((p) => { const ps = pagesOf(p, sel.folderId); [ps[pageIdx - 1], ps[pageIdx]] = [ps[pageIdx], ps[pageIdx - 1]]; }); setSel({ ...sel, page: pageIdx - 1 }); }}><Icon name="ChevronLeft" /></button>
          <button className="icon-btn" title="Mover página a la derecha" disabled={pageIdx === pages.length - 1} onClick={() => { editProfile((p) => { const ps = pagesOf(p, sel.folderId); [ps[pageIdx + 1], ps[pageIdx]] = [ps[pageIdx], ps[pageIdx + 1]]; }); setSel({ ...sel, page: pageIdx + 1 }); }}><Icon name="ChevronRight" /></button>
          <button className="icon-btn" title="Renombrar página" onClick={() => setRenaming(page.id)}><Icon name="PenTool" /></button>
          <button className="icon-btn" title="Eliminar página" disabled={pages.length < 2} onClick={() => setConfirm({
            title: 'Eliminar página', text: `Se eliminará «${page.name}» y sus ${page.slots.filter(Boolean).length} botones.`,
            ok: () => { editProfile((p) => { pagesOf(p, sel.folderId).splice(pageIdx, 1); pruneFolders(p); }); setSel({ ...sel, page: Math.max(0, pageIdx - 1), slot: null }); },
          })}><Icon name="Trash2" /></button>
        </div>

        <div className="canvas-body">
          <GridEditor profile={profile} page={page} selected={sel.slot}
            onSelect={(slot) => setSel({ ...sel, slot })}
            onCreate={createButton} onSwap={swap}
            onOpenFolder={(fid) => setSel({ ...sel, folderId: fid, page: 0, slot: null })} />
        </div>
        <p className="canvas-hint"><Icon name="Lightbulb" size={14} /> Arrastra los botones para reordenarlos (también sobre otra pestaña de página). Doble clic en un botón de carpeta para editar su contenido. Supr elimina, Ctrl+D duplica.</p>
      </section>

      {/* ------------------------------------------------ Inspector */}
      <aside className="panel inspector">
        {preview && <PhonePreview profile={profile} page={page} onHide={() => setPreview(false)} />}
        {sel.slot === null ? (
          <Empty icon="LayoutGrid" title="Selecciona un botón">
            <p>Haz clic en un botón para editarlo, o en un hueco vacío para crear uno nuevo.</p>
            {folder && <button className="btn" onClick={() => setSel({ ...sel, folderId: null, page: 0, slot: null })}><Icon name="ArrowLeft" /> Salir de la carpeta</button>}
          </Empty>
        ) : !selected ? (
          <Empty icon="Plus" title="Hueco libre">
            <button className="btn primary" onClick={() => createButton(sel.slot!)}><Icon name="Plus" /> Crear botón aquí</button>
          </Empty>
        ) : (
          <ButtonInspector key={selected.id} button={selected} profile={profile} profiles={cfg.profiles} pages={pages} pageIdx={pageIdx}
            onChange={(fn) => setButton(sel.slot!, fn)}
            onAction={(a) => setAction(sel.slot!, a)}
            onDelete={() => deleteButton(sel.slot!)}
            onDuplicate={() => duplicateButton(sel.slot!)}
            onMove={(i) => moveToPage(sel.slot!, i)}
            onOpenFolder={(fid) => setSel({ ...sel, folderId: fid, page: 0, slot: null })}
            onRenameFolder={(fid, name) => editProfile((p) => { const f = p.folders.find((x) => x.id === fid); if (f) f.name = name; })}
            helperOk={state?.system.helperOk ?? false} />
        )}
      </aside>

      {confirm && (
        <Modal title={confirm.title} onClose={() => setConfirm(null)} footer={<>
          <button className="btn ghost" onClick={() => setConfirm(null)}>Cancelar</button>
          <button className="btn danger" onClick={() => { confirm.ok(); setConfirm(null); }}>Eliminar</button>
        </>}>
          <p>{confirm.text}</p>
        </Modal>
      )}
    </div>
  );
}

// ======================================================================= Cuadrícula
function GridEditor({ profile, page, selected, onSelect, onCreate, onSwap, onOpenFolder }: {
  profile: Profile; page: Page; selected: number | null; onSelect: (i: number | null) => void; onCreate: (i: number) => void;
  onSwap: (a: number, b: number) => void; onOpenFolder: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 800, h: 500 });
  const [over, setOver] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { rows, cols } = profile.grid;
  const gap = 14;
  const size = Math.max(48, Math.min(150, Math.floor(Math.min((box.w - 40 - gap * (cols - 1)) / cols, (box.h - 40 - gap * (rows - 1)) / rows))));

  return (
    <div className="grid-wrap" ref={ref} onClick={(e) => { if (e.target === e.currentTarget) onSelect(null); }}>
      <div className="grid-editor" style={{ gridTemplateColumns: `repeat(${cols}, ${size}px)`, gridTemplateRows: `repeat(${rows}, ${size}px)`, gap }}>
        {Array.from({ length: rows * cols }, (_, i) => {
          const b = page.slots[i] ?? null;
          const dropProps = {
            onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(i); },
            onDragLeave: () => setOver((o) => (o === i ? null : o)),
            onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); const from = Number(e.dataTransfer.getData('text/slot')); if (!Number.isNaN(from)) onSwap(from, i); },
          };
          return (
            <div key={i} className={`slot ${over === i && dragging !== i ? 'drop' : ''} ${dragging === i ? 'dragging' : ''}`} {...dropProps}>
              {b ? (
                <DeckKey button={b} size={size} selected={selected === i}
                  onClick={() => onSelect(i)}
                  dragProps={{
                    draggable: true,
                    onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData('text/slot', String(i)); e.dataTransfer.effectAllowed = 'move'; setDragging(i); onSelect(i); },
                    onDragEnd: () => { setDragging(null); setOver(null); },
                    onDoubleClick: () => { if (b.action.type === 'folder') onOpenFolder(b.action.folderId); },
                  }} />
              ) : (
                <button className={`slot-empty ${selected === i ? 'selected' : ''}`} style={{ width: size, height: size, borderRadius: size * 0.2 }}
                  onClick={() => (selected === i ? onCreate(i) : onSelect(i))} onDoubleClick={() => onCreate(i)} aria-label="Hueco vacío">
                  <Icon name="Plus" size={20} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ======================================================================= Vista previa del móvil
function PhonePreview({ profile, page, onHide }: { profile: Profile; page: Page; onHide: () => void }) {
  const [landscape, setLandscape] = useState(true);
  let { rows, cols } = profile.grid;
  if ((!landscape && cols > rows) || (landscape && rows > cols)) [rows, cols] = [cols, rows];
  const W = landscape ? 272 : 140, H = landscape ? 140 : 272;
  const gap = 5;
  const size = Math.floor(Math.min((W - 16 - gap * (cols - 1)) / cols, (H - 30 - gap * (rows - 1)) / rows));
  return (
    <div className="phone-wrap">
      <div className="phone-title">
        <h3>Vista del móvil</h3>
        <div>
          <button className="icon-btn" title={landscape ? 'Ver en vertical' : 'Ver en horizontal'} onClick={() => setLandscape(!landscape)}><Icon name="RotateCcw" /></button>
          <button className="icon-btn" title="Ocultar vista previa" onClick={onHide}><Icon name="EyeOff" /></button>
        </div>
      </div>
      <div className={`phone ${landscape ? 'land' : 'port'}`} style={{ width: W + 20, height: H + 20 }}>
        <div className="phone-screen" style={{ width: W, height: H }}>
          <div className="phone-bar"><span className="dot-ok" /> {profile.name}</div>
          <div className="phone-grid" style={{ gridTemplateColumns: `repeat(${cols}, ${size}px)`, gridTemplateRows: `repeat(${rows}, ${size}px)`, gap }}>
            {Array.from({ length: rows * cols }, (_, i) => {
              const b = page.slots[i] ?? null;
              return b ? <DeckKey key={i} button={b} size={size} /> : <div key={i} className="phone-empty" style={{ width: size, height: size, borderRadius: size * 0.2 }} />;
            })}
          </div>
        </div>
      </div>
      <p className="hint center">{landscape ? 'Horizontal' : 'Vertical'} · los cambios llegan al móvil al instante</p>
    </div>
  );
}

// ======================================================================= Inspector
function ButtonInspector({ button, profile, profiles, pages, pageIdx, onChange, onAction, onDelete, onDuplicate, onMove, onOpenFolder, onRenameFolder, helperOk }: {
  button: DeckButton; profile: Profile; profiles: Profile[]; pages: Page[]; pageIdx: number;
  onChange: (fn: (b: DeckButton, p: Profile) => void) => void; onAction: (a: Action) => void;
  onDelete: () => void; onDuplicate: () => void; onMove: (i: number) => void; onOpenFolder: (id: string) => void;
  onRenameFolder: (id: string, name: string) => void; helperOk: boolean;
}) {
  const [iconPicker, setIconPicker] = useState(false);
  const { busy, run } = useAsync();
  const folder = button.action.type === 'folder' ? profile.folders.find((f) => f.id === (button.action as { folderId: string }).folderId) : null;
  const canUseAppIcon = button.action.type === 'app' || button.action.type === 'launch';
  const isDefaultLabel = (l: string) => !l || l === 'Nuevo botón';

  const appPicked = (name: string, icon: string | null) => onChange((b) => {
    if (isDefaultLabel(b.label)) b.label = name.slice(0, 40);
    if (icon && (!b.icon || b.icon.kind === 'builtin')) b.icon = { kind: 'image', data: icon };
  });

  const summary = useMemo(() => describeAction(button.action), [button.action]);

  return (
    <div className="inspector-body">
      <div className="inspector-preview">
        <DeckKey button={button} size={96} />
        <div>
          <div className="inspector-title">{button.label || 'Sin nombre'}</div>
          <div className="muted small ellipsis" title={summary}>{summary}</div>
        </div>
      </div>

      <Field label="Nombre">
        <input value={button.label} maxLength={40} onChange={(e) => onChange((b) => { b.label = e.target.value; })} />
      </Field>
      <Toggle label="Mostrar el nombre en el botón" checked={button.showLabel} onChange={(v) => onChange((b) => { b.showLabel = v; })} />

      <Field label="Icono">
        <div className="input-row">
          <button className="btn wide" onClick={() => setIconPicker(true)}><Icon name="Image" /> Cambiar icono…</button>
          {canUseAppIcon && (
            <button className="btn" title="Usar el icono de la aplicación" onClick={() => void run(async () => {
              const a = button.action as Extract<Action, { type: 'app' | 'launch' }>;
              const data = await loadIcon(a.type === 'app' ? appIconTarget(a.appId) : a.path);
              if (!data) throw new Error('No se pudo obtener el icono');
              onChange((b) => { b.icon = { kind: 'image', data }; });
            })}><Icon name="AppWindow" /></button>
          )}
        </div>
      </Field>
      {iconPicker && <IconPicker value={button.icon} onClose={() => setIconPicker(false)} onChange={(icon) => onChange((b) => { b.icon = icon; })} />}

      <Field label="Color de fondo">
        <div className="swatches">
          {COLORS.map((c) => <button key={c} className={`swatch ${button.bgColor === c ? 'on' : ''}`} style={{ background: c }} onClick={() => onChange((b) => { b.bgColor = c; })} aria-label={c} />)}
          <input type="color" value={button.bgColor} onChange={(e) => onChange((b) => { b.bgColor = e.target.value; })} title="Color personalizado" />
        </div>
      </Field>
      <Field label="Color del texto e icono">
        <div className="swatches">
          {['#ffffff', '#e9d5ff', '#bfdbfe', '#fde68a', '#0b0b12'].map((c) => <button key={c} className={`swatch ${button.fgColor === c ? 'on' : ''}`} style={{ background: c }} onClick={() => onChange((b) => { b.fgColor = c; })} aria-label={c} />)}
          <input type="color" value={button.fgColor} onChange={(e) => onChange((b) => { b.fgColor = e.target.value; })} title="Color personalizado" />
        </div>
      </Field>

      <div className="divider" />
      <ActionEditor action={button.action} onChange={onAction} profile={profile} profiles={profiles} onAppPicked={appPicked} />

      {folder && (
        <div className="folder-box">
          <Field label="Nombre de la carpeta">
            <input defaultValue={folder.name} maxLength={40} onBlur={(e) => e.target.value.trim() && onRenameFolder(folder.id, e.target.value.trim())} />
          </Field>
          <button className="btn wide" onClick={() => onOpenFolder(folder.id)}><Icon name="FolderOpen" /> Editar el contenido de la carpeta</button>
        </div>
      )}

      {isPcAction(button.action) && (
        <Toggle label="Pedir confirmación en el móvil" hint="Evita pulsaciones accidentales. Apagar, reiniciar y suspender siempre la piden."
          checked={button.confirm} onChange={(v) => onChange((b) => { b.confirm = v; })} />
      )}

      <div className="divider" />
      <div className="inspector-actions">
        {isPcAction(button.action) && (
          <button className="btn primary" disabled={busy || !helperOk} title={helperOk ? '' : 'El módulo de control aún se está iniciando'}
            onClick={() => void run(() => api({ op: 'testAction', action: button.action }), 'Acción ejecutada en el PC')}>
            <Icon name="Play" /> Probar en el PC
          </button>
        )}
        <button className="btn" onClick={onDuplicate}><Icon name="Copy" /> Duplicar</button>
        {pages.length > 1 && (
          <select className="btn" value="" onChange={(e) => e.target.value !== '' && onMove(+e.target.value)} aria-label="Mover a página">
            <option value="">Mover a…</option>
            {pages.map((p, i) => i !== pageIdx && <option key={p.id} value={i}>{p.name}</option>)}
          </select>
        )}
        <button className="btn danger" onClick={onDelete}><Icon name="Trash2" /> Eliminar</button>
      </div>
    </div>
  );
}

