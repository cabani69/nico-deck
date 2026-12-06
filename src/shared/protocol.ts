import { z } from 'zod';

/** Mensajes móvil → PC por WebSocket. Solo existen estos; todo lo demás se descarta. */
export const clientMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('auth'), token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict(),
  z.object({
    t: z.literal('press'),
    buttonId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    confirmed: z.boolean().optional(),
    nonce: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  }).strict(),
  z.object({ t: z.literal('ping') }).strict(),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

/** Mensajes PC → móvil. */
export type ServerMessage =
  | { t: 'hello'; server: string; version: string }
  | { t: 'authOk'; deviceName: string }
  | { t: 'authFail'; reason: 'invalid' | 'revoked' | 'rateLimited' }
  | { t: 'config'; config: unknown }
  | { t: 'result'; nonce: number; ok: boolean; error?: string; needsConfirm?: boolean }
  | { t: 'pong' }
  | { t: 'revoked' };

export const PAIR_CODE_RE = /^\d{6}$/;
export const pairRequestSchema = z.object({
  code: z.string().regex(PAIR_CODE_RE),
  deviceName: z.string().trim().min(1).max(40).regex(/^[^\0-\x1f<>]*$/),
}).strict();
export const pairStatusSchema = z.object({ requestId: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }).strict();

export const WS_PATH = '/ws';
export const APP_VERSION = '1.0.0';
