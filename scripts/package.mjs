// Crea el paquete distribuible: dist/release/NicoDeck-v<versión>-Windows.zip
//   NicoDeck-v<versión>/
//     Instalar Nico Deck.cmd   ← doble clic
//     LEEME.txt, LICENSE.txt
//     payload/runtime/node.exe ← Node.js oficial (firmado por OpenJS Foundation), verificado
//     payload/app/...          ← Nico Deck
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const VERSION = pkg.version;
const NODE_VERSION = pkg.nicoDeck?.nodeRuntime ?? process.version.slice(1);
const cache = path.join(root, 'build', 'cache');
const release = path.join(root, 'dist', 'release');
const name = `NicoDeck-v${VERSION}`;
const stage = path.join(release, name);
const SYS32 = path.join(process.env.SystemRoot ?? 'C:\Windows', 'System32');

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

async function download(url, dest) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Descarga fallida ${url}: HTTP ${r.status}`);
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
}

async function getNode() {
  const dir = path.join(cache, `node-v${NODE_VERSION}`);
  const exe = path.join(dir, 'node.exe');
  if (fs.existsSync(exe)) return { exe, license: path.join(dir, 'LICENSE') };
  fs.mkdirSync(dir, { recursive: true });
  const base = `https://nodejs.org/dist/v${NODE_VERSION}`;
  const zipName = `node-v${NODE_VERSION}-win-x64.zip`;
  const zip = path.join(dir, zipName);
  console.log(`[package] Descargando Node.js oficial ${NODE_VERSION}…`);
  await download(`${base}/SHASUMS256.txt`, path.join(dir, 'SHASUMS256.txt'));
  await download(`${base}/${zipName}`, zip);
  const expected = fs.readFileSync(path.join(dir, 'SHASUMS256.txt'), 'utf8').split('\n').find((l) => l.trim().endsWith(zipName))?.split(/\s+/)[0];
  if (!expected || expected !== sha256(zip)) throw new Error('El SHA-256 de Node.js no coincide con SHASUMS256.txt');
  console.log('[package] SHA-256 de Node.js verificado');
  const ex = path.join(dir, 'x');
  fs.mkdirSync(ex);
  execFileSync(path.join(SYS32, 'tar.exe'), ['-xf', zip, '-C', ex, `node-v${NODE_VERSION}-win-x64/node.exe`, `node-v${NODE_VERSION}-win-x64/LICENSE`]);
  fs.renameSync(path.join(ex, `node-v${NODE_VERSION}-win-x64`, 'node.exe'), exe);
  fs.renameSync(path.join(ex, `node-v${NODE_VERSION}-win-x64`, 'LICENSE'), path.join(dir, 'LICENSE'));
  fs.rmSync(ex, { recursive: true, force: true });
  fs.rmSync(zip, { force: true });
  return { exe, license: path.join(dir, 'LICENSE') };
}

function verifySignature(exe) {
  if (process.platform !== 'win32') return;
  const out = execFileSync(path.join(SYS32, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command',
    `$s = Get-AuthenticodeSignature -LiteralPath '${exe.replace(/'/g, "''")}'; "$($s.Status)|$($s.SignerCertificate.Subject)"`], { encoding: 'utf8' }).trim();
  const [status, subject] = out.split('|');
  if (status !== 'Valid' || !/OpenJS Foundation/i.test(subject)) throw new Error(`Firma de node.exe no válida: ${out}`);
  console.log(`[package] Firma Authenticode válida: ${subject.split(',')[0]}`);
}

const app = path.join(root, 'dist', 'app');
for (const f of ['main.js', 'setup.js', 'admin/index.html', 'mobile/index.html', 'helper/NicoDeckHelper.cs', 'assets/icon.ico', 'setup-ui/index.html']) {
  if (!fs.existsSync(path.join(app, f))) throw new Error(`Falta dist/app/${f}. Ejecuta "npm run build" primero.`);
}

const node = await getNode();
verifySignature(node.exe);

fs.rmSync(stage, { recursive: true, force: true });
fs.mkdirSync(path.join(stage, 'payload', 'runtime'), { recursive: true });
fs.copyFileSync(node.exe, path.join(stage, 'payload', 'runtime', 'node.exe'));
fs.copyFileSync(node.license, path.join(stage, 'payload', 'runtime', 'LICENSE-nodejs.txt'));
fs.cpSync(app, path.join(stage, 'payload', 'app'), { recursive: true });
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(stage, 'LICENSE.txt'));
fs.copyFileSync(path.join(root, 'packaging', 'LEEME.txt'), path.join(stage, 'LEEME.txt'));
// CRLF para que cmd.exe interprete bien el script.
const cmd = fs.readFileSync(path.join(root, 'packaging', 'Instalar Nico Deck.cmd'), 'utf8').replace(/\r?\n/g, '\r\n');
fs.writeFileSync(path.join(stage, 'Instalar Nico Deck.cmd'), cmd);

// Comprobación: el paquete no debe contener secretos ni datos personales.
const forbidden = [/devices\.json$/i, /secrets\.json$/i, /config\.json$/i, /\.env$/i, /\.pem$/i, /\.key$/i];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = walk(stage);
const bad = files.filter((f) => forbidden.some((re) => re.test(f)));
if (bad.length) throw new Error(`El paquete contiene archivos no permitidos: ${bad.join(', ')}`);
const exes = files.filter((f) => /\.(exe|dll)$/i.test(f)).map((f) => path.relative(stage, f));
if (exes.length !== 1 || !/runtime[\\/]node\.exe$/i.test(exes[0])) throw new Error(`Binarios inesperados en el paquete: ${exes.join(', ')}`);

const zip = path.join(release, `${name}-Windows.zip`);
fs.rmSync(zip, { force: true });
execFileSync(path.join(SYS32, 'tar.exe'), ['-a', '-c', '-f', zip, '-C', release, name]);
const hash = sha256(zip);
fs.writeFileSync(`${zip}.sha256`, `${hash}  ${path.basename(zip)}\n`);
console.log(`[package] ${path.relative(root, zip)} (${(fs.statSync(zip).size / 1048576).toFixed(1)} MB)`);
console.log(`[package] SHA-256: ${hash}`);
