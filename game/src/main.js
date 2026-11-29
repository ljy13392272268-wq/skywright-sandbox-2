// 启动、主循环、标题/游玩两屏、工具栏动作、抓取、最佳分、摆拍模式。
// 固定步长循环；暂停时只画不跑物理，空格或运行才跑。

import { STEP, VIEW_W, VIEW_H, BEST_KEY, TOOLS, MAT } from './config.js';
import { createWorld } from './world.js';
import { draw, toolIndexAt, runButtonRect } from './render.js';
import { wireInput } from './input.js';
import { createSfx } from './sound.js';
import { runShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || 7);

const world = createWorld(seed);
const sfx = createSfx();
world.onSound = (name) => { if (sfx[name]) sfx[name](); };

let title = !shotName;
let tool = 0;
let drag = null;
let grabIdx = -1;
let snapshot = null;
let best = Number(localStorage.getItem(BEST_KEY) || 0);
let frames = 0;

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

function toolKind() {
  return TOOLS[tool].id;
}

function startRun() {
  if (world.running) return;
  snapshot = world.takeSnapshot();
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
    // 真的运行/暂停按钮：不用键盘也能点（P0-5，画布里画的，不是文案）
    const rb = runButtonRect();
    if (p.x >= rb.x && p.x <= rb.x + rb.w && p.y >= rb.y && p.y <= rb.y + rb.h) {
      if (world.running) pauseRun();
      else startRun();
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
        const d = Math.hypot(pt.x - p.x, pt.y - p.y);
        if (d < bestD) { bestD = d; bestIdx = i; }
      });
      grabIdx = bestIdx;
    } else if (kind === 'erase') {
      world.eraseAt(p.x, p.y);
    } else if (kind === 'wheel') {
      world.addWheel(p.x, p.y);
      sfx.pop();
    } else if (kind === 'balloon') {
      world.addBalloon(p.x, p.y);
      sfx.pop();
    } else if (kind === 'ball') {
      world.addBall(p.x, p.y);
      sfx.thud();
    } else if (kind === 'crate') {
      world.addCrate(p.x, p.y);
      sfx.thud();
    } else if (kind === 'bomb') {
      world.addBomb(p.x, p.y);
      sfx.click();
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
      }
    }
  },
  up(p) {
    if (drag) {
      const kind = toolKind();
      const len = Math.hypot(p.x - drag.x0, p.y - drag.y0);
      if (len >= MAT[kind].min) {
        if (kind === 'beam') world.addBeam(drag.x0, drag.y0, p.x, p.y);
        else if (kind === 'girder') world.addGirder(drag.x0, drag.y0, p.x, p.y);
        else world.addRope(drag.x0, drag.y0, p.x, p.y);
        sfx.click();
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
        setStatus('已恢复跑前搭建');
      }
    } else if (key === 'c' || key === 'C') {
      world.clearAll();
      snapshot = null;
      world.running = false;
    } else if (key === 'w' || key === 'W') {
      world.wind = world.wind === 0 ? 1 : 0;
    } else if (key === 'm' || key === 'M') {
      sfx.muted = !sfx.muted;
    } else if (key === 'Tab') {
      world.setChallenge((world.challenge + 1) % 3);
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
  let x1 = drag.x1;
  let y1 = drag.y1;
  let ok = len >= mat.min;
  if (len > mat.max) {
    const k = mat.max / len;
    x1 = drag.x0 + dx * k;
    y1 = drag.y0 + dy * k;
    ok = false;
  }
  return { x0: drag.x0, y0: drag.y0, x1, y1, ok };
}

// ---- 摆拍模式：搭好场景、渲染两次，然后报 __shotReady ----
if (shotName) {
  title = false;
  runShot(world, shotName);
  draw(ctx, world, { tool, drag: null, title: false, running: false, best });
  draw(ctx, world, { tool, drag: null, title: false, running: false, best });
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
  });
  frames++;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

void VIEW_W;
void VIEW_H;
