// Skywright — 天空工坊：2D Verlet 物理沙盒的全部常量。
// 画布 1280x720，工具栏画在画布顶部，地面 y=620，中间一条河。

const VIEW_W = 1280;
const VIEW_H = 720;
const STEP = 1 / 60;
const GRAV = 1500;

// 地形
const GROUND_Y = 620;
const WATER_TOP = 620; // 水面与地面齐平：土岸不用画了，球滚到缺口边缘直接入水，画面和物理一致
const SINK_Y = 740;
const GAP = { a: 520, b: 760 };
const POSTS = [
  { x: 452, y: 560, w: 68, h: 60 },
  { x: 760, y: 560, w: 68, h: 60 },
];

// 目标
const STAR = { x: 640, y: 148, r: 30 };
const STAR_HOLD_FRAMES = 36; // 碰星要连续保持 36 帧（0.6 秒）才算赢：两根钢梁斜插只能撑 31 帧，真塔能撑 48 帧，36 卡在中间
const BALLOON_MAX_RISE = 300; // 气球上升限速 300px/s：不限速，绳子一绷就把车身连杆生生扯断
const BALLOON_CEIL_Y = 26; // 气球天花板：气球升到 y=26 就停住，不会把车吊出画布顶、飘走回不来
const CART_SNAP = 100; // 小车连杆断裂应变：小车是刚性车体，连杆拉不断（只有炸药能炸断）；0.3 不够——气球持续吊着车身，迟早拉到 30% 扯断，实测 4 只气球还断 2 根
const CART = { x: 486, y: 536 }; // 车轮 y=536、半径 24，轮底正好 560 落在墩顶，开局不再悬空 8px
const WIN_X = 850;
const WIN_Y = 616;

// 工具栏与吸附
const BAR_H = 64;
const SNAP = 30;
const BEST_KEY = 'skywright-best-v2';

// 工具：顺序即工具栏顺序，key 是键盘数字键。
const TOOLS = [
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
const MAT = {
  beam: { max: 200, min: 24, snap: 0.14, score: 2 },
  girder: { max: 220, min: 24, snap: 0.30, score: 2 },
  rope: { max: 320, min: 24, snap: 0.45, score: 2 },
};

const SCORE = {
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

const CHALLENGES = [
  { id: 'cross', name: '跨越深谷', goal: '把小车开到对岸' },
  { id: 'star', name: '摘星塔', goal: '搭塔碰到星星（气球不算）' },
  { id: 'free', name: '自由沙盒', goal: '随便搭，随便炸' },
];
