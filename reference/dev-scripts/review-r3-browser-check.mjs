// 第 3 轮浏览器侧复现：P2-1 首屏横幅、P2-2 R 语义、P1-3 切关落点、
// P2-3 绳桥碰撞、P1-1 气球不拆车，外加 file:// 入口与纯鼠标过关回归。
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1148/chrome-linux/chrome';
const PORT = 9243;
const BASE = 'http://localhost:8766/index.html';
const FILEURL = 'file:///home/hatch/workspace/makefun/skywright-sandbox-2/game/index.html';
const OUT = '/home/hatch/workspace/makefun/dev-scripts/r3-check/';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log('PASS', name, extra); }
  else { fail++; console.log('FAIL', name, extra); }
}
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, '--no-sandbox', '--disable-gpu', '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
await sleep(3500);
const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let id = 0; const pending = new Map(); const errors = [];
const send = (m, p = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300)); if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(JSON.stringify(m.params.args).slice(0, 300)); };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error('eval failed: ' + JSON.stringify(r.exceptionDetails).slice(0, 300)); return r.result ? r.result.value : undefined; };
const mouse = (type, x, y, button = 'left') => send('Input.dispatchMouseEvent', { type, x, y, button, clickCount: 1 });
const click = async (x, y) => { await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y); await sleep(250); };
const key = async (code, k, vk) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: k, windowsVirtualKeyCode: vk }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k, windowsVirtualKeyCode: vk }); await sleep(200); };
const drag = async (x0, y0, x1, y1) => { await mouse('mousePressed', x0, y0); await mouse('mouseMoved', x1, y1); await mouse('mouseReleased', x1, y1); await sleep(200); };
const st = async () => ev(`({running: __skywright.world.running, score: __skywright.world.score, stars: __skywright.world.stars, won: __skywright.world.won, ch: __skywright.world.challenge, links: __skywright.world.links.length, cart: __skywright.world.cart.map(i => [Math.round(__skywright.world.pts[i].x), Math.round(__skywright.world.pts[i].y)]), cartLinks: __skywright.world.links.filter(l => __skywright.world.cart.includes(l.a) && __skywright.world.cart.includes(l.b)).length})`);
const shot = async (file) => { const d = await ev(`document.getElementById('game').toDataURL('image/jpeg', 0.88)`); const buf = Buffer.from(d.split(',')[1], 'base64'); writeFileSync(OUT + file, buf); console.log(file, buf.length, 'bytes'); };

// --- 1. file:// 双击入口 ---
await send('Page.navigate', { url: FILEURL });
await sleep(2000);
const fileReady = await ev('window.__skywright !== undefined');
const filePixels = await ev(`(()=>{const c=document.getElementById('game'); const x=c.getContext('2d'); const d=x.getImageData(0,0,1280,720).data; let n=0; for(let i=0;i<d.length;i+=400){ if(d[i+3]>0 && (d[i]!==255||d[i+1]!==255||d[i+2]!==255)) n++; } return n;})()`);
check('P0-B file:// 双击能玩', fileReady && filePixels > 100, `ready=${fileReady} pixels=${filePixels}`);

// --- 2. P2-1 首屏横幅：矩形不重叠 + 没跑过不画横幅 ---
await send('Page.navigate', { url: BASE });
await sleep(2000);
errors.length = 0;
const rects = await ev(`({b: pausedBannerRect(), r: runButtonRect()})`);
const overlap = rects.b.x + rects.b.w - rects.r.x;
check('P2-1 横幅与运行按钮不重叠', overlap <= 0, `banner x=${rects.b.x}~${rects.b.x + rects.b.w} button x=${rects.r.x} overlap=${overlap}px`);
await click(640, 400); // 点标题进入（一次都没跑过）
await sleep(600);
const bannerPx = await ev(`(()=>{const c=document.getElementById('game'); const x=c.getContext('2d'); const pts=[[500,101],[640,101],[780,101]]; return pts.map(([px,py])=>{const d=x.getImageData(px,py,1,1).data; return [d[0],d[1],d[2]];});})()`);
const dark = bannerPx.filter(([r, g, b]) => r < 80 && g < 80 && b < 80).length;
check('P2-1 首屏没跑过不画“已暂停”横幅', dark === 0, `banner区像素=${JSON.stringify(bannerPx)} dark=${dark}`);
await shot('r3-first-screen.jpg');

// --- 2b. 第 5 轮 P2-2：被拦的放置按工具提示、不加线、不加分 ---
{
  const before = await st();
  await key('Digit1', '1', 49); // 木梁
  await drag(455, 560, 489, 480); // 评审 P0 的斜梁，应被拦
  const sBeam = await st();
  const statusBeam = await ev(`document.getElementById('status').textContent`);
  check('P2-2 木梁穿车被拦提示“梁不能穿过小车”', statusBeam === '梁不能穿过小车', `status=${statusBeam}`);
  check('P2-2 被拦不加线不加分（木梁）', sBeam.links === before.links && sBeam.score === before.score, `links=${sBeam.links} score=${sBeam.score}`);
  await key('Digit3', '3', 51); // 绳索
  await drag(455, 560, 489, 480);
  const sRope = await st();
  const statusRope = await ev(`document.getElementById('status').textContent`);
  check('P2-2 绳索穿车被拦提示“绳索不能穿过小车”', statusRope === '绳索不能穿过小车', `status=${statusRope}`);
  check('P2-2 被拦不加线不加分（绳索）', sRope.links === before.links && sRope.score === before.score, `links=${sRope.links} score=${sRope.score}`);
  await key('Digit2', '2', 50); // 钢梁
  await drag(455, 560, 489, 480);
  const sGirder = await st();
  const statusGirder = await ev(`document.getElementById('status').textContent`);
  check('P2-2 钢梁穿车被拦提示“钢梁不能穿过小车”', statusGirder === '钢梁不能穿过小车', `status=${statusGirder}`);
  check('P2-2 被拦不加线不加分（钢梁）', sGirder.links === before.links && sGirder.score === before.score, `links=${sGirder.links} score=${sGirder.score}`);
  await key('Digit1', '1', 49); // 木梁，画一根合法的桥面梁
  await drag(452, 560, 640, 560);
  const sOk = await st();
  check('P2-2 合法桥面梁仍能搭', sOk.links === before.links + 1 && sOk.score === before.score + 2, `links=${sOk.links} score=${sOk.score}`);
}

// --- 2c. 第 6 轮 P1-1 状态可见、P1-2 相切带、P2 成功清状态、favicon ---
{
  // P1-1：被拦提示要画在画布上（红字），不只是写进 1×1px 的 #status。
  await key('Digit1', '1', 49); // 木梁
  await drag(455, 560, 489, 480); // 应被拦
  const statusPx = await ev(`(()=>{const c=document.getElementById('game'); const x=c.getContext('2d'); const d=x.getImageData(0,655,400,25).data; let red=0; for(let i=0;i<d.length;i+=4){ if(d[i]>200 && d[i+1]<180 && d[i+2]<180) red++; } return red;})()`);
  check('P1-1 被拦提示画在画布上（红字可见）', statusPx > 20, `redPixels=${statusPx}`);
  // P2：合法放置成功后状态栏清空（旧的被拦提示不残留）。
  // 画第二段桥面梁 (640,560)->(760,560)：第一段已在 2b 里搭好，
  // 再画同一段会是重复线、放不成，状态清不掉是测试写错不是游戏错。
  await drag(640, 560, 760, 560);
  const statusAfterOk = await ev(`document.getElementById('status').textContent`);
  check('P2 成功放置后状态栏清空', statusAfterOk === '', `status=${JSON.stringify(statusAfterOk)}`);
  // favicon：有 link[rel=icon] 就不再请求 /favicon.ico 404。
  const hasIcon = await ev(`!!document.querySelector('link[rel="icon"]')`);
  check('P2 favicon 已声明（不再 404）', hasIcon, `hasIcon=${hasIcon}`);
}
// P1-2：桥面梁 y=556（原来被拦）在浏览器里也能搭——新开一局，避免
// y=560 的梁吸附成重复线。
{
  await send('Page.navigate', { url: BASE });
  await sleep(2000);
  await click(640, 400); // 点标题进入
  await sleep(600);
  await drag(452, 556, 640, 556);
  const s556 = await st();
  // links=4：小车自己的 3 根连杆 + 新搭的 1 根桥面梁。
  check('P1-2 桥面梁 y=556 浏览器里能搭', s556.links === 4 && s556.score === 2, `links=${s556.links} score=${s556.score}`);
}


// --- 3. 纯鼠标两段梁过关（回归）+ P2-2 R 语义 ---
await send('Page.navigate', { url: BASE }); // P2-2 已留一根梁，重进一局
await sleep(2000);
await click(640, 400); // 点标题进入
await sleep(600);
await drag(452, 560, 640, 560);
await drag(640, 560, 760, 560);
await click(894, 102); // ▶ 运行
await sleep(4000);
let s = await st();
check('回归 纯鼠标搭桥过关', s.won && s.score === 104, JSON.stringify(s));
const status = await ev(`document.getElementById('status').textContent`);
check('回归 过关状态栏已过关', status === '已过关', `status=${status}`);
// 赢完直接按空格（点 ▶），再按 R：小车应回墩顶
await click(894, 102); // 再点 ▶：startRun（dirty=false，不重拍快照）
await sleep(500);
await key('KeyR', 'r', 82); // 按 R
await sleep(400);
s = await st();
check('P2-2 赢完空格再按 R，小车回到跑前搭建', !s.running && s.cart[0][0] < 560 && s.cart[2][0] < 560, `cart=${JSON.stringify(s.cart)} running=${s.running}`);
await shot('r3-after-r.jpg');

// --- 4. P1-3 切关落点：摘星搭塔再切回跨越 ---
await send('Page.navigate', { url: BASE });
await sleep(2000);
await click(640, 400);
await ev(`(()=>{const w=__skywright.world; w.setChallenge(1); const xs=[468,502], ys=[560,452,344,236]; for(const x of xs) for(let i=0;i<ys.length-1;i++) w.addBeam(x,ys[i],x,ys[i+1]); for(let i=0;i<ys.length;i++) w.addBeam(xs[0],ys[i],xs[1],ys[i]); w.addBeam(468,452,502,344); w.addBeam(502,452,468,344); w.addBeam(468,344,502,236); w.addBeam(502,344,468,236); return w.links.length;})()`);
s = await st();
console.log('P1-3 塔搭好 links=', s.links, 'score=', s.score);
await click(894, 146); // 关卡按钮 -> 跨越
await sleep(400);
s = await st();
const status3 = await ev(`document.getElementById('status').textContent`);
check('P1-3 切关落点被挡就清空建筑', s.links === 3 && s.cart[0][0] >= 440 && s.cart[0][0] <= 530, `links=${s.links} cart=${JSON.stringify(s.cart)} status=${status3}`);
check('P1-3 清建筑退分（塔 42 分退回）', s.score === 0, `score=${s.score}`);
await click(894, 102); // 运行：小车在墩顶，不应散架
await sleep(2000);
s = await st();
check('P1-3 切关后运行小车不散架', s.cartLinks === 3, `cartLinks=${s.cartLinks} cart=${JSON.stringify(s.cart)}`);

// --- 5. P2-3 绳桥能托住铁球 ---
await send('Page.navigate', { url: BASE });
await sleep(2000);
await click(640, 400);
const ballIdx = await ev(`(()=>{const w=__skywright.world; w.addRope(452,560,760,560); return w.addBall(640,480);})()`);
await click(894, 102);
await sleep(2000);
const ball = await ev(`(()=>{const p=__skywright.world.pts[${ballIdx}]; return [Math.round(p.y), p.dead];})()`);
check('P2-3 铁球站在绳桥上不掉水', !ball[1] && ball[0] < 600, `ball y=${ball[0]} dead=${ball[1]}`);
// 绳桥能开车过去吗（信息项）：6 根绳下垂成桥，小车开过去
await send('Page.navigate', { url: BASE });
await sleep(2000);
await click(640, 400);
await ev(`(()=>{const w=__skywright.world; w.addRope(452,560,520,588); w.addRope(520,588,580,600); w.addRope(580,600,640,604); w.addRope(640,604,700,600); w.addRope(700,600,760,588); w.addRope(760,588,828,560); return w.links.length;})()`);
await click(894, 102);
await sleep(8000);
s = await st();
console.log('P2-3 绳桥开车 8s 后：', JSON.stringify(s));
check('P2-3 绳桥开车：小车没掉水（活着且在桥上/对岸）', s.cart.every((c) => c[1] < 620) && s.cartLinks === 3, `cart=${JSON.stringify(s.cart)}`);

// --- 6. P1-1 两只气球系车身：不拆车、不飘走 ---
await send('Page.navigate', { url: BASE });
await sleep(2000);
await click(640, 400);
await ev(`(()=>{const w=__skywright.world; w.addBalloon(452,420); w.addBalloon(554,420); return w.links.length;})()`);
await click(894, 102);
await sleep(7000);
s = await st();
const bodyY = s.cart[2][1];
check('P1-1 两只气球不拆车', s.cartLinks === 3, `cartLinks=${s.cartLinks}`);
// 没桥就点运行，小车本来就会开进河里沉掉（和没系气球一样），那不是 bug；
// P1-1 的 bug 是“车被气球扯散、车身独自飘出画布顶”——只要连杆全在、车身没飘出顶，就算修好。
check('P1-1 气球吊车不飘出画布顶', bodyY > -50, `bodyY=${bodyY} cart=${JSON.stringify(s.cart)}`);
await shot('r3-balloon.jpg');

// --- 7. 1366x657 小窗 + Retina ---
await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 657, deviceScaleFactor: 1, mobile: false });
await sleep(600);
const rect = await ev(`(()=>{const r=document.getElementById('game').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)];})()`);
check('回归 1366x657 画布完整', rect[0] <= 1366 && rect[1] <= 657 && rect[0] > 1000, `rect=${JSON.stringify(rect)}`);
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 2, mobile: false });
await send('Page.navigate', { url: BASE });
await sleep(2000);
const bw = await ev(`document.getElementById('game').width`);
check('回归 dpr=2 时 backing 2560', bw === 2560, `canvas.width=${bw}`);
console.log('ERRORS:', JSON.stringify(errors.slice(0, 4)));
console.log(`\n${pass} passed, ${fail} failed`);
chrome.kill(); process.exit(fail ? 1 : 0);
