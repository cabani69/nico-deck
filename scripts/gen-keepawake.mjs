// Genera un MP4 (H.264) silencioso de pocos KB grabando un canvas con Edge sin interfaz (CDP).
// Se usa en el móvil para mantener la pantalla encendida donde no existe Wake Lock (HTTP).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'src', 'mobile', 'public', 'media', 'keepawake.mp4');
const edge = ['ProgramFiles(x86)', 'ProgramFiles'].map((v) => path.join(process.env[v] ?? '', 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(fs.existsSync);
if (!edge) throw new Error('Edge no encontrado');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'nd-rec-'));
const port = 9333;
const proc = spawn(edge, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let targets;
for (let i = 0; i < 40; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.length) break; } catch {}
  await sleep(250);
}
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.once('open', r));
const expr = `(async () => {
  const mime = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
  if (!mime) return 'ERR:mp4 no soportado';
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  let f = 0;
  const draw = () => { g.fillStyle = f++ % 2 ? '#000001' : '#000000'; g.fillRect(0, 0, 64, 64); };
  draw();
  const timer = setInterval(draw, 100);
  const rec = new MediaRecorder(c.captureStream(10), { mimeType: mime, videoBitsPerSecond: 20000 });
  const chunks = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  const done = new Promise((r) => (rec.onstop = r));
  rec.start(); await new Promise((r) => setTimeout(r, 4000)); rec.stop(); await done; clearInterval(timer);
  const buf = new Uint8Array(await new Blob(chunks).arrayBuffer());
  let s = ''; for (const b of buf) s += String.fromCharCode(b);
  return mime + '|' + btoa(s);
})()`;
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } }));
const res = await new Promise((r) => ws.on('message', (m) => { const j = JSON.parse(m); if (j.id === 1) r(j); }));
ws.close(); proc.kill();
const val = res.result?.result?.value ?? '';
if (!val || val.startsWith('ERR')) throw new Error('Grabación fallida: ' + (val || JSON.stringify(res)));
const [mime, b64] = val.split('|');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.from(b64, 'base64'));
console.log(`[keepawake] ${mime} → ${path.relative(root, out)} (${fs.statSync(out).size} bytes)`);
setTimeout(() => fs.rmSync(profile, { recursive: true, force: true }), 1500);
