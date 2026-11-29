// 第 6 轮评审复现（修后）：P0 单梁过关（2px 带泵速）、P1×3、P2×4。
import { loadGame } from './load-game.mjs';
const { createWorld, STEP } = loadGame();
let pass = 0, fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log('PASS', name, extra); }
  else { fail++; console.log('FAIL', name, extra); }
}
const cartPos = (w) => w.cart.map((i) => [Math.round(w.pts[i].x), Math.round(w.pts[i].y)]);

// --- P0：最简复现 (520,560)->(520,610) 单根竖梁——现在应被拦 ---
{
  const w = createWorld(7);
  const link = w.addBeam(520, 560, 520, 610);
  console.log('P0 竖梁 addBeam 返回', link ? '已生成' : 'null（被拦）');
  check('P0 单根竖梁 (520,560)->(520,610) 被拦', !link, link ? '已生成' : '被拦');
}

// P0 安全网：绕过放梁检查直接塞一根竖梁（模拟“车开过去撞上的梁”），
// 车被顶飞后即使飞过对岸也不应判赢（launched=true）。
{
  const w = createWorld(7);
  // 直接 push，绕过 addLink 的放梁检查。钉住判定与 placeNode 一致：
  // (520,560) 不在墩顶/地面上，不钉；(520,610) 贴近地面（|610-620|<14
  // 且 x=520 在缺口左沿），钉住。
  const a = w.pts.length;
  w.pts.push({ x: 520, y: 560, px: 520, py: 560, ax: 0, ay: 0, m: 1, pin: false, r: 0, kind: 'node', lift: false, motor: false, fuse: null, dead: false, splashed: false });
  const b = w.pts.length;
  w.pts.push({ x: 520, y: 610, px: 520, py: 610, ax: 0, ay: 0, m: 1, pin: true, r: 0, kind: 'node', lift: false, motor: false, fuse: null, dead: false, splashed: false });
  w.links.push({ a, b, rest: 50, kind: 'beam', broken: false, strain: 0 });
  w.running = true;
  let wonAt = -1, launched = false, m = 0;
  for (let i = 0; i < 120; i++) {
    const before = w.cart.map((ci) => [w.pts[ci].x, w.pts[ci].y]);
    w.step(STEP);
    for (let k = 0; k < w.cart.length; k++) {
      m = Math.max(m, Math.hypot(w.pts[w.cart[k]].x - before[k][0], w.pts[w.cart[k]].y - before[k][1]));
    }
    if (w.launched) launched = true;
    if (w.won && wonAt < 0) wonAt = i;
  }
  console.log(`P0 安全网: launched=${launched} maxStep=${m.toFixed(1)} wonAt=${wonAt} score=${w.score} cart=${JSON.stringify(cartPos(w))}`);
  check('P0 安全网 弹飞的车不判赢（launched=true 且 won=false）', launched && !w.won, `launched=${launched} won=${w.won} maxStep=${m.toFixed(1)}`);
}

// P0 对照：桥面梁 (452,560)->(640,560) 仍能搭，且车能开过去
{
  const w = createWorld(7);
  const link = w.addBeam(452, 560, 640, 560);
  check('P0 对照 桥面梁仍能搭', !!link, link ? `rest=${link.rest}` : '被拦');
  if (link) {
    w.addBeam(640, 560, 760, 560);
    w.running = true;
    for (let i = 0; i < 600; i++) w.step(STEP);
    check('P0 对照 桥面梁车能开过去', w.won, `won=${w.won} score=${w.score} launched=${w.launched} cart=${JSON.stringify(cartPos(w))}`);
  }
}

// P0：缺口侧网格——从 (520,560) 出发，多个角度/长度（含向下的竖梁）
{
  let wins = 0, placed = 0, blocked = 0;
  for (const ang of [-90, -75, -60, -45, -30, -15, 0, 15, 30, 45, 60, 75, 90]) {
    for (const len of [50, 60, 80, 100, 120]) {
      const rad = (ang * Math.PI) / 180;
      const x1 = 520 + Math.cos(rad) * len;
      const y1 = 560 + Math.sin(rad) * len;
      const w = createWorld(7);
      const link = w.addBeam(520, 560, x1, y1);
      if (!link) { blocked++; continue; }
      placed++;
      w.running = true;
      let won = false, launched = false;
      for (let i = 0; i < 120; i++) {
        w.step(STEP);
        if (w.won) won = true;
        if (cartPos(w).some(([x, y]) => y < -10 || x < -10 || x > 1290)) launched = true;
      }
      if (won || launched) { wins++; console.log(`  缺口侧弹飞/过关: ang=${ang} len=${len} won=${won} launched=${launched} score=${w.score}`); }
    }
  }
  console.log(`P0 缺口侧网格: 被拦 ${blocked} 根，生成 ${placed} 根，${wins} 根弹飞/过关`);
  check('P0 缺口侧单根梁网格无弹飞/过关', wins === 0, `wins=${wins}/${placed} blocked=${blocked}`);
}

// P0：三种材料在缺口侧都能复现——木梁/钢梁/绳索各一根竖梁应被拦
{
  const mk = (kind) => {
    const w = createWorld(7);
    const fn = kind === 'beam' ? w.addBeam.bind(w) : kind === 'girder' ? w.addGirder.bind(w) : w.addRope.bind(w);
    return { w, link: fn(520, 560, 520, 610) };
  };
  for (const kind of ['beam', 'girder', 'rope']) {
    const { w, link } = mk(kind);
    console.log(`P0 ${kind} 缺口侧竖梁: ${link ? '已生成' : '被拦'}`);
    check(`P0 ${kind} 缺口侧竖梁被拦`, !link, link ? '已生成' : '被拦');
  }
}

// --- P1-2：桥面梁 y=556/560/561/564 都应能搭（相切带放宽） ---
{
  for (const y of [556, 560, 561, 564]) {
    const w = createWorld(7);
    const link = w.addBeam(452, y, 640, y);
    console.log(`P1-2 桥面梁 y=${y}: ${link ? '已生成' : '被拦'}`);
    check(`P1-2 桥面梁 y=${y} 能搭`, !!link, link ? `rest=${link.rest}` : '被拦');
  }
}

// --- P1-3：封面桁架第一根斜撑应能手搭；封面 17 根 link；车不停在斜撑下 ---
{
  const w = createWorld(7);
  const diag = w.addGirder(580, 560, 640, 496);
  console.log('P1-3 封面第一根斜撑 (580,560)->(640,496):', diag ? '已生成' : '被拦');
  check('P1-3 封面第一根斜撑能手搭', !!diag, diag ? `rest=${diag.rest}` : '被拦');
}
{
  const w = createWorld(7);
  w.buildStarter();
  const links = w.links.length;
  console.log('P1-3 封面 link 数=', links, '（应 17）');
  check('P1-3 封面桁架 link 数为 17', links === 17, `links=${links}`);
  // 封面场景（shots.js 的摆法）：车停在 (430,536)/(498,536)/(464,506)，
  // 没有桁架 link 距任一车点 < 24px（不穿车）。
  w.placePoint(w.cart[0], 430, 536);
  w.placePoint(w.cart[1], 498, 536);
  w.placePoint(w.cart[2], 464, 506);
  let minD = Infinity, worst = null;
  for (const l of w.links) {
    // 小车自己的三根连杆不算（车点就是连杆端点，距离自然是 0）。
    if (w.cart.includes(l.a) && w.cart.includes(l.b)) continue;
    const a = w.pts[l.a], b = w.pts[l.b];
    if (!a || !b) continue;
    for (const ci of w.cart) {
      const p = w.pts[ci];
      const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
      let t = len2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
      if (d < minD) { minD = d; worst = [l.kind, ci, Math.round(d)]; }
    }
  }
  console.log('P1-3 封面车距最近桁架 link:', minD.toFixed(1), 'px', JSON.stringify(worst));
  check('P1-3 封面桁架不穿车（最近 link ≥24px）', minD >= 24, `minD=${minD.toFixed(1)} worst=${JSON.stringify(worst)}`);
}

// --- P2：被拦不留 ghost pin 节点 ---
{
  const w = createWorld(7);
  const before = w.pts.length;
  w.addBeam(455, 560, 489, 480); // 应被拦
  const after = w.pts.length;
  console.log(`P2 ghost 节点: 放置前 pts=${before} 被拦后 pts=${after}`);
  check('P2 被拦不留 ghost pin 节点', after === before, `pts ${before} -> ${after}`);
}

// --- P2：实心件贴车应被拒，且不瞬移 ---
{
  const place = (fn, name) => {
    const w = createWorld(7);
    const idx = fn(w);
    w.running = true;
    let m = 0;
    for (let i = 0; i < 3; i++) {
      const before = w.pts.map((p) => [p.x, p.y]);
      w.step(STEP);
      w.pts.forEach((p, k) => { m = Math.max(m, Math.hypot(p.x - before[k][0], p.y - before[k][1])); });
    }
    console.log(`P2 实心件 ${name}: 返回=${idx === null ? 'null（被拒）' : idx} 首帧最大位移=${m.toFixed(1)}px`);
    return { idx, m };
  };
  const bomb = place((w) => w.addBomb(520, 536), '炸药放右轮心');
  const ball = place((w) => w.addBall(520, 536), '铁球放右轮心');
  const wheel = place((w) => w.addWheel(520, 536), '车轮放右轮心');
  const crate = place((w) => w.addCrate(520, 536), '木箱放右轮心');
  check('P2 实心件贴车被拒（返回 null）', bomb.idx === null && ball.idx === null && wheel.idx === null && crate.idx === null,
    `bomb=${bomb.idx} ball=${ball.idx} wheel=${wheel.idx} crate=${crate.idx}`);
  check('P2 实心件贴车首帧不瞬移（<10px）', Math.max(bomb.m, ball.m, wheel.m, crate.m) < 10,
    `bomb=${bomb.m.toFixed(1)} ball=${ball.m.toFixed(1)} wheel=${wheel.m.toFixed(1)} crate=${crate.m.toFixed(1)}`);
}

// --- P2：实心件放远处仍能放 ---
{
  const w = createWorld(7);
  const bomb = w.addBomb(300, 602);
  const ball = w.addBall(380, 602);
  const crate = w.addCrate(950, 602);
  check('P2 实心件放远处仍能放', bomb !== null && ball !== null && crate !== null,
    `bomb=${bomb} ball=${ball} crate=${crate}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
