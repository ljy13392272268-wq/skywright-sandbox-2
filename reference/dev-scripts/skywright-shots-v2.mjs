// skywright-shots.mjs — take the 4 staged screenshots of Skywright.
// Serves game/ on :8766, opens each ?shot= scene in headless Chrome at
// 1280x720, waits for window.__shotReady, exports the canvas as JPEG q92.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome';
const PORT = 9239;
const BASE = 'http://localhost:8766/';
const OUT = process.env.HOME + '/workspace/makefun/skywright-sandbox-2/screenshots/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const shots = [
  ['cover', '01-cover.jpg', 7],
  ['flight', '02-flight.jpg', 7],
  ['tower', '03-tower.jpg', 7],
  ['blast', '04-blast.jpg', 7],
];
const only = process.argv[2];
const wanted = only ? shots.filter(([name]) => name === only) : shots;
if (wanted.length === 0) {
  console.error('unknown shot:', only);
  process.exit(1);
}

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, '--no-sandbox', '--disable-gpu', '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
await sleep(1800);
const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let id = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((res) => {
  const i = ++id;
  pending.set(i, res);
  ws.send(JSON.stringify({ id: i, method, params }));
});
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
};
await send('Runtime.enable');
await send('Page.enable');
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
  return r.result ? r.result.value : undefined;
};
for (const [shot, file, seed] of wanted) {
  await send('Page.navigate', { url: `${BASE}?seed=${seed}&shot=${shot}` });
  await sleep(2200);
  const ready = await ev('window.__shotReady === true');
  if (!ready) throw new Error('shot not ready: ' + shot);
  const dataUrl = await ev(`document.getElementById('game').toDataURL('image/jpeg', 0.92)`);
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
  writeFileSync(OUT + file, buf);
  console.log(file, buf.length, 'bytes');
}
chrome.kill();
process.exit(0);
