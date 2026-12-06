import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Estructura instalada:
 *   <instalación>\runtime\node.exe
 *   <instalación>\app\main.js        ← este bundle
 *   <instalación>\app\admin\         ← panel de escritorio (React)
 *   <instalación>\app\mobile\        ← interfaz del móvil
 *   <instalación>\app\helper\NicoDeckHelper.cs
 *   <instalación>\app\assets\icon.ico
 * En desarrollo, main.js vive en dist\app\ con la misma estructura.
 */
export const APP_DIR = path.dirname(process.argv[1] ? path.resolve(process.argv[1]) : __filename);
export const INSTALL_DIR = path.dirname(APP_DIR);

export const DATA_DIR = process.env.NICODECK_DATA_DIR
  ? path.resolve(process.env.NICODECK_DATA_DIR)
  : path.join(process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming'), 'NicoDeck');

export const paths = {
  config: path.join(DATA_DIR, 'config.json'),
  devices: path.join(DATA_DIR, 'devices.json'),
  secrets: path.join(DATA_DIR, 'secrets.json'),
  backups: path.join(DATA_DIR, 'backups'),
  log: path.join(DATA_DIR, 'nicodeck.log'),
  edgeProfile: path.join(process.env.LOCALAPPDATA ?? DATA_DIR, 'NicoDeck', 'panel'),
  adminStatic: path.join(APP_DIR, 'admin'),
  mobileStatic: path.join(APP_DIR, 'mobile'),
  helperSource: path.join(APP_DIR, 'helper', 'NicoDeckHelper.cs'),
  icon: path.join(APP_DIR, 'assets', 'icon.ico'),
  screenshots: path.join(os.homedir(), 'Pictures', 'Nico Deck'),
};

export function ensureDataDir(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
