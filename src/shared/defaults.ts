import type { AppConfig, DeckButton, Profile, Settings } from './schema';
import { builtin, makeButton, makePage, newId } from './util';

const C = {
  violet: '#6d28d9', indigo: '#4338ca', blue: '#1d4ed8', cyan: '#0e7490', slate: '#1c1c28',
  red: '#b91c1c', green: '#15803d', amber: '#b45309', pink: '#be185d',
};

const b = (label: string, icon: string, bg: string, action: DeckButton['action'], extra: Partial<DeckButton> = {}) =>
  makeButton(label, builtin(icon), action, { bgColor: bg, ...extra });

export const DEFAULT_SETTINGS: Settings = {
  port: 39001,
  preferredIp: null,
  autostart: false,
  startMinimized: false,
  minimizeToTray: true,
  closeToTray: true,
  hapticFeedback: true,
  obs: { enabled: false, host: '127.0.0.1', port: 4455 },
};

function general(): Profile {
  const rows = 3, cols = 5, size = rows * cols;
  const mediaFolder = newId();
  return {
    id: newId(), name: 'General', icon: 'Home', grid: { rows, cols },
    pages: [makePage('Principal', size, [
      b('Navegador', 'Globe', C.blue, { type: 'url', url: 'https://www.google.com' }),
      b('Explorador', 'FolderOpen', C.amber, { type: 'system', command: 'explorer' }),
      b('Calculadora', 'Calculator', C.slate, { type: 'app', appId: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' }),
      b('Configuración', 'Settings', C.slate, { type: 'system', command: 'settings' }),
      b('Captura', 'Camera', C.violet, { type: 'system', command: 'screenshot' }),
      b('Vol +', 'Volume2', C.indigo, { type: 'media', command: 'volumeUp' }),
      b('Vol -', 'Volume1', C.indigo, { type: 'media', command: 'volumeDown' }),
      b('Silenciar', 'VolumeX', C.indigo, { type: 'media', command: 'mute' }),
      b('Multimedia', 'Music', C.pink, { type: 'folder', folderId: mediaFolder }),
      b('Bloquear', 'Lock', C.red, { type: 'system', command: 'lock' }),
      b('Escritorio', 'Monitor', C.slate, { type: 'system', command: 'showDesktop' }),
      b('Recorte', 'Scissors', C.violet, { type: 'system', command: 'screenshotRegion' }),
      b('Tareas', 'Activity', C.slate, { type: 'system', command: 'taskManager' }),
      b('Suspender', 'Moon', C.amber, { type: 'system', command: 'sleep' }, { confirm: true }),
      b('Apagar', 'Power', C.red, { type: 'system', command: 'shutdown' }, { confirm: true }),
    ])],
    folders: [{
      id: mediaFolder, name: 'Multimedia',
      pages: [makePage('Multimedia', size, [
        b('Atrás', 'ArrowLeft', C.slate, { type: 'navigate', target: 'back' }),
        b('Anterior', 'SkipBack', C.pink, { type: 'media', command: 'previous' }),
        b('Play/Pausa', 'Play', C.pink, { type: 'media', command: 'playPause' }),
        b('Siguiente', 'SkipForward', C.pink, { type: 'media', command: 'next' }),
        b('Detener', 'Square', C.pink, { type: 'media', command: 'stop' }),
        b('Vol 25 %', 'Volume1', C.indigo, { type: 'volumeSet', level: 25 }),
        b('Vol 50 %', 'Volume2', C.indigo, { type: 'volumeSet', level: 50 }),
        b('Vol 100 %', 'Volume2', C.indigo, { type: 'volumeSet', level: 100 }),
      ])],
    }],
  };
}

function gaming(): Profile {
  const rows = 3, cols = 5, size = rows * cols;
  return {
    id: newId(), name: 'Gaming', icon: 'Gamepad2', grid: { rows, cols },
    pages: [makePage('Juegos', size, [
      b('Steam', 'Gamepad2', C.blue, { type: 'url', url: 'steam://open/main' }),
      b('Discord', 'MessageCircle', C.indigo, { type: 'url', url: 'discord://' }),
      b('Epic Games', 'Joystick', C.slate, { type: 'url', url: 'com.epicgames.launcher://' }),
      b('Xbox', 'Trophy', C.green, { type: 'app', appId: 'Microsoft.GamingApp_8wekyb3d8bbwe!Microsoft.Xbox.App' }),
      b('Game Bar', 'LayoutGrid', C.green, { type: 'hotkey', keys: ['WIN', 'G'] }),
      b('Grabar clip', 'Video', C.red, { type: 'hotkey', keys: ['WIN', 'ALT', 'G'] }),
      b('Captura juego', 'Camera', C.violet, { type: 'hotkey', keys: ['WIN', 'ALT', 'PRINTSCREEN'] }),
      b('Grabar on/off', 'CircleDot', C.red, { type: 'hotkey', keys: ['WIN', 'ALT', 'R'] }),
      b('Anterior', 'SkipBack', C.pink, { type: 'media', command: 'previous' }),
      b('Play/Pausa', 'Play', C.pink, { type: 'media', command: 'playPause' }),
      b('Siguiente', 'SkipForward', C.pink, { type: 'media', command: 'next' }),
      b('Vol +', 'Volume2', C.indigo, { type: 'media', command: 'volumeUp' }),
      b('Vol -', 'Volume1', C.indigo, { type: 'media', command: 'volumeDown' }),
      b('Silenciar', 'VolumeX', C.indigo, { type: 'media', command: 'mute' }),
      b('Sesión de juego', 'Rocket', C.violet, {
        type: 'macro', steps: [
          { type: 'url', url: 'discord://' },
          { type: 'delay', ms: 2000 },
          { type: 'url', url: 'steam://open/main' },
          { type: 'volumeSet', level: 60 },
        ],
      }),
    ])],
    folders: [],
  };
}

function productivity(): Profile {
  const rows = 3, cols = 5, size = rows * cols;
  return {
    id: newId(), name: 'Productividad', icon: 'Briefcase', grid: { rows, cols },
    pages: [makePage('Oficina', size, [
      b('Correo', 'Mail', C.blue, { type: 'url', url: 'mailto:' }),
      b('Calendario', 'Calendar', C.blue, { type: 'url', url: 'outlookcal:' }),
      b('Documentos', 'FileText', C.amber, { type: 'system', command: 'explorer' }),
      b('Copiar', 'Copy', C.slate, { type: 'hotkey', keys: ['CTRL', 'C'] }),
      b('Pegar', 'ClipboardPaste', C.slate, { type: 'hotkey', keys: ['CTRL', 'V'] }),
      b('Deshacer', 'Undo2', C.slate, { type: 'hotkey', keys: ['CTRL', 'Z'] }),
      b('Rehacer', 'Redo2', C.slate, { type: 'hotkey', keys: ['CTRL', 'Y'] }),
      b('Guardar', 'Save', C.green, { type: 'hotkey', keys: ['CTRL', 'S'] }),
      b('Cambiar ventana', 'ArrowLeftRight', C.violet, { type: 'system', command: 'switchApp' }),
      b('Vista tareas', 'LayoutGrid', C.violet, { type: 'system', command: 'taskView' }),
      b('Buscar', 'Search', C.slate, { type: 'hotkey', keys: ['WIN', 'S'] }),
      b('Escritorio', 'Monitor', C.slate, { type: 'system', command: 'showDesktop' }),
      b('Recorte', 'Scissors', C.violet, { type: 'system', command: 'screenshotRegion' }),
      b('Firma', 'PenTool', C.cyan, { type: 'text', text: 'Un saludo,\nNico' }),
      b('Bloquear', 'Lock', C.red, { type: 'system', command: 'lock' }),
    ])],
    folders: [],
  };
}

function streaming(): Profile {
  const rows = 3, cols = 5, size = rows * cols;
  return {
    id: newId(), name: 'Streaming', icon: 'Radio', grid: { rows, cols },
    pages: [makePage('OBS', size, [
      b('Grabar', 'CircleDot', C.red, { type: 'obs', command: 'toggleRecord' }),
      b('Emitir', 'Radio', C.red, { type: 'obs', command: 'toggleStream' }),
      b('Escena 1', 'Clapperboard', C.violet, { type: 'obs', command: 'scene', param: 'Escena' }),
      b('Mic', 'MicOff', C.indigo, { type: 'obs', command: 'toggleMute', param: 'Mic/Aux' }),
      b('Repetición', 'Film', C.violet, { type: 'obs', command: 'saveReplay' }),
      b('Silenciar PC', 'VolumeX', C.indigo, { type: 'media', command: 'mute' }),
      b('Play/Pausa', 'Play', C.pink, { type: 'media', command: 'playPause' }),
    ])],
    folders: [],
  };
}

export function createDefaultConfig(): AppConfig {
  const profiles = [general(), gaming(), productivity(), streaming()];
  return { schemaVersion: 1, profiles, activeProfileId: profiles[0].id, settings: { ...DEFAULT_SETTINGS } };
}
