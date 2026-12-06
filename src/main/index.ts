import net from 'node:net';
import os from 'node:os';
import { createDefaultConfig } from '../shared/defaults';
import type { AdminRequest } from '../shared/admin';
import { AdminServer } from './admin';
import { NicoDeckApp } from './app';
import { HelperClient } from './helper';
import { log, setLogFile } from './log';
import { DATA_DIR, ensureDataDir, paths } from './paths';
import * as sys from './system';

const PIPE = `\\\\.\\pipe\\nicodeck-${os.userInfo().username.replace(/[^A-Za-z0-9_-]/g, '_')}`;
const args = new Set(process.argv.slice(2));
const ADMIN_PORT_OFFSET = 1;

/** Instancia única: si ya hay una abierta, le pide que muestre el panel y termina. */
function forwardToRunningInstance(): Promise<boolean> {
  return new Promise((resolve) => {
    const c = net.connect(PIPE, () => {
      c.end(args.has('--quit') ? 'quit' : args.has('--autostart') ? 'noop' : 'show');
      resolve(true);
    });
    c.on('error', () => resolve(false));
  });
}

async function main(): Promise<void> {
  if (await forwardToRunningInstance()) return;
  if (args.has('--quit')) return;

  ensureDataDir();
  setLogFile(paths.log);
  log.info(`Nico Deck iniciando (node ${process.version}, datos en ${DATA_DIR})`);

  const helper = new HelperClient(paths.helperSource);
  const app = new NicoDeckApp({
    config: paths.config, devices: paths.devices, secrets: paths.secrets, backups: paths.backups,
    mobileStatic: paths.mobileStatic, screenshots: paths.screenshots, dataDir: DATA_DIR,
  }, helper);

  const admin = new AdminServer(paths.adminStatic, (req) => handleAdmin(req));
  await admin.listen(app.config.settings.port + ADMIN_PORT_OFFSET);
  await app.start();

  const pushState = async () => admin.broadcast({ t: 'state', state: await app.state() });
  app.on('state', () => void pushState());
  app.on('pairRequest', (r) => {
    admin.broadcast({ t: 'pairRequest', request: r });
    void helper.notify('Solicitud de vinculación', `«${r.deviceName}» quiere conectarse. Abre Nico Deck para aprobarla.`).catch(() => {});
    if (!admin.hasClients()) showPanel();
  });

  function showPanel(): void {
    void (async () => {
      if (admin.hasClients() && (await helper.focus('Nico Deck').catch(() => false))) return;
      if (!sys.openAppWindow(admin.url(), paths.edgeProfile)) {
        await helper.open(admin.url()).catch((e) => log.error('No se pudo abrir el panel', e));
      }
    })();
  }

  let quitting = false;
  async function quit(): Promise<void> {
    if (quitting) return;
    quitting = true;
    log.info('Cerrando Nico Deck');
    admin.broadcast({ t: 'quit' });
    await new Promise((r) => setTimeout(r, 300));
    pipe.close();
    admin.close();
    await app.stop().catch(() => {});
    helper.stop();
    setTimeout(() => process.exit(0), 800);
  }

  const pipe = net.createServer((sock) => {
    sock.setEncoding('utf8');
    sock.on('data', (d: string) => {
      if (d === 'show') showPanel();
      if (d === 'quit') void quit();
    });
    sock.on('error', () => {});
  });
  pipe.listen(PIPE);

  // Helper: teclado, bandeja, iconos... Arranca en segundo plano.
  helper.on('event', (type: string, data: string) => {
    if (type !== 'tray') return;
    if (data === 'open') showPanel();
    else if (data === 'pair') { showPanel(); admin.broadcast({ t: 'toast', kind: 'info', text: 'pair' }); }
    else if (data === 'quit') void quit();
    else if (data === 'autostartOn' || data === 'autostartOff') {
      void sys.setAutostart(data === 'autostartOn').then(async () => {
        app.autostart = await sys.getAutostart();
        app.config.settings.autostart = app.autostart;
        app.changed();
      });
    }
  });
  const initTray = async () => {
    await helper.tray(paths.icon, 'Nico Deck — panel táctil para tu PC');
    await helper.trayCheck('autostart', app.autostart);
  };
  helper.on('restarted', () => { app.helperOk = true; void initTray().catch(() => {}); });
  helper.start()
    .then(async () => {
      app.helperOk = true;
      await initTray();
      app.changed();
    })
    .catch((e) => { log.error('Helper', e); app.changed(); });

  app.autostart = await sys.getAutostart();
  void sys.firewallRuleExists().then((v) => { app.firewallRule = v; app.changed(); });

  async function handleAdmin(req: AdminRequest): Promise<unknown> {
    switch (req.op) {
      case 'state': return app.state();
      case 'saveConfig': app.setConfig(req.config, 'save'); return { revision: app.revision };
      case 'importConfig': app.importConfig(req.config, req.mode); return null;
      case 'importProfile': app.importConfig({ ...app.config, profiles: [req.profile] }, 'merge'); return null;
      case 'listBackups': return app.configFile.listBackups();
      case 'createBackup': return app.configFile.backup(app.config, 'manual');
      case 'restoreBackup': app.setConfig(app.configFile.readBackup(req.name), 'restore'); return null;
      case 'resetDefaults': app.setConfig({ ...createDefaultConfig(), settings: app.config.settings }, 'reset'); return null;
      case 'approvePair': if (!app.pairing.approve(req.id)) throw new Error('La solicitud ha caducado'); return null;
      case 'rejectPair': app.pairing.reject(req.id); return null;
      case 'newPairCode': app.pairing.rotate(); return null;
      case 'revokeDevice': app.revokeDevice(req.id); return null;
      case 'renameDevice': app.devices.rename(req.id, req.name); app.changed(); return null;
      case 'listApps': return sys.listStartApps();
      case 'icon': return 'data:image/png;base64,' + (await helper.icon(req.target, 96));
      case 'pick': return helper.pick(req.kind);
      case 'testAction': await app.executor.run(req.action); return null;
      case 'setAutostart':
        await sys.setAutostart(req.enabled);
        app.autostart = await sys.getAutostart();
        await helper.trayCheck('autostart', app.autostart).catch(() => {});
        app.setConfig({ ...app.config, settings: { ...app.config.settings, autostart: app.autostart } }, 'save');
        return app.autostart;
      case 'firewallAdd': app.firewallRule = await sys.addFirewallRule(); app.changed(); return app.firewallRule;
      case 'diagnostics': return app.diagnostics();
      case 'setObsPassword': await app.setObsPassword(req.password); return null;
      case 'testObs': return app.obs.test();
      case 'openDataDir': await helper.open(DATA_DIR); return null;
      case 'quit': setTimeout(() => void quit(), 100); return null;
    }
  }

  log.info(`Panel local en http://127.0.0.1:${admin.port}`);
  // Solo en modo depuración y solo por consola (nunca en el archivo de registro): URL con la clave de sesión.
  if (process.env.NICODECK_DEBUG) process.stdout.write(`[debug] ADMIN_URL=${admin.url()}\n`);
  if (!args.has('--autostart') && !args.has('--hidden')) showPanel();

  process.on('uncaughtException', (e) => log.error('uncaughtException', e));
  process.on('unhandledRejection', (e) => log.error('unhandledRejection', e));
}

main().catch((e) => {
  log.error('Error fatal', e);
  process.exit(1);
});
