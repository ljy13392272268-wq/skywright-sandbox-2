// 启动、主循环、标题/游玩两屏、工具栏动作、抓取、最佳分、摆拍模式。
// 固定步长循环；暂停时只画不跑物理，空格或运行才跑。

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
// Retina/1080p 发虚：backing store 按 devicePixelRatio 放大；
// 画布 CSS 宽上限锁 1280px（见 index.html），不再被 1.5 倍拉伸。
const dpr = Math.min(window.devicePixelRatio || 1, 2);
canvas.width = VIEW_W * dpr;
canvas.height = VIEW_H * dpr;
ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
const statusEl = document.getElementById('status');
// 状态文案双份：DOM #status 留给读屏（aria-live），statusText 画在画布
// HUD 上给玩家看——#status 是 1×1px 视觉隐藏元素，“不能穿过小车”
// 只写进去玩家根本看不到，梁松手就没了还不知道为什么。
let statusText = '';

function setStatus(text) {
  statusText = text;
  if (statusEl) statusEl.textContent = text;
}

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || 7);

const world = createWorld(seed);
const sfx = createSfx();
world.onSound = (name) => { if (sfx[name]) sfx[name](); };
world.onWin = () => setStatus('已过关');

let title = !shotName;
let tool = 0;
let drag = null;
let grabIdx = -1;
let snapshot = null;
// 脏标记：上次拍快照之后搭的东西改过没有。只在改过之后才重拍快照——
// 赢完直接按空格再按 R，本该回到跑前搭建；以前每次 startRun 都重拍，
// R 恢复的是已过关的状态，车还在对岸。
let dirty = true;
let best = Number(localStorage.getItem(BEST_KEY) || 0);
let frames = 0;

function toolKind() {
  return TOOLS[tool].id;
}

function startRun() {
  if (world.running) return;
  if (dirty || !snapshot) {
    snapshot = world.takeSnapshot();
    dirty = false;
  }
  world.running = true;
  setStatus('运行中');
}

function pauseRun() {
  world.running = false;
  setStatus('已暂停');
}

wireInput(canvas, {
  down(p) {
    sfx.ensure();
    if (title) {
      // 标题页点工具栏，顺手选中那个工具，不只是关掉标题。
      const ti0 = toolIndexAt(p.x, p.y);
      if (ti0 >= 0) tool = ti0;
      title = false;
      sfx.click();
      setStatus('开始搭建');
      return;
    }
    const ti = toolIndexAt(p.x, p.y);
    if (ti >= 0) {
      tool = ti;
      sfx.click();
      return;
    }
    // 右上角的一排按钮：运行/暂停、切换关卡、恢复、清空，全都能点；
    // 已暂停横幅点一下继续跑。
    const inRect = (r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    const rb = runButtonRect();
    if (inRect(rb)) {
      if (world.running) pauseRun();
      else startRun();
      sfx.click();
      return;
    }
    if (inRect(challengeButtonRect())) {
      world.running = false;
      const cleared = world.setChallenge((world.challenge + 1) % 3);
      snapshot = null;
      dirty = true;
      setStatus(cleared ? '落点被建筑挡住，已清空建筑' : '开始搭建');
      sfx.click();
      return;
    }
    if (inRect(restoreButtonRect())) {
      if (snapshot) {
        world.restoreSnapshot(snapshot);
        world.running = false;
        dirty = false;
        setStatus('已恢复跑前搭建');
      }
      sfx.click();
      return;
    }
    if (inRect(clearButtonRect())) {
      world.clearAll();
      snapshot = null;
      dirty = true;
      world.running = false;
      setStatus('已清空');
      sfx.click();
      return;
    }
    if (!world.running && inRect(pausedBannerRect())) {
      startRun();
      sfx.click();
      return;
    }
    const kind = toolKind();
    if (kind === 'beam' || kind === 'girder' || kind === 'rope') {
      drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
    } else if (kind === 'grab') {
      let bestIdx = -1;
      let bestD = 40;
      world.pts.forEach((pt, i) => {
        if (pt.dead || pt.pin) return;
        // 小车不能抓：拖着车身过河是作弊；自由沙盒里随便玩，不设限。
        if (world.challenge !== 2 && world.cart.includes(i)) return;
        const d = Math.hypot(pt.x - p.x, pt.y - p.y);
        if (d < bestD) { bestD = d; bestIdx = i; }
      });
      grabIdx = bestIdx;
    } else if (kind === 'erase') {
      world.eraseAt(p.x, p.y);
      dirty = true;
    } else if (kind === 'wheel') {
      if (world.addWheel(p.x, p.y)) { dirty = true; sfx.pop(); }
      else setStatus('不能放在小车上');
    } else if (kind === 'balloon') {
      if (world.addBalloon(p.x, p.y)) { dirty = true; sfx.pop(); }
      else setStatus('不能放在小车上');
    } else if (kind === 'ball') {
      if (world.addBall(p.x, p.y)) { dirty = true; sfx.thud(); }
      else setStatus('不能放在小车上');
    } else if (kind === 'crate') {
      if (world.addCrate(p.x, p.y)) { dirty = true; sfx.thud(); }
      else setStatus('不能放在小车上');
    } else if (kind === 'bomb') {
      if (world.addBomb(p.x, p.y)) { dirty = true; sfx.click(); }
      else setStatus('不能放在小车上');
    }
  },
  move(p) {
    if (drag) {
      drag.x1 = p.x;
      drag.y1 = p.y;
    }
    if (grabIdx >= 0) {
      const pt = world.pts[grabIdx];
      if (pt && !pt.pin) {
        // 每步最多拖 24px：一拽几百像素会把梁生生扯断
        const dx = p.x - pt.x;
        const dy = p.y - pt.y;
        const d = Math.hypot(dx, dy);
        const k = d > 24 ? 24 / d : 1;
        world.placePoint(grabIdx, pt.x + dx * k, pt.y + dy * k);
        dirty = true;
      }
    }
  },
  up(p) {
    if (drag) {
      const kind = toolKind();
      const len = Math.hypot(p.x - drag.x0, p.y - drag.y0);
      if (len >= MAT[kind].min) {
        let ok = null;
        if (kind === 'beam') ok = world.addBeam(drag.x0, drag.y0, p.x, p.y);
        else if (kind === 'girder') ok = world.addGirder(drag.x0, drag.y0, p.x, p.y);
        else ok = world.addRope(drag.x0, drag.y0, p.x, p.y);
        if (ok) {
          dirty = true;
          sfx.click();
          // 放成了就把旧的被拦提示清掉，不然“不能穿过小车”一直留在
          // 状态栏里，对读屏用户也是错的。
          setStatus('');
        } else if (world.lastPlaceBlocked === 'cart') {
          // 被拦才提示，按工具说：绳索和钢梁别都写成“梁”。
          setStatus(kind === 'rope' ? '绳索不能穿过小车' : kind === 'girder' ? '钢梁不能穿过小车' : '梁不能穿过小车');
        } else if (world.lastPlaceBlocked === 'upslope') {
          // 第 8 轮 P2-2：上坡梁被拦时别再说“穿过小车”——梁明明没碰到车，
          // 只是往上斜，轮子开上去会被顶飞。
          setStatus(kind === 'rope' ? '绳索不能往上斜' : kind === 'girder' ? '钢梁不能往上斜' : '上坡梁不能贴着小车');
        } else if (world.lastPlaceBlocked === 'steep') {
          setStatus(kind === 'rope' ? '绳索太陡了，不能贴着小车' : kind === 'girder' ? '钢梁太陡了，不能贴着小车' : '梁太陡了，不能贴着小车');
        } else if (world.lastPlaceBlocked === 'toolong') {
          setStatus(kind === 'rope' ? '绳索太长了' : kind === 'girder' ? '钢梁太长了' : '梁太长了');
        } else if (world.lastPlaceBlocked === 'dup') {
          setStatus('这里已经有这根梁了');
        }
      }
      drag = null;
    }
    grabIdx = -1;
  },
  key(key) {
    if (title) {
      if (key === ' ' || key === 'Enter') { title = false; sfx.ensure(); }
      return;
    }
    if (key === ' ') {
      if (world.running) pauseRun();
      else startRun();
    } else if (key === 'r' || key === 'R') {
      if (snapshot) {
        world.restoreSnapshot(snapshot);
        world.running = false;
        dirty = false;
        setStatus('已恢复跑前搭建');
      }
    } else if (key === 'c' || key === 'C') {
      world.clearAll();
      snapshot = null;
      dirty = true;
      world.running = false;
      setStatus('已清空');
    } else if (key === 'w' || key === 'W') {
      world.wind = world.wind === 0 ? 1 : 0;
    } else if (key === 'm' || key === 'M') {
      sfx.muted = !sfx.muted;
    } else if (key === 'Tab') {
      // 和关卡按钮一致：停下、清快照、落点被挡就清建筑。
      world.running = false;
      const cleared = world.setChallenge((world.challenge + 1) % 3);
      snapshot = null;
      dirty = true;
      setStatus(cleared ? '落点被建筑挡住，已清空建筑' : '开始搭建');
    } else {
      const i = TOOLS.findIndex((t) => t.key === key);
      if (i >= 0) tool = i;
    }
  },
});

function dragPreview() {
  if (!drag) return null;
  const kind = toolKind();
  const mat = MAT[kind];
  if (!mat) return null;
  const dx = drag.x1 - drag.x0;
  const dy = drag.y1 - drag.y0;
  const len = Math.hypot(dx, dy);
  // 超长时预览截到最大长度并变红：和真正落下的梁一致，
  // 不再出现“画出来 240、落下来 200”的错觉。
  // 穿小车也被拦时也变红：以前只在超长时变红，穿车被拦还是白线，
  // 松手梁不出现、屏幕又没文字，玩家不知道为什么。
  let x1 = drag.x1;
  let y1 = drag.y1;
  let ok = len >= mat.min;
  if (len > mat.max) {
    const k = mat.max / len;
    x1 = drag.x0 + dx * k;
    y1 = drag.y0 + dy * k;
    ok = false;
  }
  if (ok && world.testPlace(kind, drag.x0, drag.y0, x1, y1)) ok = false;
  return { x0: drag.x0, y0: drag.y0, x1, y1, ok };
}

// ---- 摆拍模式：搭好场景、渲染两次，然后报 __shotReady ----
if (shotName) {
  title = false;
  runShot(world, shotName);
  draw(ctx, world, { tool, drag: null, title: false, running: false, best, shot: true });
  draw(ctx, world, { tool, drag: null, title: false, running: false, best, shot: true });
  window.__shotReady = true;
}

window.__skywright = {
  world,
  get tool() { return tool; },
  set tool(v) { tool = v; },
  startRun,
  pauseRun,
  get best() { return best; },
};

// ---- 主循环 ----
let launchedNotified = false;
let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  // 摆拍模式不推进时间：场景定格在 runShot 结束那一刻，否则爆炸的
  // 闪光和碎屑在截图前就消散了。
  if (!shotName) {
    acc += dt;
    while (acc >= STEP) {
      world.step(STEP);
      acc -= STEP;
    }
    // 发射门是隐藏规则（第 8 轮 P2-3）：车被弹飞后过关不算，
    // 得在状态栏告诉玩家，否则车到了对岸不判赢像漏判。
    // 只在跨越关卡报：摘星/沙盒里弹飞不影响判赢。
    if (world.challenge === 0 && world.launched && !launchedNotified) {
      setStatus('小车被弹飞，本局不计');
      launchedNotified = true;
    } else if (!world.launched) {
      launchedNotified = false;
    }
  }
  if (world.won && world.score > best) {
    best = world.score;
    localStorage.setItem(BEST_KEY, String(best));
  }
  draw(ctx, world, {
    tool,
    drag: dragPreview(),
    title,
    running: world.running,
    best,
    shot: !!shotName,
    hasRun: snapshot !== null,
    status: statusText,
  });
  frames++;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

