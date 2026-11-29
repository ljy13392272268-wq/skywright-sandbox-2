// 把游戏的 9 个普通 <script> 文件拼起来在 vm 里跑，供 Node 复现脚本用
// （游戏已从 ES 模块改成普通脚本，file:// 双击也能玩，所以不能再 import）。
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const DIR = '/home/hatch/workspace/makefun/skywright-sandbox-2/game/src/';
const FILES = ['config.js', 'random.js', 'physics.js', 'world.js', 'sound.js', 'render.js', 'input.js', 'shots.js'];
export function loadGame() {
  const code = FILES.map((f) => readFileSync(DIR + f, 'utf8')).join('\n;\n');
  const ctx = { console, Math, JSON, Set, Map, WeakMap, performance: { now: () => 0 } };
  vm.createContext(ctx);
  vm.runInContext(code + '\n;globalThis.__game = { createWorld, runShot, SHOTS, STEP, STAR, CART, WIN_X, WIN_Y, MAT, SCORE, CHALLENGES, STAR_HOLD_FRAMES, GROUND_Y, WATER_TOP, GAP, POSTS };', ctx);
  return ctx.__game;
}
