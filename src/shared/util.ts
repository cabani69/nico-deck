import type { Action, AppConfig, ButtonIcon, DeckButton, Page, Profile } from './schema';

export function newId(): string {
  const bytes = new Uint8Array(9);
  globalThis.crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_'[b & 63];
  return s;
}

export function makeButton(label: string, icon: ButtonIcon | null, action: Action, opts: Partial<DeckButton> = {}): DeckButton {
  return {
    id: newId(), label, showLabel: true, icon, bgColor: '#1c1c28', fgColor: '#ffffff', confirm: false, action, ...opts,
  };
}

export const builtin = (name: string): ButtonIcon => ({ kind: 'builtin', name });

export function makePage(name: string, size: number, buttons: (DeckButton | null)[] = []): Page {
  const slots: (DeckButton | null)[] = new Array(size).fill(null);
  buttons.slice(0, size).forEach((b, i) => (slots[i] = b));
  return { id: newId(), name, slots };
}

/** Ajusta todas las páginas de un perfil a un nuevo tamaño de cuadrícula sin perder botones. */
export function resizeProfileGrid(profile: Profile, rows: number, cols: number): Profile {
  const size = rows * cols;
  const fit = (pages: Page[]): Page[] => {
    const out: Page[] = [];
    for (const page of pages) {
      if (page.slots.length <= size) {
        out.push({ ...page, slots: [...page.slots, ...new Array(size - page.slots.length).fill(null)] });
        continue;
      }
      // Conserva la posición de los que caben y desplaza el resto a huecos libres o a páginas nuevas.
      const slots = page.slots.slice(0, size);
      const overflow = page.slots.slice(size).filter((b): b is DeckButton => !!b);
      for (let i = 0; i < size && overflow.length; i++) if (!slots[i]) slots[i] = overflow.shift()!;
      out.push({ ...page, slots });
      let n = 2;
      while (overflow.length) {
        out.push(makePage(`${page.name} (${n++})`, size, overflow.splice(0, size)));
      }
    }
    return out;
  };
  return {
    ...profile,
    grid: { rows, cols },
    pages: fit(profile.pages),
    folders: profile.folders.map((f) => ({ ...f, pages: fit(f.pages) })),
  };
}

export function findButton(config: AppConfig, buttonId: string): { button: DeckButton; profile: Profile } | null {
  for (const profile of config.profiles) {
    for (const page of [...profile.pages, ...profile.folders.flatMap((f) => f.pages)]) {
      for (const b of page.slots) if (b && b.id === buttonId) return { button: b, profile };
    }
  }
  return null;
}

/** Copia profunda con IDs nuevos (para duplicar botones o perfiles). */
export function cloneButton(b: DeckButton): DeckButton {
  return { ...structuredClone(b), id: newId() };
}

export function cloneProfile(p: Profile): Profile {
  const folderMap = new Map<string, string>();
  for (const f of p.folders) folderMap.set(f.id, newId());
  const clonePage = (pg: Page): Page => ({
    id: newId(),
    name: pg.name,
    slots: pg.slots.map((b) => {
      if (!b) return null;
      const c = cloneButton(b);
      if (c.action.type === 'folder') c.action = { type: 'folder', folderId: folderMap.get(c.action.folderId) ?? c.action.folderId };
      return c;
    }),
  });
  return {
    ...structuredClone(p),
    id: newId(),
    name: `${p.name} (copia)`.slice(0, 40),
    pages: p.pages.map(clonePage),
    folders: p.folders.map((f) => ({ id: folderMap.get(f.id)!, name: f.name, pages: f.pages.map(clonePage) })),
  };
}

/** Cambia los IDs para importar un perfil sin colisiones con los existentes. */
export function reidProfile(p: Profile): Profile {
  const c = cloneProfile(p);
  return { ...c, name: p.name };
}
