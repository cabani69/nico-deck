// Verifica que el helper C# compila (como biblioteca temporal que se borra después).
// En el PC del usuario el helper se compila en memoria con Add-Type dentro de powershell.exe;
// el paquete no incluye ningún ejecutable propio sin firmar.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const src = path.join(root, 'native', 'helper', 'NicoDeckHelper.cs');
if (process.platform !== 'win32') { console.warn('[helper] Verificación solo disponible en Windows; se omite.'); process.exit(0); }
const csc = path.join(process.env.WINDIR ?? 'C:\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-helper-'));
try {
  execFileSync(csc, ['/nologo', '/target:library', '/warnaserror-', `/out:${path.join(tmp, 'check.dll')}`,
    '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:System.Security.dll', src], { stdio: 'inherit' });
  console.log('[helper] El código C# compila correctamente');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
