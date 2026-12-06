import { execFile } from 'node:child_process';
import path from 'node:path';
import { KEY_CODES } from '../../shared/keys';
import { actionSchema, type Action, type PcAction } from '../../shared/schema';

/** Operaciones de plataforma que necesita el ejecutor (inyectables para pruebas). */
export interface PlatformOps {
  combo(vks: number[]): Promise<unknown>;
  typeText(text: string): Promise<unknown>;
  setVolume(level: number): Promise<unknown>;
  lock(): Promise<unknown>;
  sleep(): Promise<unknown>;
  screenshot(file: string): Promise<string>;
  open(target: string, args?: string): Promise<unknown>;
  /** Ejecuta un binario del sistema con argumentos fijos (sin shell). */
  runSystem(exe: 'shutdown', args: string[]): Promise<void>;
}

export interface IntegrationRunner {
  run(command: string, param?: string): Promise<void>;
}

const vk = (k: string) => {
  const c = KEY_CODES[k];
  if (c === undefined) throw new Error(`Tecla no permitida: ${k}`);
  return c;
};

const MEDIA_VK: Record<string, number> = {
  volumeUp: 0xaf, volumeDown: 0xae, mute: 0xad, playPause: 0xb3, next: 0xb0, previous: 0xb1, stop: 0xb2,
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Cita un argumento según las reglas de CommandLineToArgvW. */
export function quoteWinArg(a: string): string {
  if (a !== '' && !/[\s"]/.test(a)) return a;
  let out = '"';
  let bs = 0;
  for (const ch of a) {
    if (ch === '\\') { bs++; continue; }
    if (ch === '"') { out += '\\'.repeat(bs * 2 + 1) + '"'; bs = 0; continue; }
    out += '\\'.repeat(bs) + ch;
    bs = 0;
  }
  return out + '\\'.repeat(bs * 2) + '"';
}

export const systemOps = {
  runSystem(exe: 'shutdown', args: string[]): Promise<void> {
    const bin = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', `${exe}.exe`);
    return new Promise((resolve, reject) => {
      execFile(bin, args, { windowsHide: true, timeout: 10_000 }, (err) => (err ? reject(err) : resolve()));
    });
  },
};

/**
 * Ejecuta acciones del catálogo cerrado. Cada acción se vuelve a validar con el
 * esquema antes de ejecutarse (defensa en profundidad).
 */
export class ActionExecutor {
  private running = new Set<string>();

  constructor(
    private ops: PlatformOps,
    private screenshotDir: string,
    private integrations: Record<string, IntegrationRunner> = {},
  ) {}

  /** Ejecuta la acción de un botón; ignora pulsaciones repetidas mientras sigue en curso. */
  async runButton(buttonId: string, action: Action): Promise<void> {
    if (this.running.has(buttonId)) throw new Error('La acción ya se está ejecutando');
    this.running.add(buttonId);
    try {
      await this.run(action);
    } finally {
      this.running.delete(buttonId);
    }
  }

  async run(raw: Action): Promise<void> {
    const action = actionSchema.parse(raw);
    switch (action.type) {
      case 'macro':
        for (const [i, step] of action.steps.entries()) {
          try {
            await this.runPc(step);
          } catch (e) {
            throw new Error(`Paso ${i + 1}: ${(e as Error).message}`);
          }
        }
        return;
      case 'folder':
      case 'navigate':
      case 'none':
        return; // Se resuelven en el móvil.
      default:
        return this.runPc(action);
    }
  }

  private async runPc(a: PcAction): Promise<void> {
    const o = this.ops;
    switch (a.type) {
      case 'launch':
        await o.open(a.path, (a.args ?? []).map(quoteWinArg).join(' '));
        return;
      case 'app':
        await o.open(`shell:AppsFolder\\${a.appId}`);
        return;
      case 'url':
        await o.open(a.url);
        return;
      case 'hotkey':
        await o.combo(a.keys.map(vk));
        return;
      case 'keySequence':
        for (const [i, c] of a.combos.entries()) {
          if (i > 0 && a.intervalMs) await wait(a.intervalMs);
          await o.combo(c.map(vk));
        }
        return;
      case 'text':
        await o.typeText(a.text);
        if (a.pressEnter) await o.combo([KEY_CODES.ENTER]);
        return;
      case 'media':
        await o.combo([MEDIA_VK[a.command]]);
        return;
      case 'volumeSet':
        await o.setVolume(a.level);
        return;
      case 'delay':
        await wait(a.ms);
        return;
      case 'obs': {
        const obs = this.integrations.obs;
        if (!obs) throw new Error('La integración con OBS no está activada');
        await obs.run(a.command, a.param);
        return;
      }
      case 'system':
        return this.runSystem(a.command);
    }
  }

  private async runSystem(cmd: Extract<PcAction, { type: 'system' }>['command']): Promise<void> {
    const o = this.ops;
    switch (cmd) {
      case 'lock': await o.lock(); return;
      case 'sleep': await o.sleep(); return;
      case 'shutdown': await o.runSystem('shutdown', ['/s', '/t', '5']); return;
      case 'restart': await o.runSystem('shutdown', ['/r', '/t', '5']); return;
      case 'showDesktop': await o.combo([KEY_CODES.WIN, KEY_CODES.D]); return;
      case 'screenshotRegion': await o.combo([KEY_CODES.WIN, KEY_CODES.SHIFT, KEY_CODES.S]); return;
      case 'taskManager': await o.combo([KEY_CODES.CTRL, KEY_CODES.SHIFT, KEY_CODES.ESC]); return;
      case 'switchApp': await o.combo([KEY_CODES.ALT, KEY_CODES.TAB]); return;
      case 'taskView': await o.combo([KEY_CODES.WIN, KEY_CODES.TAB]); return;
      case 'explorer': await o.combo([KEY_CODES.WIN, KEY_CODES.E]); return;
      case 'settings': await o.open('ms-settings:'); return;
      case 'screenshot': {
        const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
        await o.screenshot(path.join(this.screenshotDir, `Captura ${stamp}.png`));
        return;
      }
    }
  }
}
