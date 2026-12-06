import { defineConfig } from 'vite';

// Interfaz del móvil: sin framework, compilada para navegadores antiguos (Safari 12+, Chrome 61+).
export default defineConfig({
  root: 'src/mobile',
  base: '/',
  publicDir: 'public',
  build: {
    outDir: '../../dist/app/mobile',
    emptyOutDir: true,
    target: ['es2017', 'safari12', 'chrome61', 'edge79', 'firefox60'],
    cssTarget: ['safari12', 'chrome61'],
    assetsInlineLimit: 0,
    modulePreload: false,
    rollupOptions: { output: { entryFileNames: 'app-[hash].js', assetFileNames: 'app-[hash][extname]' } },
  },
});
