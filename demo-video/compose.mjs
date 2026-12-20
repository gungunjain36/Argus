// Turns the recorded frames (capture.mjs) and the narration (tts.py) into one video: serves compose.html to headless
// Chrome, which plays both on a timeline and records them, then saves the upload as out/argus-demo.webm.
// Usage: node compose.mjs

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 8765;
const OUTFILE = path.join(HERE, 'out', 'argus-demo.webm');
const TYPES = { '.html': 'text/html', '.json': 'application/json', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

let finish;
const finished = new Promise((r) => { finish = r; });

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (process.env.DEBUG) console.log(req.method, url);
  if (req.method === 'POST') {
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => {
      const body = Buffer.concat(parts);
      if (url === '/save') { fs.writeFileSync(OUTFILE, body); console.log(`saved ${OUTFILE} (${(body.length / 1e6).toFixed(1)} MB)`); }
      else if (url === '/still') fs.writeFileSync(path.join(HERE, 'out', `still-${new URL(req.url, 'http://x').searchParams.get('t')}.jpg`), body);
      else if (url === '/length') fs.writeFileSync(OUTFILE + '.seconds', body.toString());
      else if (url === '/log') console.log('page:', body.toString());
      else if (url === '/done') finish();
      res.end('ok');
    });
    return;
  }
  // serve files from this folder only
  const file = path.normalize(path.join(HERE, url === '/' ? 'compose.html' : url));
  if (!file.startsWith(HERE) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end(); }
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'argus-compose-'));
  const chrome = spawn(CHROME, [
    '--headless=new', `--user-data-dir=${profile}`, '--autoplay-policy=no-user-gesture-required', '--no-first-run',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--window-size=1920,1080', `http://127.0.0.1:${PORT}/${process.argv[2] ? (process.argv[2].startsWith("?") ? process.argv[2] : `?still=${process.argv[2]}`) : ''}`,
  ], { stdio: 'ignore' });
  finished.then(() => { chrome.kill(); server.close(); });
});
