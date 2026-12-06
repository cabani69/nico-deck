import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Panel de escritorio (React). Se sirve desde 127.0.0.1 y se abre en Edge en modo aplicación.
export default defineConfig({
  root: 'src/renderer',
  base: '/',
  publicDir: 'public',
  plugins: [react()],
  build: {
    outDir: '../../dist/app/admin',
    emptyOutDir: true,
    target: 'chrome110',
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
});
