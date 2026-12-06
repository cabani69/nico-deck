import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { log } from './log';

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const unb64 = (s: string) => Buffer.from(s, 'base64').toString('utf8');

/** Escapa una cadena para usarla entre comillas simples en PowerShell. */
export const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`;

/**
 * Cliente del helper nativo. El código C# se compila en memoria con Add-Type
 * dentro de powershell.exe (firmado por Microsoft), compatible con Smart App Control.
 * Se reinicia automáticamente si el proceso termina inesperadamente.
 */
export class HelperClient extends EventEmitter {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private seq = 1;
  private pending = new Map<string, { resolve: (v: string) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  private readyPromise: Promise<void> | null = null;
  private stopping = false;
  private restarts = 0;

  constructor(private sourcePath: string) {
    super();
  }

  start(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = new Promise<void>((resolve, reject) => {
      const cmd = `Add-Type -Path ${psQuote(this.sourcePath)} -ReferencedAssemblies System.Windows.Forms,System.Drawing,System.Security; [NicoDeck.Helper]::Run()`;
      const proc = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-STA', '-Command', cmd], {
        windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
      });
      this.proc = proc;
      let buf = '';
      let stderr = '';
      const startTimer = setTimeout(() => reject(new Error('El helper no respondió a tiempo')), 30_000);
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (d: string) => {
        buf += d;
        let i: number;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, '');
          buf = buf.slice(i + 1);
          const [id, status, data = ''] = line.split('\t');
          if (id === '0' && status === 'ok') { clearTimeout(startTimer); this.restarts = 0; resolve(); continue; }
          if (id === 'evt') { this.emit('event', status, data); continue; }
          const p = this.pending.get(id);
          if (!p) continue;
          clearTimeout(p.timer);
          this.pending.delete(id);
          if (status === 'ok') p.resolve(data);
          else p.reject(new Error(data || 'Error del helper'));
        }
      });
      proc.stderr.setEncoding('utf8');
      proc.stderr.on('data', (d: string) => { stderr = (stderr + d).slice(-4000); });
      proc.on('error', (e) => { clearTimeout(startTimer); reject(e); });
      proc.on('exit', (code) => {
        clearTimeout(startTimer);
        for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error('El helper se cerró')); }
        this.pending.clear();
        this.proc = null;
        this.readyPromise = null;
        if (code !== 0 && stderr) log.warn('helper stderr', stderr.trim());
        reject(new Error(`El helper terminó (código ${code})`));
        if (!this.stopping && this.restarts++ < 5) {
          log.warn(`Helper cerrado (código ${code}); reiniciando`);
          setTimeout(() => this.start().then(() => this.emit('restarted')).catch((e) => log.error('Reinicio del helper', e)), 1000 * this.restarts);
        }
      });
    });
    return this.readyPromise;
  }

  stop(): void {
    this.stopping = true;
    this.proc?.stdin.end();
    setTimeout(() => this.proc?.kill(), 1500).unref();
  }

  async call(cmd: string, args: string[] = [], timeoutMs = 15_000): Promise<string> {
    await this.start();
    if (!this.proc) throw new Error('Helper no disponible');
    for (const a of args) if (/[\t\r\n]/.test(a)) throw new Error('Argumento no válido');
    const id = String(this.seq++);
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('Tiempo de espera agotado')); }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.proc!.stdin.write([id, cmd, ...args].join('\t') + '\n');
    });
  }

  // ---- API tipada ----
  combo = (vks: number[]) => this.call('combo', [vks.join(',')]);
  typeText = (text: string) => this.call('text', [b64(text)], 60_000);
  setVolume = (level: number) => this.call('volset', [String(Math.round(level))]);
  getVolume = async () => Number(await this.call('volget'));
  lock = () => this.call('lock');
  sleep = () => this.call('sleep');
  screenshot = async (file: string) => unb64(await this.call('shot', [b64(file)]));
  icon = (parsingName: string, size = 96) => this.call('icon', [b64(parsingName), String(size)]);
  open = (target: string, args = '') => this.call('open', [b64(target), b64(args)]);
  pick = async (kind: 'exe' | 'file' | 'folder', initial = '') => unb64(await this.call('pick', [kind, b64(initial)], 30 * 60_000));
  tray = (iconPath: string, tooltip: string) => this.call('tray', [b64(iconPath), b64(tooltip)]);
  notify = (title: string, text: string) => this.call('notify', [b64(title), b64(text)]);
  trayCheck = (name: string, value: boolean) => this.call('trayCheck', [name, value ? '1' : '0']);
  protect = (plain: string) => this.call('protect', [b64(plain)]);
  unprotect = async (blob: string) => unb64(await this.call('unprotect', [blob]));
  focus = async (title: string) => (await this.call('focus', [b64(title)])) === '1';
}
