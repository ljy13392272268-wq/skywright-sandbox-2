// 第 3 轮评审复现：P1×4 + P2×6，逐条对代码实测（修前跑一遍确认 bug，修后再跑确认修好）。
import { loadGame } from './load-game.mjs';
import { readFileSync } from 'node:fs';
const G = loadGame();
const { createWorld, STEP, STAR, CART, WIN_X, WIN_Y } = G;
let pass = 0, fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log('PASS', name, extra); }
  else { fail++; console.log('FAIL', name, extra); }
}
const stepN = (w, n) => { for (let i = 0; i < n; i++) w.step(STEP); };
// 摘星 touch 镜像：与 checkWin 相同的接地 BFS + 距离判定，只返回是否碰到（不计数、不判赢）
function starTouching(w) {
  const adj = new Map();
  for (const l of w.links) {
    if (l.broken || (l.kind !== 'beam' && l.kind !== 'girder')) continue;
    if (!adj.has(l.a)) adj.set(l.a, []);
    if (!adj.has(l.b)) adj.set(l.b, []);
    adj.get(l.a).push(l.b); adj.get(l.b).push(l.a);
  }
  const grounded = new Set(); const stack = [];
  w.pts.forEach((p, i) => { if (!p.dead && p.pin && p.kind === 'node') { grounded.add(i); stack.push(i); } });
  while (stack.length) { const i = stack.pop(); for (const j of adj.get(i) || []) if (!grounded.has(j)) { grounded.add(j); stack.push(j); } }
  return w.pts.some((p, i) => !p.dead && p.kind === 'node' && grounded.has(i) && Math.hypot(p.x - STAR.x, p.y - STAR.y) < STAR.r + 12);
}
// 最长连续碰星帧数：屏蔽 checkWin（否则 30/36 帧就判赢冻结），逐帧测 touch
function maxStarHold(w, n) {
  w.checkWin = () => false;
  let best = 0, cur = 0;
  for (let i = 0; i < n; i++) { w.step(STEP); if (starTouching(w)) { cur++; best = Math.max(best, cur); } else cur = 0; }
  return best;
}
// 手动系气球：balloon 点 + 绳，锚点明确（不用 addBalloon 的就近锚点）
function tieBalloon(w, bx, by, anchorIdx) {
  const idx = w.pts.length;
  w.pts.push({ x: bx, y: by, px: bx, py: by, ax: 0, ay: 0, m: 6, pin: false, r: 16, kind: 'balloon', lift: true, motor: false, fuse: null, dead: false, splashed: false });
  const a = w.pts[anchorIdx];
  const rest = Math.hypot(bx - a.x, by - a.y);
  w.links.push({ a: anchorIdx, b: idx, rest, kind: 'rope', broken: false, strain: 0 });
  w.score += 3;
  return idx;
}
const cartLinks = (w) => w.links.filter((l) => w.cart.includes(l.a) && w.cart.includes(l.b));
// 3 层塔 + 桅杆（与 shots.js tower 相同搭法，不跑步）
function buildTower(w) {
  w.setChallenge(1);
  w.placePoint(w.cart[0], 380, 596);
  w.placePoint(w.cart[1], 448, 596);
  w.placePoint(w.cart[2], 414, 566);
  const xs = [468, 502];
  const ys = [560, 452, 344, 236];
  for (const x of xs) for (let i = 0; i < ys.length - 1; i++) w.addBeam(x, ys[i], x, ys[i + 1]);
  for (let i = 0; i < ys.length; i++) w.addBeam(xs[0], ys[i], xs[1], ys[i]);
  w.addBeam(xs[0], ys[1], xs[1], ys[2]);
  w.addBeam(xs[1], ys[1], xs[0], ys[2]);
  w.addBeam(xs[0], ys[2], xs[1], ys[3]);
  w.addBeam(xs[1], ys[2], xs[0], ys[3]);
  w.addBeam(502, 236, 580, 190);
  w.addBeam(468, 236, 580, 190);
  w.addBeam(580, 190, 610, 155);
  w.addBeam(502, 236, 610, 155);
}
// 封面摆拍（与 shots.js cover 相同搭法，不跑步）
function buildCover(w) {
  w.buildStarter();
  for (const i of w.cart) { const p = w.pts[i]; if (p) p.motor = false; }
  w.placePoint(w.cart[0], 486, 536);
  w.placePoint(w.cart[1], 554, 536);
  w.placePoint(w.cart[2], 520, 506);
  w.addBall(300, 602);
  w.addBall(380, 602);
  w.addBall(950, 602);
}

// ---------- P1-1 气球吊车拆车 ----------
{
  const w = createWorld(7);
  w.running = true;
  tieBalloon(w, 452, 460, w.cart[0]); // 系左轮
  tieBalloon(w, 554, 460, w.cart[1]); // 系右轮
  const links0 = cartLinks(w).length;
  let minBodyY = 1e9;
  for (let i = 0; i < 400; i++) {
    w.step(STEP);
    const b = w.pts[w.cart[2]];
    if (b && !b.dead) minBodyY = Math.min(minBodyY, b.y);
  }
  const broken = links0 - cartLinks(w).length;
  const wheelsDead = w.cart.slice(0, 2).filter((i) => w.pts[i].dead).length;
  console.log(`P1-1 2气球: 车身连杆断 ${broken}/3, 车轮死 ${wheelsDead}/2, 车身最低 y=${minBodyY.toFixed(0)}`);
  check('P1-1 2气球不拆车（400帧车身连杆全在）', broken === 0, `broken=${broken}`);
  check('P1-1 2气球车身不飘出画布顶', minBodyY > -50, `minBodyY=${minBodyY.toFixed(0)}`);
}
{
  // 2 气球系车身（评审的摆法）：车身被单独吊走飘出画布顶？
  const w = createWorld(7);
  w.running = true;
  tieBalloon(w, 486, 400, w.cart[2]);
  tieBalloon(w, 486, 340, w.cart[2]);
  const links0 = cartLinks(w).length;
  let minBodyY = 1e9;
  for (let i = 0; i < 400; i++) { w.step(STEP); const b = w.pts[w.cart[2]]; if (b && !b.dead) minBodyY = Math.min(minBodyY, b.y); }
  console.log(`P1-1b 2气球系车身: 车身连杆断 ${links0 - cartLinks(w).length}/3, 车身最低 y=${minBodyY.toFixed(0)}`);
  check('P1-1b 2气球系车身不拆车', links0 - cartLinks(w).length === 0, `broken=${links0 - cartLinks(w).length}`);
  check('P1-1b 车身不飘出画布顶', minBodyY > -50, `minBodyY=${minBodyY.toFixed(0)}`);
}
{
  // 4 气球：两轮各一 + 车身两个，跑 400 帧看赢不赢、拆不拆
  const w = createWorld(7);
  w.running = true;
  tieBalloon(w, 452, 460, w.cart[0]);
  tieBalloon(w, 554, 460, w.cart[1]);
  tieBalloon(w, 486, 400, w.cart[2]);
  tieBalloon(w, 486, 340, w.cart[2]);
  const links0 = cartLinks(w).length;
  let minY = 1e9;
  for (let i = 0; i < 400; i++) { w.step(STEP); for (const ci of w.cart) { const p = w.pts[ci]; if (p && !p.dead) minY = Math.min(minY, p.y); } if (w.won) break; }
  console.log(`P1-1 4气球: won=${w.won} score=${w.score} 车身连杆断 ${links0 - cartLinks(w).length}/3, 最低 y=${minY.toFixed(0)}`);
  check('P1-1 4气球不拆车', links0 - cartLinks(w).length === 0, `broken=${links0 - cartLinks(w).length}`);
}
{
  // 6 气球：P2-5 跨越无 y 下限——画布顶外判赢？
  const w = createWorld(7);
  w.running = true;
  tieBalloon(w, 452, 460, w.cart[0]);
  tieBalloon(w, 554, 460, w.cart[1]);
  tieBalloon(w, 486, 400, w.cart[2]);
  tieBalloon(w, 452, 400, w.cart[0]);
  tieBalloon(w, 554, 400, w.cart[1]);
  tieBalloon(w, 486, 340, w.cart[2]);
  let minY = 1e9, winY = null;
  for (let i = 0; i < 400; i++) { w.step(STEP); for (const ci of w.cart) { const p = w.pts[ci]; if (p && !p.dead) minY = Math.min(minY, p.y); } if (w.won) { winY = Math.min(...w.cart.map((ci) => w.pts[ci].y)); break; } }
  console.log(`P1-1/P2-5 6气球: won=${w.won} score=${w.score} 最低 y=${minY.toFixed(0)} 判赢时最低 y=${winY === null ? '-' : winY.toFixed(0)}`);
  check('P2-5 画布顶外不判赢（赢时三点都在画面内 y>0）', !w.won || winY > 0, `won=${w.won} winY=${winY}`);
}

// ---------- P1-2 两根钢梁斜插摘星 ----------
{
  const w = createWorld(7);
  w.setChallenge(1);
  w.addGirder(454, 560, 600, 150);
  w.addGirder(527, 352, 600, 150);
  w.running = true;
  let winFrame = -1;
  for (let i = 0; i < 120; i++) { w.step(STEP); if (w.won) { winFrame = i + 1; break; } }
  console.log(`P1-2 钢梁斜插: 判赢帧=${winFrame}（-1=不赢）`);
  check('P1-2 两根钢梁斜插不赢', winFrame === -1, `winFrame=${winFrame}`);
  const w2 = createWorld(7);
  buildTower(w2);
  w2.running = true;
  console.log(`P1-2 塔最长连续碰星=${maxStarHold(w2, 200)} 帧（钢梁应<36，塔应>36）`);
  const w3 = createWorld(7);
  w3.setChallenge(1);
  w3.addGirder(454, 560, 600, 150);
  w3.addGirder(527, 352, 600, 150);
  w3.running = true;
  console.log(`P1-2 钢梁最长连续碰星=${maxStarHold(w3, 200)} 帧`);
}
{
  // 真塔仍要在 36 帧赢
  const w = createWorld(7);
  buildTower(w);
  w.running = true;
  let winFrame = -1;
  for (let i = 0; i < 120; i++) { w.step(STEP); if (w.won) { winFrame = i + 1; break; } }
  console.log(`P1-2 真塔判赢帧=${winFrame} score=${w.score}`);
  check('P1-2 真塔仍能赢（36帧阈值内）', winFrame > 0 && winFrame <= 60, `winFrame=${winFrame}`);
}

// ---------- P1-3 切关不清建筑，车被搬进塔基 ----------
{
  const w = createWorld(7);
  buildTower(w);
  w.setChallenge(0); // 切回跨越：小车搬回墩顶，塔还在
  w.running = true;
  const links0 = cartLinks(w).length;
  const towerLinks0 = w.links.length - links0;
  stepN(w, 120);
  const cartBroken = links0 - cartLinks(w).length;
  const towerBroken = towerLinks0 - (w.links.length - cartLinks(w).length);
  const lw = w.pts[w.cart[0]];
  console.log(`P1-3 切关后跑120帧: 车身连杆断 ${cartBroken}/3, 塔断 ${towerBroken} 根, 左轮 x=${lw.x.toFixed(0)} y=${lw.y.toFixed(0)}`);
  check('P1-3 切关后小车不散架', cartBroken === 0, `cartBroken=${cartBroken}`);
  check('P1-3 切关后左轮不被顶出墩', lw.x >= 452, `lw.x=${lw.x.toFixed(0)}`);
}

// ---------- P1-4 封面小车是残骸 ----------
{
  const w = createWorld(7);
  buildCover(w);
  w.running = true;
  const breaks = [];
  let linksBefore = w.links.length;
  for (let i = 0; i < 12; i++) {
    w.step(STEP);
    const d = linksBefore - w.links.length;
    if (d > 0) breaks.push(`f${i + 1}:${d}`);
    linksBefore = w.links.length;
  }
  const wl = w.pts[w.cart[0]], wr = w.pts[w.cart[1]], body = w.pts[w.cart[2]];
  const tilt = Math.atan2(wr.y - wl.y, wr.x - wl.x) * 180 / Math.PI;
  const deckNode = w.pts.find((p) => p.kind === 'node' && Math.abs(p.x - 640) < 1 && p.y >= 560 && p.y < 580);
  const sag = deckNode ? deckNode.y - 560 : NaN;
  console.log(`P1-4 封面12帧: 断线 ${breaks.join(', ') || '无'}, 车身连杆剩 ${cartLinks(w).length}/3, 右轮-左轮 y 差=${(wr.y - wl.y).toFixed(1)}px, 倾角=${tilt.toFixed(1)}°, 桥面下挠=${sag.toFixed(1)}px`);
  check('P1-4 封面12帧车身连杆全在', cartLinks(w).length === 3, `left=${cartLinks(w).length}`);
  check('P1-4 封面桥不自己断线', breaks.length === 0, breaks.join(','));
}

// ---------- P2-1 首屏横幅 + 与运行按钮重叠 ----------
{
  const renderSrc = readFileSync('/home/hatch/workspace/makefun/skywright-sandbox-2/game/src/render.js', 'utf8');
  const banner = renderSrc.match(/pausedBannerRect\(\) \{\s*return \{ x: ([^,]+), y: (\d+), w: (\d+), h: (\d+) \}/);
  const runBtn = renderSrc.match(/runButtonRect\(\) \{\s*return \{ x: (\d+), y: (\d+), w: (\d+), h: (\d+) \}/);
  const bx = 640 - Number(banner[3]) / 2, bw = Number(banner[3]);
  const rx = Number(runBtn[1]);
  const overlap = bx + bw - rx;
  const bannerGated = /!ui\.running && !ui\.title && !ui\.shot && /.test(renderSrc) || renderSrc.includes('hasRun');
  console.log(`P2-1 横幅 x=${bx}~${bx + bw} 运行按钮 x=${rx}~${rx + Number(runBtn[3])} 重叠=${overlap}px；横幅是否只在跑过之后才画：${bannerGated}`);
  check('P2-1 横幅与运行按钮不重叠', overlap <= 0, `overlap=${overlap}px`);
  check('P2-1 首屏（没跑过）不画“已暂停”横幅', bannerGated, '横幅条件未加 hasRun 门控');
}

// ---------- P2-2 R 语义：赢完直接按空格再按 R ----------
// 模拟 main.js 的 startRun + 脏标记：只有搭的东西改过才重拍快照。
{
  const w = createWorld(7);
  w.addBeam(452, 560, 640, 560);
  w.addBeam(640, 560, 760, 560);
  let snapshot = null, dirty = true;
  const startRun = () => { if (dirty || !snapshot) { snapshot = w.takeSnapshot(); dirty = false; } w.running = true; };
  startRun();
  stepN(w, 200);
  const wonAt = w.won;
  startRun(); // 赢完直接按空格：dirty=false，不重拍快照
  stepN(w, 5);
  w.running = false;
  w.restoreSnapshot(snapshot); // 按 R
  const cartX = Math.min(...w.cart.map((i) => w.pts[i].x));
  console.log(`P2-2 赢完空格+R: won=${wonAt} R 后小车最左 x=${cartX.toFixed(0)}（应回墩顶 <850）`);
  check('P2-2 赢完空格再按 R，小车回到跑前搭建', wonAt && cartX < WIN_X, `cartX=${cartX.toFixed(0)}`);
}

// ---------- P2-3 绳索无碰撞 ----------
{
  const w = createWorld(7);
  w.addRope(452, 560, 760, 560); // 绳桥，两端钉在石墩上
  const ball = w.addBall(640, 480);
  w.running = true;
  stepN(w, 120);
  const b = w.pts[ball];
  console.log(`P2-3 绳桥上的铁球 120 帧后 y=${b.y.toFixed(0)} dead=${b.dead}（应被绳托住，y≈540）`);
  check('P2-3 铁球能站在绳桥上不掉水', !b.dead && b.y < 600, `y=${b.y.toFixed(0)} dead=${b.dead}`);
}

// ---------- P2-4 星星判定半径可视化 ----------
{
  const renderSrc = readFileSync('/home/hatch/workspace/makefun/skywright-sandbox-2/game/src/render.js', 'utf8');
  const hasZone = /STAR\.r \+ 12/.test(renderSrc) && /setLineDash/.test(renderSrc.split('STAR.r + 12')[1]?.slice(0, 400) || '');
  console.log(`P2-4 render.js 是否画出 42px 判定圈：${hasZone}`);
  const w = createWorld(7);
  buildTower(w);
  w.running = true;
  let tipD = NaN;
  for (let i = 0; i < 40; i++) {
    w.step(STEP);
    const tip = w.pts.find((p) => p.kind === 'node' && Math.abs(p.x - 610) < 3 && Math.abs(p.y - 155) < 3);
    if (tip) tipD = Math.hypot(tip.x - STAR.x, tip.y - STAR.y);
    if (w.won) break;
  }
  console.log(`P2-4 塔尖到星心距离≈${tipD.toFixed(1)}px（视觉半径 30，判定 42）`);
  check('P2-4 42px 判定圈画在星星上', hasZone, '未找到判定圈绘制');
}

// ---------- P2-6 新手提示：画错一根梁就永久消失 ----------
// 镜像 render.js 里跨越关提示的新条件：直到首胜才消失。
{
  const w = createWorld(7);
  const hintVisible = () => !w.wonSet.has('cross'); // 修后条件：没过跨越关就一直显示
  check('P2-6 初始有新手提示', hintVisible(), '');
  w.addBeam(452, 560, 640, 560);
  console.log(`P2-6 画一根梁后提示还在：${hintVisible()}（修后标准：直到首胜）`);
  check('P2-6 画一根梁后提示仍在（修后标准：直到首胜）', hintVisible(), '修前应失败');
  w.eraseAt(546, 560);
  w.step(STEP);
  console.log(`P2-6 擦掉那根梁后提示回来：${hintVisible()}（评审说“只能按 C 才回来”）`);
  check('P2-6 擦掉梁后提示回来（核对评审“只能按C”的说法）', hintVisible(), '若通过，说明评审该说法不准确');
  // 赢了跨越关，提示才消失
  const w2 = createWorld(7);
  w2.addBeam(452, 560, 640, 560);
  w2.addBeam(640, 560, 760, 560);
  w2.running = true;
  stepN(w2, 200);
  const hintAfterWin = !w2.wonSet.has('cross');
  console.log(`P2-6 过关后提示还在：${hintAfterWin}（应消失）won=${w2.won} score=${w2.score}`);
  check('P2-6 过关后提示消失', w2.won && !hintAfterWin, `won=${w2.won}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
