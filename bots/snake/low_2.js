// Claude Sonnet 5.6（強度 low，第 2 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
const DIRS = [
  ['up', 0, -1],
  ['down', 0, 1],
  ['left', -1, 0],
  ['right', 1, 0],
];

function move(state) {
  const W = state.width, H = state.height, N = W * H;
  const me = state.me.body;
  const others = state.others.map(o => o.body);
  const head = me[0];
  const myLen = me.length;
  const hunger = state.me.hunger;
  const id = (x, y) => y * W + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;

  const foodSet = new Set(state.food.map(f => id(f[0], f[1])));

  // free[c] = 第幾步起格子 c 可以走進去（身體尾端會逐步讓開）
  const free = new Int16Array(N);
  for (const body of [me, ...others]) {
    const L = body.length;
    for (let i = 0; i < L; i++) {
      const c = id(body[i][0], body[i][1]);
      free[c] = Math.max(free[c], L - i);
    }
  }

  // 敵人下一步可能走到的格子，值為其中最長敵人的長度
  const danger = new Int16Array(N);
  for (const b of others) {
    for (const [, dx, dy] of DIRS) {
      const x = b[0][0] + dx, y = b[0][1] + dy;
      if (!inside(x, y) || free[id(x, y)] > 1) continue;
      const c = id(x, y);
      danger[c] = Math.max(danger[c], b.length);
    }
  }

  function neighbors(c) {
    const x = c % W, y = (c / W) | 0, out = [];
    if (x > 0) out.push(c - 1);
    if (x < W - 1) out.push(c + 1);
    if (y > 0) out.push(c - W);
    if (y < H - 1) out.push(c + W);
    return out;
  }

  function bfs(starts, startDist, blocked) {
    const dist = new Int16Array(N).fill(-1);
    const queue = [];
    for (const s of starts) { dist[s] = startDist; queue.push(s); }
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      const d = dist[c] + 1;
      for (const n of neighbors(c)) {
        if (dist[n] >= 0 || free[n] > d || (blocked && n === blocked.cell)) continue;
        dist[n] = d;
        queue.push(n);
      }
    }
    return { dist, queue };
  }

  const enemyDist = others.map(b => ({
    len: b.length,
    dist: bfs([id(b[0][0], b[0][1])], 0).dist,
  }));
  const longest = others.reduce((m, b) => Math.max(m, b.length), 0);

  let best = null, bestScore = -Infinity;
  for (const [name, dx, dy] of DIRS) {
    const x = head[0] + dx, y = head[1] + dy;
    if (!inside(x, y)) continue;
    const c = id(x, y);
    if (free[c] > 1) continue;

    const eats = foodSet.has(c);
    const newLen = myLen + (eats ? 1 : 0);
    const { dist, queue } = bfs([c], 1);
    const space = queue.length;

    // 能否追到自己的尾巴（或任何即將讓開的自身格子）
    let escape = false;
    for (let i = myLen - 1; i >= 0; i--) {
      const t = id(me[i][0], me[i][1]);
      const need = myLen - i + (eats ? 1 : 0);
      if (neighbors(t).some(n => dist[n] >= 0 && dist[n] + 1 >= need)) { escape = true; break; }
      if (i < myLen / 2) break;
    }

    // 領地：我比所有敵人先到的格子
    let territory = 0;
    for (const q of queue) {
      let mine = true;
      for (const e of enemyDist) {
        const d = e.dist[q];
        if (d >= 0 && (d < dist[q] || (d === dist[q] && e.len >= newLen))) { mine = false; break; }
      }
      if (mine) territory++;
    }

    let score = 0;

    if (danger[c]) {
      if (danger[c] >= newLen) score -= danger[c] > newLen ? 60000 : 40000;
      else score += 300;
    }

    if (space < newLen && !escape) score -= 30000 - space * 100;
    else if (space < newLen * 1.5 && !escape) score -= 3000;
    if (territory < newLen && !escape) score -= 5000 - territory * 50;
    else if (territory < newLen) score -= 800 - territory * 5;

    score += territory * 6 + Math.min(space, 300);

    // 食物：優先搶自己能先到的
    let foodScore = 0;
    for (const f of foodSet) {
      const d = dist[f];
      if (d < 0) continue;
      let contest = 1;
      for (const e of enemyDist) {
        const ed = e.dist[f];
        if (ed < 0) continue;
        if (ed < d || (ed === d && e.len >= newLen)) contest = Math.min(contest, 0.15);
        else if (ed <= d + 1) contest = Math.min(contest, 0.7);
      }
      const v = contest * 100 / (d + 1);
      if (v > foodScore) foodScore = v;
    }
    let appetite = 2;
    if (myLen <= longest + 3) appetite = 6;
    if (hunger > 100) appetite = 12;
    if (hunger > 150) appetite = 60;
    score += foodScore * appetite;

    // 頭部可走的出口數
    let exits = 0;
    for (const n of neighbors(c)) if (free[n] <= 2) exits++;
    score += exits * 15;

    // 比敵人長時可靠近其頭部壓迫，否則遠離
    for (const b of others) {
      const d = Math.abs(b[0][0] - x) + Math.abs(b[0][1] - y);
      if (d < 6) score += newLen > b.length + 1 ? (6 - d) * 12 : -(6 - d) * 15;
    }

    score -= (Math.abs(x - (W - 1) / 2) + Math.abs(y - (H - 1) / 2)) * 1.5;

    if (score > bestScore) { bestScore = score; best = name; }
  }

  return best || 'up';
}

module.exports = { name: '圍地蛇', move };
