import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { JsonFile } from '../src/main/storage';
import { configSchema } from '../src/shared/schema';
import { createDefaultConfig } from '../src/shared/defaults';

const dirs: string[] = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-test-')); dirs.push(d); return d; };
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
const file = (d: string, max?: number) => new JsonFile(path.join(d, 'config.json'), (x) => configSchema.parse(x), path.join(d, 'backups'), max);

describe('persistencia de la configuración', () => {
  it('guarda y vuelve a cargar (persistencia entre reinicios)', () => {
    const d = tmp();
    const c = createDefaultConfig();
    c.profiles[0].name = 'Mi perfil';
    file(d).save(c);
    expect(file(d).load(createDefaultConfig).data.profiles[0].name).toBe('Mi perfil');
    expect(fs.readdirSync(d).filter((n) => n.endsWith('.tmp'))).toHaveLength(0);
  });

  it('si el archivo está dañado, recupera la última copia válida', () => {
    const d = tmp();
    const c = createDefaultConfig();
    c.profiles[0].name = 'Copia buena';
    file(d).backup(c, 'manual');
    fs.writeFileSync(path.join(d, 'config.json'), '{ esto no es json');
    const r = file(d).load(createDefaultConfig);
    expect(r.recovered).toBe(true);
    expect(r.data.profiles[0].name).toBe('Copia buena');
  });

  it('rota las copias de seguridad', () => {
    const d = tmp();
    const f = file(d, 3);
    for (let i = 0; i < 6; i++) f.backup(createDefaultConfig(), `n${i}`);
    expect(f.listBackups().length).toBeLessThanOrEqual(3);
  });

  it('readBackup rechaza nombres con rutas (path traversal)', () => {
    expect(() => file(tmp()).readBackup('..\\..\\secrets.json')).toThrow();
  });
});
