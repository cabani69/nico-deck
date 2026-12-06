import { useMemo, useRef, useState } from 'react';
import { ICON_NAMES } from '../../shared/icons';
import type { ButtonIcon } from '../../shared/schema';
import { Icon, Modal } from './ui';

const EMOJIS = '🎮 🎧 🎵 🎬 📺 🎙️ 📷 💬 📧 📅 📁 📝 💻 🖥️ ⌨️ 🖱️ 🔊 🔇 ⏯️ ⏭️ ⏮️ 🔒 💤 ⚡ 🔥 ⭐ ❤️ ✅ ❌ 🚀 🏆 🎯 🧠 ☕ 🍕 🌙 ☀️ 🌐 🔍 📌 🛒 💡 🔔 🎨 🧩 🕹️ 📊 📞 🎤'.split(' ');

/** Convierte una imagen local en un PNG cuadrado de 144 px (data URL) para el botón. */
export async function imageFileToDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp|gif|bmp|svg\+xml)$/.test(file.type)) throw new Error('Formato de imagen no compatible');
  if (file.size > 15 * 1024 * 1024) throw new Error('La imagen es demasiado grande (máx. 15 MB)');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('No se pudo leer la imagen'));
      i.src = url;
    });
    const S = 144;
    const c = document.createElement('canvas');
    c.width = S; c.height = S;
    const g = c.getContext('2d')!;
    const r = Math.min(S / img.width, S / img.height);
    const w = img.width * r, h = img.height * r;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (S - w) / 2, (S - h) / 2, w, h);
    let data = c.toDataURL('image/png');
    if (data.length > 380_000) data = c.toDataURL('image/webp', 0.85);
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function IconPicker({ value, onChange, onClose }: { value: ButtonIcon | null; onChange: (i: ButtonIcon | null) => void; onClose: () => void }) {
  const [tab, setTab] = useState<'builtin' | 'emoji' | 'image'>(value?.kind ?? 'builtin');
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const names = useMemo(() => ICON_NAMES.filter((n) => n.toLowerCase().includes(q.toLowerCase())), [q]);

  return (
    <Modal title="Icono del botón" onClose={onClose} wide footer={<>
      <button className="btn ghost" onClick={() => { onChange(null); onClose(); }}>Sin icono</button>
      <button className="btn" onClick={onClose}>Cerrar</button>
    </>}>
      <div className="tabs">
        <button className={tab === 'builtin' ? 'on' : ''} onClick={() => setTab('builtin')}>Iconos</button>
        <button className={tab === 'emoji' ? 'on' : ''} onClick={() => setTab('emoji')}>Emoji</button>
        <button className={tab === 'image' ? 'on' : ''} onClick={() => setTab('image')}>Imagen propia</button>
      </div>
      {tab === 'builtin' && (<>
        <input className="search" placeholder="Buscar icono (en inglés: music, folder, game…)" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <div className="icon-grid">
          {names.map((n) => (
            <button key={n} title={n} className={value?.kind === 'builtin' && value.name === n ? 'on' : ''} onClick={() => { onChange({ kind: 'builtin', name: n }); onClose(); }}>
              <Icon name={n} size={22} />
            </button>
          ))}
        </div>
      </>)}
      {tab === 'emoji' && (<>
        <div className="icon-grid emoji">
          {EMOJIS.map((e) => <button key={e} onClick={() => { onChange({ kind: 'emoji', value: e }); onClose(); }}>{e}</button>)}
        </div>
        <div className="input-row">
          <input placeholder="O escribe/pega cualquier emoji" maxLength={16} onKeyDown={(e) => {
            const v = (e.target as HTMLInputElement).value.trim();
            if (e.key === 'Enter' && v) { onChange({ kind: 'emoji', value: v }); onClose(); }
          }} />
        </div>
      </>)}
      {tab === 'image' && (
        <div className="image-drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={async (e) => {
            e.preventDefault();
            const f = e.dataTransfer.files[0];
            if (!f) return;
            try { onChange({ kind: 'image', data: await imageFileToDataUrl(f) }); onClose(); } catch (x) { setErr((x as Error).message); }
          }}>
          <Icon name="Image" size={36} />
          <p>Arrastra aquí una imagen (PNG, JPG, WEBP, GIF, SVG) o</p>
          <button className="btn primary" onClick={() => fileRef.current?.click()}>Elegir imagen…</button>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/svg+xml" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try { onChange({ kind: 'image', data: await imageFileToDataUrl(f) }); onClose(); } catch (x) { setErr((x as Error).message); }
          }} />
          {err && <p className="error-text">{err}</p>}
          <p className="hint">Se adapta automáticamente a 144×144 px y se guarda dentro de la configuración.</p>
        </div>
      )}
    </Modal>
  );
}
