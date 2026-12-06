import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HelperClient } from '../src/main/helper';

/**
 * Pruebas reales del helper nativo en Windows (PowerShell + Add-Type).
 * Solo se ejecutan acciones inocuas: no se pulsan teclas ni se cambia el volumen.
 */
const isWin = process.platform === 'win32';
const d = isWin ? describe : describe.skip;
// Los runners de CI no tienen dispositivo de audio ni escritorio interactivo garantizados.
const itDesktop = process.env.CI ? it.skip : it;

d('helper nativo de Windows (real)', () => {
  let h: HelperClient;
  beforeAll(async () => {
    h = new HelperClient(path.resolve('native/helper/NicoDeckHelper.cs'));
    await h.start();
  });
  afterAll(() => h.stop());

  it('arranca y responde', async () => {
    expect(await h.call('ping')).toBe('pong');
  });

  itDesktop('lee el volumen del sistema (Core Audio)', async () => {
    const v = await h.getVolume();
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(100);
  });

  it('extrae iconos de programas y de apps de la Tienda', async () => {
    const exe = await h.icon('C:\\Windows\\System32\\notepad.exe', 64);
    expect(Buffer.from(exe, 'base64').subarray(1, 4).toString()).toBe('PNG');
    const store = await h.icon('shell:::{4234d49b-0245-4df3-b780-3893943456e1}\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App', 64).catch(() => null);
    if (store) expect(Buffer.from(store, 'base64').subarray(1, 4).toString()).toBe('PNG');
  });

  it('cifra y descifra credenciales con DPAPI', async () => {
    const blob = await h.protect('contraseña-secreta');
    expect(blob).not.toContain('secreta');
    expect(await h.unprotect(blob)).toBe('contraseña-secreta');
  });

  itDesktop('captura de pantalla a PNG', async () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nd-shot-')), 'captura.png');
    expect(await h.screenshot(f)).toBe(f);
    expect(fs.readFileSync(f).subarray(1, 4).toString()).toBe('PNG');
    fs.rmSync(path.dirname(f), { recursive: true, force: true });
  });

  it('rechaza órdenes desconocidas y teclas fuera de rango', async () => {
    await expect(h.call('exec', ['calc.exe'])).rejects.toThrow('Orden desconocida');
    await expect(h.combo([999])).rejects.toThrow('Tecla no válida');
    await expect(h.setVolume(150)).rejects.toThrow();
  });

  it('rechaza argumentos con tabuladores o saltos de línea (inyección de protocolo)', async () => {
    await expect(h.call('ping', ['a\tb'])).rejects.toThrow('Argumento no válido');
    await expect(h.call('ping', ['a\n1\tlock'])).rejects.toThrow('Argumento no válido');
  });
});
