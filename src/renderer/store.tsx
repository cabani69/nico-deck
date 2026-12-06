import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { AdminState, PendingPair } from '../shared/admin';
import { configSchema, type AppConfig } from '../shared/schema';
import { api, connectEvents } from './api';

export interface Toast { id: number; kind: 'info' | 'error' | 'success'; text: string }

interface Ctx {
  state: AdminState | null;
  config: AppConfig | null;
  online: boolean;
  saving: 'idle' | 'pending' | 'saved' | 'error';
  saveError: string | null;
  /** Aplica un cambio a la configuración y la guarda (con validación) automáticamente. */
  update: (fn: (draft: AppConfig) => void) => void;
  replaceConfig: (c: AppConfig) => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  toasts: Toast[];
  pairRequests: PendingPair[];
  refresh: () => Promise<void>;
  view: View;
  setView: (v: View) => void;
}
export type View = 'editor' | 'devices' | 'settings';

const StoreCtx = createContext<Ctx | null>(null);
export const useStore = () => useContext(StoreCtx)!;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AdminState | null>(null);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [online, setOnline] = useState(false);
  const [saving, setSaving] = useState<Ctx['saving']>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [view, setView] = useState<View>('editor');
  const dirty = useRef(false);
  const revision = useRef(0);
  const saveTimer = useRef<number>(0);
  const latest = useRef<AppConfig | null>(null);

  const toast = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3500);
  }, []);

  const adopt = useCallback((s: AdminState) => {
    setState(s);
    if (!dirty.current && s.revision !== revision.current) {
      revision.current = s.revision;
      latest.current = s.config;
      setConfig(s.config);
    }
  }, []);

  const refresh = useCallback(async () => adopt(await api<AdminState>({ op: 'state' })), [adopt]);

  useEffect(() => {
    void refresh().catch((e) => toast((e as Error).message, 'error'));
    return connectEvents((ev) => {
      if (ev.t === 'quit') { window.close(); return; }
      if (ev.t === 'state') adopt(ev.state);
      else if (ev.t === 'toast') {
        if (ev.text === 'pair') setView('devices');
        else toast(ev.text, ev.kind);
      }
    }, (c) => {
      setOnline(c);
      if (c) void refresh().catch(() => {});
    });
  }, [adopt, refresh, toast]);

  const flush = useCallback(async () => {
    const cfg = latest.current;
    if (!cfg) return;
    const parsed = configSchema.safeParse(cfg);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setSaving('error');
      setSaveError(`${issue.path.join(' › ')}: ${issue.message}`);
      return;
    }
    try {
      const r = await api<{ revision: number }>({ op: 'saveConfig', config: parsed.data, baseRevision: revision.current });
      revision.current = r.revision;
      if (latest.current === cfg) { dirty.current = false; setSaving('saved'); }
      setSaveError(null);
    } catch (e) {
      setSaving('error');
      setSaveError((e as Error).message);
    }
  }, []);

  const update = useCallback((fn: (draft: AppConfig) => void) => {
    const base = latest.current;
    if (!base) return;
    const draft = structuredClone(base);
    fn(draft);
    latest.current = draft;
    dirty.current = true;
    setConfig(draft);
    setSaving('pending');
    clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => void flush(), 350);
  }, [flush]);

  const replaceConfig = useCallback((c: AppConfig) => update((d) => { Object.assign(d, structuredClone(c)); }), [update]);

  return (
    <StoreCtx.Provider value={{
      state, config, online, saving, saveError, update, replaceConfig, toast, toasts,
      pairRequests: state?.pending ?? [], refresh, view, setView,
    }}>
      {children}
    </StoreCtx.Provider>
  );
}

export function useAsync() {
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>, success?: string): Promise<T | undefined> => {
    setBusy(true);
    try {
      const r = await fn();
      if (success) toast(success, 'success');
      return r;
    } catch (e) {
      toast((e as Error).message, 'error');
      return undefined;
    } finally {
      setBusy(false);
    }
  }, [toast]);
  return { busy, run };
}
