// 第 2 轮评审复现：P0 6 条 + P1/P2 能在 Node 里验的，全部要过。
import { loadGame } from './load-game.mjs';
const G = loadGame();
const { createWorld, runShot, STEP, STAR, CART, MAT, SCORE, CHALLENGES, STAR_HOLD_FRAMES, WATER_TOP } = G;
let pass = 0, fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log('PASS', name, extra); }
  else { fail++; console.log('FAIL', name, extra); }
}
function runSteps(w, n) { for (let i = 0; i < n; i++) w.step(STEP); }
function twoBeams(w) { w.addBeam(452, 560, 640, 560); w.addBeam(640, 560, 760, 560); }

// 1. 炸药钉星星：60 帧后也不赢
{
  const w = createWorld(7); w.setChallenge(1);
  w.addBomb(STAR.x, STAR.y); w.running = true; runSteps(w, 60);
  check('P0-1a 炸药钉星不赢', !w.won && w.score === 0, `won=${w.won} score=${w.score}`);
}
// 2. 320 绳 + 130 梁首帧骗分：60 帧后也不赢（绳索不抗压，结构塌了）
{
  const w = createWorld(7); w.setChallenge(1);
  w.addRope(520, 560, 520, 240); w.addBeam(520, 240, 610, 155);
  w.running = true; runSteps(w, 60);
  check('P0-1b 绳+梁不赢', !w.won, `won=${w.won} score=${w.score}`);
}
// 3. 气球吊木箱（第 1 轮回归）：180 帧不赢
{
  const w = createWorld(7); w.setChallenge(1);
  w.addBalloon(640, 300); w.addCrate(640, 360);
  w.running = true; runSteps(w, 180);
  check('P0-1c 气球木箱不赢', !w.won, `score=${w.score}`);
}
// 4. 真塔桅杆：36 帧左右赢（第 3 轮起连续碰星要 36 帧），不是首帧
{
  const w = createWorld(7); w.setChallenge(1);
  for (const i of w.cart) { const p = w.pts[i]; if (p) p.motor = false; }
  const xs = [468, 502], ys = [560, 452, 344, 236];
  for (const x of xs) for (let i = 0; i < ys.length - 1; i++) w.addBeam(x, ys[i], x, ys[i + 1]);
  for (let i = 0; i < ys.length; i++) w.addBeam(xs[0], ys[i], xs[1], ys[i]);
  w.addBeam(xs[0], ys[1], xs[1], ys[2]); w.addBeam(xs[1], ys[1], xs[0], ys[2]);
  w.addBeam(xs[0], ys[2], xs[1], ys[3]); w.addBeam(xs[1], ys[2], xs[0], ys[3]);
  w.addBeam(502, 236, 580, 190); w.addBeam(468, 236, 580, 190);
  w.addBeam(580, 190, 610, 155); w.addBeam(502, 236, 610, 155);
  w.running = true;
  let wonAt = -1;
  for (let f = 1; f <= 60; f++) { w.step(STEP); if (w.won) { wonAt = f; break; } }
  check('P0-1d 真塔在 36 帧左右赢', wonAt >= 31 && wonAt <= 46, `wonAt=${wonAt} score=${w.score}`);
}
// 5. 两段梁 120+120 仍过关（跨越回归），104 分
{
  const w = createWorld(7); twoBeams(w);
  w.running = true;
  let wonAt = -1;
  for (let f = 1; f <= 200; f++) { w.step(STEP); if (w.won) { wonAt = f; break; } }
  check('P0-2a 两段梁过关 104 分', w.won && w.score === 104, `wonAt=${wonAt} score=${w.score}`);
}
// 6. 只拖车身过河：车轮还留在左墩，三个点没全过去，不赢
{
  const w = createWorld(7);
  w.placePoint(w.cart[2], 900, 566);
  w.running = true; runSteps(w, 5);
  check('P0-2b 只拖车身不赢', !w.won, `won=${w.won} score=${w.score}`);
}
// 7. 车身+双轮全拖过去：赢（规则本身没错，是抓取那关要封）
{
  const w = createWorld(7);
  w.placePoint(w.cart[0], 866, 596);
  w.placePoint(w.cart[1], 934, 596);
  w.placePoint(w.cart[2], 900, 566);
  w.running = true; runSteps(w, 5);
  check('P0-2c 三点全过才赢', w.won && w.score === 100, `won=${w.won} score=${w.score}`);
}
// 8. C 清空后能重赢；R 恢复后能重赢
{
  const w = createWorld(7); twoBeams(w);
  w.running = true; runSteps(w, 200);
  const first = w.won;
  w.clearAll(); twoBeams(w); w.running = true; runSteps(w, 200);
  const afterC = w.won;
  w.clearAll(); twoBeams(w);
  const snap = w.takeSnapshot();
  w.running = true; runSteps(w, 200);
  w.restoreSnapshot(snap); w.running = true; runSteps(w, 200);
  check('P0-3 C/R 后能重赢', first && afterC && w.won, `first=${first} afterC=${afterC} afterR=${w.won}`);
}
// 9. R 恢复后 cart 只有 3 个（玩家车轮不混进去）
{
  const w = createWorld(7);
  w.addWheel(860, 590); w.addWheel(300, 596);
  const snap = w.takeSnapshot();
  w.restoreSnapshot(snap);
  check('P0-4 R 恢复 cart 只有 3 个', w.cart.length === 3 && JSON.stringify(w.cart) === '[0,1,2]', `cart=${JSON.stringify(w.cart)}`);
  // 右岸轮子 + R 不再骗过关
  w.running = true; runSteps(w, 5);
  check('P0-4b 右岸轮子+R 不赢', !w.won, `won=${w.won}`);
}
// 10. 快照带 challenge：切到摘星关再 R，关卡不变
{
  const w = createWorld(7); w.setChallenge(1);
  const snap = w.takeSnapshot();
  w.setChallenge(0); w.restoreSnapshot(snap);
  check('P0-4c 快照恢复关卡', w.challenge === 1, `challenge=${w.challenge}`);
}
// 11. 拆除：节点旁 20px 只断一根线、退 2 分，节点不死
{
  const w = createWorld(7);
  w.addBeam(452, 560, 640, 560); w.addBeam(640, 560, 760, 560);
  const nodeIdx = w.pts.findIndex((p) => p.kind === 'node' && p.x === 640 && p.y === 560);
  w.eraseAt(640, 540); // 节点正上方 20px
  const broken = w.links.filter((l) => l.broken).length;
  check('P0-5a 偏 20px 只断一根线', broken === 1 && w.score === 2 && !w.pts[nodeIdx].dead, `broken=${broken} score=${w.score} nodeDead=${w.pts[nodeIdx].dead}`);
  w.eraseAt(640, 560); // 再点节点正中：断另一根，节点仍不死
  const broken2 = w.links.filter((l) => l.broken).length;
  check('P0-5b 点中节点也只断线', broken2 === 2 && w.score === 0 && !w.pts[nodeIdx].dead, `broken=${broken2} score=${w.score}`);
}
// 12. 拆除孤点：没线的轮子能删、退分
{
  const w = createWorld(7);
  w.addWheel(300, 596);
  const before = w.score;
  w.eraseAt(300, 596);
  check('P0-5c 孤轮能删退分', w.score === before - SCORE.wheel, `score=${w.score} before=${before}`);
}
// 13. 摘星关小车挪开、切回来挪回
{
  const w = createWorld(7);
  w.setChallenge(1);
  const b1 = w.pts[w.cart[2]];
  const moved = Math.hypot(b1.x - 414, b1.y - 566) < 1;
  w.setChallenge(0);
  const b2 = w.pts[w.cart[2]];
  const back = Math.hypot(b2.x - CART.x, b2.y - (CART.y - 30)) < 1;
  check('P1-7 摘星挪车/切回', moved && back, `moved=${moved} back=${back}`);
  // 开走的车不挪：先把车开到桥上再切关
  const w2 = createWorld(7);
  w2.placePoint(w2.cart[2], 700, 530);
  w2.setChallenge(1);
  const b3 = w2.pts[w2.cart[2]];
  check('P1-7b 开走的车不挪', Math.hypot(b3.x - 700, b3.y - 530) < 1, `body=(${b3.x.toFixed(0)},${b3.y.toFixed(0)})`);
}
// 14. 摘星关小车马达关、3 秒不动
{
  const w = createWorld(7); w.setChallenge(1);
  const x0 = w.pts[w.cart[0]].x;
  w.running = true; runSteps(w, 180);
  check('P1-2 摘星关小车不动', Math.abs(w.pts[w.cart[0]].x - x0) < 1 && !w.pts[w.cart[0]].motor, `x=${w.pts[w.cart[0]].x.toFixed(1)}`);
}
// 15. 抓取拖不动钉点；梁端点不粘车轮
{
  const w = createWorld(7);
  w.addBeam(452, 560, 640, 560); // 先搭一根梁，才有钉住的节点
  const pinIdx = w.pts.findIndex((p) => p.pin);
  const px = w.pts[pinIdx].x, py = w.pts[pinIdx].y;
  w.placePoint(pinIdx, 500, 500);
  check('P1-3a 钉点拖不动', w.pts[pinIdx].x === px && w.pts[pinIdx].y === py, '');
  const w2 = createWorld(7);
  // 车轮放 (600,450)：离小车够远，不触发“实心件不能贴着小车放”
  // 的重叠拒绝；梁从车轮正上方起笔，端点应新建节点、不粘车轮。
  const wheelIdx = w2.addWheel(600, 450);
  w2.addBeam(600, 450, 700, 450);
  const last = w2.pts[w2.pts.length - 1];
  check('P1-3b 梁端点不粘车轮', last.kind === 'node' && w2.pts[wheelIdx].x === 600, `lastKind=${last.kind}`);
}
// 16. 水面 620、出生轮底贴墩顶
{
  check('P2-13 水面 620', WATER_TOP === 620, `WATER_TOP=${WATER_TOP}`);
  const w = createWorld(7);
  const wl = w.pts[w.cart[0]];
  check('P2-11 出生轮底贴墩顶', wl.y + wl.r === 560, `wheelY=${wl.y} bottom=${wl.y + wl.r}`);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
