// Empaqueta el proceso principal (Node) en un único archivo, sin node_modules en tiempo de ejecución.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'dist', 'app');
fs.mkdirSync(out, { recursive: true });

await build({
  entryPoints: [path.join(root, 'src', 'main', 'index.ts')],
  outfile: path.join(out, 'main.js'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  minify: true,
  sourcemap: false,
  legalComments: 'external',
  // Dependencias nativas opcionales de ws: no se usan.
  external: ['bufferutil', 'utf-8-validate'],
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'info',
});

// Asistente de instalación/desinstalación y su interfaz.
await build({
  entryPoints: [path.join(root, 'src', 'setup', 'setup.ts')],
  outfile: path.join(out, 'setup.js'),
  bundle: true, platform: 'node', target: 'node22', format: 'cjs', minify: true, legalComments: 'none', logLevel: 'warning',
});
const ui = path.join(out, 'setup-ui');
fs.mkdirSync(ui, { recursive: true });
await build({
  entryPoints: [path.join(root, 'src', 'setup', 'ui', 'wizard.ts')],
  outfile: path.join(ui, 'wizard.js'),
  bundle: true, platform: 'browser', target: 'chrome110', format: 'iife', minify: true, logLevel: 'warning',
});
for (const f of ['index.html', 'wizard.css']) fs.copyFileSync(path.join(root, 'src', 'setup', 'ui', f), path.join(ui, f));
fs.copyFileSync(path.join(root, 'assets', 'logo.svg'), path.join(ui, 'logo.svg'));

// Helper C# (se compila en memoria en el PC del usuario con Add-Type).
fs.mkdirSync(path.join(out, 'helper'), { recursive: true });
fs.copyFileSync(path.join(root, 'native', 'helper', 'NicoDeckHelper.cs'), path.join(out, 'helper', 'NicoDeckHelper.cs'));
fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
for (const f of ['icon.ico', 'icon-256.png']) {
  const src = path.join(root, 'build', f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(out, 'assets', f));
}
console.log('[main] OK → dist/app/main.js');
