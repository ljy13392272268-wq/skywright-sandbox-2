// 世界状态：点、线、粒子、分数、胜负。物理步进在 physics.js，
// 这里管“搭什么、怎么算分、什么时候算赢”。

import {
  GROUND_Y, WATER_TOP, GAP, POSTS, STAR, CART, WIN_X, WIN_Y,
  SNAP, MAT, SCORE, CHALLENGES,
} from './config.js';
import { makeRng } from './random.js';
import { makePoint, movePoint, stepWorld, explodeAt } from './physics.js';

export { movePoint };

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function createWorld(seed = 7) {
  const w = {
    pts: [],
    links: [],
    particles: [],
    flashes: [],
    score: 0,
    stars: 0,
    won: false,
    wonSet: new Set(),
    challenge: 0,
    running: false,
    wind: 0,
    time: 0,
    rng: makeRng(seed),
    cart: [],
    snap: null,
    onSound: null,
  };

  // ---- 钉住判定：地面点（河面区间除外）和石墩顶面才钉住 ----
  function pinnedSpot(x, y) {
    for (const post of POSTS) {
      if (x >= post.x - 4 && x <= post.x + post.w + 4 && Math.abs(y - post.y) < 14) return true;
    }
    if ((x <= GAP.a || x >= GAP.b) && Math.abs(y - GROUND_Y) < 14) return true;
    return false;
  }

  function nearestPoint(x, y, maxD) {
    let best = -1;
    let bestD = maxD;
    w.pts.forEach((p, i) => {
      if (p.dead) return;
      const d = dist(x, y, p.x, p.y);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  function placeNode(x, y) {
    let best = -1;
    let bestD = SNAP;
    w.pts.forEach((p, i) => {
      if (p.dead || p.kind !== 'node') return;
      const d = dist(x, y, p.x, p.y);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0) return best;
    const pin = pinnedSpot(x, y);
    const p = makePoint(x, y, { pin });
    w.pts.push(p);
    return w.pts.length - 1;
  }

  function addLink(kind, x0, y0, x1, y1) {
    const mat = MAT[kind];
    let dx = x1 - x0;
    let dy = y1 - y0;
    let len = Math.hypot(dx, dy);
    if (len < mat.min) return null;
    if (len > mat.max) {
      const k = mat.max / len;
      dx *= k; dy *= k;
      x1 = x0 + dx; y1 = y0 + dy;
      len = mat.max;
    }
    const a = placeNode(x0, y0);
    const b = placeNode(x1, y1);
    if (a === b) return null;
    // 同一对点之间不重复建线
    for (const l of w.links) {
      if (!l.broken && ((l.a === a && l.b === b) || (l.a === b && l.b === a))) return null;
    }
    const link = { a, b, rest: len, kind, broken: false, strain: 0, scored: true };
    w.links.push(link);
    w.score += mat.score;
    return link;
  }

  w.addBeam = (x0, y0, x1, y1) => addLink('beam', x0, y0, x1, y1);
  w.addGirder = (x0, y0, x1, y1) => addLink('girder', x0, y0, x1, y1);
  w.addRope = (x0, y0, x1, y1) => addLink('rope', x0, y0, x1, y1);

  w.addWheel = (x, y) => {
    const p = makePoint(x, y, { m: 8, r: 24, kind: 'wheel', motor: true });
    w.pts.push(p);
    w.score += SCORE.wheel;
    return w.pts.length - 1;
  };

  w.addBalloon = (x, y) => {
    // 先找系点，再建气球点：否则最近点就是气球自己，会系到自己身上。
    const anchor = nearestPoint(x, y + 60, 260);
    const idx = w.pts.length;
    w.pts.push(makePoint(x, y, { m: 6, r: 16, kind: 'balloon', lift: true }));
    if (anchor >= 0) {
      const a = w.pts[anchor];
      const rest = dist(x, y, a.x, a.y);
      w.links.push({ a: anchor, b: idx, rest, kind: 'rope', broken: false, strain: 0 });
    }
    w.score += SCORE.balloon;
    return idx;
  };

  w.addBall = (x, y) => {
    w.pts.push(makePoint(x, y, { m: 12, r: 18, kind: 'ball' }));
    w.score += SCORE.ball;
    return w.pts.length - 1;
  };

  w.addCrate = (x, y) => {
    w.pts.push(makePoint(x, y, { m: 4, r: 20, kind: 'crate' }));
    w.score += SCORE.crate;
    return w.pts.length - 1;
  };

  w.addBomb = (x, y) => {
    // 炸药钉住：不钉会被铁球撞进河里沉掉，引信到期静默消失。
    w.pts.push(makePoint(x, y, { m: 4, r: 14, kind: 'bomb', pin: true, fuse: 0.9 }));
    return w.pts.length - 1;
  };

  w.eraseAt = (x, y) => {
    // 先找最近的线：只断这一根线，节点留着，塔不会逐段塌。
    // 小车自己的连杆不拆，小车也拆不掉，跨谷关永远有解。
    const inCart = (i) => w.cart.includes(i);
    let best = null;
    let bestD = 14;
    for (const l of w.links) {
      if (l.broken) continue;
      if (inCart(l.a) && inCart(l.b)) continue;
      const a = w.pts[l.a];
      const b = w.pts[l.b];
      if (!a || !b || a.dead || b.dead) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      let t = len2 === 0 ? 0 : ((x - a.x) * dx + (y - a.y) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const d = dist(x, y, a.x + t * dx, a.y + t * dy);
      if (d < bestD) { bestD = d; best = l; }
    }
    if (best) {
      best.broken = true;
      // 拆掉玩家搭的线，把它的分数退回去，不然搭了拆、拆了搭能刷分
      if (best.scored) w.score = Math.max(0, w.score - (MAT[best.kind]?.score || 0));
      w.burst(x, y, 8, '#9a8a7a');
      return true;
    }
    const p = nearestPoint(x, y, 30);
    if (p >= 0 && !inCart(p)) {
      w.pts[p].dead = true;
      w.score = Math.max(0, w.score - (SCORE[w.pts[p].kind] || 0));
      for (const l of w.links) {
        if (l.a === p || l.b === p) l.broken = true;
      }
      w.burst(x, y, 8, '#9a8a7a');
      return true;
    }
    return false;
  };

  w.spawnCart = () => {
    const wl = w.pts.length;
    w.pts.push(makePoint(CART.x - 34, CART.y, { m: 8, r: 24, kind: 'wheel', motor: true }));
    w.pts.push(makePoint(CART.x + 34, CART.y, { m: 8, r: 24, kind: 'wheel', motor: true }));
    const body = w.pts.length;
    w.pts.push(makePoint(CART.x, CART.y - 30, { m: 6, r: 14, kind: 'cart' }));
    const beam = (a, b) => {
      const rest = dist(w.pts[a].x, w.pts[a].y, w.pts[b].x, w.pts[b].y);
      w.links.push({ a, b, rest, kind: 'beam', broken: false, strain: 0 });
    };
    beam(wl, body);
    beam(wl + 1, body);
    beam(wl, wl + 1);
    w.cart = [wl, wl + 1, body];
    return w.cart;
  };

  // 桁架桥：桥面沿石墩顶 y=560，中间三段加三角桁架，本身很结实。
  w.buildStarter = () => {
    const deckX = [452, 520, 580, 640, 700, 760, 828];
    const deck = deckX.map((x) => placeNode(x, 560));
    for (let i = 0; i < deck.length - 1; i++) {
      const a = w.pts[deck[i]];
      const b = w.pts[deck[i + 1]];
      const rest = dist(a.x, a.y, b.x, b.y);
      w.links.push({ a: deck[i], b: deck[i + 1], rest, kind: 'beam', broken: false, strain: 0 });
    }
    const topX = [580, 640, 700];
    const top = topX.map((x) => placeNode(x, 496));
    for (let i = 0; i < top.length - 1; i++) {
      const a = w.pts[top[i]];
      const b = w.pts[top[i + 1]];
      w.links.push({ a: top[i], b: top[i + 1], rest: dist(a.x, a.y, b.x, b.y), kind: 'beam', broken: false, strain: 0 });
    }
    const diag = [[1, 0], [2, 0], [2, 1], [3, 1], [3, 2], [4, 2]];
    for (const [di, ti] of diag) {
      const a = w.pts[deck[di]];
      const b = w.pts[top[ti]];
      w.links.push({ a: deck[di], b: top[ti], rest: dist(a.x, a.y, b.x, b.y), kind: 'beam', broken: false, strain: 0 });
    }
  };

  w.burst = (x, y, n, color) => {
    for (let i = 0; i < n; i++) {
      w.particles.push({
        x, y,
        vx: w.rng.range(-160, 160),
        vy: w.rng.range(-220, 40),
        life: w.rng.range(0.4, 0.9),
        max: 0.9,
        color,
        size: w.rng.range(2, 5),
      });
    }
  };

  w.flash = (x, y) => {
    w.flashes.push({ x, y, life: 0.25, max: 0.25 });
  };

  w.takeSnapshot = () => JSON.stringify({
    pts: w.pts, links: w.links, score: w.score, stars: w.stars, won: w.won,
    wonSet: [...w.wonSet],
  });

  w.restoreSnapshot = (json) => {
    const s = JSON.parse(json);
    w.pts = s.pts;
    w.links = s.links;
    w.score = s.score;
    w.stars = s.stars;
    w.won = s.won;
    w.wonSet = new Set(s.wonSet || []);
    w.particles = [];
    w.flashes = [];
    // 恢复后小车的索引可能变了：按 kind 重新找
    w.cart = [];
    w.pts.forEach((p, i) => { if (p.kind === 'wheel' || p.kind === 'cart') w.cart.push(i); });
  };

  w.clearAll = () => {
    w.pts = [];
    w.links = [];
    w.particles = [];
    w.flashes = [];
    w.score = 0;
    w.stars = 0;
    w.won = false;
    w.wonSet = new Set();
    w.cart = [];
    w.spawnCart();
    // 摘星关里小车马达本来就是关的，清掉重建后也要保持关着
    if (w.challenge === 1) {
      for (const i of w.cart) { const p = w.pts[i]; if (p && p.kind === 'wheel') p.motor = false; }
    }
  };

  // 切换挑战：摘星关关掉小车马达，否则它一跑就自己开进河里，
  // 还会撞上建在出生点的塔。跨越/沙盒保持马达开着。
  w.setChallenge = (i) => {
    w.challenge = i;
    w.won = false;
    const motorOn = i !== 1;
    for (const ci of w.cart) {
      const p = w.pts[ci];
      if (p && p.kind === 'wheel') p.motor = motorOn;
    }
  };

  w.checkWin = () => {
    const ch = CHALLENGES[w.challenge];
    if (w.wonSet.has(ch.id)) return false;
    let done = false;
    if (ch.id === 'cross') {
      done = w.cart.some((i) => {
        const p = w.pts[i];
        return p && !p.dead && p.x > WIN_X && p.y < WIN_Y;
      });
    } else if (ch.id === 'star') {
      // 碰星的点必须沿着没断的线一路连回钉在地面/石墩上的点：
      // 气球吊木箱、抓取拖个孤立节点去碰星，都不算。
      const adj = new Map();
      for (const l of w.links) {
        if (l.broken) continue;
        if (!adj.has(l.a)) adj.set(l.a, []);
        if (!adj.has(l.b)) adj.set(l.b, []);
        adj.get(l.a).push(l.b);
        adj.get(l.b).push(l.a);
      }
      const grounded = new Set();
      const stack = [];
      w.pts.forEach((p, i) => {
        if (!p.dead && p.pin) { grounded.add(i); stack.push(i); }
      });
      while (stack.length) {
        const i = stack.pop();
        for (const j of adj.get(i) || []) {
          if (!grounded.has(j)) { grounded.add(j); stack.push(j); }
        }
      }
      done = w.pts.some((p, i) => {
        if (p.dead || p.kind === 'balloon' || !grounded.has(i)) return false;
        return dist(p.x, p.y, STAR.x, STAR.y) < STAR.r + 12;
      });
    }
    if (done) {
      w.wonSet.add(ch.id);
      w.won = true;
      w.stars += 1;
      w.score += SCORE.win;
      w.flash(STAR.x, STAR.y);
      w.burst(STAR.x, STAR.y, 40, '#ffd94d');
      w.onSound?.('win');
      // 过关就停住：不然小车会继续往前冲，从 60px 高的石墩上翻下去。
      w.running = false;
    }
    return done;
  };

  w.step = (dt) => {
    w.time += dt;
    // 暂停时不跑物理，只更新粒子与闪光。
    const events = w.running
      ? stepWorld(w.pts, w.links, dt, { running: w.running, wind: w.wind })
      : [];
    for (const e of events) {
      if (e.type === 'break') {
        w.burst(e.x, e.y, 10, e.kind === 'rope' ? '#c9a06a' : '#8a6a45');
        w.onSound?.('crack');
      } else if (e.type === 'splash') {
        w.burst(e.x, e.y, 12, '#7ec8e3');
        w.onSound?.('splash');
      } else if (e.type === 'boom') {
        w.burst(e.x, e.y, 46, '#ff9a3d');
        w.burst(e.x, e.y, 24, '#5a5a5a');
        w.flash(e.x, e.y);
        w.onSound?.('boom');
      }
    }
    // 清掉断线（死点保留在数组里，索引不动）
    w.links = w.links.filter((l) => !l.broken);
    // 粒子与闪光
    for (const pt of w.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 500 * dt;
    }
    w.particles = w.particles.filter((pt) => pt.life > 0);
    for (const f of w.flashes) f.life -= dt;
    w.flashes = w.flashes.filter((f) => f.life > 0);
    if (w.running) w.checkWin();
  };

  w.placePoint = (idx, x, y) => {
    const p = w.pts[idx];
    // 钉住的点拖不动：抓取不能把梁的端点从石墩/地面上拽走。
    if (p && !p.pin) movePoint(p, x, y);
  };

  w.detonate = (x, y) => {
    const events = [];
    explodeAt(w.pts, w.links, x, y, events);
    for (const e of events) {
      if (e.type === 'boom') {
        w.burst(x, y, 46, '#ff9a3d');
        w.flash(x, y);
        w.onSound?.('boom');
      }
    }
    w.links = w.links.filter((l) => !l.broken);
  };

  w.spawnCart();
  return w;
}
