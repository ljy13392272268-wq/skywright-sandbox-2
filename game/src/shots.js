// 摆拍：四张截图的定格场景。每个场景用 world 的公开方法搭出来，
// 跑固定步数，停在画面最有张力的一刻。finish() 把摆拍中误触发的
// 过关奖励扣掉，否则截图 HUD 上的星星和分数会对不上场景。

const SHOTS = ['cover', 'flight', 'tower', 'blast'];

function finish(world, keepWin) {
  // 摆拍中误触发的过关奖励要扣掉，否则截图 HUD 的星星和分数对不上
  // 场景。但塔场景的胜利是真的（第 8 轮 P2-4）：塔尖在星星判定圈里
  // 站满 36 帧，HUD 就该显示 ★1/2、136 分，keepWin=true 时不扣。
  if (world.won && !keepWin) {
    world.won = false;
    world.wonSet.clear();
    world.stars = Math.max(0, world.stars - 1);
    world.score = Math.max(0, world.score - 100);
  }
}

function runSteps(world, n) {
  for (let i = 0; i < n; i++) world.step(STEP);
}

// 摆拍里小车的马达要关掉：否则塔场景里小车会自己开走，爆炸场景里
// 小车会在引爆前开出画面。摆拍只关心画面，不关心玩法。
function parkCart(world) {
  for (const i of world.cart) {
    const p = world.pts[i];
    if (p) p.motor = false;
  }
}

function runShot(world, name) {
  world.clearAll();
  world.challenge = 0;
  world.running = true;
  let keepWin = false;

  if (name === 'cover') {
    // 小车停在桥面上、铁球落在草地上：之前小车悬空、铁球半空，
    // 截图上看着像物理出 bug。
    world.buildStarter();
    parkCart(world);
    // 小车停在桥头出生位：左轮 (452,536) 轮心正好在左墩左沿上，
    // 右轮 (520,536) 在桥面起端，10 步后车身基本水平（-0.1°）。
    // 第 8 轮 P1-1：原来停 (430,536)，左轮在墩沿外 22px、轮下是空气，
    // 10 步就垂到 (435,558)、车身斜 20°，封面像车从桥上掉下去。
    world.placePoint(world.cart[0], 452, 536);
    world.placePoint(world.cart[1], 520, 536);
    world.placePoint(world.cart[2], 486, 506);
    world.addBall(300, 602);
    world.addBall(380, 602);
    world.addBall(950, 602);
    runSteps(world, 10);
  } else if (name === 'flight') {
    // 下垂的绳索桥 + 气球吊着小车飞越河面。小车先放到河面上空，
    // 气球系在两个车轮上，整车一起飞——气球只吊车身硬拉，
    // 车轮还压在桥上，30 帧就把车扯散了。
    world.addRope(452, 560, 520, 588);
    world.addRope(520, 588, 580, 600);
    world.addRope(580, 600, 640, 604);
    world.addRope(640, 604, 700, 600);
    world.addRope(700, 600, 760, 588);
    world.addRope(760, 588, 828, 560);
    world.placePoint(world.cart[0], 566, 450);
    world.placePoint(world.cart[1], 634, 450);
    world.placePoint(world.cart[2], 600, 420);
    world.addBalloon(566, 380);
    world.addBalloon(634, 380);
    // 跑 30 步：小车在河面上空、姿态放平、连杆全在，再晚就沉进水里了。
    runSteps(world, 30);
  } else if (name === 'tower') {
    world.setChallenge(1);
    parkCart(world);
    // 小车先挪到左墩旁边的地面上：塔基正好压在小车原来的位置上，
    // 不挪开，车轮会和塔梁互相顶，慢慢把小车挤下石墩。
    world.placePoint(world.cart[0], 380, 596);
    world.placePoint(world.cart[1], 448, 596);
    world.placePoint(world.cart[2], 414, 566);
    // 左墩上 3 层木塔
    const xs = [468, 502];
    const ys = [560, 452, 344, 236];
    for (const x of xs) {
      for (let i = 0; i < ys.length - 1; i++) world.addBeam(x, ys[i], x, ys[i + 1]);
    }
    for (let i = 0; i < ys.length; i++) world.addBeam(xs[0], ys[i], xs[1], ys[i]);
    world.addBeam(xs[0], ys[1], xs[1], ys[2]);
    world.addBeam(xs[1], ys[1], xs[0], ys[2]);
    world.addBeam(xs[0], ys[2], xs[1], ys[3]);
    world.addBeam(xs[1], ys[2], xs[0], ys[3]);
    // 桅杆：从塔顶斜伸到星星旁——这才是摘星的正解。
    // 气球吊木箱是判定漏洞，已封：碰星的点必须连回地面。
    world.addBeam(502, 236, 580, 190);
    world.addBeam(468, 236, 580, 190);
    world.addBeam(580, 190, 610, 155);
    world.addBeam(502, 236, 610, 155);
    // 跑到判赢为止（最多 60 步）：摘星要连续碰星 36 帧才算赢，
    // 截图是塔站住 0.5 秒的那一刻，不是首帧定格。
    // 这场胜利是真的，finish 时保留（第 8 轮 P2-4）。
    keepWin = true;
    let n = 0;
    while (!world.won && n < 60) { world.step(STEP); n += 1; }
  } else if (name === 'blast') {
    parkCart(world);
    // 小车挪到河对岸的草地上看爆炸（保持和出生时一样的相对位置，
    // 否则车身连杆会被压变形，把车轮顶出去）；炸药放在桥左端——
    // 炸在正中间会把桁架的每根斜撑都算进 150 破坏半径，整座桥一根不剩。
    world.placePoint(world.cart[0], 900, 596);
    world.placePoint(world.cart[1], 968, 596);
    world.placePoint(world.cart[2], 934, 566);
    world.buildStarter();
    const bomb = world.pts.length;
    world.addBomb(500, 545);
    runSteps(world, 50);
    const bp = world.pts[bomb];
    if (bp && !bp.dead) world.detonate(bp.x, bp.y);
    // 只跑 4 步：刚好拍到闪光和碎屑云，桥还没连锁垮塌完。
    runSteps(world, 4);
  } else {
    world.buildStarter();
    runSteps(world, 10);
  }

  finish(world, keepWin);
  world.running = false;
}
