// 轻量伪随机数：xorshift32。摆拍用固定种子，保证同一场景每次跑出同一画面。

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return {
    next() {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      s >>>= 0;
      return s / 4294967296;
    },
    range(a, b) {
      return a + this.next() * (b - a);
    },
    int(a, b) {
      return Math.floor(this.range(a, b + 1));
    },
    pick(list) {
      return list[Math.floor(this.next() * list.length)];
    },
  };
}
