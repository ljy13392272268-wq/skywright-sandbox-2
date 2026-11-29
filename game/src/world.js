// 世界状态：点、线、粒子、分数、胜负。物理步进在 physics.js，
// 这里管“搭什么、怎么算分、什么时候算赢”。


function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// 点到线段的距离：放梁时判断梁有没有穿过小车用。
function segDist(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x0) * dx + (py - y0) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}

function createWorld(seed = 7) {
  const w = {
    pts: [],
    links: [],
    particles: [],
    flashes: [],
    score: 0,
    stars: 0,
    won: false,
    starTouch: 0,
    onWin: null,
    wonSet: new Set(),
    challenge: 0,
    running: false,
    wind: 0,
    time: 0,
    rng: makeRng(seed),
    cart: [],
    snap: null,
    lastPlaceBlocked: null,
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
    w.lastPlaceBlocked = null;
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
    // 梁不能穿过小车：按吸附后的实际落梁算（拦截不能只算拖拽线，
    // placeNode 吸附发生在之后，画线 18px 放行、落梁可能只剩 5.3px）。
    // 距任一小车点中心小于它的半径就拒绝：碰撞有效半径是 r+2，
    // 梁插进轮子里（< r）每帧顶出十几像素，车连杆会把它转成整车
    // 速度弹飞；只拦半个半径（12px）不够，12–26px 这一圈全是
    // “能放进去、一放就重叠”。桥面梁贴着轮底走（距轮心 24px = 半径，
    // 相切），不受影响。死车也不跳过。
    const ax = w.pts[a].x, ay = w.pts[a].y, bx = w.pts[b].x, by = w.pts[b].y;
    for (const ci of w.cart) {
      const p = w.pts[ci];
      if (!p) continue;
      if (segDist(p.x, p.y, ax, ay, bx, by) < p.r) {
        w.lastPlaceBlocked = 'cart';
        return null;
      }
    }
    // 同一对点之间不重复建线
    for (const l of w.links) {
      if (!l.broken && ((l.a === a && l.b === b) || (l.a === b && l.b === a))) return null;
    }
    // 静长按吸附后的实际端点距离算；超过材料上限的也不生成——
    // 吸附会把梁拉长，拉长到 240 的木梁（上限 200）本就不该存在，
    // 之前是靠 20% 预应变第一帧扯断才“挡住”，副作用一修规则也没了。
    const rest = dist(ax, ay, bx, by);
    if (rest > mat.max) {
      w.lastPlaceBlocked = 'toolong';
      return null;
    }
    const link = { a, b, rest, kind, broken: false, strain: 0, scored: true };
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
    // 找线半径 24px：点偏一点也先断线，不会误删节点。
    // 小车自己的连杆不拆，小车也拆不掉，跨谷关永远有解。
    const inCart = (i) => w.cart.includes(i);
    let best = null;
    let bestD = 24;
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
    // 删点只删“孤点”：还有没断的线连着的节点不许删，
    // 点偏 20px 也只会断一根线，塔不会被一点击塌。
    const p = nearestPoint(x, y, 30);
    if (p >= 0 && !inCart(p)) {
      const hasLink = w.links.some((l) => !l.broken && (l.a === p || l.b === p));
      if (!hasLink) {
        w.pts[p].dead = true;
        w.score = Math.max(0, w.score - (SCORE[w.pts[p].kind] || 0));
        w.burst(x, y, 8, '#9a8a7a');
        return true;
      }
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
      // 小车连杆不断裂应变 CART_SNAP（100，基本拉不断）：小车是刚性车体，
      // 连杆只会被炸药炸断。0.3 不够：气球持续吊着车身，迟早拉到 30% 扯断。
      w.links.push({ a, b, rest, kind: 'beam', broken: false, strain: 0, snap: CART_SNAP });
    };
    beam(wl, body);
    beam(wl + 1, body);
    beam(wl, wl + 1);
    w.cart = [wl, wl + 1, body];
    return w.cart;
  };

  // 桁架桥：桥面沿石墩顶 y=560，中间三段加三角桁架，本身很结实。
  // 用钢梁不用木梁：木梁断裂应变 0.14，桥面被小车压得下挠 11px 就把竖撑
  // 拉到 17% 扯断，封面第一帧就断线；钢梁 0.30 才站得住。
  w.buildStarter = () => {
    const deckX = [452, 520, 580, 640, 700, 760, 828];
    const deck = deckX.map((x) => placeNode(x, 560));
    for (let i = 0; i < deck.length - 1; i++) {
      const a = w.pts[deck[i]];
      const b = w.pts[deck[i + 1]];
      const rest = dist(a.x, a.y, b.x, b.y);
      w.links.push({ a: deck[i], b: deck[i + 1], rest, kind: 'girder', broken: false, strain: 0 });
    }
    const topX = [580, 640, 700];
    const top = topX.map((x) => placeNode(x, 496));
    for (let i = 0; i < top.length - 1; i++) {
      const a = w.pts[top[i]];
      const b = w.pts[top[i + 1]];
      w.links.push({ a: top[i], b: top[i + 1], rest: dist(a.x, a.y, b.x, b.y), kind: 'girder', broken: false, strain: 0 });
    }
    const diag = [[1, 0], [2, 0], [2, 1], [3, 1], [3, 2], [4, 2]];
    for (const [di, ti] of diag) {
      const a = w.pts[deck[di]];
      const b = w.pts[top[ti]];
      w.links.push({ a: deck[di], b: top[ti], rest: dist(a.x, a.y, b.x, b.y), kind: 'girder', broken: false, strain: 0 });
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
    wonSet: [...w.wonSet], cart: [...w.cart], challenge: w.challenge,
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
    w.starTouch = 0;
    // 小车索引存在快照里，直接恢复：按 kind 反推会把玩家自己放的
    // 车轮也算进小车，右岸放个轮子按 R 就能骗过关。
    w.cart = [...(s.cart || [])];
    if (typeof s.challenge === 'number') w.challenge = s.challenge;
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
    w.starTouch = 0;
    w.cart = [];
    w.spawnCart();
    // 摘星关里小车马达本来就是关的，清掉重建后也要保持关着；
    // 小车也得回左墩旁的地面上，别占着塔基。
    if (w.challenge === 1) {
      for (const i of w.cart) { const p = w.pts[i]; if (p && p.kind === 'wheel') p.motor = false; }
      w.placePoint(w.cart[0], 380, 596);
      w.placePoint(w.cart[1], 448, 596);
      w.placePoint(w.cart[2], 414, 566);
    }
  };

  // 只清玩家搭的建筑（小车和它自己的三根连杆留着），分数按拆除的规则退回去。
  // 切关时落点被建筑挡住就用它：不然小车会被搬进塔基里，一运行就散架。
  w.clearBuildings = () => {
    let refund = 0;
    for (const l of w.links) {
      if (l.broken) continue;
      if (w.cart.includes(l.a) && w.cart.includes(l.b)) continue;
      if (l.scored) refund += MAT[l.kind]?.score || 0;
    }
    for (let i = 0; i < w.pts.length; i++) {
      const p = w.pts[i];
      if (p.dead || w.cart.includes(i)) continue;
      refund += SCORE[p.kind] || 0;
      p.dead = true;
    }
    // 只留小车自己的三根连杆；系在小车上的气球绳也拆掉（绳那头是气球，不是小车）。
    w.links = w.links.filter((l) => w.cart.includes(l.a) && w.cart.includes(l.b));
    w.score = Math.max(0, w.score - refund);
    w.starTouch = 0;
    return refund;
  };

  // 切关落点检测：小车要挪到的三个位置（两轮 r=24 + 车身 r=14）有没有建筑挡着。
  // 结构节点不参与碰撞，跳过；只看真的会顶住小车的梁（梁穿进轮子身体里才算挡）
  // 和实心零件（车轮、气球、铁球、木箱、炸药）。
  function landingBlocked(positions) {
    for (const [x, y, r] of positions) {
      for (let i = 0; i < w.pts.length; i++) {
        const p = w.pts[i];
        if (p.dead || p.kind === 'node' || w.cart.includes(i)) continue;
        if (Math.hypot(p.x - x, p.y - y) < r + p.r + 4) return true;
      }
      for (const l of w.links) {
        if (l.broken) continue;
        if (w.cart.includes(l.a) && w.cart.includes(l.b)) continue;
        const a = w.pts[l.a];
        const b = w.pts[l.b];
        if (!a || !b || a.dead || b.dead) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len2 = dx * dx + dy * dy;
        let t = len2 === 0 ? 0 : ((x - a.x) * dx + (y - a.y) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        if (Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)) < r) return true;
      }
    }
    return false;
  }

  // 切换挑战：摘星关关掉小车马达，否则它一跑就自己开进河里，
  // 还会撞上建在出生点的塔。跨越/沙盒保持马达开着。
  // 返回 true 表示落点被建筑挡住、已清空建筑再挪车（main.js 用它改状态栏文案）。
  w.setChallenge = (i) => {
    w.challenge = i;
    w.won = false;
    w.starTouch = 0;
    const motorOn = i !== 1;
    for (const ci of w.cart) {
      const p = w.pts[ci];
      if (p && p.kind === 'wheel') p.motor = motorOn;
    }
    // 摘星关的小车挪到左墩旁的地面上（塔基在左墩上，别占着）；
    // 切回来时再挪回墩顶。只在小车还在原位时挪——玩家自己开走的车不动。
    // 挪之前先看落点：塔还立在墩顶上就先清掉建筑，不然小车搬进塔基里一运行就散架。
    const body = w.pts[w.cart[2]];
    let cleared = false;
    // 沉河死掉的小车：复活并直接放回本关的出生点，否则死车卡在河里，
    // 按空格只显示“运行中”不动、按 R 也没反应（快照已清空），只能按 C。
    const cartDead = w.cart.some((ci) => w.pts[ci] && w.pts[ci].dead);
    if (cartDead) {
      for (const ci of w.cart) {
        const p = w.pts[ci];
        if (p) { p.dead = false; p.splashed = false; p.px = p.x; p.py = p.y; }
      }
    }
    if (body) {
      if (i === 1 && (cartDead || Math.hypot(body.x - CART.x, body.y - (CART.y - 30)) < 60)) {
        if (landingBlocked([[380, 596, 24], [448, 596, 24], [414, 566, 14]])) { w.clearBuildings(); cleared = true; }
        w.placePoint(w.cart[0], 380, 596);
        w.placePoint(w.cart[1], 448, 596);
        w.placePoint(w.cart[2], 414, 566);
      } else if (i !== 1 && (cartDead || Math.hypot(body.x - 414, body.y - 566) < 60)) {
        if (landingBlocked([[CART.x - 34, CART.y, 24], [CART.x + 34, CART.y, 24], [CART.x, CART.y - 30, 14]])) { w.clearBuildings(); cleared = true; }
        w.placePoint(w.cart[0], CART.x - 34, CART.y);
        w.placePoint(w.cart[1], CART.x + 34, CART.y);
        w.placePoint(w.cart[2], CART.x, CART.y - 30);
      }
    }
    return cleared;
  };

  w.checkWin = () => {
    const ch = CHALLENGES[w.challenge];
    if (w.wonSet.has(ch.id)) return false;
    let done = false;
    if (ch.id === 'cross') {
      // 三个点（车身 + 两个车轮）都活着、都在画面里（y > 0）、都到了对岸，
      // 才算开过去：只拖一个车身过去不算，车轮散架了也不算，气球把车吊到
      // 画布顶外也不算——之前没有 y 下限，6 只气球能把车吊到 y=-209 判赢。
      done = w.cart.length === 3 && w.cart.every((i) => {
        const p = w.pts[i];
        return p && !p.dead && p.x > WIN_X && p.y < WIN_Y && p.y > 0;
      });
    } else if (ch.id === 'star') {
      // 碰星的点必须是结构节点，沿着没断的木梁/钢梁一路连回钉在地面/
      // 石墩上的节点：炸药是 pin 但不是节点，不算根；绳索不算路；
      // 气球、车轮、木箱都不是节点，碰星也不算。
      // 还要在星星半径内连续保持 36 帧（0.6 秒）：首帧定格、绳索吊上去
      // 的结构撑不到 0.6 秒，塌了就清零重数。
      // 气球吊着的结构不算接地：只排除气球直接系住的锚点（绳索那头），
      // 不排除整个连通块。气球把梁链托住、判定却算“连通到地锚”的作弊
      // 靠的是锚点本身；塔身挂一只气球，真塔照样站得住，不该误杀整座塔。
      // 锚点本身不算接地、接地 BFS 也不经过它，所以锚点吊着的链
      // （锚点就是碰星点，或碰星点唯一回地面的路经过锚点）照样不赢。
      const balloonAnchors = new Set();
      for (const l of w.links) {
        if (l.broken || l.kind !== 'rope') continue;
        const a = w.pts[l.a], b = w.pts[l.b];
        if (!a || !b || a.dead || b.dead) continue;
        if (a.kind === 'balloon') balloonAnchors.add(l.b);
        if (b.kind === 'balloon') balloonAnchors.add(l.a);
      }
      const adj = new Map();
      for (const l of w.links) {
        if (l.broken || (l.kind !== 'beam' && l.kind !== 'girder')) continue;
        if (!adj.has(l.a)) adj.set(l.a, []);
        if (!adj.has(l.b)) adj.set(l.b, []);
        adj.get(l.a).push(l.b);
        adj.get(l.b).push(l.a);
      }
      const grounded = new Set();
      const stack = [];
      w.pts.forEach((p, i) => {
        if (!p.dead && p.pin && p.kind === 'node' && !balloonAnchors.has(i)) { grounded.add(i); stack.push(i); }
      });
      while (stack.length) {
        const i = stack.pop();
        for (const j of adj.get(i) || []) {
          if (!grounded.has(j) && !balloonAnchors.has(j)) { grounded.add(j); stack.push(j); }
        }
      }
      const touch = w.pts.some((p, i) => {
        if (p.dead || p.kind !== 'node' || !grounded.has(i)) return false;
        return dist(p.x, p.y, STAR.x, STAR.y) < STAR.r + 12;
      });
      if (touch) w.starTouch += 1; else w.starTouch = 0;
      done = w.starTouch >= STAR_HOLD_FRAMES;
    }
    if (done) {
      w.wonSet.add(ch.id);
      w.won = true;
      w.stars += 1;
      w.score += SCORE.win;
      w.flash(STAR.x, STAR.y);
      w.burst(STAR.x, STAR.y, 40, '#ffd94d');
      w.onSound?.('win');
      w.onWin?.();
      w.starTouch = 0;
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
