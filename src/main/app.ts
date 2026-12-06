import fs from 'node:fs';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import QRCode from 'qrcode';
import { z } from 'zod';
import type { AdminState, DiagnosticItem, PendingPair } from '../shared/admin';
import { createDefaultConfig } from '../shared/defaults';
import { APP_VERSION } from '../shared/protocol';
import {
  actionNeedsConfirm, configSchema, isPcAction, type AppConfig, type DeckButton, type Page, type Profile,
} from '../shared/schema';
import { findButton, reidProfile } from '../shared/util';
import { ActionExecutor, systemOps, type PlatformOps } from './actions/executor';
import { DeviceRegistry, devicesFileSchema, type Device } from './devices';
import type { HelperClient } from './helper';
import { ObsIntegration } from './integrations/obs';
import { log } from './log';
import { allowedHosts, listAddresses, mdnsName, primaryAddress } from './network';
import { PairingManager } from './pairing';
import { DeckServer, type PressResult } from './server';
import { JsonFile } from './storage';
import * as sys from './system';

const secretsSchema = z.object({ obsPassword: z.string().max(4096).nullable() }).strict();
type Secrets = z.infer<typeof secretsSchema>;

export interface AppPaths {
  config: string; devices: string; secrets: string; backups: string; mobileStatic: string; screenshots: string; dataDir: string;
}

/** Configuración reducida que recibe el móvil: sin rutas, URLs ni textos de las acciones. */
export function publicConfig(cfg: AppConfig) {
  const pubButton = (b: DeckButton | null) => b && {
    id: b.id, label: b.label, showLabel: b.showLabel, icon: b.icon, bgColor: b.bgColor, fgColor: b.fgColor,
    confirm: b.confirm || actionNeedsConfirm(b.action),
    kind: isPcAction(b.action) ? 'pc' : b.action.type,
    ...(b.action.type === 'folder' ? { folderId: b.action.folderId } : {}),
    ...(b.action.type === 'navigate' ? { target: b.action.target, profileId: b.action.profileId } : {}),
  };
  const pubPage = (p: Page) => ({ id: p.id, name: p.name, slots: p.slots.map(pubButton) });
  return {
    activeProfileId: cfg.activeProfileId,
    haptic: cfg.settings.hapticFeedback,
    profiles: cfg.profiles.map((p: Profile) => ({
      id: p.id, name: p.name, icon: p.icon, grid: p.grid,
      pages: p.pages.map(pubPage),
      folders: p.folders.map((f) => ({ id: f.id, name: f.name, pages: f.pages.map(pubPage) })),
    })),
  };
}

export class NicoDeckApp extends EventEmitter {
  config: AppConfig;
  revision = 1;
  readonly configFile: JsonFile<AppConfig>;
  readonly devices: DeviceRegistry;
  readonly pairing: PairingManager;
  readonly server: DeckServer;
  readonly executor: ActionExecutor;
  readonly obs: ObsIntegration;
  private secretsFile: JsonFile<Secrets>;
  private secrets: Secrets;
  private obsPassword: string | null = null;
  private lastBackup = 0;
  notices: string[] = [];
  serverError: string | null = null;
  helperOk = false;
  autostart = false;
  firewallRule: boolean | null = null;
  private qrCache = { url: '', data: '' };

  constructor(private p: AppPaths, readonly helper: HelperClient | null, platform?: PlatformOps) {
    super();
    this.configFile = new JsonFile(p.config, (d) => configSchema.parse(d), p.backups);
    const loaded = this.configFile.load(createDefaultConfig);
    this.config = loaded.data;
    if (loaded.recovered) this.notices.push('La configuración estaba dañada y se ha restaurado desde la última copia de seguridad válida.');
    if (!fs.existsSync(p.config)) this.configFile.save(this.config);

    const devFile = new JsonFile(p.devices, (d) => devicesFileSchema.parse(d));
    const devs = devFile.load(() => ({ devices: [] as Device[] })).data.devices;
    this.devices = new DeviceRegistry(devs, (list) => devFile.save({ devices: list }));

    this.secretsFile = new JsonFile(p.secrets, (d) => secretsSchema.parse(d));
    this.secrets = this.secretsFile.load(() => ({ obsPassword: null })).data;

    this.pairing = new PairingManager(this.devices);
    this.pairing.on('request', (r: PendingPair) => {
      this.emit('pairRequest', r);
      this.changed();
    });
    this.pairing.on('changed', () => this.changed());
    this.pairing.on('code', () => this.changed());

    this.obs = new ObsIntegration(() => ({
      host: this.config.settings.obs.host, port: this.config.settings.obs.port, password: this.obsPassword,
    }));
    const ops: PlatformOps = platform ?? {
      combo: (v) => helper!.combo(v), typeText: (t) => helper!.typeText(t), setVolume: (l) => helper!.setVolume(l),
      lock: () => helper!.lock(), sleep: () => helper!.sleep(), screenshot: (f) => helper!.screenshot(f),
      open: (t, a) => helper!.open(t, a), runSystem: systemOps.runSystem,
    };
    this.executor = new ActionExecutor(ops, p.screenshots, {
      obs: { run: (c, prm) => (this.config.settings.obs.enabled ? this.obs.run(c, prm) : Promise.reject(new Error('Activa la integración con OBS en Ajustes'))) },
    });

    this.server = new DeckServer({
      staticDir: p.mobileStatic,
      devices: this.devices,
      pairing: this.pairing,
      getPublicConfig: () => publicConfig(this.config),
      onPress: (d, b, c) => this.press(d, b, c),
      allowedHosts,
      pcName: () => os.hostname(),
    });
    this.server.on('clients', () => this.changed());
  }

  async start(): Promise<void> {
    const port = this.config.settings.port;
    try {
      await this.server.listen(port);
      log.info(`Servidor LAN escuchando en el puerto ${port}`);
    } catch (e) {
      this.serverError = (e as NodeJS.ErrnoException).code === 'EADDRINUSE'
        ? `El puerto ${port} está ocupado por otro programa. Cambia el puerto en Ajustes.`
        : `No se pudo iniciar el servidor: ${(e as Error).message}`;
      log.error(this.serverError);
    }
    if (this.secrets.obsPassword && this.helper) {
      this.obsPassword = await this.helper.unprotect(this.secrets.obsPassword).catch(() => null);
    }
  }

  async stop(): Promise<void> {
    this.obs.disconnect();
    await this.server.close();
  }

  private changedTimer: NodeJS.Timeout | null = null;
  /** Notifica (agrupado) que el estado visible del panel ha cambiado. */
  changed(): void {
    if (this.changedTimer) return;
    this.changedTimer = setTimeout(() => { this.changedTimer = null; this.emit('state'); }, 50);
  }

  // ------------------------------------------------------------- Acciones
  async press(deviceId: string, buttonId: string, confirmed: boolean): Promise<PressResult> {
    const found = findButton(this.config, buttonId);
    if (!found) return { ok: false, error: 'Este botón ya no existe' };
    const { button } = found;
    if (!isPcAction(button.action)) return { ok: true };
    if ((button.confirm || actionNeedsConfirm(button.action)) && !confirmed) return { ok: false, needsConfirm: true };
    const dev = this.devices.list().find((d) => d.id === deviceId);
    log.info(`Pulsación «${button.label}» (${button.action.type}) desde ${dev?.name ?? deviceId}`);
    try {
      await this.executor.runButton(button.id, button.action);
      return { ok: true };
    } catch (e) {
      log.warn(`Acción «${button.label}» falló:`, (e as Error).message);
      return { ok: false, error: friendlyError(e as Error) };
    }
  }

  // ------------------------------------------------------------- Configuración
  setConfig(next: AppConfig, reason: 'save' | 'restore' | 'import' | 'reset'): void {
    const cfg = configSchema.parse(next);
    if (reason !== 'save' || Date.now() - this.lastBackup > 10 * 60_000) {
      this.configFile.backup(this.config, reason === 'save' ? 'auto' : `antes-${reason}`);
      this.lastBackup = Date.now();
    }
    const portChanged = cfg.settings.port !== this.config.settings.port;
    const obsChanged = JSON.stringify(cfg.settings.obs) !== JSON.stringify(this.config.settings.obs);
    this.config = cfg;
    this.revision++;
    this.configFile.save(cfg);
    this.server.broadcastConfig();
    if (obsChanged) this.obs.disconnect();
    if (portChanged) void this.restartServer();
    this.changed();
  }

  importConfig(raw: unknown, mode: 'replace' | 'merge'): void {
    const data = (raw && typeof raw === 'object' && 'nicoDeckExport' in raw) ? (raw as unknown as { config: unknown }).config : raw;
    const incoming = configSchema.parse(data);
    if (mode === 'replace') return this.setConfig({ ...incoming, settings: this.config.settings }, 'import');
    const merged = [...this.config.profiles, ...incoming.profiles.map(reidProfile)].slice(0, 50);
    this.setConfig({ ...this.config, profiles: merged }, 'import');
  }

  private async restartServer(): Promise<void> {
    await this.server.close();
    this.serverError = null;
    const fresh = new DeckServer(this.server.deps);
    fresh.on('clients', () => this.changed());
    (this as { server: DeckServer }).server = fresh;
    try {
      await fresh.listen(this.config.settings.port);
    } catch (e) {
      this.serverError = `No se pudo usar el puerto ${this.config.settings.port}: ${(e as Error).message}`;
    }
    this.changed();
  }

  async setObsPassword(password: string): Promise<void> {
    if (!this.helper) throw new Error('Helper no disponible');
    this.secrets.obsPassword = password ? await this.helper.protect(password) : null;
    this.obsPassword = password || null;
    this.secretsFile.save(this.secrets);
    this.obs.disconnect();
    this.changed();
  }

  revokeDevice(id: string): boolean {
    const ok = this.devices.revoke(id);
    if (ok) this.server.disconnectDevice(id);
    this.changed();
    return ok;
  }

  // ------------------------------------------------------------- Estado del panel
  deckUrls(): { label: string; url: string; note: string }[] {
    const port = this.server.port || this.config.settings.port;
    const out: { label: string; url: string; note: string }[] = [];
    const ip = primaryAddress(this.config.settings.preferredIp);
    if (ip) out.push({ label: 'Dirección IP', url: `http://${ip}:${port}`, note: 'Funciona en todos los móviles y tablets.' });
    const m = mdnsName();
    if (m) out.push({ label: 'Nombre del equipo', url: `http://${m}:${port}`, note: 'No cambia aunque cambie la IP. Funciona en iPhone/iPad y en muchos Android recientes.' });
    return out;
  }

  async state(): Promise<AdminState> {
    const online = this.server.onlineDevices();
    const urls = this.deckUrls();
    const { code, expiresAt } = this.pairing.current();
    const qrUrl = urls[0] ? `${urls[0].url}/#code=${code}` : '';
    if (qrUrl && this.qrCache.url !== qrUrl) {
      this.qrCache = {
        url: qrUrl,
        data: await QRCode.toDataURL(qrUrl, { margin: 1, width: 320, errorCorrectionLevel: 'M', color: { dark: '#0b0b12', light: '#ffffff' } }),
      };
    }
    return {
      revision: this.revision,
      config: this.config,
      devices: this.devices.list().map((d) => ({
        id: d.id, name: d.name, createdAt: d.createdAt, lastSeen: d.lastSeen, lastIp: online.get(d.id) ?? d.lastIp,
        userAgent: d.userAgent, online: online.has(d.id),
      })),
      pending: this.pairing.pending(),
      pairing: { code, expiresAt, urls, qr: qrUrl ? this.qrCache.data : null, port: this.server.port || this.config.settings.port },
      addresses: listAddresses(),
      system: {
        version: APP_VERSION, pcName: os.hostname(), autostart: this.autostart, firewallRule: this.firewallRule,
        helperOk: this.helperOk, serverError: this.serverError, dataDir: this.p.dataDir, obsHasPassword: !!this.secrets.obsPassword,
      },
      notices: this.notices,
    };
  }

  async diagnostics(): Promise<DiagnosticItem[]> {
    const items: DiagnosticItem[] = [];
    const addrs = listAddresses();
    items.push(addrs.length
      ? { id: 'net', label: 'Red local', status: 'ok', detail: addrs.map((a) => `${a.ip} (${a.iface}${a.virtual ? ', virtual' : ''})`).join(' · ') }
      : { id: 'net', label: 'Red local', status: 'error', detail: 'No hay ninguna red conectada. Conecta el PC al Wi-Fi o por cable.' });
    items.push(this.serverError
      ? { id: 'server', label: 'Servidor', status: 'error', detail: this.serverError }
      : { id: 'server', label: 'Servidor', status: 'ok', detail: `Escuchando en el puerto ${this.server.port}` });
    const profiles = await sys.networkProfiles();
    const pub = profiles.filter((p) => p.category === 'Public');
    items.push(pub.length
      ? { id: 'profile', label: 'Tipo de red de Windows', status: 'warn', detail: `«${pub.map((p) => p.alias).join(', ')}» está marcada como red pública. Windows bloquea las conexiones entrantes en redes públicas: en Configuración › Red e Internet › Propiedades, márcala como «Red privada».` }
      : { id: 'profile', label: 'Tipo de red de Windows', status: 'ok', detail: profiles.map((p) => `${p.alias}: ${p.category === 'Private' ? 'privada' : p.category === 'DomainAuthenticated' ? 'dominio' : p.category}`).join(' · ') || 'Sin datos' });
    this.firewallRule = await sys.firewallRuleExists();
    items.push(this.firewallRule
      ? { id: 'fw', label: 'Firewall de Windows', status: 'ok', detail: 'Regla «Nico Deck» presente (solo redes privadas y subred local).' }
      : { id: 'fw', label: 'Firewall de Windows', status: 'warn', detail: 'No hay regla propia. Si el móvil no conecta, pulsa «Configurar firewall» (Windows pedirá permiso de administrador) o acepta el aviso del firewall para «Node.js» en redes privadas.' });
    items.push(this.helperOk
      ? { id: 'helper', label: 'Control de teclado y sistema', status: 'ok', detail: 'Módulo auxiliar activo.' }
      : { id: 'helper', label: 'Control de teclado y sistema', status: 'error', detail: 'El módulo auxiliar no se ha iniciado. Reinicia Nico Deck.' });
    try {
      const r = await fetch(`http://127.0.0.1:${this.server.port}/api/info`);
      items.push({ id: 'loop', label: 'Prueba local del servidor', status: r.ok ? 'ok' : 'error', detail: r.ok ? 'Responde correctamente.' : `HTTP ${r.status}` });
    } catch (e) {
      items.push({ id: 'loop', label: 'Prueba local del servidor', status: 'error', detail: (e as Error).message });
    }
    this.changed();
    return items;
  }
}

function friendlyError(e: Error): string {
  const m = e.message;
  if (/encontrar|cannot find|0x80070002|0x80070003/i.test(m)) return 'No se encontró el programa o archivo. Revisa el botón en el PC.';
  if (/no application|ninguna aplicación|asociad/i.test(m)) return 'No hay ninguna aplicación instalada para abrir esto.';
  return m.slice(0, 200);
}
