import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { psQuote } from './helper';
import { log } from './log';

const SYS32 = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
const POWERSHELL = path.join(SYS32, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const RUN_VALUE = 'NicoDeck';
export const FIREWALL_RULE = 'Nico Deck';

function exec(file: string, args: string[], timeout = 20_000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? (err as { code: number }).code : 1) : 0;
      resolve({ code, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

/** Ejecuta un comando PowerShell fijo (nunca contiene datos del móvil). */
export function powershell(command: string, timeout = 30_000) {
  return exec(POWERSHELL, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
    `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${command}`], timeout);
}

/** Línea de comandos para arrancar Nico Deck sin ventana de consola (conhost --headless). */
export function launchCommand(extra: string[] = []): string {
  const node = process.execPath;
  const main = path.resolve(process.argv[1]);
  return [`"${path.join(SYS32, 'conhost.exe')}"`, '--headless', `"${node}"`, `"${main}"`, ...extra].join(' ');
}

// ----------------------------------------------------------- Inicio automático
export async function getAutostart(): Promise<boolean> {
  const r = await exec(path.join(SYS32, 'reg.exe'), ['query', RUN_KEY, '/v', RUN_VALUE]);
  return r.code === 0;
}

export async function setAutostart(enabled: boolean): Promise<void> {
  const reg = path.join(SYS32, 'reg.exe');
  const r = enabled
    ? await exec(reg, ['add', RUN_KEY, '/v', RUN_VALUE, '/t', 'REG_SZ', '/d', launchCommand(['--autostart']), '/f'])
    : await exec(reg, ['delete', RUN_KEY, '/v', RUN_VALUE, '/f']);
  if (r.code !== 0 && enabled) throw new Error('No se pudo configurar el inicio automático');
}

// ----------------------------------------------------------- Firewall
export async function firewallRuleExists(): Promise<boolean> {
  const r = await exec(path.join(SYS32, 'netsh.exe'), ['advfirewall', 'firewall', 'show', 'rule', `name=${FIREWALL_RULE}`]);
  return r.code === 0;
}

/**
 * Crea una regla de entrada limitada a: este node.exe, redes privadas y subred local.
 * Windows pide confirmación de administrador (UAC); el usuario decide.
 */
export async function addFirewallRule(): Promise<boolean> {
  const args = `advfirewall firewall add rule name="${FIREWALL_RULE}" dir=in action=allow enable=yes ` +
    `program="${process.execPath}" profile=private remoteip=localsubnet protocol=TCP`;
  const r = await powershell(
    `try { $p = Start-Process -FilePath ${psQuote(path.join(SYS32, 'netsh.exe'))} -ArgumentList ${psQuote(args)} -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode } catch { exit 1223 }`,
    120_000,
  );
  return r.code === 0 && (await firewallRuleExists());
}

export async function networkProfiles(): Promise<{ alias: string; category: string }[]> {
  const r = await powershell('Get-NetConnectionProfile | Select-Object InterfaceAlias,@{n="Category";e={[string]$_.NetworkCategory}} | ConvertTo-Json -Compress');
  try {
    const j = JSON.parse(r.stdout.trim() || '[]');
    return (Array.isArray(j) ? j : [j]).map((x) => ({ alias: String(x.InterfaceAlias), category: String(x.Category) }));
  } catch {
    return [];
  }
}

// ----------------------------------------------------------- Apps instaladas
export interface StartApp { name: string; appId: string }

export async function listStartApps(): Promise<StartApp[]> {
  const r = await powershell('Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress', 60_000);
  try {
    const j = JSON.parse(r.stdout.trim() || '[]');
    const list = (Array.isArray(j) ? j : [j])
      .map((x) => ({ name: String(x.Name ?? ''), appId: String(x.AppID ?? '') }))
      .filter((a) => a.name && a.appId && !/^https?:/i.test(a.appId) && !/(uninstall|desinstalar)/i.test(a.name));
    const seen = new Set<string>();
    return list.filter((a) => (seen.has(a.appId) ? false : (seen.add(a.appId), true)))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  } catch (e) {
    log.warn('Get-StartApps', e, r.stderr);
    return [];
  }
}

// ----------------------------------------------------------- Edge en modo app
export function findEdge(): string | null {
  const candidates = [
    process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA,
  ].filter(Boolean).map((d) => path.join(d!, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  return candidates.find((c) => fs.existsSync(c)) ?? null;
}

export function openAppWindow(url: string, profileDir: string): boolean {
  const edge = findEdge();
  if (!edge) return false;
  fs.mkdirSync(profileDir, { recursive: true });
  const child = spawn(edge, [
    `--app=${url}`, `--user-data-dir=${profileDir}`, '--no-first-run', '--no-default-browser-check',
    '--disable-sync', '--disable-features=Translate,msEdgeSidebarV2', '--window-size=1440,900',
  ], { detached: true, stdio: 'ignore', windowsHide: false });
  child.unref();
  return true;
}
