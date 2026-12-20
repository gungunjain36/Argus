// Checks the finished video's soundtrack: decodes it in headless Chrome and reports how loud it is while the voice
// speaks and in the gaps between lines (where only the music plays), so the mix can be judged without listening.
// Usage: node audiocheck.mjs

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8766;

const page = `<!doctype html><script>
(async () => {
  const [buf, man] = await Promise.all([fetch('/out/argus-demo.webm').then((r) => r.arrayBuffer()), fetch('/out/frames/manifest.json').then((r) => r.json())]);
  const ac = new OfflineAudioContext(1, 44100, 44100);
  const audio = await ac.decodeAudioData(buf);
  const d = audio.getChannelData(0), sr = audio.sampleRate;
  const rms = (a, b) => { let s = 0, n = 0; for (let i = Math.max(0, Math.floor(a * sr)); i < Math.min(d.length, Math.floor(b * sr)); i++) { s += d[i] * d[i]; n++; } return n ? Math.sqrt(s / n) : 0; };
  // speech windows, from the timeline the composer used (voice starts 0.35 s into each scene, after a 0.3 s lead-in)
  let at = 0; const speech = [];
  for (const s of man.scenes) { for (const x of s.sentences || []) speech.push([at + 0.35 + x.start, at + 0.35 + x.end]); at += s.duration; }
  const inSpeech = (t) => speech.some(([a, b]) => t >= a - 0.2 && t <= b + 0.3);
  let sv = [], gv = [];
  for (let t = 0.5; t < audio.duration - 1; t += 0.25) (inSpeech(t) ? sv : gv).push(rms(t, t + 0.25));
  const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const db = (x) => (20 * Math.log10(x + 1e-9)).toFixed(1);
  await fetch('/report', { method: 'POST', body: JSON.stringify({ seconds: audio.duration.toFixed(1), voiceDb: db(avg(sv)), gapsDb: db(avg(gv)), silentGaps: gv.filter((x) => x < 0.002).length, gaps: gv.length, peak: (() => { let p = 0; for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > p) p = Math.abs(d[i]); return p.toFixed(2); })() }) });
})().catch((e) => fetch('/report', { method: 'POST', body: 'ERROR ' + e }));
</script>`;

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (req.method === 'POST') { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { console.log(b); res.end(); process.exit(0); }); return; }
  if (url === '/') { res.setHeader('Content-Type', 'text/html'); return res.end(page); }
  const file = path.normalize(path.join(HERE, url));
  if (!file.startsWith(HERE) || !fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
  fs.createReadStream(file).pipe(res);
});
server.listen(PORT, '127.0.0.1', () => {
  spawn(CHROME, ['--headless=new', `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'argus-audio-'))}`, `http://127.0.0.1:${PORT}/`], { stdio: 'ignore' });
});
setTimeout(() => { console.log('timed out'); process.exit(1); }, 120000);
