import { z } from 'zod';
import { actionSchema, configSchema, profileSchema, type AppConfig } from './schema';

/** Operaciones que el panel local puede pedir al proceso principal (validación estricta). */
const sid = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export const adminRequestSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('state') }).strict(),
  z.object({ op: z.literal('saveConfig'), config: configSchema, baseRevision: z.number().int() }).strict(),
  z.object({ op: z.literal('importConfig'), config: z.unknown(), mode: z.enum(['replace', 'merge']) }).strict(),
  z.object({ op: z.literal('importProfile'), profile: profileSchema }).strict(),
  z.object({ op: z.literal('listBackups') }).strict(),
  z.object({ op: z.literal('createBackup') }).strict(),
  z.object({ op: z.literal('restoreBackup'), name: z.string().regex(/^config-[\w-]+\.json$/) }).strict(),
  z.object({ op: z.literal('resetDefaults') }).strict(),
  z.object({ op: z.literal('approvePair'), id: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }).strict(),
  z.object({ op: z.literal('rejectPair'), id: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }).strict(),
  z.object({ op: z.literal('newPairCode') }).strict(),
  z.object({ op: z.literal('revokeDevice'), id: sid }).strict(),
  z.object({ op: z.literal('renameDevice'), id: sid, name: z.string().trim().min(1).max(40) }).strict(),
  z.object({ op: z.literal('listApps') }).strict(),
  z.object({ op: z.literal('icon'), target: z.string().min(1).max(1100) }).strict(),
  z.object({ op: z.literal('pick'), kind: z.enum(['exe', 'file', 'folder']) }).strict(),
  z.object({ op: z.literal('testAction'), action: actionSchema }).strict(),
  z.object({ op: z.literal('setAutostart'), enabled: z.boolean() }).strict(),
  z.object({ op: z.literal('firewallAdd') }).strict(),
  z.object({ op: z.literal('diagnostics') }).strict(),
  z.object({ op: z.literal('setObsPassword'), password: z.string().max(256) }).strict(),
  z.object({ op: z.literal('testObs') }).strict(),
  z.object({ op: z.literal('openDataDir') }).strict(),
  z.object({ op: z.literal('quit') }).strict(),
]);
export type AdminRequest = z.infer<typeof adminRequestSchema>;

export interface PublicDevice {
  id: string; name: string; createdAt: number; lastSeen: number | null; lastIp: string | null;
  userAgent: string | null; online: boolean;
}
export interface PendingPair { id: string; deviceName: string; ip: string; userAgent: string | null; createdAt: number }
export interface DeckUrl { label: string; url: string; note: string }

export interface AdminState {
  revision: number;
  config: AppConfig;
  devices: PublicDevice[];
  pending: PendingPair[];
  pairing: { code: string; expiresAt: number; urls: DeckUrl[]; qr: string | null; port: number };
  addresses: { ip: string; iface: string; virtual: boolean }[];
  system: {
    version: string; pcName: string; autostart: boolean; firewallRule: boolean | null;
    helperOk: boolean; serverError: string | null; dataDir: string; obsHasPassword: boolean;
  };
  notices: string[];
}

export interface DiagnosticItem { id: string; label: string; status: 'ok' | 'warn' | 'error'; detail: string }

export type AdminEvent =
  | { t: 'state'; state: AdminState }
  | { t: 'pairRequest'; request: PendingPair }
  | { t: 'toast'; kind: 'info' | 'error' | 'success'; text: string }
  | { t: 'quit' };
