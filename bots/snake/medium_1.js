// Claude Sonnet 5.6（強度 medium，第 1 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
const DIRS = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]];

let memory = { turn: -1, lengths: new Map() };

function neighbors(i, W, H) {
  const x = i % W;
  const out = [];
  if (i >= W) out.push(i - W);
  if (i < W * (H - 1)) out.push(i + W);
  if (x > 0) out.push(i - 1);
  if (x < W - 1) out.push(i + 1);
  return out;
}

// freeAt[i] = 第幾步之後這格才走得進去
function addBody(freeAt, body, extra) {
  const L = body.length;
  for (let k = 0; k < L; k++) {
    const i = body[k][0];
    freeAt[i] = Math.max(freeAt[i], L - k + extra);
  }
}

// 多來源 BFS；sources 需依距離、再依體型優先序排列
function bfs(sources, freeAt, adj) {
  const dist = new Int16Array(freeAt.length).fill(-1);
  const owner = new Int8Array(freeAt.length).fill(-1);
  const queue = [];
  const pending = sources.slice().sort((a, b) => a.d - b.d);
  let p = 0;
  let q = 0;
  while (q < queue.length || p < pending.length) {
    if (p < pending.length && (q >= queue.length || pending[p].d <= dist[queue[q]])) {
      const s = pending[p++];
      if (dist[s.cell] === -1) {
        dist[s.cell] = s.d;
        owner[s.cell] = s.id;
        queue.push(s.cell);
      }
      continue;
    }
    const c = queue[q++];
    const d = dist[c] + 1;
    for (const n of adj[c]) {
      if (dist[n] !== -1 || freeAt[n] > d) continue;
      dist[n] = d;
      owner[n] = owner[c];
      queue.push(n);
    }
  }
  return { dist, owner, queue };
}

function move(state) {
  const start = Date.now();
  const W = state.width;
  const H = state.height;
  const size = W * H;
  const adj = [];
  for (let i = 0; i < size; i++) adj.push(neighbors(i, W, H));

  const toCells = body => body.map(([x, y]) => [y * W + x, x, y]);
  const food = new Set(state.food.map(([x, y]) => y * W + x));

  if (state.turn <= memory.turn) memory = { turn: -1, lengths: new Map() };

  const me = toCells(state.me.body);
  const myLen = me.length;
  const head = me[0][0];
  // 剛吃到食物時，保守地假設尾巴這回合不動
  const myStay = state.turn > 0 && state.me.hunger === 0 ? 1 : 0;

  const nextLengths = new Map();
  const others = state.others.map(o => {
    const body = toCells(o.body);
    const len = body.length;
    const prev = body.length > 1 ? memory.lengths.get(body[1][0]) : undefined;
    const grew = prev !== undefined && len > prev ? 1 : 0;
    nextLengths.set(body[0][0], len);
    return { body, len, head: body[0][0], stay: grew };
  });
  memory = { turn: state.turn, lengths: nextLengths };

  const base = new Int16Array(size);
  addBody(base, me, myStay);
  for (const o of others) addBody(base, o.body, o.stay);

  for (const o of others) {
    o.moves = adj[o.head].filter(n => base[n] <= 1);
  }

  const maxOther = others.reduce((m, o) => Math.max(m, o.len), 0);
  const hunger = state.me.hunger;

  let best = null;
  let bestScore = -Infinity;

  for (const [name, dx, dy] of DIRS) {
    const x = me[0][1] + dx;
    const y = me[0][2] + dy;
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const cell = y * W + x;
    if (base[cell] > 1) {
      // 撞身體必死，只在完全沒路時挑最可能剛好空出來的格子
      const s = -1e9 - base[cell];
      if (s > bestScore) { bestScore = s; best = name; }
      continue;
    }

    const eats = food.has(cell);
    const newLen = myLen + (eats ? 1 : 0);
    const freeAt = base.slice();
    if (eats) addBody(freeAt, me, myStay + 1);

    let score = 0;

    // 頭對頭，以及對手可能吃東西導致尾巴不移開
    for (const o of others) {
      if (o.moves.includes(cell)) {
        if (o.len >= myLen) score -= 6000 / Math.max(1, o.moves.length) + 3000;
        else score += 120;
      }
      const tail = o.body[o.len - 1][0];
      if (cell === tail && adj[o.head].some(n => food.has(n))) score -= 2500;
    }

    // 地盤
    const sources = [{ cell, d: 1, id: 0 }];
    const order = others.map((o, k) => ({ cell: o.head, d: 0, id: k + 1, len: o.len }));
    order.sort((a, b) => b.len - a.len);
    const headBlocked = freeAt.slice();
    const vor = bfs(order.concat(sources), headBlocked, adj);
    let mine = 0;
    let theirs = 0;
    for (const c of vor.queue) {
      if (vor.owner[c] === 0) mine++;
      else theirs++;
    }

    // 最壞情況的可活空間：枚舉附近對手的下一步
    let combos = [[]];
    for (const o of others) {
      const dist = Math.abs((o.head % W) - x) + Math.abs(Math.floor(o.head / W) - y);
      if (dist > 14 || o.moves.length === 0) continue;
      const next = [];
      for (const c of combos) {
        for (const n of o.moves) {
          // 比我短的蛇撞上我的頭只會自己死
          if (n === cell) next.push(c);
          else next.push(c.concat({ n, o }));
        }
      }
      combos = next;
    }

    let worst = Infinity;
    let total = 0;
    let count = 0;
    let trapped = 0;
    const tail = me[myLen - 1][0];
    for (const combo of combos) {
      const f = freeAt.slice();
      for (const { n, o } of combo) f[n] = Math.max(f[n], o.len + 1);
      const r = bfs([{ cell, d: 1, id: 0 }], f, adj);
      const space = r.queue.length;
      const canTail = myLen > 3 && r.dist[tail] > 1;
      const effective = canTail ? Math.max(space, newLen + 4) : space;
      worst = Math.min(worst, effective);
      total += effective;
      if (effective < newLen + 2) trapped++;
      count++;
      if (Date.now() - start > 30) break;
    }

    if (worst < newLen + 2) {
      score -= 1500 + 2500 * (trapped / count) + (newLen + 2 - worst) * 40;
    }
    score += Math.min(total / count, newLen * 3) * 4;
    score += Math.min(worst, newLen * 2) * 4;
    score += mine * 2 - theirs * 0.6;

    // 食物
    const reach = bfs([{ cell, d: 1, id: 0 }], freeAt, adj);
    const rivals = others.map(o => ({ len: o.len, dist: bfs([{ cell: o.head, d: 0, id: 0 }], base, adj).dist }));
    let foodValue = 0;
    for (const f of food) {
      const d = reach.dist[f];
      if (d < 0) continue;
      const lose = rivals.some(r => r.dist[f] >= 0 && (r.dist[f] < d || (r.dist[f] === d && r.len >= myLen)));
      let v = Math.max(0, 70 - d);
      if (lose) v *= hunger > 130 ? 0.6 : 0.25;
      foodValue = Math.max(foodValue, v);
    }
    let weight = 1.5;
    if (myLen < maxOther + 3 || myLen < 8) weight = 6;
    if (state.turn > 1200 && myLen <= maxOther) weight = 12;
    if (hunger > 110) weight = 14;
    if (hunger > 160) weight = 60;
    score += foodValue * weight;
    if (eats) score += weight * 12;

    // 稍微避開邊緣
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) score -= 15;

    if (score > bestScore) { bestScore = score; best = name; }
  }

  return best || 'up';
}

module.exports = { name: '圈地阿守', move };
