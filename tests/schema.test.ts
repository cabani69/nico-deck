import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../src/shared/defaults';
import { actionNeedsConfirm, actionSchema, configSchema, isAllowedUrl } from '../src/shared/schema';
import { clientMessageSchema } from '../src/shared/protocol';
import { makePage, resizeProfileGrid, cloneProfile, findButton } from '../src/shared/util';

describe('esquemas de configuración', () => {
  it('la configuración predefinida es válida e incluye los 4 perfiles', () => {
    const c = configSchema.parse(createDefaultConfig());
    expect(c.profiles.map((p) => p.name)).toEqual(['General', 'Gaming', 'Productividad', 'Streaming']);
  });

  it('rechaza claves desconocidas (objetos estrictos)', () => {
    const c = createDefaultConfig() as any;
    c.profiles[0].pages[0].slots[0].action.command2 = 'x';
    expect(configSchema.safeParse(c).success).toBe(false);
  });

  it('rechaza IDs de botón duplicados', () => {
    const c = createDefaultConfig();
    c.profiles[0].pages[0].slots[1]!.id = c.profiles[0].pages[0].slots[0]!.id;
    expect(configSchema.safeParse(c).success).toBe(false);
  });

  it.each(['javascript:alert(1)', 'file:///C:/Windows/system32/cmd.exe', 'data:text/html,x', 'vbscript:x', 'ms-msdt:/id', 'search-ms:query=x', 'https://ok.com\r\nx'])(
    'bloquea la URL peligrosa %s', (u) => {
      expect(isAllowedUrl(u)).toBe(false);
      expect(actionSchema.safeParse({ type: 'url', url: u }).success).toBe(false);
    });

  it.each(['https://www.google.com', 'steam://open/main', 'ms-settings:', 'mailto:', 'spotify:'])('permite la URL %s', (u) => {
    expect(isAllowedUrl(u)).toBe(true);
  });

  it('solo admite teclas de la lista blanca', () => {
    expect(actionSchema.safeParse({ type: 'hotkey', keys: ['CTRL', 'C'] }).success).toBe(true);
    expect(actionSchema.safeParse({ type: 'hotkey', keys: ['CTRL', 'RM -RF'] }).success).toBe(false);
    expect(actionSchema.safeParse({ type: 'hotkey', keys: [] }).success).toBe(false);
  });

  it('valida rutas de Windows y rechaza rutas relativas o con caracteres de control', () => {
    expect(actionSchema.safeParse({ type: 'launch', kind: 'exe', path: 'C:\\Windows\\notepad.exe' }).success).toBe(true);
    expect(actionSchema.safeParse({ type: 'launch', kind: 'exe', path: 'notepad.exe' }).success).toBe(false);
    expect(actionSchema.safeParse({ type: 'launch', kind: 'exe', path: 'C:\\a\nb.exe' }).success).toBe(false);
    expect(actionSchema.safeParse({ type: 'launch', kind: 'exe', path: 'C:\\a.exe', args: ['x\ny'] }).success).toBe(false);
  });

  it('valida los AppID del menú Inicio', () => {
    expect(actionSchema.safeParse({ type: 'app', appId: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' }).success).toBe(true);
    expect(actionSchema.safeParse({ type: 'app', appId: '{6D809377-6AF0-444B-8957-A3773F02200E}\\Microsoft Office\\root\\Office16\\WINWORD.EXE' }).success).toBe(true);
    expect(actionSchema.safeParse({ type: 'app', appId: '-foo' }).success).toBe(false);
    expect(actionSchema.safeParse({ type: 'app', appId: 'a"b' }).success).toBe(false);
    expect(actionSchema.safeParse({ type: 'app', appId: 'a\nb' }).success).toBe(false);
  });

  it('una macro no puede contener macros ni navegación y tiene un máximo de 50 pasos', () => {
    expect(actionSchema.safeParse({ type: 'macro', steps: [{ type: 'macro', steps: [{ type: 'delay', ms: 10 }] }] }).success).toBe(false);
    expect(actionSchema.safeParse({ type: 'macro', steps: [{ type: 'folder', folderId: 'x' }] }).success).toBe(false);
    expect(actionSchema.safeParse({ type: 'macro', steps: new Array(51).fill({ type: 'delay', ms: 10 }) }).success).toBe(false);
  });

  it('apagar, reiniciar y suspender requieren confirmación (también dentro de macros)', () => {
    expect(actionNeedsConfirm({ type: 'system', command: 'shutdown' })).toBe(true);
    expect(actionNeedsConfirm({ type: 'system', command: 'restart' })).toBe(true);
    expect(actionNeedsConfirm({ type: 'system', command: 'lock' })).toBe(false);
    expect(actionNeedsConfirm({ type: 'macro', steps: [{ type: 'delay', ms: 10 }, { type: 'system', command: 'restart' }] })).toBe(true);
  });

  it('el protocolo del móvil solo admite auth, press y ping', () => {
    expect(clientMessageSchema.safeParse({ t: 'press', buttonId: 'abc', nonce: 1 }).success).toBe(true);
    expect(clientMessageSchema.safeParse({ t: 'exec', cmd: 'calc' }).success).toBe(false);
    expect(clientMessageSchema.safeParse({ t: 'press', buttonId: 'abc', nonce: 1, action: { type: 'url' } }).success).toBe(false);
    expect(clientMessageSchema.safeParse({ t: 'auth', token: 'short' }).success).toBe(false);
  });
});

describe('utilidades de cuadrícula', () => {
  it('reducir la cuadrícula no pierde botones (los mueve a páginas nuevas)', () => {
    const c = createDefaultConfig();
    const p = c.profiles[0];
    const before = p.pages.flatMap((pg) => pg.slots).filter(Boolean).length;
    const small = resizeProfileGrid(p, 2, 2);
    const after = small.pages.flatMap((pg) => pg.slots).filter(Boolean).length;
    expect(after).toBe(before);
    expect(small.pages.every((pg) => pg.slots.length === 4)).toBe(true);
    expect(configSchema.safeParse({ ...c, profiles: [small, ...c.profiles.slice(1)] }).success).toBe(true);
  });

  it('ampliar la cuadrícula rellena con huecos vacíos', () => {
    const big = resizeProfileGrid(createDefaultConfig().profiles[0], 4, 6);
    expect(big.pages[0].slots.length).toBe(24);
  });

  it('duplicar un perfil genera IDs nuevos y conserva las carpetas enlazadas', () => {
    const c = createDefaultConfig();
    const copy = cloneProfile(c.profiles[0]);
    const all = { ...c, profiles: [...c.profiles, copy] };
    expect(configSchema.safeParse(all).success).toBe(true);
    const folderBtn = copy.pages[0].slots.find((b) => b?.action.type === 'folder')!;
    expect(copy.folders.some((f) => f.id === (folderBtn.action as any).folderId)).toBe(true);
    expect(findButton(all, copy.pages[0].slots[0]!.id)?.profile.id).toBe(copy.id);
  });

  it('makePage crea el número exacto de huecos', () => {
    expect(makePage('x', 6).slots).toHaveLength(6);
  });
});
