// Genera los iconos de Windows (.ico) y del móvil (PNG para Android/iOS) a partir de assets/logo.svg.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const root = path.resolve(import.meta.dirname, '..');
const svg = fs.readFileSync(path.join(root, 'assets', 'logo.svg'));
const build = path.join(root, 'build');
const mobileIcons = path.join(root, 'src', 'mobile', 'public', 'icons');
const adminPublic = path.join(root, 'src', 'renderer', 'public');
for (const d of [build, mobileIcons, adminPublic]) fs.mkdirSync(d, { recursive: true });

const png = (size, opts = {}) => {
  let img = sharp(svg, { density: 384 }).resize(size, size);
  if (opts.flatten) img = img.flatten({ background: '#09090f' });
  return img.png().toBuffer();
};

// Windows
const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const icoPngs = await Promise.all(icoSizes.map((s) => png(s)));
fs.writeFileSync(path.join(build, 'icon.ico'), await pngToIco(icoPngs));
fs.writeFileSync(path.join(build, 'icon-256.png'), icoPngs[icoSizes.indexOf(256)]);

// Móvil: Android (manifest) e iOS (apple-touch-icon sin transparencia)
fs.writeFileSync(path.join(mobileIcons, 'icon-192.png'), await png(192));
fs.writeFileSync(path.join(mobileIcons, 'icon-512.png'), await png(512));
fs.writeFileSync(path.join(mobileIcons, 'apple-touch-icon.png'), await png(180, { flatten: true }));
// Maskable: el logo dentro de la zona segura (80 %) sobre fondo completo.
const inner = await png(400);
fs.writeFileSync(path.join(mobileIcons, 'maskable-512.png'), await sharp({
  create: { width: 512, height: 512, channels: 4, background: '#09090f' },
}).composite([{ input: inner, gravity: 'center' }]).png().toBuffer());
fs.writeFileSync(path.join(mobileIcons, 'favicon-32.png'), await png(32));

// Panel de escritorio
fs.writeFileSync(path.join(adminPublic, 'favicon.png'), await png(64));
fs.copyFileSync(path.join(root, 'assets', 'logo.svg'), path.join(adminPublic, 'logo.svg'));
fs.copyFileSync(path.join(root, 'assets', 'logo.svg'), path.join(mobileIcons, 'logo.svg'));
console.log('[icons] OK');
