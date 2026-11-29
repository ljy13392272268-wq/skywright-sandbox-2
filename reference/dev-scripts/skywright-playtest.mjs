// skywright-playtest.mjs — live smoke test of the real game (no ?shot):
// title screen, click to start, drag a beam across the gap, press Space,
// let the cart run, and report console errors plus two screenshots.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome';
const PORT = 9240;
const BASE = 'http://localhost:8766/';
const OUT = '/tmp/skywright-playtest/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
import { mkdirSync } from 'node:fs';
mkdirSync(OUT, { recursive: true });

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, '--no-sandbox', '--disable-gpu', '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
await sleep(1800);
const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let id = 0;
const pending = new Map();
const errors = [];
const send = (method, params = {}) => new Promise((res) => {
  const i = ++id;
  pending.set(i, res);
  ws.send(JSON.stringify({ id: i, method, params }));
});
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(JSON.stringify(m.params.args).slice(0, 300));
};
await send('Runtime.enable');
await send('Page.enable');
// The headless window is shorter than 720 px, so force the viewport to
// exactly the game's 1280x720: CDP mouse coordinates are CSS pixels.
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result ? r.result.value : undefined;
};
const mouse = (type, x, y, button = 'left') => send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 });
const key = (type, code, k) => send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: k === ' ' ? 32 : 0 });
const shot = async (file) => {
  const dataUrl = await ev(`document.getElementById('game').toDataURL('image/jpeg', 0.92)`);
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
  writeFileSync(OUT + file, buf);
  console.log(file, buf.length, 'bytes');
};

await send('Page.navigate', { url: BASE });
await sleep(2000);
await shot('01-title.jpg');
await mouse('mousePressed', 640, 400);
await mouse('mouseReleased', 640, 400);
await sleep(400);
// Drag a beam from the left post top to the right post top, in two spans.
await mouse('mousePressed', 480, 556);
await mouse('mouseMoved', 640, 556);
await mouse('mouseReleased', 640, 556);
await sleep(300);
await mouse('mousePressed', 640, 556);
await mouse('mouseMoved', 800, 556);
await mouse('mouseReleased', 800, 556);
await sleep(300);
await shot('02-built.jpg');
// Run the physics: Space, wait for the cart to drive.
await key('keyDown', 'Space', ' ');
await key('keyUp', 'Space', ' ');
await sleep(3000);
await shot('03-running.jpg');
console.log('console errors:', errors.length ? errors : 'none');
chrome.kill();
process.exit(0);
