# Skywright — 天空工坊 · 物理沙盒

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/ljy13392272268-wq/skywright-sandbox-2/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/ljy13392272268-wq/skywright-sandbox-2/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A 2D physics sandbox that runs offline in a desktop browser from static
files. Build with wooden beams, steel girders, ropes, wheels, balloons,
steel balls, crates and bombs; run the Verlet physics and watch the
structure stand, sag, snap — or carry the cart across the gap.

## Play

- **Build paused, run with Space.** Drag to place beams, girders and
  ropes; click to spawn wheels, balloons, balls, crates and bombs.
- **Tools (keys 1–0):** 木梁 beam, 钢梁 girder, 绳索 rope, 车轮 wheel,
  气球 balloon, 铁球 ball, 木箱 crate, 炸药 bomb, 抓取 grab, 拆除 erase.
- **Challenges (Tab):** 跨越深谷 — bridge the gap so the cart drives
  across; 摘星塔 — build a tower that touches the star (balloons do not
  count); 自由沙盒 — free play.
- **Keys:** Space run/pause, R restore the pre-run build, C clear the
  yard, W wind, M mute.
- Beams glow red as their strain nears the breaking point, then snap
  with splinters, dust and a crack. Bombs break everything nearby.

## Develop

```
node serve.ts            # play at http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the dossier
```

Screenshots are staged scenes from `game/src/shots.js`
(`?shot=cover|flight|tower|blast&seed=7`), real renders of the game's
own code, exported from the canvas at 1280×720.

## Entry

- `main.ts` (Node 22) hands the game in; `vendor/makefun-game.ts` is
  the kit's copy, unchanged.
- License: MIT.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
