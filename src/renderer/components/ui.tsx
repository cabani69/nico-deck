import { useEffect, type ReactNode } from 'react';
import { iconSvg } from '../../shared/icons';
import type { ButtonIcon, DeckButton } from '../../shared/schema';

/** Icono SVG estático de la librería interna (nunca HTML de terceros). */
export function Icon({ name, size = 18, className = '' }: { name: string; size?: number; className?: string }) {
  return <span className={`ico ${className}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg(name, size) }} />;
}

export function Modal({ title, onClose, children, footer, wide }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="X" /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="toggle-row">
      <span>
        <span className="toggle-label">{label}</span>
        {hint && <span className="hint">{hint}</span>}
      </span>
      <button type="button" role="switch" aria-checked={checked} className={`toggle ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}>
        <span />
      </button>
    </label>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function KeyFace({ icon, size }: { icon: ButtonIcon | null; size: number }) {
  if (!icon) return null;
  if (icon.kind === 'image') return <img className="key-img" src={icon.data} alt="" draggable={false} />;
  if (icon.kind === 'emoji') return <span className="key-emoji" style={{ fontSize: size * 0.38 }}>{icon.value}</span>;
  return <Icon name={icon.name} size={Math.round(size * (0.4))} />;
}

/** Botón tal y como se verá en el móvil. */
export function DeckKey({ button, size, selected, onClick, dragProps }: {
  button: DeckButton; size: number; selected?: boolean; onClick?: () => void; dragProps?: Record<string, unknown>;
}) {
  const noLabel = !button.showLabel || !button.label;
  return (
    <button
      type="button"
      className={`deck-key ${selected ? 'selected' : ''} ${noLabel ? 'no-label' : ''}`}
      style={{ background: button.bgColor, color: button.fgColor, width: size, height: size, borderRadius: size * 0.2 }}
      onClick={onClick}
      title={button.label}
      {...dragProps}
    >
      <KeyFace icon={button.icon} size={noLabel ? size * 1.25 : size} />
      {!noLabel && <span className="key-label" style={{ fontSize: Math.max(9, size * 0.13) }}>{button.label}</span>}
      {button.action.type === 'folder' && <span className="key-badge folder" />}
      {(button.confirm || ['shutdown', 'restart', 'sleep'].includes((button.action as { command?: string }).command ?? '')) && <span className="key-badge guard" />}
    </button>
  );
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      <Icon name={icon} size={36} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
