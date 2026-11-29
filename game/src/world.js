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
    // 弹飞标记：小车单帧位移超过 25px（正常开 7px/帧、气球飞约 5–10、
    // 炸药冲量约 6，竖梁泵速 53–136）就是被梁端顶出去的，这局不能
    // 再判跨谷赢；R 恢复、切关、清空时清零。只拦赢，不拦跑。
    launched: false,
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

  // 找吸附点：只找、不建。放梁先算“落梁”再建点，被拦时不留 ghost 节点。
  function findSnap(x, y) {
    let best = -1;
    let bestD = SNAP;
    w.pts.forEach((p, i) => {
      if (p.dead || p.kind !== 'node') return;
      const d = dist(x, y, p.x, p.y);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  // 点到线段的距离 + 投影参数 t（0=起点，1=终点，钳在 [0,1] 内）。
  function segInfo(px, py, x0, y0, x1, y1) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : ((px - x0) * dx + (py - y0) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return { d: Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy)), t };
  }

  // 试放一根线（不建点、不建线）：返回 null=能放，'cart'=穿小车，
  // 'toolong'=超材料上限，'dup'=已有一根同样的线。拖拽预览和放梁共用。
  w.testPlace = (kind, x0, y0, x1, y1) => {
    const mat = MAT[kind];
    if (!mat) return 'toolong';
    let dx = x1 - x0;
    let dy = y1 - y0;
    let len = Math.hypot(dx, dy);
    if (len < mat.min) return 'toolong';
    if (len > mat.max) {
      const k = mat.max / len;
      dx *= k; dy *= k;
      x1 = x0 + dx; y1 = y0 + dy;
      len = mat.max;
    }
    const ai = findSnap(x0, y0);
    const bi = findSnap(x1, y1);
    if (ai >= 0 && ai === bi) return 'dup';
    const ax = ai >= 0 ? w.pts[ai].x : x0;
    const ay = ai >= 0 ? w.pts[ai].y : y0;
    const bx = bi >= 0 ? w.pts[bi].x : x1;
    const by = bi >= 0 ? w.pts[bi].y : y1;
    const slen = dist(ax, ay, bx, by);
    // 梁不能穿过小车：按吸附后的实际落梁算。碰撞有效半径是 r+2，
    // 所以 24–26px 这一圈“能放进去、一放就重叠”：梁端顶着轮子，
    // 每帧把轮子推出 2px，车连杆把它转成整车速度弹飞。
    // 但托住轮子的梁例外：轮子压在梁面上，推出方向基本朝上、
    // 重力正好抵住，不会弹飞；桥面梁贴着轮底走（距轮心 24px =
    // 半径，相切）就是这种，下垂的绳桥也是这种。没有这个豁免，
    // 阈值提到 r+2 会把桥面梁和绳桥一起拦掉。
    // 豁免要同时满足两条：推出方向基本朝上（横向分量 ≤40%），
    // 且梁不是竖墙、向右不抬头（平梁和下坡梁是路，轮子压在上面；
    // 竖梁是墙、上坡梁是坡，轮子开过去会撞上弹飞）。
    for (const ci of w.cart) {
      const p = w.pts[ci];
      if (!p) continue;
      const { d, t } = segInfo(p.x, p.y, ax, ay, bx, by);
      if (d >= p.r + 2 || d === 0) {
        if (d < p.r + 2) return 'cart';
        continue;
      }
      const cx = ax + t * (bx - ax);
      const cy = ay + t * (by - ay);
      const vx = p.x - cx;
      const vy = p.y - cy;
      const mostlyUp = Math.abs(vx) <= 0.4 * d && vy < 0;
      let bdx = bx - ax, bdy = by - ay;
      const blen = Math.max(slen, 1);
      let road = false;
      // 路还得够平（与水平夹角 ≤30°）：75° 的竖梁哪怕向下斜，
      // 侧面仍是一堵墙，轮子开过去照样撞上弹飞。
      if (Math.abs(bdx) >= 0.1 * blen && Math.abs(bdy) <= 0.5 * blen) {
        if (bdx < 0) { bdx = -bdx; bdy = -bdy; }
        road = bdy >= -0.25 * blen;
      }
      if (mostlyUp && road) continue;
      return 'cart';
    }
    if (ai >= 0 && bi >= 0) {
      for (const l of w.links) {
        if (!l.broken && ((l.a === ai && l.b === bi) || (l.a === bi && l.b === ai))) return 'dup';
      }
    }
    // 静长按吸附后的实际端点距离算；超过材料上限的也不生成——
    // 吸附会把梁拉长，拉长到 240 的木梁（上限 200）本就不该存在，
    // 之前是靠 20% 预应变第一帧扯断才“挡住”，副作用一修规则也没了。
    const rest = dist(ax, ay, bx, by);
    if (rest > mat.max) return 'toolong';
    return null;
  };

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
    }
    // 先试放：被拦（穿车/超长）时一个点也不建，不留 ghost 节点。
    const block = w.testPlace(kind, x0, y0, x1, y1);
    if (block === 'cart' || block === 'toolong') {
      w.lastPlaceBlocked = block;
      return null;
    }
    if (block) return null;
    const a = placeNode(x0, y0);
    const b = placeNode(x1, y1);
    if (a === b) return null;
    const rest = dist(w.pts[a].x, w.pts[a].y, w.pts[b].x, w.pts[b].y);
    const link = { a, b, rest, kind, broken: false, strain: 0, scored: true };
    w.links.push(link);
    w.score += mat.score;
    return link;
  }

  w.addBeam = (x0, y0, x1, y1) => addLink('beam', x0, y0, x1, y1);
  w.addGirder = (x0, y0, x1, y1) => addLink('girder', x0, y0, x1, y1);
  w.addRope = (x0, y0, x1, y1) => addLink('rope', x0, y0, x1, y1);

  // 实心件不能贴着小车放：重叠的点首帧会被顶出几十像素（炸药 37、
  // 木箱 37、车轮 32、铁球 26），和 P0 竖梁是同一类根因（放/跑半径
  // 不一致）。放之前先查重叠，贴着就拒绝，不建点、不加分。
  function overlapsCart(x, y, r) {
    for (const ci of w.cart) {
      const p = w.pts[ci];
      if (!p) continue;
      if (dist(x, y, p.x, p.y) < r + p.r) return true;
    }
    return false;
  }

  w.addWheel = (x, y) => {
    if (overlapsCart(x, y, 24)) return null;
    const p = makePoint(x, y, { m: 8, r: 24, kind: 'wheel', motor: true });
    w.pts.push(p);
    w.score += SCORE.wheel;
    return w.pts.length - 1;
  };

  w.addBalloon = (x, y) => {
    if (overlapsCart(x, y, 16)) return null;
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
    if (overlapsCart(x, y, 18)) return null;
    w.pts.push(makePoint(x, y, { m: 12, r: 18, kind: 'ball' }));
    w.score += SCORE.ball;
    return w.pts.length - 1;
  };

  w.addCrate = (x, y) => {
    if (overlapsCart(x, y, 20)) return null;
    w.pts.push(makePoint(x, y, { m: 4, r: 20, kind: 'crate' }));
    w.score += SCORE.crate;
    return w.pts.length - 1;
  };

  w.addBomb = (x, y) => {
    if (overlapsCart(x, y, 14)) return null;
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
    // 桁架上弦右移一格：原来第一根斜撑 (520,560)->(580,496) 距默认右轮心
    // 只有 16.41px，玩家手搭会被“不能穿过小车”拦住，封面 17 根 link
    // 玩家只能搭出 16 根；x=580 的立杆还把车挡在 x≈554。现在第一根
    // 斜撑 (580,560)->(640,496) 距右轮 64.6px，立杆也移到 x=640，
    // 桁架照样 14 根 link（+ 小车 3 根 = 17），玩家能原样搭出来。
    const topX = [640, 700, 760];
    const top = topX.map((x) => placeNode(x, 496));
    for (let i = 0; i < top.length - 1; i++) {
      const a = w.pts[top[i]];
      const b = w.pts[top[i + 1]];
      w.links.push({ a: top[i], b: top[i + 1], rest: dist(a.x, a.y, b.x, b.y), kind: 'girder', broken: false, strain: 0 });
    }
    const diag = [[2, 0], [3, 0], [3, 1], [4, 1], [4, 2], [5, 2]];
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
    launched: w.launched,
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
    w.launched = !!s.launched;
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
    w.launched = false;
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
    w.launched = false;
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
      // 弹飞的车也不算：被梁端顶到 25px/帧以上飞过去的，落地了也不补判。
      done = !w.launched && w.cart.length === 3 && w.cart.every((i) => {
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
    // 跑前记下小车位置：单帧位移超过 25px 就是被顶飞了（正常开 7px/帧）。
    const before = w.running ? w.cart.map((i) => [w.pts[i].x, w.pts[i].y]) : null;
    // 暂停时不跑物理，只更新粒子与闪光。
    const events = w.running
      ? stepWorld(w.pts, w.links, dt, { running: w.running, wind: w.wind })
      : [];
    if (before) {
      let m = 0;
      for (let k = 0; k < w.cart.length; k++) {
        const p = w.pts[w.cart[k]];
        if (!p) continue;
        m = Math.max(m, Math.hypot(p.x - before[k][0], p.y - before[k][1]));
      }
      if (m > 25) w.launched = true;
    }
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
