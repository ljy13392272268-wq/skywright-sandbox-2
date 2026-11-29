// 第 4 轮评审复现：P0 竖梁弹飞、P1-1 气球吊梁链、P1-2 吸附预应变、P1-3 沉河死车软锁。
// 外加评审指出的两处数字出入：封面下挠 6.0 vs 10.9、6 只气球 515 帧对摆放敏感。
import { loadGame } from './load-game.mjs';
const { createWorld, STEP } = loadGame();
let pass = 0, fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log('PASS', name, extra); }
  else { fail++; console.log('FAIL', name, extra); }
}
const cartPos = (w) => w.cart.map((i) => [Math.round(w.pts[i].x), Math.round(w.pts[i].y)]);
const cartLinks = (w) => w.links.filter((l) => w.cart.includes(l.a) && w.cart.includes(l.b)).length;

// --- P0: 石墩角竖一根梁 (452,560)->(452,480)，按空格 ---
{
  const w = createWorld(7);
  w.addBeam(452, 560, 452, 480);
  w.running = true;
  let wonAt = -1; let p1 = null;
  for (let i = 0; i < 120; i++) {
    w.step(STEP);
    if (i === 0) p1 = cartPos(w);
    if (w.won && wonAt < 0) wonAt = i;
  }
  console.log('P0 竖梁弹飞: 1帧后', JSON.stringify(p1), 'wonAt=', wonAt, 'score=', w.score, 'cart=', JSON.stringify(cartPos(w)));
  check('P0 竖梁 (452,560)->(452,480) 不应弹飞过关', !w.won, `wonAt=${wonAt} score=${w.score}`);
}

// P0 变体：6 个种子 + 加一根桥面 + 钢梁
{
  let wins = 0;
  for (const seed of [1, 2, 3, 7, 11, 42]) {
    const w = createWorld(seed);
    w.addBeam(452, 560, 452, 480);
    w.running = true;
    for (let i = 0; i < 120; i++) w.step(STEP);
    if (w.won) wins++;
  }
  check('P0 6 种子竖梁都不赢', wins === 0, `wins=${wins}/6`);
  const w = createWorld(7);
  w.addBeam(452, 560, 452, 480);
  w.addBeam(452, 560, 640, 560);
  w.running = true;
  for (let i = 0; i < 120; i++) w.step(STEP);
  check('P0 竖梁+桥面不赢（桥面本应 104 分是另搭的梁）', !w.won || w.score < 104, `won=${w.won} score=${w.score}`);
  const wg = createWorld(7);
  wg.addGirder(452, 560, 452, 480);
  wg.running = true;
  for (let i = 0; i < 120; i++) wg.step(STEP);
  check('P0 钢梁竖着也不弹飞', !wg.won, `won=${wg.won} score=${wg.score}`);
}

// --- P1-1: 气球吊梁链摘星 (520,560)->(600,380)->(640,180) + 气球 (660,120) ---
{
  const w = createWorld(7);
  w.setChallenge(1);
  w.addBeam(520, 560, 600, 380);
  w.addBeam(600, 380, 640, 180);
  w.addBalloon(660, 120);
  w.running = true;
  let wonAt = -1;
  for (let i = 0; i < 120; i++) {
    w.step(STEP);
    if (w.won && wonAt < 0) wonAt = i;
  }
  console.log('P1-1 气球吊梁链: wonAt=', wonAt, 'score=', w.score, 'stars=', w.stars);
  check('P1-1 气球吊着的梁链不算摘星', !w.won, `wonAt=${wonAt} score=${w.score}`);
}

// P1-1 对照：同样的链不吊气球（应塌，不赢）；标准塔仍赢（3 层 + 桅杆到 (610,155)）
{
  const w = createWorld(7);
  w.setChallenge(1);
  w.addBeam(520, 560, 600, 380);
  w.addBeam(600, 380, 640, 180);
  w.running = true;
  for (let i = 0; i < 120; i++) w.step(STEP);
  check('P1-1 对照 无气球的梁链自己塌、不赢', !w.won, `won=${w.won}`);
  const t = createWorld(7);
  t.setChallenge(1);
  t.placePoint(t.cart[0], 380, 596);
  t.placePoint(t.cart[1], 448, 596);
  t.placePoint(t.cart[2], 414, 566);
  const xs = [468, 502], ys = [560, 452, 344, 236];
  for (const x of xs) for (let i = 0; i < ys.length - 1; i++) t.addBeam(x, ys[i], x, ys[i + 1]);
  for (let i = 0; i < ys.length; i++) t.addBeam(xs[0], ys[i], xs[1], ys[i]);
  t.addBeam(468, 452, 502, 344); t.addBeam(502, 452, 468, 344);
  t.addBeam(468, 344, 502, 236); t.addBeam(502, 344, 468, 236);
  t.addBeam(502, 236, 580, 190); t.addBeam(468, 236, 580, 190);
  t.addBeam(580, 190, 610, 155); t.addBeam(502, 236, 610, 155);
  t.running = true;
  let wonAt = -1;
  for (let i = 0; i < 120; i++) { t.step(STEP); if (t.won && wonAt < 0) wonAt = i; }
  check('P1-1 对照 标准塔仍赢', t.won && wonAt >= 35, `wonAt=${wonAt} score=${t.score}`);
}

// --- P1-2: 吸附预应变：第三根梁 (760,500)->(810,545)，端点被吸到已有节点 ---
// （第 5 轮后搬到右墩：左墩那根斜撑梁 (452,500)->(502,545) 距右轮心 18px，
//  在轮子半径内，按“梁不能穿过小车”应被拦；静长逻辑不变，只换个远离小车的位置测。）
{
  const w = createWorld(7);
  // 先搭两根梁造出已有节点：(760,500) 和桥面节点 (828,560)。
  // 第三根梁 (760,500)->(810,545)：落点 (810,545) 距 (828,560) 仅 23.4px（< SNAP 30），
  // 被吸到 (828,560)，静长按画的 67.3 算、实际 90.7，应变 34.8% > 14% 断裂应变。
  w.addBeam(760, 560, 760, 500);
  w.addBeam(760, 560, 828, 560);
  const before = w.links.length;
  const link = w.addBeam(760, 500, 810, 545);
  if (link) {
    const a = w.pts[link.a], b = w.pts[link.b];
    const actual = Math.hypot(b.x - a.x, b.y - a.y);
    console.log('P1-2 吸附梁: rest=', link.rest.toFixed(1), 'actual=', actual.toFixed(1), 'strain=', ((actual - link.rest) / link.rest * 100).toFixed(1) + '%');
    check('P1-2 梁的静长应等于吸附后实际长度（预应变≈0）', Math.abs(actual - link.rest) < 0.5, `rest=${link.rest.toFixed(1)} actual=${actual.toFixed(1)}`);
  } else {
    check('P1-2 梁的静长应等于吸附后实际长度（预应变≈0）', false, 'addBeam 返回 null');
  }
  w.running = true;
  let broke = false;
  for (let i = 0; i < 10; i++) { w.step(STEP); if (w.links.length < before + 1) broke = true; }
  check('P1-2 吸附的梁第 1 帧不自断', !broke, `links=${w.links.length} before=${before}`);
}

// --- P1-3: 沉河后切关往返死车软锁 ---
{
  const w = createWorld(7);
  w.running = true;
  for (let i = 0; i < 400; i++) w.step(STEP);
  const dead = w.cart.map((i) => w.pts[i].dead);
  console.log('P1-3 沉河后 cart dead=', JSON.stringify(dead), 'pos=', JSON.stringify(cartPos(w)));
  w.setChallenge(1);
  w.setChallenge(0);
  const after = w.cart.map((i) => [Math.round(w.pts[i].x), Math.round(w.pts[i].y), w.pts[i].dead]);
  console.log('P1-3 切关往返后 cart=', JSON.stringify(after));
  check('P1-3 沉河后切关回来小车复活在墩顶', after.every((c) => !c[2]) && after[0][0] >= 440 && after[0][0] <= 530, JSON.stringify(after));
  // 复活后按空格应能跑（马达推车，不再是死车）
  w.running = true;
  const x0 = w.pts[w.cart[0]].x;
  for (let i = 0; i < 120; i++) w.step(STEP);
  check('P1-3 复活后按空格小车能动', Math.abs(w.pts[w.cart[0]].x - x0) > 5 || w.won, `x ${x0.toFixed(0)} -> ${w.pts[w.cart[0]].x.toFixed(0)}`);
}

// --- 评审指出的数字出入：封面下挠 6.0 vs 10.9 ---
{
  const w = createWorld(7);
  w.buildStarter();
  // 封面场景：小车在桥上，跑 12 帧，分别量桥面节点下挠和车身下挠
  const deckIdx = w.pts.map((p, i) => ({ p, i })).filter(({ p }) => p.kind === 'node' && Math.abs(p.y - 560) < 1 && p.x > 520 && p.x < 760).map(({ i }) => i);
  const y0 = deckIdx.map((i) => w.pts[i].y);
  const body0 = w.pts[w.cart[2]].y;
  w.running = true;
  for (let i = 0; i < 12; i++) w.step(STEP);
  const sag = Math.max(...deckIdx.map((i, k) => w.pts[i].y - y0[k]));
  const bodySag = w.pts[w.cart[2]].y - body0;
  const broken = w.links.filter((l) => l.broken).length;
  console.log('封面下挠: 桥面节点最大下挠=', sag.toFixed(1), 'px, 车身下挠=', bodySag.toFixed(1), 'px, 断链=', broken);
  // 真断言：桥面节点下挠应在合理区间（桁架桥有挠度但不塌），且不断链。
  // 评审实测 10.9px，我量 11.4px——两种量法都应落在这个区间里。
  check('封面下挠量法：桥面节点下挠（非车身）', sag >= 5 && sag <= 20 && broken === 0, `deck=${sag.toFixed(1)} body=${bodySag.toFixed(1)} broken=${broken}`);
}

// --- 6 只气球 515 帧对摆放敏感：三种摆放各测一次 ---
{
  const placements = [
    [[452, 420], [554, 420], [452, 360], [554, 360], [486, 300], [486, 240]],
    [[452, 400], [554, 400], [486, 340], [486, 280], [452, 340], [554, 340]],
    [[486, 420], [486, 360], [486, 300], [486, 240], [452, 380], [554, 380]],
  ];
  const results = placements.map((ps, k) => {
    const w = createWorld(7);
    for (const [x, y] of ps) w.addBalloon(x, y);
    w.running = true;
    let wonAt = -1, inCanvas = true;
    for (let i = 0; i < 900; i++) {
      w.step(STEP);
      if (w.won && wonAt < 0) {
        wonAt = i;
        inCanvas = cartPos(w).every(([x, y]) => x >= 0 && x <= 1280 && y >= 0 && y <= 720);
      }
    }
    console.log(`6气球摆放${k + 1}: wonAt=${wonAt} score=${w.score} inCanvas=${inCanvas} cart=${JSON.stringify(cartPos(w))}`);
    return wonAt >= 0 && inCanvas;
  });
  // 真断言：三种摆放都赢，且过关那一刻小车在画布内（不是被弹出去的）。
  check('6 只气球多种摆放都能在画布内赢（帧数可不同）', results.every(Boolean), results.map(String).join(','));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
