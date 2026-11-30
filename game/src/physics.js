// Verlet 物理引擎：点 + 约束线段，不依赖任何库。
// 点：{x, y, px, py, ax, ay, m, pin, r, kind, lift, motor, fuse, dead, splashed}
// 线：{a, b, rest, kind, broken}，kind 是 beam / girder / rope。
// stepWorld 每帧跑 2 个子步，每子步 10 次约束迭代；返回本帧发生的事件
// （断裂 / 入水 / 爆炸），由 world.js 转成粒子和音效。

function makePoint(x, y, opts = {}) {
  return {
    x, y, px: x, py: y, ax: 0, ay: 0,
    m: opts.m ?? 1,
    pin: !!opts.pin,
    r: opts.r ?? 4,
    kind: opts.kind ?? 'node',
    lift: !!opts.lift,
    motor: !!opts.motor,
    fuse: opts.fuse ?? null,
    dead: false,
    splashed: false,
  };
}

// 移动一个点时必须同时改 x/y 和 px/py，否则 Verlet 会把位移当成巨大速度。
function movePoint(p, x, y) {
  const dx = x - p.x;
  const dy = y - p.y;
  p.x = x; p.y = y;
  p.px += dx; p.py += dy;
}

function groundAt(x, y, r = 0) {
  // 石墩顶面：只有点在墩顶上方时才是地面；已经沉到墩顶下方（水里/墩侧）
  // 的点不能被抬回墩顶（第 7 轮 P2-1：落水轮子从 y=739 弹回 536）。
  // 地面（y=620）是世界地板，任何 x 都返回它。
  for (const post of POSTS) {
    if (x >= post.x && x <= post.x + post.w && y < post.y) return post.y;
  }
  // 河面区间没有地面，只有水
  if (x > GAP.a && x < GAP.b) return null;
  // 第 8 轮 P2-1：已经沉到水面以下的点，即使 x 在缺口边界上
  // （正好 520/760）或贴着墩边，也不能按地面抬回岸上——否则落水
  // 轮子会在墩边被抬 104px。按点半径放宽缺口区间：轮子半个身子
  // 搭在水面上时，它就是在水里。
  if (y > WATER_TOP && x >= GAP.a - r && x <= GAP.b + r) return null;
  return GROUND_Y;
}

function integrate(pts, dt, ctx) {
  const dt2 = dt * dt;
  for (const p of pts) {
    if (p.pin || p.dead) continue;
    p.ax = 0;
    p.ay = GRAV;
    if (p.lift) p.ay -= 2800;
    if (p.motor && ctx.running) p.ax += 260;
    if (ctx.wind && (p.lift || p.m < 2)) p.ax += ctx.wind * 320;
    const vx = (p.x - p.px) * 0.995;
    const vy = (p.y - p.py) * 0.995;
    p.px = p.x; p.py = p.y;
    p.x += vx + p.ax * dt2;
    p.y += vy + p.ay * dt2;
    // 气球上升限速：不限速，气球一秒就冲到几百 px/s，绳子绷紧的瞬间
    // 把系着的车身连杆生生扯断。只限上升，不管下降。
    if (p.lift) {
      const maxUp = BALLOON_MAX_RISE * dt;
      if (p.y - p.py < -maxUp) p.y = p.py - maxUp;
    }
  }
}

function solveLinks(pts, links, events) {
  for (let iter = 0; iter < 10; iter++) {
    for (const link of links) {
      if (link.broken) continue;
      const a = pts[link.a];
      const b = pts[link.b];
      if (!a || !b || a.dead || b.dead) continue;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const strain = Math.abs(dist - link.rest) / link.rest;
      // 绳索只在拉伸时受力，不抗压。
      if (link.kind === 'rope' && dist < link.rest) continue;
      // 小车自己的连杆用 link.snap（CART_SNAP，基本拉不断），其余线按材料的断裂应变算。
      const snap = link.snap ?? MAT[link.kind].snap;
      if (iter === 0 && strain > snap) {
        link.broken = true;
        events.push({ type: 'break', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, kind: link.kind });
        continue;
      }
      const diff = (dist - link.rest) / dist;
      const wa = a.pin ? 0 : 1 / a.m;
      const wb = b.pin ? 0 : 1 / b.m;
      const sum = wa + wb;
      if (sum === 0) continue;
      const ka = (wa / sum) * diff;
      const kb = (wb / sum) * diff;
      a.x += dx * ka; a.y += dy * ka;
      b.x -= dx * kb; b.y -= dy * kb;
      link.strain = strain;
    }
  }
}

function collide(pts, links, events) {
  for (const p of pts) {
    if (p.pin || p.dead) continue;
    // 地面 / 石墩：落到地面时把竖直速度清零，否则 Verlet 会把压入地面的
    // 位移攒成向下的速度，滚下边缘时突然爆发。
    const gy = groundAt(p.x, p.y, p.r);
    if (gy !== null && p.y + p.r > gy) {
      p.y = gy - p.r;
      p.py = p.y;
      const friction = p.kind === 'wheel' ? 0.995 : 0.7;
      p.px = p.x - (p.x - p.px) * friction;
    }
    // 石墩侧面也是实体：中心掉进墩身矩形里的点沿最小穿透轴推出，
    // 否则车能从墩侧穿过去（第 8 轮 P2-1）。中心在墩顶上方时不受影响
    // （出生位轮心 y=536 在墩顶 560 之上）；被钉住的点跳过。
    for (const post of POSTS) {
      if (p.x > post.x && p.x < post.x + post.w && p.y > post.y && p.y < post.y + post.h) {
        const dl = p.x - post.x + p.r;
        const dr = post.x + post.w - p.x + p.r;
        const dt = p.y - post.y + p.r;
        const db = post.y + post.h - p.y + p.r;
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) { p.x = post.x - p.r; p.px = p.x; }
        else if (m === dr) { p.x = post.x + post.w + p.r; p.px = p.x; }
        else if (m === dt) { p.y = post.y - p.r; p.py = p.y; }
        else { p.y = post.y + post.h + p.r; p.py = p.y; }
      }
    }
    // 左右墙
    if (p.x < p.r) { p.x = p.r; }
    if (p.x > 1280 - p.r) { p.x = 1280 - p.r; }
    // 气球天花板：气球升到画布顶就停住，系着的小车也不会被吊出画面。
    if (p.lift && p.y < BALLOON_CEIL_Y) { p.y = BALLOON_CEIL_Y; p.py = BALLOON_CEIL_Y; }
    // 河水：阻力 + 入水事件；沉到底就消失。缺口区间按点半径放宽
    // （第 8 轮 P2-1）：贴着墩边沉下去的点也是在水里，别让它在边界上
    // 既没地面又没水、一直往下掉。
    if (p.x >= GAP.a - p.r && p.x <= GAP.b + p.r && p.y > WATER_TOP) {
      p.px = p.x - (p.x - p.px) * 0.9;
      p.py = p.y - (p.y - p.py) * 0.9;
      if (!p.splashed) {
        p.splashed = true;
        events.push({ type: 'splash', x: p.x, y: WATER_TOP });
      }
      if (p.y > SINK_Y) p.dead = true;
    } else if (p.y < WATER_TOP) {
      p.splashed = false;
    }
  }
  // 圆与圆：结构结点（kind 'node'）不参与碰撞——它们是梁的接头，
  // 不是实心球；让车轮和它们碰会把每个接头变成一道坎，小车永远开不过桥。
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    if (a.dead || a.r <= 0 || a.kind === 'node') continue;
    for (let j = i + 1; j < pts.length; j++) {
      const b = pts[j];
      if (b.dead || b.r <= 0 || b.kind === 'node') continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = (min - d) / d;
      const wa = a.pin ? 0 : 1 / a.m;
      const wb = b.pin ? 0 : 1 / b.m;
      const sum = wa + wb;
      if (sum === 0) continue;
      // 推开时同时挪上一帧位置：只改当前位置会把位移变成速度。
      const ax = dx * push * (wa / sum);
      const ay = dy * push * (wa / sum);
      const bx = dx * push * (wb / sum);
      const by = dy * push * (wb / sum);
      a.x -= ax; a.y -= ay; a.px -= ax; a.py -= ay;
      b.x += bx; b.y += by; b.px += bx; b.py += by;
      // 再把互相靠近的速度分量清掉：否则重力每步攒下的速度会一直
      // 压着对方，最后把约束撑断。
      const nx = dx / d;
      const ny = dy / d;
      const rvx = (b.x - b.px) - (a.x - a.px);
      const rvy = (b.y - b.py) - (a.y - a.py);
      const vn = rvx * nx + rvy * ny;
      if (vn < 0) {
        a.px -= nx * vn * (wa / sum);
        a.py -= ny * vn * (wa / sum);
        b.px += nx * vn * (wb / sum);
        b.py += ny * vn * (wb / sum);
      }
    }
  }
  // 圆与线段：把梁和绳索都当成有厚度的直线来碰。绳索桥以前是画出来的
  // 摆设，车轮直接穿过去掉进水里；现在绳子也能托住车轮，绳桥能走了。
  for (const p of pts) {
    if (p.dead || p.r <= 0 || p.kind === 'node') continue;
    for (const link of links) {
      if (link.broken) continue;
      const a = pts[link.a];
      const b = pts[link.b];
      if (!a || !b || a.dead || b.dead) continue;
      if (pts.indexOf(p) === link.a || pts.indexOf(p) === link.b) continue;
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const len = Math.hypot(abx, aby);
      if (len === 0) continue;
      const ux = abx / len;
      const uy = aby / len;
      // 垂线，朝向点的一侧
      let nx = -uy;
      let ny = ux;
      const relx = p.x - a.x;
      const rely = p.y - a.y;
      let sd = relx * nx + rely * ny;
      if (sd < 0) { nx = -nx; ny = -ny; sd = -sd; }
      const along = relx * ux + rely * uy;
      if (sd >= p.r + 2) continue;
      if (along < -p.r * 0.6 || along > len + p.r * 0.6) continue;
      const push = p.r + 2 - sd;
      p.x += nx * push;
      p.y += ny * push;
      p.px += nx * push;
      p.py += ny * push;
      // 撞进梁面的速度分量清掉（法向），切向速度保留，车轮才能沿梁滚动。
      const vn = (p.x - p.px) * nx + (p.y - p.py) * ny;
      if (vn < 0) {
        p.px += nx * vn;
        p.py += ny * vn;
      }
    }
  }
}

function explodeAt(pts, links, x, y, events) {
  for (const p of pts) {
    if (p.pin || p.dead) continue;
    const dx = p.x - x;
    const dy = p.y - y;
    const d = Math.hypot(dx, dy);
    if (d < 280 && d > 0.01) {
      // 冲量改速度（挪上一帧位置），不直接挪当前位置：直接挪会把位移
      // 变成每步几十像素的速度，把整个桥炸出画面。
      const imp = (1 - d / 280) * 6;
      p.px -= (dx / d) * imp;
      p.py -= (dy / d) * imp;
    }
  }
  for (const link of links) {
    if (link.broken) continue;
    const a = pts[link.a];
    const b = pts[link.b];
    if (!a || !b) continue;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (Math.hypot(mx - x, my - y) < 150) {
      link.broken = true;
      events.push({ type: 'break', x: mx, y: my, kind: link.kind });
    }
  }
  events.push({ type: 'boom', x, y });
}

// 一帧物理：2 子步。返回事件列表；断掉的线由调用方从 links 里清掉。
function stepWorld(pts, links, dt, ctx) {
  const events = [];
  const sub = dt / 2;
  for (let s = 0; s < 2; s++) {
    integrate(pts, sub, ctx);
    solveLinks(pts, links, events);
    collide(pts, links, events);
  }
  // 炸药引信
  for (const p of pts) {
    if (p.dead || p.kind !== 'bomb' || p.fuse === null) continue;
    if (!ctx.running) continue;
    p.fuse -= dt;
    if (p.fuse <= 0) {
      p.dead = true;
      explodeAt(pts, links, p.x, p.y, events);
    }
  }
  return events;
}
