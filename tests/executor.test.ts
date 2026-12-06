import { describe, expect, it, vi } from 'vitest';
import { ActionExecutor, quoteWinArg, type PlatformOps } from '../src/main/actions/executor';
import { KEY_CODES } from '../src/shared/keys';

function mockOps() {
  const calls: unknown[][] = [];
  const rec = (name: string) => vi.fn(async (...a: unknown[]) => { calls.push([name, ...a]); return ''; });
  const ops = {
    combo: rec('combo'), typeText: rec('typeText'), setVolume: rec('setVolume'), lock: rec('lock'), sleep: rec('sleep'),
    screenshot: rec('screenshot'), open: rec('open'), runSystem: rec('runSystem'),
  } as unknown as PlatformOps;
  return { ops, calls };
}

describe('ejecutor de acciones', () => {
  it('atajo de teclado → códigos de tecla virtuales', async () => {
    const { ops, calls } = mockOps();
    await new ActionExecutor(ops, 'C:\\tmp').run({ type: 'hotkey', keys: ['CTRL', 'SHIFT', 'ESC'] });
    expect(calls).toEqual([['combo', [0x11, 0x10, 0x1b]]]);
  });

  it('multimedia → teclas multimedia de Windows', async () => {
    const { ops, calls } = mockOps();
    const ex = new ActionExecutor(ops, 'C:\\tmp');
    for (const c of ['volumeUp', 'volumeDown', 'mute', 'playPause', 'next', 'previous'] as const) await ex.run({ type: 'media', command: c });
    expect(calls.map((c) => (c[1] as number[])[0])).toEqual([0xaf, 0xae, 0xad, 0xb3, 0xb0, 0xb1]);
  });

  it('macro: ejecuta los pasos en orden respetando las esperas', async () => {
    const { ops, calls } = mockOps();
    const t0 = Date.now();
    await new ActionExecutor(ops, 'C:\\tmp').run({ type: 'macro', steps: [
      { type: 'app', appId: 'Discord' }, { type: 'delay', ms: 150 }, { type: 'url', url: 'steam://open/main' }, { type: 'volumeSet', level: 40 },
    ] });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(140);
    expect(calls).toEqual([['open', 'shell:AppsFolder\\Discord'], ['open', 'steam://open/main'], ['setVolume', 40]]);
  });

  it('macro: un error indica el paso que falló y detiene la macro', async () => {
    const { ops, calls } = mockOps();
    (ops.open as any).mockImplementationOnce(async () => { throw new Error('no existe'); });
    await expect(new ActionExecutor(ops, 'C:\\tmp').run({ type: 'macro', steps: [
      { type: 'hotkey', keys: ['A'] }, { type: 'url', url: 'https://x.com' }, { type: 'hotkey', keys: ['B'] },
    ] })).rejects.toThrow('Paso 2: no existe');
    expect(calls).toHaveLength(1);
  });

  it('apagar y reiniciar usan shutdown.exe con argumentos fijos y margen de 5 s', async () => {
    const { ops, calls } = mockOps();
    const ex = new ActionExecutor(ops, 'C:\\tmp');
    await ex.run({ type: 'system', command: 'shutdown' });
    await ex.run({ type: 'system', command: 'restart' });
    expect(calls).toEqual([['runSystem', 'shutdown', ['/s', '/t', '5']], ['runSystem', 'shutdown', ['/r', '/t', '5']]]);
  });

  it('acciones de sistema basadas en atajos de Windows', async () => {
    const { ops, calls } = mockOps();
    const ex = new ActionExecutor(ops, 'C:\\tmp');
    await ex.run({ type: 'system', command: 'showDesktop' });
    await ex.run({ type: 'system', command: 'taskManager' });
    await ex.run({ type: 'system', command: 'switchApp' });
    await ex.run({ type: 'system', command: 'settings' });
    expect(calls).toEqual([
      ['combo', [KEY_CODES.WIN, KEY_CODES.D]], ['combo', [KEY_CODES.CTRL, KEY_CODES.SHIFT, KEY_CODES.ESC]],
      ['combo', [KEY_CODES.ALT, KEY_CODES.TAB]], ['open', 'ms-settings:'],
    ]);
  });

  it('texto + Intro', async () => {
    const { ops, calls } = mockOps();
    await new ActionExecutor(ops, 'C:\\tmp').run({ type: 'text', text: 'Hola ñandú 😀', pressEnter: true });
    expect(calls).toEqual([['typeText', 'Hola ñandú 😀'], ['combo', [KEY_CODES.ENTER]]]);
  });

  it('secuencia de teclas', async () => {
    const { ops, calls } = mockOps();
    await new ActionExecutor(ops, 'C:\\tmp').run({ type: 'keySequence', combos: [['CTRL', 'A'], ['CTRL', 'C']], intervalMs: 0 });
    expect(calls).toEqual([['combo', [0x11, 0x41]], ['combo', [0x11, 0x43]]]);
  });

  it('programa con argumentos citados según las reglas de Windows', async () => {
    const { ops, calls } = mockOps();
    await new ActionExecutor(ops, 'C:\\tmp').run({ type: 'launch', kind: 'exe', path: 'C:\\Juegos\\game.exe', args: ['-windowed', 'C:\\Mis partidas\\save 1'] });
    expect(calls).toEqual([['open', 'C:\\Juegos\\game.exe', '-windowed "C:\\Mis partidas\\save 1"']]);
  });

  it('vuelve a validar la acción antes de ejecutarla (defensa en profundidad)', async () => {
    const { ops, calls } = mockOps();
    const ex = new ActionExecutor(ops, 'C:\\tmp');
    await expect(ex.run({ type: 'url', url: 'javascript:alert(1)' } as any)).rejects.toThrow();
    await expect(ex.run({ type: 'shell', cmd: 'calc' } as any)).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  it('no ejecuta dos veces a la vez el mismo botón', async () => {
    const { ops } = mockOps();
    const ex = new ActionExecutor(ops, 'C:\\tmp');
    const p = ex.runButton('b1', { type: 'delay', ms: 100 });
    await expect(ex.runButton('b1', { type: 'delay', ms: 100 })).rejects.toThrow('ya se está ejecutando');
    await p;
  });

  it('OBS sin integración activa devuelve un error claro', async () => {
    const { ops } = mockOps();
    await expect(new ActionExecutor(ops, 'C:\\tmp').run({ type: 'obs', command: 'toggleRecord' })).rejects.toThrow('OBS');
  });
});

describe('citado de argumentos', () => {
  it.each([
    ['simple', 'simple'],
    ['con espacio', '"con espacio"'],
    ['C:\\ruta con\\', '"C:\\ruta con\\\\"'],
    ['di "hola"', '"di \\"hola\\""'],
    ['', '""'],
  ])('%s → %s', (a, b) => expect(quoteWinArg(a)).toBe(b));
});
