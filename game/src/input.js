// 输入：把画布的鼠标/触摸和键盘翻译成回调。main.js 决定回调的含义
// （工具栏点按、拖拽放梁、抓取、按键），这里只做坐标换算和事件接线。

export function wireInput(canvas, cb) {
  function pos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  }
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    cb.down(pos(e));
  });
  canvas.addEventListener('pointermove', (e) => {
    cb.move(pos(e));
  });
  canvas.addEventListener('pointerup', (e) => {
    cb.up(pos(e));
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Tab') e.preventDefault();
    if (e.code === 'Space') e.preventDefault();
    cb.key(e.key, e.code);
  });
}
