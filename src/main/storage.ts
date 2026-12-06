import fs from 'node:fs';
import path from 'node:path';

/**
 * Archivo JSON con escritura atómica (tmp + rename) y copias de seguridad rotativas.
 * Si el archivo principal está dañado se recupera automáticamente la última copia válida.
 */
export class JsonFile<T> {
  constructor(
    private file: string,
    private validate: (data: unknown) => T,
    private backupDir: string | null = null,
    private maxBackups = 20,
  ) {}

  load(fallback: () => T): { data: T; recovered: boolean } {
    try {
      return { data: this.validate(JSON.parse(fs.readFileSync(this.file, 'utf8'))), recovered: false };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { data: fallback(), recovered: false };
      for (const b of this.listBackups()) {
        try {
          const data = this.validate(JSON.parse(fs.readFileSync(path.join(this.backupDir!, b.name), 'utf8')));
          return { data, recovered: true };
        } catch { /* probar la siguiente */ }
      }
      return { data: fallback(), recovered: true };
    }
  }

  save(data: T): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  /** Copia de seguridad con marca de tiempo; devuelve el nombre del archivo. */
  backup(data: T, label = 'auto'): string | null {
    if (!this.backupDir) return null;
    fs.mkdirSync(this.backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const name = `config-${stamp}-${label.replace(/[^a-z0-9-]/gi, '')}.json`;
    fs.writeFileSync(path.join(this.backupDir, name), JSON.stringify(data, null, 2), { mode: 0o600 });
    const all = this.listBackups();
    for (const old of all.slice(this.maxBackups)) fs.rmSync(path.join(this.backupDir, old.name), { force: true });
    return name;
  }

  listBackups(): { name: string; mtime: number; size: number }[] {
    if (!this.backupDir || !fs.existsSync(this.backupDir)) return [];
    return fs.readdirSync(this.backupDir)
      .filter((n) => /^config-[\w-]+\.json$/.test(n))
      .map((name) => {
        const st = fs.statSync(path.join(this.backupDir!, name));
        return { name, mtime: st.mtimeMs, size: st.size };
      })
      .sort((a, b) => b.mtime - a.mtime || b.name.localeCompare(a.name));
  }

  readBackup(name: string): T {
    if (!/^config-[\w-]+\.json$/.test(name) || !this.backupDir) throw new Error('Copia no válida');
    return this.validate(JSON.parse(fs.readFileSync(path.join(this.backupDir, name), 'utf8')));
  }
}
