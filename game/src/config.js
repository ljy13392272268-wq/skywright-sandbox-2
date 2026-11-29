// Skywright — 天空工坊：2D Verlet 物理沙盒的全部常量。
// 画布 1280x720，工具栏画在画布顶部，地面 y=620，中间一条河。

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const STEP = 1 / 60;
export const GRAV = 1500;

// 地形
export const GROUND_Y = 620;
export const WATER_TOP = 640;
export const SINK_Y = 740;
export const GAP = { a: 520, b: 760 };
export const POSTS = [
  { x: 452, y: 560, w: 68, h: 60 },
  { x: 760, y: 560, w: 68, h: 60 },
];

// 目标
export const STAR = { x: 640, y: 148, r: 30 };
export const CART = { x: 486, y: 528 };
export const WIN_X = 850;
export const WIN_Y = 616;

// 工具栏与吸附
export const BAR_H = 64;
export const SNAP = 30;
export const BEST_KEY = 'skywright-best-v2';

// 工具：顺序即工具栏顺序，key 是键盘数字键。
export const TOOLS = [
  { id: 'beam', key: '1', label: '木梁', en: 'Beam' },
  { id: 'girder', key: '2', label: '钢梁', en: 'Girder' },
  { id: 'rope', key: '3', label: '绳索', en: 'Rope' },
  { id: 'wheel', key: '4', label: '车轮', en: 'Wheel' },
  { id: 'balloon', key: '5', label: '气球', en: 'Balloon' },
  { id: 'ball', key: '6', label: '铁球', en: 'Ball' },
  { id: 'crate', key: '7', label: '木箱', en: 'Crate' },
  { id: 'bomb', key: '8', label: '炸药', en: 'Bomb' },
  { id: 'grab', key: '9', label: '抓取', en: 'Grab' },
  { id: 'erase', key: '0', label: '拆除', en: 'Erase' },
];

// 材料：最大长度、最小长度、断裂应变。
// 木梁最长 200：深谷墩距 240，一根梁跨不过去，必须两段搭。
export const MAT = {
  beam: { max: 200, min: 24, snap: 0.14, score: 2 },
  girder: { max: 220, min: 24, snap: 0.30, score: 2 },
  rope: { max: 320, min: 24, snap: 0.45, score: 2 },
};

export const SCORE = {
  beam: 2,
  girder: 2,
  rope: 2,
  wheel: 3,
  balloon: 3,
  ball: 3,
  crate: 4,
  bomb: 0,
  win: 100,
};

export const CHALLENGES = [
  { id: 'cross', name: '跨越深谷', goal: '把小车开到对岸' },
  { id: 'star', name: '摘星塔', goal: '搭塔碰到星星（气球不算）' },
  { id: 'free', name: '自由沙盒', goal: '随便搭，随便炸' },
];
