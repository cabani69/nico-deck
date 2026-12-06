/**
 * Asistente de instalación y desinstalación de Nico Deck.
 *
 * Se ejecuta con el node.exe oficial (firmado) incluido en el paquete y muestra un
 * asistente gráfico en Edge en modo aplicación. No usa scripts .ps1 ni ejecutables
 * propios sin firmar, por lo que es compatible con Smart App Control, y no necesita
 * permisos de administrador (instala en el perfil del usuario).
 */
import { execFile, execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { APP_VERSION } from '../shared/protocol';

const SYS32 = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
const POWERSHELL = path.join(SYS32, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const CONHOST = path.join(SYS32, 'conhost.exe');
const LOCALAPPDATA = process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local');
const APPDATA = process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming');
const DEFAULT_DIR = path.join(LOCALAPPDATA, 'Programs', 'Nico Deck');
const UNINSTALL_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\NicoDeck';
const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const MARKER = '.nicodeck-install';
const FIREWALL_RULE = 'Nico Deck';

const args = process.argv.slice(2);
const MODE: 'install' | 'uninstall' = args.includes('--uninstall') ? 'uninstall' : 'install';
const argValue = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const SETUP_DIR = path.dirname(path.resolve(process.argv[1]));            // ...\app
const PAYLOAD = path.dirname(SETUP_DIR);                                     // contiene runtime\ y app\
const TARGET = argValue('--target') ?? DEFAULT_DIR;
const SILENT = args.includes('--silent');

// ------------------------------------------------------------------ utilidades
function run(file: string, a: string[], timeout = 60_000): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    execFile(file, a, { windowsHide: true, timeout, encoding: 'utf8' }, (err, stdout, stderr) => {
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? (err as { code: number }).code : 1) : 0;
      resolve({ code, out: `${stdout}${stderr}` });
    });
  });
}
const ps = (cmd: string, timeout = 60_000) => run(POWERSHELL, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', cmd], timeout);
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const reg = (a: string[]) => run(path.join(SYS32, 'reg.exe'), a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function launchArgs(dir: string, extra: string[] = []): string {
  return ['--headless', `"${path.join(dir, 'runtime', 'node.exe')}"`, `"${path.join(dir, 'app', 'main.js')}"`, ...extra].join(' ');
}

function shortcutPaths() {
  const desktop = path.join(os.homedir(), 'Desktop');
  const startMenu = path.join(APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  return { desktop: path.join(desktop, 'Nico Deck.lnk'), menuDir: path.join(startMenu, 'Nico Deck'), menuApp: path.join(startMenu, 'Nico Deck', 'Nico Deck.lnk'), menuUninstall: path.join(startMenu, 'Nico Deck', 'Desinstalar Nico Deck.lnk') };
}

async function desktopDir(): Promise<string> {
  // Respeta escritorios redirigidos (OneDrive, etc.).
  const r = await ps("[Environment]::GetFolderPath('Desktop')");
  const d = r.out.trim().split(/\r?\n/).pop()?.trim();
  return d && fs.existsSync(d) ? d : path.join(os.homedir(), 'Desktop');
}

async function createShortcut(lnk: string, target: string, argsStr: string, icon: string, workDir: string, description: string): Promise<void> {
  fs.mkdirSync(path.dirname(lnk), { recursive: true });
  const r = await ps([
    '$s = (New-Object -ComObject WScript.Shell).CreateShortcut(' + q(lnk) + ')',
    '$s.TargetPath = ' + q(target),
    '$s.Arguments = ' + q(argsStr),
    '$s.IconLocation = ' + q(`${icon},0`),
    '$s.WorkingDirectory = ' + q(workDir),
    '$s.Description = ' + q(description),
    '$s.WindowStyle = 7',
    '$s.Save()',
  ].join('; '));
  if (r.code !== 0 || !fs.existsSync(lnk)) throw new Error(`No se pudo crear el acceso directo ${path.basename(lnk)}`);
}

/** Pide a una instancia en marcha que se cierre (por la tubería con nombre de la app). */
async function stopRunningApp(dir: string): Promise<void> {
  const pipe = `\\\\.\\pipe\\nicodeck-${os.userInfo().username.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  const running = await new Promise<boolean>((resolve) => {
    const c = net.connect(pipe, () => { c.end('quit'); resolve(true); });
    c.on('error', () => resolve(false));
  });
  if (!running) return;
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    const still = await new Promise<boolean>((resolve) => {
      const c = net.connect(pipe, () => { c.destroy(); resolve(true); });
      c.on('error', () => resolve(false));
    });
    if (!still) break;
  }
  await sleep(1200); // margen para que se liberen node.exe y powershell.exe
  void dir;
}

function rmWithRetry(p: string): void {
  for (let i = 0; i < 10; i++) {
    try { fs.rmSync(p, { recursive: true, force: true }); return; } catch { /* archivo en uso */ }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
  }
  fs.rmSync(p, { recursive: true, force: true });
}

function dirSizeKb(p: string): number {
  let total = 0;
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f); else total += fs.statSync(f).size;
    }
  };
  try { walk(p); } catch { /* ignorar */ }
  return Math.round(total / 1024);
}

// ------------------------------------------------------------------ progreso
interface Progress { step: string; percent: number; done: boolean; error: string | null; log: string[] }
const progress: Progress = { step: '', percent: 0, done: false, error: null, log: [] };
const report = (step: string, percent: number) => { progress.step = step; progress.percent = percent; progress.log.push(step); log(step); };
function log(msg: string): void {
  try { fs.appendFileSync(path.join(os.tmpdir(), 'nicodeck-setup.log'), `${new Date().toISOString()} ${msg}\n`); } catch { /* ignorar */ }
  if (SILENT || !edgeOpened) console.log(msg);
}

// ------------------------------------------------------------------ instalación
export interface InstallOptions { desktop: boolean; autostart: boolean; firewall: boolean; launch: boolean }

async function install(o: InstallOptions): Promise<void> {
  const dir = TARGET;
  if (!fs.existsSync(path.join(PAYLOAD, 'runtime', 'node.exe')) || !fs.existsSync(path.join(PAYLOAD, 'app', 'main.js'))) {
    throw new Error('El paquete está incompleto. Descomprime el ZIP completo antes de instalar.');
  }
  if (path.resolve(PAYLOAD).toLowerCase() === path.resolve(dir).toLowerCase()) throw new Error('Ejecuta el instalador desde la carpeta descomprimida del ZIP.');

  report('Cerrando Nico Deck si está abierto…', 5);
  await stopRunningApp(dir);

  report('Copiando archivos…', 15);
  if (fs.existsSync(dir) && fs.readdirSync(dir).length > 0 && !fs.existsSync(path.join(dir, MARKER))) {
    throw new Error(`La carpeta ${dir} ya existe y no es una instalación de Nico Deck.`);
  }
  fs.mkdirSync(dir, { recursive: true });
  for (const sub of ['app', 'runtime']) {
    const dest = path.join(dir, sub);
    if (fs.existsSync(dest)) rmWithRetry(dest);
    fs.cpSync(path.join(PAYLOAD, sub), dest, { recursive: true });
  }
  for (const f of ['LICENSE.txt', 'LEEME.txt']) {
    const src = path.join(path.dirname(PAYLOAD), f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dir, f));
  }
  fs.writeFileSync(path.join(dir, MARKER), JSON.stringify({ version: APP_VERSION, installedAt: new Date().toISOString() }));
  report('Archivos copiados', 45);

  const node = path.join(dir, 'runtime', 'node.exe');
  const icon = path.join(dir, 'app', 'assets', 'icon.ico');
  const sc = shortcutPaths();
  sc.desktop = path.join(await desktopDir(), 'Nico Deck.lnk');

  report('Creando accesos directos…', 55);
  await createShortcut(sc.menuApp, CONHOST, launchArgs(dir), icon, dir, 'Nico Deck — panel táctil para tu PC');
  await createShortcut(sc.menuUninstall, CONHOST, `--headless "${node}" "${path.join(dir, 'app', 'setup.js')}" --uninstall --target "${dir}"`, icon, dir, 'Desinstalar Nico Deck');
  if (o.desktop) await createShortcut(sc.desktop, CONHOST, launchArgs(dir), icon, dir, 'Nico Deck — panel táctil para tu PC');
  else if (fs.existsSync(sc.desktop)) fs.rmSync(sc.desktop, { force: true });

  report('Registrando la aplicación en Windows…', 70);
  const uninstallCmd = `"${CONHOST}" --headless "${node}" "${path.join(dir, 'app', 'setup.js')}" --uninstall --target "${dir}"`;
  const values: [string, string, string][] = [
    ['DisplayName', 'REG_SZ', 'Nico Deck'],
    ['DisplayVersion', 'REG_SZ', APP_VERSION],
    ['Publisher', 'REG_SZ', 'Nico Deck'],
    ['DisplayIcon', 'REG_SZ', icon],
    ['InstallLocation', 'REG_SZ', dir],
    ['UninstallString', 'REG_SZ', uninstallCmd],
    ['QuietUninstallString', 'REG_SZ', `${uninstallCmd} --silent`],
    ['NoModify', 'REG_DWORD', '1'],
    ['NoRepair', 'REG_DWORD', '1'],
    ['EstimatedSize', 'REG_DWORD', String(dirSizeKb(dir))],
  ];
  for (const [name, type, data] of values) {
    const r = await reg(['add', UNINSTALL_KEY, '/v', name, '/t', type, '/d', data, '/f']);
    if (r.code !== 0) throw new Error('No se pudo registrar el desinstalador');
  }

  report(o.autostart ? 'Activando el inicio automático…' : 'Configurando el inicio…', 80);
  if (o.autostart) await reg(['add', RUN_KEY, '/v', 'NicoDeck', '/t', 'REG_SZ', '/d', `"${CONHOST}" ${launchArgs(dir, ['--autostart'])}`, '/f']);
  else await reg(['delete', RUN_KEY, '/v', 'NicoDeck', '/f']);

  if (o.firewall) {
    report('Configurando el firewall (Windows pedirá permiso)…', 88);
    const exists = (await run(path.join(SYS32, 'netsh.exe'), ['advfirewall', 'firewall', 'show', 'rule', `name=${FIREWALL_RULE}`])).code === 0;
    if (!exists) {
      const a = `advfirewall firewall add rule name="${FIREWALL_RULE}" dir=in action=allow enable=yes program="${node}" profile=private remoteip=localsubnet protocol=TCP`;
      const r = await ps(`try { $p = Start-Process -FilePath ${q(path.join(SYS32, 'netsh.exe'))} -ArgumentList ${q(a)} -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode } catch { exit 1223 }`, 180_000);
      progress.log.push(r.code === 0 ? 'Regla de firewall creada (solo redes privadas y subred local).' : 'Firewall: permiso no concedido. Podrás configurarlo más tarde desde Ajustes.');
    }
  }

  if (o.launch) {
    report('Abriendo Nico Deck…', 96);
    // Se abre el acceso directo del menú Inicio, igual que haría el usuario
    // (conhost.exe no arranca si se lanza con DETACHED_PROCESS).
    spawn(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'explorer.exe'), [sc.menuApp], { stdio: 'ignore', windowsHide: true }).unref();
    await sleep(3000); // deja que el Explorador procese el acceso directo antes de terminar
  }
  report('¡Instalación completada!', 100);
  progress.done = true;
}

// ------------------------------------------------------------------ desinstalación
async function uninstall(keepData: boolean): Promise<void> {
  const dir = TARGET;
  report('Cerrando Nico Deck…', 10);
  await stopRunningApp(dir);

  report('Eliminando accesos directos…', 30);
  const sc = shortcutPaths();
  sc.desktop = path.join(await desktopDir(), 'Nico Deck.lnk');
  for (const f of [sc.desktop, sc.menuApp, sc.menuUninstall]) fs.rmSync(f, { force: true });
  try { fs.rmdirSync(sc.menuDir); } catch { /* no vacía o inexistente */ }

  report('Quitando el registro de Windows…', 45);
  await reg(['delete', RUN_KEY, '/v', 'NicoDeck', '/f']);
  await reg(['delete', UNINSTALL_KEY, '/f']);

  report('Eliminando archivos del programa…', 60);
  if (fs.existsSync(path.join(dir, MARKER))) {
    // Si el desinstalador se ejecuta desde la propia carpeta, Windows no deja borrar node.exe en uso:
    // la copia temporal (ver relaunchFromTemp) evita ese caso.
    rmWithRetry(dir);
  }
  // Perfil de la ventana del panel: se cierran solo las ventanas de Edge que usan ese perfil.
  const panelProfile = path.join(LOCALAPPDATA, 'NicoDeck');
  await ps(`Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like ('*--user-data-dir=' + ${q(panelProfile)} + '*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`);
  await sleep(800);
  try { rmWithRetry(panelProfile); } catch { progress.log.push(`No se pudo borrar ${panelProfile} (en uso). Puedes eliminarla manualmente.`); }
  if (!keepData) {
    report('Eliminando la configuración…', 80);
    try { rmWithRetry(path.join(APPDATA, 'NicoDeck')); } catch { progress.log.push('No se pudo borrar toda la configuración (archivos en uso).'); }
  }
  const fw = (await run(path.join(SYS32, 'netsh.exe'), ['advfirewall', 'firewall', 'show', 'rule', `name=${FIREWALL_RULE}`])).code === 0;
  if (fw) progress.log.push('La regla de firewall «Nico Deck» se conserva (borrarla requiere administrador). Puedes eliminarla en «Firewall de Windows Defender › Configuración avanzada».');
  report(keepData ? 'Nico Deck se ha desinstalado. Tu configuración se ha conservado.' : 'Nico Deck se ha desinstalado por completo.', 100);
  progress.done = true;
}

/** Para poder borrar la carpeta instalada, el desinstalador se ejecuta desde una copia temporal. */
function relaunchFromTemp(): boolean {
  if (MODE !== 'uninstall' || args.includes('--from-temp')) return false;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nicodeck-uninstall-'));
  fs.mkdirSync(path.join(tmp, 'runtime'));
  fs.copyFileSync(process.execPath, path.join(tmp, 'runtime', 'node.exe'));
  fs.cpSync(SETUP_DIR, path.join(tmp, 'app'), { recursive: true, filter: (s) => !/[\\/](admin|mobile)([\\/]|$)/.test(s) });
  const child = spawn(path.join(tmp, 'runtime', 'node.exe'), [path.join(tmp, 'app', 'setup.js'), ...args, '--from-temp'], {
    detached: true, stdio: 'ignore', cwd: tmp, windowsHide: true,
  });
  child.unref();
  return true;
}

/** Carpetas temporales que se borran al terminar (copia del desinstalador y perfil de la ventana). */
const tempDirs: string[] = [];
let wizardProfile: string | null = null;

function cleanupTempAndExit(): never {
  if (args.includes('--from-temp')) tempDirs.push(path.dirname(SETUP_DIR));
  if (wizardProfile) {
    // Cierra la ventana del asistente (solo la que usa su perfil temporal) para poder borrarlo.
    try {
      execFileSync(POWERSHELL, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
        `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like ('*' + ${q(wizardProfile)} + '*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
        { windowsHide: true, timeout: 15_000 });
    } catch { /* la carpeta quedará en %TEMP% */ }
  }
  if (tempDirs.length) {
    // Se borran cuando este proceso y la ventana del asistente hayan terminado.
    const rm = tempDirs.map((d) => `rmdir /s /q "${d}"`).join(' & ');
    spawn(path.join(SYS32, 'cmd.exe'), ['/d', '/c', `ping -n 4 127.0.0.1 >nul & ${rm}`], {
      detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true, cwd: SYS32,
    }).unref();
  }
  process.exit(progress.error ? 1 : 0);
}

// ------------------------------------------------------------------ servidor del asistente
const KEY = crypto.randomBytes(24).toString('base64url');
let edgeOpened = false;
let lastBeat = Date.now();
let busy = false;

function findEdge(): string | null {
  const c = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, LOCALAPPDATA].filter(Boolean)
    .map((d) => path.join(d!, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  return c.find((x) => fs.existsSync(x)) ?? null;
}

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };

async function startWizard(): Promise<void> {
  const uiDir = path.join(SETUP_DIR, 'setup-ui');
  const srv = http.createServer(async (req, res) => {
    const host = req.headers.host ?? '';
    if (!/^127\.0\.0\.1:\d+$/.test(host)) { res.writeHead(403).end(); return; }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/api' && req.method === 'POST') {
      if (req.headers['x-setup-key'] !== KEY || req.headers.origin !== `http://${host}`) { res.writeHead(403).end(); return; }
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 10_000) req.destroy(); });
      req.on('end', async () => {
        let msg: { op?: string; options?: InstallOptions; keepData?: boolean };
        try { msg = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
        lastBeat = Date.now();
        const reply = (data: unknown) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
        switch (msg.op) {
          case 'info':
            return reply({
              mode: MODE, version: APP_VERSION, target: TARGET,
              existing: fs.existsSync(path.join(TARGET, MARKER)),
              hasData: fs.existsSync(path.join(APPDATA, 'NicoDeck')),
            });
          case 'install':
          case 'uninstall':
            if (!busy) {
              busy = true;
              const o = msg.options ?? { desktop: true, autostart: true, firewall: false, launch: true };
              const job = msg.op === 'install'
                ? install({ desktop: !!o.desktop, autostart: !!o.autostart, firewall: !!o.firewall, launch: !!o.launch })
                : uninstall(msg.keepData !== false);
              job.catch((e: Error) => { progress.error = e.message; log(`ERROR: ${e.stack ?? e.message}`); });
            }
            return reply({ ok: true });
          case 'progress':
            return reply(progress);
          case 'close':
            reply({ ok: true });
            setTimeout(cleanupTempAndExit, 300);
            return;
          default:
            res.writeHead(400).end();
        }
      });
      return;
    }
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const file = path.join(uiDir, path.basename(name));
    const ext = path.extname(file);
    if (!MIME[ext] || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.setHeader('Content-Type', MIME[ext]);
    if (ext === '.html') res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
    fs.createReadStream(file).pipe(res);
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  const port = (srv.address() as net.AddressInfo).port;
  const url = `http://127.0.0.1:${port}/#k=${KEY}`;
  // Solo para pruebas automatizadas: muestra la URL en lugar de abrir Edge.
  if (process.env.NICODECK_SETUP_DEBUG) {
    log(`[debug] SETUP_URL=${url}`);
    edgeOpened = true;
    setInterval(() => { if (!busy && Date.now() - lastBeat > 120_000) cleanupTempAndExit(); }, 2000);
    return;
  }
  const edge = findEdge();
  if (edge) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nicodeck-setup-ui-'));
    tempDirs.push(profile);
    wizardProfile = profile;
    spawn(edge, [`--app=${url}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-sync', '--window-size=760,600'], { detached: true, stdio: 'ignore' }).unref();
    edgeOpened = true;
    console.log('Se ha abierto el asistente de instalación de Nico Deck en una ventana nueva.');
    console.log('No cierres esta ventana hasta que el asistente termine.');
  } else {
    console.log('No se encontró Microsoft Edge. Se usará el modo de texto.');
    await consoleMode();
    return;
  }
  // Si el usuario cierra el asistente sin terminar, se sale solo.
  setInterval(() => { if (!busy && Date.now() - lastBeat > 20_000) cleanupTempAndExit(); }, 2000);
  setInterval(() => { if (busy && (progress.done || progress.error) && Date.now() - lastBeat > 20_000) cleanupTempAndExit(); }, 2000);
}

async function consoleMode(): Promise<void> {
  const readline = await import('node:readline/promises');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const yes = async (qst: string) => !/^n/i.test((await rl.question(`${qst} [S/n] `)).trim());
  try {
    if (MODE === 'install') {
      console.log(`\nInstalador de Nico Deck ${APP_VERSION}\nSe instalará en: ${TARGET}\n`);
      if (!(await yes('¿Continuar?'))) return;
      const o: InstallOptions = { desktop: await yes('¿Crear acceso directo en el escritorio?'), autostart: await yes('¿Iniciar Nico Deck con Windows?'), firewall: await yes('¿Permitir conexiones del móvil en el firewall? (pide permiso de administrador)'), launch: true };
      await install(o);
    } else {
      if (!(await yes('¿Desinstalar Nico Deck?'))) return;
      await uninstall(await yes('¿Conservar tus botones y configuración?'));
    }
  } catch (e) {
    progress.error = (e as Error).message;
    console.error(`\nError: ${progress.error}`);
  } finally {
    rl.close();
  }
  for (const l of progress.log) console.log(`  · ${l}`);
}

async function main(): Promise<void> {
  if (relaunchFromTemp()) return;
  if (SILENT) {
    try {
      if (MODE === 'install') await install({ desktop: !args.includes('--no-desktop'), autostart: args.includes('--autostart'), firewall: false, launch: args.includes('--launch') });
      else await uninstall(!args.includes('--purge'));
    } catch (e) {
      progress.error = (e as Error).message;
      console.error(progress.error);
    }
    cleanupTempAndExit();
  }
  await startWizard();
}

void main();
