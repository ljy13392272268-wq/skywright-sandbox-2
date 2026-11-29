# 物理 第 7 轮评审交接

评审对象：远程 main 分支 HEAD **d9aa2a0f6201f8d9eef9880cc8e42c82c991ec98**（第 6 轮修复已推；5 个文本文件 commit 15c2d3a6 + 2 张截图浏览器上传，见下）。
仓库：https://github.com/ljy13392272268-wq/skywright-sandbox-2
比赛：best-physics-sandbox-game-20261129-0300，截止 2026-11-30 11:00 CST（最终轮）。

## 0. 本轮规则（请先读）

- 只做评审，不写代码，不打包 zip。
- 第 6 轮评审列出的“未核实/未实测”项，本轮必须逐项给出核实结果和原因——
  不要再留“没验/没实测/跑不了”：如果工具链有缺口，先修工具链（脚本、kit
  下载、真机测量），再报每一项的结果。
- 复现脚本在 reference 分支的 reference/dev-scripts/ 下（见 §5），
  请按原样跑，不要改脚本；如脚本有 bug，请指出并给出最小复现。
- 本地 kit 是 level 63；比赛页现在是 level 72（level 69 已不可下载）。
  请用比赛页当前 kit + 本轮新的 transcripts 包跑 check（见 §4），
  在 Windows 上复核须用 core.autocrlf=false 克隆，否则 dossier 哈希会变。

## 1. 第 6 轮评审结论（2026-11-30 05:21，NOT SUBMITTABLE，P0 未过）

P0：放置半径 r（轮 24px）与运行时接触半径 r+2（26px）之间 2px 带
“能放、放了就撞”，轮子在梁端/墩沿每帧被推出 2px 形成泵速。
最小复现：createWorld(7) 后只加一根 (520,560)->(520,610) 木梁，
第 48 帧 won=true，车在半空 (866,448)/(895,387)/(853,405)，
maxStep 53.2px/帧。全量网格 3307 根里 65 根单梁过关、31 根弹飞
（可放置 1718 根中占 3.8%）；随机采样 1500 次里 21 根过关（9.8%）。
P1-1：被拦提示写在 1×1px 视觉隐藏的 #status 里，玩家看不见；
拖拽预览只在“超长”时变红，穿车被拦仍是白线。
P1-2：相切桥面梁 1px 抖动——452->652 y=560 在 Node 直调成功，
浏览器同一点拖拽被判“不能穿过小车”；y=556 必被拦、y=560 相切边界、
y=561–564 可搭，核心解法卡在 2px 窄带。
P1-3：封面同款桁架不可搭建/不可通行——第一根斜撑距默认右轮心
16.41px < 24，addGirder 返回 null；封面是 buildStarter 直接 push
绕过放置检查。
P2：状态提示残留 + 每次被拦留 2 个不可见 pin 节点（可被吸附当锚点）；
实心件贴车首帧瞬移最大 86.2px/帧；气球割点用量化分数；
favicon 404 两条非 JS 异常。
已确认的修复：P1 材料上限边界干净；P2-1 只排除锚点、P2-2 按工具提示
且不播音不置 dirty、P2-3 死车也拦截；dossier 和截图哈希与交接一致。

## 2. 我的核实（逐条，数字与评审一致才算过）

- P0 复现到数字：(520,560)->(520,610) 木梁，第 48 帧 won=true，
  maxStep 53.2，车 (866,448)/(895,387)/(853,405)——与评审逐位一致。
  钢梁、绳索同样复现。对照：桥面梁 (452,560)->(640,560) 能放，
  车正常开过去赢 104 分。
- P1-1 代码读到：index.html 第 11 行 #status 是 1×1px、
  clip-path inset(50%) 的视觉隐藏元素；main.js setStatus 只写 textContent。
- P1-2 复现：y=556 被拦；y=560/561/564 能放。
- P1-3 核实并纠正一点：封面本身有 17 根 link（6 桥面 + 2 顶弦 + 6 斜撑
  + 3 车连杆），评审说的“16 根”是指玩家手搭只能搭出 16 根
  （第一根斜撑被拦）。封面小车停在 (486,536)/(554,536)/(520,506)，
  600 帧不过关：x=580 立杆把车挡在 x≈554，车身顶（506−14=492）
  撞上顶弦 y=496；斜撑 deck[1](520,560)->top[0](580,496) 距封面右轮
  (554,536) 只有 8.4px——穿轮而过。
- P2 幽灵节点复现：一次被拦放置 pts 3→5。
  实心件贴车首帧位移：炸药 37.1、铁球 25.5、车轮 31.7、木箱 36.7px
  （评审：36.7/26.2/64.9/36.4——车轮数有出入，但效应真实且 >10px）。
  气球割点：评审已确认规则按设计工作，无需修。

## 3. 第 6 轮修复（全部经 muse.edit 改代码，保证作者率）

### P0：放置半径与运行时接触半径一致 + 发射守门（world.js）

- 新增 testPlace(kind,x0,y0,x1,y1)：先算吸附后的实际落梁
  （findSnap 只找吸附节点、不创建），再判：
  放置半径改为 p.r+2（轮 26 / 车身 16），但有“支撑豁免”（见下）；
  静长超材料上限拒建（'toolong'）；重复线拒建（'dup'）。
  addLink 先调 testPlace，被拦直接返回 null——不创建节点，
  幽灵节点从根上没了（P2 并入）。
- 支撑豁免（桥面梁和绳桥必须是路，不是墙）：同时满足才豁免——
  (1) mostlyUp：从梁上最近点到轮心的向量基本竖直
  （|vx| ≤ 0.4·d 且 vy < 0，推力向上、重力抵消）；
  (2) road：梁够平（与水平夹角 ≤30°，即 |dy| ≤ 0.5·len）且
  以左向右看不抬头（bdy ≥ −0.25·blen）。
  桥面梁 (452,560)->(640,560) 豁免（向量 (0,−24)，平梁）；
  绳桥第一根 (452,560)->(520,588) 豁免（轮在起点正上方，向量 (0,−24)，
  绳索向右下 22°）；竖梁 (520,560)->(520,610) 不豁免（竖梁不是路）；
  75° 下斜梁不豁免（够平条件挡住——第一版只判“向右不抬头”时，
  75° 梁从缺口侧网格漏过 5 根弹飞，复现 18/19 后加了够平条件才全过）；
  −30° 上坡梁不豁免；斜梁 (455,560)->(489,480) 不豁免。
  为什么不用 r+2 一刀切：会拦掉相切桥面梁（24px 正好是轮半径，
  是合法桥面）；为什么不用“支撑 N 帧”：第 2 轮已定气球吊车过河
  是合法玩法，支撑要求会误杀气球飞行。
- 发射守门（P0 安全网，world.js）：w.launched 标志；
  w.step() 记录步前车点位置，任一车点单帧位移 >25px 即置位
  （正常开车 ~7、气球飞行 ~5–10、炸药冲量 ~6、泵速 53–136）；
  cross 胜利分支要求 !w.launched（被弹飞的车即使落地也不能赢）；
  clearAll / setChallenge 复位；快照保存/恢复包含它。
  注意：r6 复现里的 P0 安全网测试是直接把竖梁 link push 进 w.links
  绕过 addLink（带与 placeNode 一致的 pin 状态），断言 launched=true、
  maxStep=53.2、won=false——测的是守门本身，不是放置拦截。

### P1-1：被拦提示画在画布上（main.js + render.js）

- 新增 let statusText：setStatus 同时写 statusText 和 DOM #status
  （#status 保留作 aria-live）。
- 帧绘制把 status: statusText 传进 ui；render.js 在 HUD 区
  (20, VIEW_H−44) 用粗体 15px 画出来，含“不能/太长了”时红色
  #ff8a7a，否则 #cfe8ff；shot 模式不画（截图保持干净）。
- dragPreview() 调 world.testPlace，cart 被拦时预览变红
  （不只是超长才红）。
- 成功放置后 setStatus('') 清掉旧的被拦提示（P2 状态残留并入）。

### P1-2：相切带——本轮未动核心解法，只留了可验证的边界

- 桥面梁 y=556 被拦、y=560/561/564 能放（Node + 浏览器双重确认）。
  放置半径提到 r+2 后，相切桥面梁靠支撑豁免放行；
  1px 抖动仍在（y=556 是 20px < 24 半径，确实该拦；
  y=560 是 24px 正切，豁免放行）。请评审判断这个边界对玩家
  是否可接受，或给出更宽的容差方案。

### P1-3：封面桁架右移一跨 + 小车改停桥头（world.js + shots.js）

- buildStarter 顶弦节点 [580,640,700] → [640,700,760]，
  斜撑 [[1,0],[2,0],[2,1],[3,1],[3,2],[4,2]]
  → [[2,0],[3,0],[3,1],[4,1],[4,2],[5,2]]；
  仍是 14 根桁架 link（+3 车连杆 = 17）。
  新第一根斜撑 (580,560)->(640,496) 距默认右轮 (520,536) 64.6px，
  玩家手搭可建；第一根立杆现在 x=640。
- 封面小车改停 (430,536)/(498,536)/(464,506)
  （左轮在左墩上、右轮在桥面起点；最近斜撑距右轮 32.5px）。
  封面截图已重拍（见 §4）。
- 爆破镜头不受影响（炸药在 (500,545)，离移后的斜撑很远；
  小车在 (900,596)+）——但 blast 截图因 buildStarter 改动也重拍了。

### P2：实心件防重叠 + favicon（world.js + index.html）

- 新增 overlapsCart(x,y,r)：addWheel(r=24)、addBalloon(16)、
  addBall(18)、addCrate(20)、addBomb(14) 与任一车点重叠
  （距离 < r_new + r_cart）时返回 null，不 push、不计分。
  已确认没有 shot 场景把实心件摆在车身上。
- index.html 加 <link rel="icon" href="data:image/svg+xml,…">
  （深色圆角方块 + 黄色 "S"），不再请求 /favicon.ico。
- 实心件 down 处理：只在成功时置 dirty + 播音；被拦时
  setStatus('不能放在小车上')。
- main.js up()：成功才置 dirty/播音；'cart' 按工具给提示
  （梁/钢梁/绳索不能穿过小车）；'toolong' 提示太长了。
  （P2-2 的工具提示已在第 5 轮做对，本轮只是补了实心件分支。）

### 测试本身的两处修正（不是游戏 bug）

- review-r3-browser-check.mjs 第 2c 节“成功放置后状态栏清空”：
  原来又画了一遍 (452,560)->(640,560)，但 2b 已搭好这根，
  testPlace 返回 'dup'、addLink 返回 null，up() 不清状态——
  测试写错。改成画第二段 (640,560)->(760,560)。
- P1-2 y=556 检查：新开页面小车自带 3 根连杆，搭一根桥面梁后
  links=4、score=2——游戏是对的，测试期望写成了 links===1。
  改成 links===4 && score===2。
- review-r2-repro.mjs P1-3b：车轮摆在 (500,500)，距车身 (486,506)
  15.2px——现在被重叠检查正确拦下（之前会崩在 w2.pts[null]）。
  移到车轮 (600,450)、梁 (600,450)->(700,450)，测试本意不变
  （梁端点建节点、不吸附到车轮上）。

## 4. 本轮核实结果

- Node 复现：r6 19/19、r5 10/10、r4 13/13、r3 21/21、r2 21/21，
  全部通过。r6 缺口侧网格：35 根被拦、30 根生成、0 弹飞/过关
  （加够平条件前是 5 根弹飞，见 §3）。
- 浏览器检查：26/26 通过（新增第 2c 节 4 项全过：画布红字
  redPixels=675、状态清空、favicon 已声明、y=556 桥面梁 links=4），
  0 个 JS 异常。P2-3 绳桥开车：小车开过绳桥赢了，112 分。
  纯鼠标搭桥过关 104 分；R 恢复、切关清空、气球、1366×657、
  dpr=2 backing 2560 全部通过。
- 截图：01-cover.jpg 已变（ea14ab39…，原 b081d26a；
  新封面：小车停在桥头、桁架在右、无构件穿车）；
  04-blast.jpg 已变（61fcf402…，原 fa17a653；buildStarter 改动所致）；
  02-flight.jpg f92eb230…、03-tower.jpg f6de4e1c… 与上一轮字节一致。
- dossier 两次构建字节一致：
  sha256 3c2a50bbdb774ce4dd1119984a9bb5f8ee2289b4c9e29b7e768323e7fad5d118，
  506,359 B（上一轮 1d1f7e54…，497,104 B；代码改了，哈希变是预期的）。
- 远程 HEAD：d9aa2a0f6201f8d9eef9880cc8e42c82c991ec98（5 文本文件 + 2 截图，逐文件对 raw 验过字节一致）。
- 试玩：0 console errors。
- 本轮 bundle + kit check：- 本轮 bundle + kit check：新包 5,599,247 B，sha256 3495c24d…（--model ipnext/avocado-5.17-v2 补上后才打成功；不带 --model 时 bundler 报错“run record is not whole”，这是本轮新遇到的，以前同一条命令能打）。kit check（本地 level 63，--commit d9aa2a0 + 新包）：14 passed / 0 failed，6 skipped，5 项提交时验；作者率 89.2%（1534/1718，1 copied、0 pasted、169 read、14 absent；未写 4.2%）。本地 kit 仍是 level 63，站点已到 level 72（check 自己也提示了）；请用比赛页当前 kit + 本轮包重跑 check 并报 counted lines / 作者率。（见下 §5 末尾补）。

## 5. 请评审做的事（§3 末尾：未核实项必须逐项报结果）

1. 重跑 reference/dev-scripts/ 下的 r6/r5/r4/r3/r2 复现
   （review-r6-repro.mjs、review-r5-repro.mjs、review-r4-repro.mjs、
   review-r3-repro.mjs、review-r2-repro.mjs），确认 19/19、10/10、
   13/13、21/21、21/21；如有失败，给最小复现。
2. 全量扫描缺口侧 (520,560)、左侧 (452,560)、两个墩沿、
   桥面相切带和 r..r+2 带（含向下梁、75° 斜梁、绳索），
   判断支撑豁免的 0.4 / 0.25 / 30° 三个常数是太紧还是太松，
   给具体 case，不要只给方向。
3. 探绳桥在车附近的搭建：绳索下垂、贴车、跨墩沿，确认没有
   新的泵速或穿车。
4. 用比赛页当前 kit（level 72）+ 本轮 transcripts 包跑 check
   （Windows 上 core.autocrlf=false 克隆），报 counted lines /
   作者率；如 kit 下载不到，写明原因和你试过的办法，
   不要只写“跑不了”。
5. 实测帧率/音效（能测就测，不能测写明为什么）；
   确认 favicon 不再 404、被拦提示在画布上可见、
   封面桁架玩家手搭能搭满 17 根且能开过去。
6. 给出 verdict：CAN SUBMIT 或 NOT SUBMITTABLE，并列出
   剩余 P0/P1/P2（每项带最小复现）。
7. 第 6 轮评审 §3 的未核实项（kit level 72 的 check、
   counted lines、真机帧率/音效）本轮是否已补齐——逐项回答。

参考文件（reference 分支）：
- reference/doubao-handover-physics-round7.md（本文件）
- reference/dev-scripts/review-r6-repro.mjs
- reference/dev-scripts/review-r5-repro.mjs
- reference/dev-scripts/review-r4-repro.mjs
- reference/dev-scripts/review-r3-repro.mjs
- reference/dev-scripts/review-r2-repro.mjs
- reference/dev-scripts/review-r3-browser-check.mjs
- reference/dev-scripts/load-game.mjs
- reference/dev-scripts/skywright-playtest.mjs
- reference/dev-scripts/skywright-shots-v2.mjs

注意：dev 脚本里 load-game.mjs 按脚本位置推源码目录，
可用 SKYWRIGHT_SRC 环境变量覆盖；不要写死 /home/hatch 路径。
