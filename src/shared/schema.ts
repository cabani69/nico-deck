import { z } from 'zod';
import { isValidKey } from './keys';

/**
 * Esquemas de validación estrictos. Todo lo que entra desde el disco, el IPC o
 * la red pasa por aquí. Los objetos son `strict()` para rechazar claves extra.
 */

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const key = z.string().refine(isValidKey, 'Tecla no permitida');
const combo = z.array(key).min(1).max(6);

/** Esquemas de URL permitidos; el resto (file:, javascript:, data:...) se rechaza. */
const BLOCKED_SCHEMES = ['javascript', 'vbscript', 'data', 'file', 'blob', 'about', 'jar', 'ms-msdt', 'search-ms', 'ms-officecmd'];
export function isAllowedUrl(u: string): boolean {
  const m = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(u);
  if (!m) return false;
  if (BLOCKED_SCHEMES.includes(m[1].toLowerCase())) return false;
  return !/[\r\n\0]/.test(u);
}

/** Ruta absoluta de Windows (unidad o UNC), sin caracteres de control. */
const winPath = z.string().min(3).max(1024).regex(/^([a-zA-Z]:\\|\\\\)[^\0\r\n<>|"?*]*$/, 'Ruta no válida');
/** AppID del menú Inicio (AUMID de la Tienda o ruta con known folder de apps Win32). */
const appId = z.string().min(1).max(512).regex(/^[^\x00-\x1f"<>|*?-][^\x00-\x1f"<>|*?]*$/, 'AppID no válido');

export const MEDIA_COMMANDS = ['volumeUp', 'volumeDown', 'mute', 'playPause', 'next', 'previous', 'stop'] as const;
export const SYSTEM_COMMANDS = [
  'lock', 'sleep', 'shutdown', 'restart', 'showDesktop', 'screenshot', 'screenshotRegion',
  'taskManager', 'settings', 'switchApp', 'taskView', 'explorer',
] as const;
export const DANGEROUS_SYSTEM: readonly string[] = ['shutdown', 'restart', 'sleep'];
export const OBS_COMMANDS = ['scene', 'toggleRecord', 'toggleStream', 'toggleMute', 'toggleReplay', 'saveReplay'] as const;

const launchAction = z.object({
  type: z.literal('launch'),
  kind: z.enum(['exe', 'file', 'folder', 'shortcut']),
  path: winPath,
  args: z.array(z.string().max(512).regex(/^[^\0\r\n]*$/)).max(16).optional(),
}).strict();
const appAction = z.object({ type: z.literal('app'), appId, name: z.string().max(120).optional() }).strict();
const urlAction = z.object({ type: z.literal('url'), url: z.string().max(2048).refine(isAllowedUrl, 'URL no permitida') }).strict();
const hotkeyAction = z.object({ type: z.literal('hotkey'), keys: combo }).strict();
const keySeqAction = z.object({
  type: z.literal('keySequence'), combos: z.array(combo).min(1).max(50), intervalMs: z.number().int().min(0).max(5000),
}).strict();
const textAction = z.object({ type: z.literal('text'), text: z.string().min(1).max(4000), pressEnter: z.boolean().optional() }).strict();
const mediaAction = z.object({ type: z.literal('media'), command: z.enum(MEDIA_COMMANDS) }).strict();
const volumeAction = z.object({ type: z.literal('volumeSet'), level: z.number().int().min(0).max(100) }).strict();
const systemAction = z.object({ type: z.literal('system'), command: z.enum(SYSTEM_COMMANDS) }).strict();
const delayAction = z.object({ type: z.literal('delay'), ms: z.number().int().min(10).max(60000) }).strict();
const obsAction = z.object({ type: z.literal('obs'), command: z.enum(OBS_COMMANDS), param: z.string().max(256).optional() }).strict();

/** Acciones que se ejecutan en el PC (pueden formar parte de una macro). */
export const pcActionSchema = z.discriminatedUnion('type', [
  launchAction, appAction, urlAction, hotkeyAction, keySeqAction, textAction,
  mediaAction, volumeAction, systemAction, delayAction, obsAction,
]);

const macroAction = z.object({ type: z.literal('macro'), steps: z.array(pcActionSchema).min(1).max(50) }).strict();
/** Navegación: la resuelve el móvil, nunca ejecuta nada en el PC. */
const folderAction = z.object({ type: z.literal('folder'), folderId: id }).strict();
const navAction = z.object({
  type: z.literal('navigate'), target: z.enum(['nextPage', 'prevPage', 'back', 'profile']), profileId: id.optional(),
}).strict();
const noneAction = z.object({ type: z.literal('none') }).strict();

export const actionSchema = z.discriminatedUnion('type', [
  launchAction, appAction, urlAction, hotkeyAction, keySeqAction, textAction,
  mediaAction, volumeAction, systemAction, delayAction, obsAction,
  macroAction, folderAction, navAction, noneAction,
]);

export const iconSchema = z.union([
  z.object({ kind: z.literal('builtin'), name: z.string().regex(/^[A-Za-z0-9]{1,64}$/) }).strict(),
  z.object({ kind: z.literal('emoji'), value: z.string().min(1).max(16) }).strict(),
  z.object({ kind: z.literal('image'), data: z.string().max(400_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/) }).strict(),
]);

export const buttonSchema = z.object({
  id,
  label: z.string().max(40),
  showLabel: z.boolean(),
  icon: iconSchema.nullable(),
  bgColor: color,
  fgColor: color,
  confirm: z.boolean(),
  action: actionSchema,
}).strict();

export const MAX_ROWS = 8;
export const MAX_COLS = 10;
export const pageSchema = z.object({
  id,
  name: z.string().min(1).max(40),
  slots: z.array(buttonSchema.nullable()).max(MAX_ROWS * MAX_COLS),
}).strict();

export const folderSchema = z.object({
  id,
  name: z.string().min(1).max(40),
  pages: z.array(pageSchema).min(1).max(20),
}).strict();

export const profileSchema = z.object({
  id,
  name: z.string().min(1).max(40),
  icon: z.string().regex(/^[A-Za-z0-9]{1,64}$/),
  grid: z.object({ rows: z.number().int().min(1).max(MAX_ROWS), cols: z.number().int().min(1).max(MAX_COLS) }).strict(),
  pages: z.array(pageSchema).min(1).max(30),
  folders: z.array(folderSchema).max(100),
}).strict();

export const settingsSchema = z.object({
  port: z.number().int().min(1024).max(65535),
  preferredIp: z.string().regex(/^\d{1,3}(\.\d{1,3}){3}$/).nullable(),
  autostart: z.boolean(),
  startMinimized: z.boolean(),
  minimizeToTray: z.boolean(),
  closeToTray: z.boolean(),
  hapticFeedback: z.boolean(),
  obs: z.object({ enabled: z.boolean(), host: z.string().max(253).regex(/^[A-Za-z0-9.-]+$/), port: z.number().int().min(1).max(65535) }).strict(),
}).strict();

export const configSchema = z.object({
  schemaVersion: z.literal(1),
  profiles: z.array(profileSchema).min(1).max(50),
  activeProfileId: id,
  settings: settingsSchema,
}).strict().superRefine((c, ctx) => {
  if (!c.profiles.some((p) => p.id === c.activeProfileId)) {
    ctx.addIssue({ code: 'custom', message: 'activeProfileId no existe' });
  }
  const seen = new Set<string>();
  for (const p of c.profiles) {
    const pages = [...p.pages, ...p.folders.flatMap((f) => f.pages)];
    for (const pg of pages) {
      if (pg.slots.length > p.grid.rows * p.grid.cols) {
        ctx.addIssue({ code: 'custom', message: `La página ${pg.name} excede la cuadrícula` });
      }
      for (const b of pg.slots) {
        if (!b) continue;
        if (seen.has(b.id)) ctx.addIssue({ code: 'custom', message: `ID de botón duplicado: ${b.id}` });
        seen.add(b.id);
      }
    }
  }
});

export type Action = z.infer<typeof actionSchema>;
export type PcAction = z.infer<typeof pcActionSchema>;
export type ButtonIcon = z.infer<typeof iconSchema>;
export type DeckButton = z.infer<typeof buttonSchema>;
export type Page = z.infer<typeof pageSchema>;
export type Folder = z.infer<typeof folderSchema>;
export type Profile = z.infer<typeof profileSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type AppConfig = z.infer<typeof configSchema>;

/** ¿Requiere esta acción confirmación obligatoria en el móvil? */
export function actionNeedsConfirm(a: Action): boolean {
  if (a.type === 'system') return DANGEROUS_SYSTEM.includes(a.command);
  if (a.type === 'macro') return a.steps.some(actionNeedsConfirm);
  return false;
}

/** ¿Se ejecuta en el PC (frente a navegación local del móvil)? */
export function isPcAction(a: Action): boolean {
  return !['folder', 'navigate', 'none'].includes(a.type);
}
