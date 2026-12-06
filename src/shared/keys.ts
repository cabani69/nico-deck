/**
 * Lista blanca de teclas que Nico Deck puede pulsar. Cualquier nombre que no
 * esté aquí se rechaza en la validación, por lo que nunca llega al helper.
 * Valor: código de tecla virtual de Windows (VK_*).
 */
export const KEY_CODES: Record<string, number> = {
  CTRL: 0x11, SHIFT: 0x10, ALT: 0x12, WIN: 0x5b,
  ENTER: 0x0d, ESC: 0x1b, TAB: 0x09, SPACE: 0x20, BACKSPACE: 0x08,
  DELETE: 0x2e, INSERT: 0x2d, HOME: 0x24, END: 0x23, PAGEUP: 0x21, PAGEDOWN: 0x22,
  UP: 0x26, DOWN: 0x28, LEFT: 0x25, RIGHT: 0x27,
  PRINTSCREEN: 0x2c, CAPSLOCK: 0x14, NUMLOCK: 0x90, SCROLLLOCK: 0x91, PAUSE: 0x13, MENU: 0x5d,
  NUM0: 0x60, NUM1: 0x61, NUM2: 0x62, NUM3: 0x63, NUM4: 0x64,
  NUM5: 0x65, NUM6: 0x66, NUM7: 0x67, NUM8: 0x68, NUM9: 0x69,
  NUMMULTIPLY: 0x6a, NUMADD: 0x6b, NUMSUBTRACT: 0x6d, NUMDECIMAL: 0x6e, NUMDIVIDE: 0x6f,
  SEMICOLON: 0xba, EQUALS: 0xbb, COMMA: 0xbc, MINUS: 0xbd, PERIOD: 0xbe, SLASH: 0xbf,
  BACKQUOTE: 0xc0, BRACKETLEFT: 0xdb, BACKSLASH: 0xdc, BRACKETRIGHT: 0xdd, QUOTE: 0xde, INTLBACKSLASH: 0xe2,
  VOLUMEMUTE: 0xad, VOLUMEDOWN: 0xae, VOLUMEUP: 0xaf,
  MEDIANEXT: 0xb0, MEDIAPREV: 0xb1, MEDIASTOP: 0xb2, MEDIAPLAYPAUSE: 0xb3,
};

for (let i = 0; i < 26; i++) KEY_CODES[String.fromCharCode(65 + i)] = 65 + i;
for (let i = 0; i <= 9; i++) KEY_CODES[String(i)] = 0x30 + i;
for (let i = 1; i <= 24; i++) KEY_CODES[`F${i}`] = 0x6f + i;

export const MODIFIERS = ['CTRL', 'SHIFT', 'ALT', 'WIN'] as const;

/** Etiquetas legibles para la interfaz (en español). */
export const KEY_LABELS: Record<string, string> = {
  CTRL: 'Ctrl', SHIFT: 'Mayús', ALT: 'Alt', WIN: 'Win', ENTER: 'Intro', ESC: 'Esc',
  TAB: 'Tab', SPACE: 'Espacio', BACKSPACE: 'Retroceso', DELETE: 'Supr', INSERT: 'Insert',
  HOME: 'Inicio', END: 'Fin', PAGEUP: 'RePág', PAGEDOWN: 'AvPág',
  UP: '↑', DOWN: '↓', LEFT: '←', RIGHT: '→', PRINTSCREEN: 'ImprPant',
  CAPSLOCK: 'BloqMayús', MENU: 'Menú', SEMICOLON: ';', EQUALS: '=', COMMA: ',',
  MINUS: '-', PERIOD: '.', SLASH: '/', BACKQUOTE: 'º', BRACKETLEFT: '[', BACKSLASH: '\\',
  BRACKETRIGHT: ']', QUOTE: "'", VOLUMEMUTE: 'Silencio', VOLUMEDOWN: 'Vol -', VOLUMEUP: 'Vol +',
  MEDIANEXT: 'Siguiente', MEDIAPREV: 'Anterior', MEDIASTOP: 'Detener', MEDIAPLAYPAUSE: 'Play/Pausa',
};

export function keyLabel(k: string): string {
  return KEY_LABELS[k] ?? k;
}

export function isValidKey(k: string): boolean {
  return Object.prototype.hasOwnProperty.call(KEY_CODES, k);
}

/** Convierte un KeyboardEvent.code del navegador a nuestro nombre de tecla. */
export function keyFromDomCode(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^F\d{1,2}$/.test(code)) return code;
  if (/^Numpad\d$/.test(code)) return 'NUM' + code.slice(6);
  const map: Record<string, string> = {
    ControlLeft: 'CTRL', ControlRight: 'CTRL', ShiftLeft: 'SHIFT', ShiftRight: 'SHIFT',
    AltLeft: 'ALT', AltRight: 'ALT', MetaLeft: 'WIN', MetaRight: 'WIN', OSLeft: 'WIN', OSRight: 'WIN',
    Enter: 'ENTER', NumpadEnter: 'ENTER', Escape: 'ESC', Tab: 'TAB', Space: 'SPACE', Backspace: 'BACKSPACE',
    Delete: 'DELETE', Insert: 'INSERT', Home: 'HOME', End: 'END', PageUp: 'PAGEUP', PageDown: 'PAGEDOWN',
    ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', PrintScreen: 'PRINTSCREEN',
    CapsLock: 'CAPSLOCK', NumLock: 'NUMLOCK', ScrollLock: 'SCROLLLOCK', Pause: 'PAUSE', ContextMenu: 'MENU',
    NumpadMultiply: 'NUMMULTIPLY', NumpadAdd: 'NUMADD', NumpadSubtract: 'NUMSUBTRACT',
    NumpadDecimal: 'NUMDECIMAL', NumpadDivide: 'NUMDIVIDE', Semicolon: 'SEMICOLON', Equal: 'EQUALS',
    Comma: 'COMMA', Minus: 'MINUS', Period: 'PERIOD', Slash: 'SLASH', Backquote: 'BACKQUOTE',
    BracketLeft: 'BRACKETLEFT', Backslash: 'BACKSLASH', BracketRight: 'BRACKETRIGHT', Quote: 'QUOTE',
    IntlBackslash: 'INTLBACKSLASH', AudioVolumeMute: 'VOLUMEMUTE', AudioVolumeDown: 'VOLUMEDOWN',
    AudioVolumeUp: 'VOLUMEUP', MediaTrackNext: 'MEDIANEXT', MediaTrackPrevious: 'MEDIAPREV',
    MediaStop: 'MEDIASTOP', MediaPlayPause: 'MEDIAPLAYPAUSE',
  };
  return map[code] ?? null;
}
