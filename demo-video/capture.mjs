// Records the demo's visuals: drives headless Chrome through every scene in script.json and saves each frame Chrome
// paints (Page.startScreencast), timed so each scene lasts as long as its narration.
//
// Needs: the board preview running (npm run dev:ui, http://localhost:5173) and out/audio/durations.json (python tts.py).
// Usage: node capture.mjs            -> out/frames/<scene>/*.jpg and out/frames/manifest.json

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const OUT = path.join(HERE, 'out', 'frames');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP_URL || 'http://localhost:5173/';
const PORT = 9333;
// App scenes: a 1280x720 screen at 1.5x, so the interface reads well in a 1080p video. Title cards: 1920x1080 at 1x.
const VIEW = { app: { width: 1280, height: 720, scale: 1.5 }, card: { width: 1920, height: 1080, scale: 1 } };
const PAD = 0.9; // seconds of quiet after each line
const VOICE_DELAY = 0.35; // the composer starts each line this long after its scene starts

const script = JSON.parse(fs.readFileSync(path.join(HERE, 'script.json'), 'utf8'));
const timing = JSON.parse(fs.readFileSync(path.join(HERE, 'out', 'audio', 'timing.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- a tiny Chrome DevTools Protocol client ----
async function connect() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'argus-video-'));
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--hide-scrollbars',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', 'about:blank',
  ], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch {}
  }
  if (!target) throw new Error('Chrome did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method && listeners.has(msg.method)) listeners.get(msg.method)(msg.params);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const n = ++id;
    pending.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const on = (method, fn) => listeners.set(method, fn);
  return { send, on, close: () => { ws.close(); chrome.kill(); } };
}

async function main() {
  const only = process.argv.slice(2);
  const previous = only.length && fs.existsSync(path.join(OUT, 'manifest.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8')).scenes : [];
  if (!only.length) fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const cdp = await connect();
  const { send, on } = cdp;
  await send('Page.enable');
  await send('Runtime.enable');

  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description));
    return r.result.value;
  };
  const navigate = async (url) => {
    const loaded = new Promise((r) => on('Page.loadEventFired', r));
    await send('Page.navigate', { url });
    await Promise.race([loaded, sleep(8000)]);
  };

  // Frames for the scene being recorded.
  let current = null;
  on('Page.screencastFrame', ({ data, sessionId }) => {
    send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    if (!current) return;
    const t = (Date.now() - current.start) / 1000;
    const file = `${String(current.frames.length).padStart(5, '0')}.jpg`;
    fs.writeFileSync(path.join(OUT, current.id, file), Buffer.from(data, 'base64'));
    current.frames.push({ t: +t.toFixed(3), file });
  });

  const manifest = [];
  let n = 0;
  for (const scene of script.scenes) {
    if (only.length && !only.includes(scene.id)) {
      const kept = previous.find((p) => p.id === scene.id);
      if (kept) manifest.push(kept);
      continue;
    }
    fs.rmSync(path.join(OUT, scene.id), { recursive: true, force: true });
    const say = timing[scene.id].duration;
    const target = say + PAD;
    fs.mkdirSync(path.join(OUT, scene.id), { recursive: true });

    // Load the scene before recording, so a page load is never on camera.
    const v = VIEW[scene.kind === 'app' ? 'app' : 'card'];
    await send('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height, deviceScaleFactor: v.scale, mobile: false });
    if (scene.kind === 'motion') {
      // the animated scenes reveal each element on the sentence that mentions it
      const beats = timing[scene.id].sentences.map((s) => +(s.start + VOICE_DELAY).toFixed(3));
      await navigate('about:blank');
      await navigate(pathToFileURL(path.join(HERE, 'motion.html')).href + '#' + encodeURIComponent(JSON.stringify({ layout: scene.layout, data: scene.data, beats })));
      await evaluate('window.ready ? window.ready() : true');
      await sleep(500);
    } else {
      await navigate(`${APP}?take=${++n}${scene.url}`);
      // hide the preview's own navigation, which isn't part of the app in Jira
      await evaluate(`(() => { const s = document.createElement('style'); s.textContent = '.topbar-nav, .demo-bar { display: none !important; } ' + ${JSON.stringify(scene.css || '')}; document.head.appendChild(s); return true; })()`);
    }

    // let app scenes settle off camera: the investigation and cards load a moment after the page does
    if (scene.kind === 'app') await sleep(2200);

    // where things are on screen, so the composer can zoom into them and draw callouts around them
    const rectOf = (sel) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null;
      const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight }; })()`);
    const marks = [];
    const clicks = [];
    let zoom = null;
    // remember where a click lands, for the animated cursor
    const clickAt = async (sel) => {
      const r = await evaluate(`(() => { const el = ${sel}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight }; })()`);
      if (r) clicks.push({ t: +((Date.now() - current.start) / 1000).toFixed(2), rect: r });
    };

    current = { id: scene.id, start: Date.now(), frames: [] };
    await send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
    // a first frame even if nothing moves
    const first = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
    fs.writeFileSync(path.join(OUT, scene.id, 'first.jpg'), Buffer.from(first.data, 'base64'));
    current.frames.unshift({ t: 0, file: 'first.jpg' });
    // restart the page's entrance animations exactly when recording begins, so nothing plays off camera
    if (scene.kind === 'motion') await evaluate('document.getAnimations().forEach((a) => { a.currentTime = 0; }), window.start && window.start(), true');
    if (scene.zoom) {
      setTimeout(async () => {
        const r = await rectOf(scene.zoom.to).catch(() => null);
        if (r) zoom = { t: scene.zoom.from / 1000, scale: scene.zoom.scale, rect: r };
      }, Math.max(0, scene.zoom.from - 200));
    }

    for (const a of scene.actions || []) {
      if (a.wait) await sleep(a.wait);
      if (a.click) {
        await clickAt(`[...document.querySelectorAll('button, [role=button], a')].find((b) => (b.textContent || '').trim().includes(${JSON.stringify(a.click)}) && b.offsetParent)`);
        const ok = await evaluate(`(() => {
          const want = ${JSON.stringify(a.click)};
          const el = [...document.querySelectorAll('button, [role=button], a')].find((b) => (b.textContent || '').trim().includes(want) && b.offsetParent);
          if (el) { el.click(); return true; } return false; })()`);
        if (!ok) console.warn(`  ! ${scene.id}: no button "${a.click}"`);
      }
      if (a.clickLabel) {
        const ok = await evaluate(`(() => { const el = document.querySelector('[aria-label^=${JSON.stringify(a.clickLabel)}]'); if (el) { el.click(); return true; } return false; })()`);
        if (!ok) console.warn(`  ! ${scene.id}: nothing labelled "${a.clickLabel}"`);
      }
      if (a.clickNode) {
        await clickAt(`document.querySelector('.react-flow__node[data-id=${JSON.stringify(a.clickNode)}] [role=button]') || document.querySelector('.react-flow__node[data-id=${JSON.stringify(a.clickNode)}]')`);
        const ok = await evaluate(`(() => { const el = document.querySelector('.react-flow__node[data-id=${JSON.stringify(a.clickNode)}] [role=button]') || document.querySelector('.react-flow__node[data-id=${JSON.stringify(a.clickNode)}]'); if (el) { el.click(); return true; } return false; })()`);
        if (!ok) console.warn(`  ! ${scene.id}: no card "${a.clickNode}"`);
      }
      if (a.mark) {
        const t = (Date.now() - current.start) / 1000;
        const r = await rectOf(a.mark);
        if (r) marks.push({ t: +t.toFixed(2), until: +(t + (a.for || 4000) / 1000).toFixed(2), label: a.label || '', rect: r });
        else console.warn(`  ! ${scene.id}: nothing matches "${a.mark}" to highlight`);
      }
      if (a.scroll) {
        await evaluate(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(a.scroll)})].find((e) => e.scrollHeight > e.clientHeight); if (el) el.scrollTo({ top: ${a.y}, behavior: 'smooth' }); return !!el; })()`);
      }
    }
    const elapsed = (Date.now() - current.start) / 1000;
    if (elapsed < target) await sleep((target - elapsed) * 1000);
    await send('Page.stopScreencast');
    const duration = +((Date.now() - current.start) / 1000).toFixed(3);
    manifest.push({ id: scene.id, kind: scene.kind, say, duration, frames: current.frames, marks, clicks, zoom, step: scene.step || null, label: scene.label || null, sentences: timing[scene.id].sentences });
    console.log(`${scene.id.padEnd(10)} ${duration.toFixed(1)}s  ${current.frames.length} frames`);
    current = null;
  }

  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ note: script.note, scenes: manifest }, null, 1));
  cdp.close();
  console.log('total', manifest.reduce((s, m) => s + m.duration, 0).toFixed(1), 's');
}

main().catch((e) => { console.error(e); process.exit(1); });
