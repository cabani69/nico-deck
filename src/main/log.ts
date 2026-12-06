import fs from 'node:fs';

let file: string | null = null;
const MAX = 2 * 1024 * 1024;

export function setLogFile(f: string): void {
  file = f;
  try {
    if (fs.statSync(f).size > MAX) fs.renameSync(f, f + '.old');
  } catch { /* no existe todavía */ }
}

function write(level: string, args: unknown[]): void {
  const msg = args.map((a) => (a instanceof Error ? a.stack ?? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
  const line = `${new Date().toISOString()} [${level}] ${msg}\n`;
  if (process.env.NICODECK_DEBUG || !file) process.stdout.write(line);
  if (file) try { fs.appendFileSync(file, line); } catch { /* ignorar */ }
}

export const log = {
  info: (...a: unknown[]) => write('INFO', a),
  warn: (...a: unknown[]) => write('WARN', a),
  error: (...a: unknown[]) => write('ERROR', a),
};
