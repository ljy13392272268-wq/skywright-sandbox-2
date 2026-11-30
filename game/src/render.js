// 画布渲染：天空、地面、河、石墩、星星、所有零件、粒子、工具栏、HUD、标题屏。
// 工具栏按钮从 x=158 起，每格 58 宽，标题占前 150px——main.js 用同一个
// toolbarLayout 做点按判定，所以两边必须一致。

function toolbarLayout() {
  return { x: 158, cell: 58, y: 8, h: 48, count: TOOLS.length };
}

function toolIndexAt(x, y) {
  const lay = toolbarLayout();
  if (y < lay.y || y > lay.y + lay.h) return -1;
  const i = Math.floor((x - lay.x) / lay.cell);
  return i >= 0 && i < lay.count ? i : -1;
}

// 右上角一排按钮的位置：main.js 用同一个矩形做点按判定，两边必须一致。
function runButtonRect() {
  return { x: 824, y: 84, w: 140, h: 36 };
}
function challengeButtonRect() {
  return { x: 824, y: 128, w: 140, h: 36 };
}
function restoreButtonRect() {
  return { x: 824, y: 172, w: 140, h: 36 };
}
function clearButtonRect() {
  return { x: 824, y: 216, w: 140, h: 36 };
}
// 已暂停横幅的位置：点一下继续跑。宽 360：380 会和右上角的 ▶ 运行按钮
// 左右重叠 6px，点横幅右端会误触运行按钮。
function pausedBannerRect() {
  return { x: VIEW_W / 2 - 180, y: 84, w: 360, h: 34 };
}

function starPath(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45;
    const a = rot + (i * Math.PI) / 5 - Math.PI / 2;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 新手提示的深色底板：白字直接画在浅色天空上看不清。
function hintPlate(ctx, text, cx, cy) {
  ctx.font = 'bold 15px sans-serif';
  const w = ctx.measureText(text).width + 24;
  ctx.fillStyle = 'rgba(15, 25, 40, 0.55)';
  roundRect(ctx, cx - w / 2, cy - 20, w, 28, 8);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.fillText(text, cx, cy);
  ctx.textAlign = 'left';
}

function draw(ctx, world, ui) {
  // ---- 天空 ----
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, '#7ec3ee');
  sky.addColorStop(0.55, '#a8d8f5');
  sky.addColorStop(1, '#e8f4d8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // 太阳
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath();
  ctx.arc(1120, 90, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 217, 77, 0.35)';
  ctx.beginPath();
  ctx.arc(1120, 90, 58, 0, Math.PI * 2);
  ctx.fill();

  // 云（缓慢漂移）
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  const clouds = [[180, 110], [520, 70], [860, 130], [1080, 180], [300, 190]];
  for (const [bx, by] of clouds) {
    const cx = ((bx + world.time * 9) % 1500) - 110;
    ctx.beginPath();
    ctx.ellipse(cx, by, 62, 20, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 34, by + 6, 44, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 38, by + 7, 40, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 远山
  ctx.fillStyle = '#8fb8a0';
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.lineTo(220, 470);
  ctx.lineTo(430, GROUND_Y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#7aa88f';
  ctx.beginPath();
  ctx.moveTo(880, GROUND_Y);
  ctx.lineTo(1080, 480);
  ctx.lineTo(1280, GROUND_Y);
  ctx.closePath();
  ctx.fill();

  // ---- 地面与河 ----
  ctx.fillStyle = '#7ec850';
  ctx.fillRect(0, GROUND_Y, GAP.a, VIEW_H - GROUND_Y);
  ctx.fillRect(GAP.b, GROUND_Y, VIEW_W - GAP.b, VIEW_H - GROUND_Y);
  ctx.fillStyle = '#5da83a';
  ctx.fillRect(0, GROUND_Y, VIEW_W, 6);
  // 河水
  const water = ctx.createLinearGradient(0, WATER_TOP, 0, VIEW_H);
  water.addColorStop(0, '#4db2e8');
  water.addColorStop(1, '#2a7fc2');
  ctx.fillStyle = water;
  ctx.fillRect(GAP.a, WATER_TOP, GAP.b - GAP.a, VIEW_H - WATER_TOP);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 3; i++) {
    const wx = GAP.a + 30 + i * 70 + Math.sin(world.time * 2 + i * 2) * 8;
    ctx.fillRect(wx, WATER_TOP + 12 + i * 14, 44, 3);
  }

  // 石墩
  for (const post of POSTS) {
    ctx.fillStyle = '#9a9a9a';
    ctx.fillRect(post.x, post.y, post.w, post.h);
    ctx.fillStyle = '#7d7d7d';
    ctx.fillRect(post.x, post.y, post.w, 8);
    ctx.fillStyle = '#b5b5b5';
    ctx.fillRect(post.x + 6, post.y + 16, post.w - 12, 4);
    ctx.fillRect(post.x + 6, post.y + 34, post.w - 12, 4);
  }

  // 星星
  const pulse = 1 + Math.sin(world.time * 3) * 0.08;
  ctx.fillStyle = world.wonSet.has('star') ? '#ffe98a' : '#ffd94d';
  ctx.save();
  ctx.translate(STAR.x, STAR.y);
  ctx.rotate(Math.sin(world.time) * 0.1);
  starPath(ctx, 0, 0, STAR.r * pulse, 0);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255, 190, 40, 0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(STAR.x, STAR.y, STAR.r + 10 + Math.sin(world.time * 3) * 4, 0, Math.PI * 2);
  ctx.stroke();
  // 摘星判定圈：碰星按星心 42px（星星视觉半径 30 + 12）算，桅杆尖离星心
  // 33px 看着在星星轮廓外却算碰到——把 42px 的圈画出来，判定就看得见了。
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(STAR.x, STAR.y, STAR.r + 12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // ---- 约束线 ----
  for (const link of world.links) {
    if (link.broken) continue;
    const a = world.pts[link.a];
    const b = world.pts[link.b];
    if (!a || !b || a.dead || b.dead) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    if (link.kind === 'rope') {
      ctx.strokeStyle = '#c9a06a';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
    } else if (link.kind === 'girder') {
      const strain = Math.min(1, (link.strain || 0) / MAT.girder.snap);
      ctx.strokeStyle = strain > 0.6 ? `rgb(${120 + strain * 135}, ${120 - strain * 60}, ${140 - strain * 80})` : '#5f7d95';
      ctx.lineWidth = 7;
      ctx.setLineDash([]);
    } else {
      // 小车连杆的断裂应变是 link.snap（0.3），不是木梁的 0.14：变色按它自己的算。
      const snap = link.snap ?? MAT.beam.snap;
      const strain = Math.min(1, (link.strain || 0) / snap);
      const r = Math.floor(150 + strain * 105);
      const g = Math.floor(110 - strain * 70);
      ctx.strokeStyle = `rgb(${r}, ${g}, 55)`;
      ctx.lineWidth = 6;
      ctx.setLineDash([]);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // ---- 点 / 零件 ----
  for (const p of world.pts) {
    if (p.dead) continue;
    if (p.kind === 'node') {
      ctx.fillStyle = '#5b4636';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'wheel') {
      ctx.fillStyle = '#333';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ddd';
      ctx.lineWidth = 3;
      const ang = p.x / p.r;
      for (let i = 0; i < 3; i++) {
        const a = ang + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + Math.cos(a) * (p.r - 3), p.y + Math.sin(a) * (p.r - 3));
        ctx.stroke();
      }
      ctx.fillStyle = '#ff5a3c';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'balloon') {
      ctx.fillStyle = '#e84c6f';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 20, 25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.ellipse(p.x - 7, p.y - 9, 6, 9, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8a5a2b';
      ctx.fillRect(p.x - 5, p.y + 24, 10, 8);
    } else if (p.kind === 'ball') {
      ctx.fillStyle = '#4a4f55';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.arc(p.x - 6, p.y - 6, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'crate') {
      ctx.fillStyle = '#b98a4e';
      ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      ctx.strokeStyle = '#7a5a2e';
      ctx.lineWidth = 2;
      ctx.strokeRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      ctx.beginPath();
      ctx.moveTo(p.x - p.r, p.y - p.r);
      ctx.lineTo(p.x + p.r, p.y + p.r);
      ctx.moveTo(p.x + p.r, p.y - p.r);
      ctx.lineTo(p.x - p.r, p.y + p.r);
      ctx.stroke();
    } else if (p.kind === 'bomb') {
      ctx.fillStyle = '#222';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffb13d';
      ctx.lineWidth = 2;
      const flick = p.fuse !== null && p.fuse < 0.9 ? (Math.sin(world.time * 40) > 0 ? 6 : 2) : 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - p.r);
      ctx.lineTo(p.x + 4, p.y - p.r - 8);
      ctx.stroke();
      ctx.fillStyle = '#ffdd55';
      ctx.beginPath();
      ctx.arc(p.x + 4, p.y - p.r - 9, flick, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'cart') {
      ctx.fillStyle = '#2f7fc2';
      roundRect(ctx, p.x - 26, p.y - 12, 52, 22, 6);
      ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.fillRect(p.x - 14, p.y - 20, 28, 9);
    }
  }

  // ---- 粒子与闪光 ----
  for (const pt of world.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.max);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
  for (const f of world.flashes) {
    ctx.globalAlpha = Math.max(0, f.life / f.max) * 0.8;
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(f.x, f.y, 90 * (1 - f.life / f.max) + 20, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // ---- 新手提示：还没过关之前一直画虚线示例 ----
  // 以前是“搭过任何东西就消失”，画错一根梁提示就永久没了；现在直到
  // 首胜才消失，画错了擦掉重画，提示还在。摆拍场景不画（会盖住小车和桥面）。
  // 深色底板 + 深色虚线：白字白线压在浅色天空上看不清。
  if (!ui.title && !ui.running && !ui.drag && !ui.shot) {
    if (!world.wonSet.has('cross') && world.challenge === 0) {
      ctx.strokeStyle = 'rgba(30, 58, 95, 0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(452, 560);
      ctx.lineTo(640, 560);
      ctx.lineTo(760, 560);
      ctx.stroke();
      ctx.setLineDash([]);
      hintPlate(ctx, '拖拽画梁，端点落在石墩或地面上才会钉住', 700, 520);
    } else if (!world.wonSet.has('star') && world.challenge === 1) {
      hintPlate(ctx, '气球不算：搭 3 层塔，再斜伸桅杆碰星星', 640, 520);
    }
  }

  // ---- 拖拽预览 ----
  if (ui.drag) {
    const { x0, y0, x1, y1, ok } = ui.drag;
    ctx.strokeStyle = ok ? 'rgba(255,255,255,0.9)' : 'rgba(255,60,40,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.setLineDash([]);
    const len = Math.hypot(x1 - x0, y1 - y0);
    ctx.fillStyle = ok ? '#fff' : '#ff6a55';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`${Math.round(len)}`, (x0 + x1) / 2 + 8, (y0 + y1) / 2 - 8);
  }

  // ---- 工具栏 ----
  ctx.fillStyle = 'rgba(20, 30, 45, 0.82)';
  roundRect(ctx, 8, 8, VIEW_W - 16, BAR_H - 8, 10);
  ctx.fill();
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('SKYWRIGHT', 20, 34);
  ctx.fillStyle = '#cfe8ff';
  ctx.font = '13px sans-serif';
  ctx.fillText('天空工坊', 20, 52);
  const lay = toolbarLayout();
  TOOLS.forEach((tool, i) => {
    const x = lay.x + i * lay.cell;
    const active = ui.tool === i;
    ctx.fillStyle = active ? '#ffd94d' : 'rgba(255,255,255,0.14)';
    roundRect(ctx, x, lay.y, lay.cell - 6, lay.h, 8);
    ctx.fill();
    ctx.fillStyle = active ? '#222' : '#fff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(tool.label, x + (lay.cell - 6) / 2, lay.y + 21);
    ctx.font = '11px sans-serif';
    ctx.fillStyle = active ? '#444' : '#cfe8ff';
    ctx.fillText(tool.key, x + (lay.cell - 6) / 2, lay.y + 38);
    ctx.textAlign = 'left';
  });

  // ---- HUD（底部）----
  ctx.fillStyle = 'rgba(20, 30, 45, 0.75)';
  roundRect(ctx, 8, VIEW_H - 34, VIEW_W - 16, 26, 8);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '14px sans-serif';
  const ch = world.challenge;
  const chDef = CHALLENGES[ch];
  const wonMark = chDef && world.wonSet.has(chDef.id) ? ' ✓已过' : '';
  ctx.fillText(`目标：${chDef ? chDef.name : ''} — ${chDef ? chDef.goal : ''}${wonMark}`, 20, VIEW_H - 16);
  // 自由沙盒没有星：不显示 ★ x/2，免得误会。
  const starText = world.challenge === 2 ? '' : `   ★ ${world.stars}/2`;
  ctx.fillText(`分数 ${world.score}${starText}   最佳 ${ui.best}`, 560, VIEW_H - 16);
  ctx.fillText('空格 运行/暂停 · R 恢复 · C 清空 · W 风 · M 静音 · Tab 切换', 830, VIEW_H - 16);

  // ---- 状态文案（画布上可见）：#status 只给读屏，1×1px 藏着，
  // 玩家看不到“梁不能穿过小车”。画在 HUD 上方一行，被拦变红，
  // 平时是浅色；摆拍不画（会进截图）。
  if (ui.status && !ui.shot) {
    const blocked = ui.status.includes('不能') || ui.status.includes('太长了') || ui.status.includes('弹飞');
    ctx.fillStyle = blocked ? '#ff8a7a' : '#cfe8ff';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(ui.status, 20, VIEW_H - 44);
  }

  // ---- 运行/暂停按钮（真的能点，P0-5）----
  if (!ui.title) {
    const b = runButtonRect();
    ctx.fillStyle = ui.running ? 'rgba(20, 30, 45, 0.8)' : '#ffd94d';
    roundRect(ctx, b.x, b.y, b.w, b.h, 8);
    ctx.fill();
    ctx.fillStyle = ui.running ? '#fff' : '#222';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ui.running ? '⏸ 暂停' : '▶ 运行', b.x + b.w / 2, b.y + 23);
    ctx.textAlign = 'left';
  }

  // ---- 右上角按钮：切换关卡、恢复、清空（都能点，P0-6）----
  if (!ui.title) {
    const cb = challengeButtonRect();
    ctx.fillStyle = 'rgba(20, 30, 45, 0.8)';
    roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`关卡：${CHALLENGES[world.challenge].name} ▶`, cb.x + cb.w / 2, cb.y + 23);
    const rbb = restoreButtonRect();
    ctx.fillStyle = 'rgba(20, 30, 45, 0.8)';
    roundRect(ctx, rbb.x, rbb.y, rbb.w, rbb.h, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText('恢复', rbb.x + rbb.w / 2, rbb.y + 23);
    const clb = clearButtonRect();
    ctx.fillStyle = 'rgba(20, 30, 45, 0.8)';
    roundRect(ctx, clb.x, clb.y, clb.w, clb.h, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText('清空', clb.x + clb.w / 2, clb.y + 23);
    ctx.textAlign = 'left';
  }

  // 已暂停横幅：摆拍时不画（挡住星星）；平时点一下继续跑。
  // 只在跑过至少一次之后才画：刚进游戏、一次都没跑过就写“已暂停”是错的，
  // 那会儿还没什么可暂停的。
  if (!ui.running && !ui.title && !ui.shot && ui.hasRun) {
    const pb = pausedBannerRect();
    ctx.fillStyle = 'rgba(20, 30, 45, 0.8)';
    roundRect(ctx, pb.x, pb.y, pb.w, pb.h, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('已暂停 — 点这里继续，或按空格', VIEW_W / 2, 106);
    ctx.textAlign = 'left';
  }
  if (world.won && !ui.shot) {
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★ 过关！+100 分 ★', VIEW_W / 2, 215);
    ctx.textAlign = 'left';
  }

  // ---- 标题屏 ----
  if (ui.title) {
    ctx.fillStyle = 'rgba(15, 25, 40, 0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SKYWRIGHT', VIEW_W / 2, 250);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('天空工坊 · 物理沙盒', VIEW_W / 2, 300);
    ctx.font = '17px sans-serif';
    ctx.fillStyle = '#d9ecff';
    ctx.fillText('搭桥、吊车、炸桥——用木梁、钢梁、绳索、气球和炸药，把小车送过深谷，', VIEW_W / 2, 350);
    ctx.fillText('或者搭一座塔，够到天上的星星。', VIEW_W / 2, 378);
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('点击任意处开始', VIEW_W / 2, 440);
    ctx.textAlign = 'left';
  }
}
