// Claude Sonnet 5.6（強度 low，第 1 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const DIRS = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]];
const HUNGER_LIMIT = 200;
const MAX_TURN = 1500;
const DEATH = -1e6;
const WIN = 1e6;

let W = 40;
let H = 24;

const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;

// freeAt[c] = 第幾步之後該格才能走進去（尾巴重疊時取最大值）
function buildFreeAt(snakes) {
  const freeAt = new Int16Array(W * H);
  for (const s of snakes) {
    const L = s.body.length;
    for (let i = 0; i < L; i++) {
      const [x, y] = s.body[i];
      const c = y * W + x;
      if (L - i > freeAt[c]) freeAt[c] = L - i;
    }
  }
  return freeAt;
}

function neighbours(c) {
  const x = c % W;
  const y = (c / W) | 0;
  const out = [];
  if (y > 0) out.push(c - W);
  if (y < H - 1) out.push(c + W);
  if (x > 0) out.push(c - 1);
  if (x < W - 1) out.push(c + 1);
  return out;
}

// 多源 BFS：算每條蛇能比別人先到的地盤；同時到達時長的拿走，一樣長則沒人拿
function voronoi(snakes, freeAt) {
  const owner = new Int8Array(W * H).fill(-1);
  const dist = new Int16Array(W * H).fill(-1);
  const area = snakes.map(() => 0);
  let frontier = [];
  snakes.forEach((s, i) => {
    const c = s.body[0][1] * W + s.body[0][0];
    owner[c] = i;
    dist[c] = 0;
    frontier.push(c);
  });
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const c of frontier) {
      const o = owner[c];
      if (o < 0) continue;
      for (const n of neighbours(c)) {
        if (freeAt[n] > d) continue;
        if (dist[n] === -1) {
          dist[n] = d;
          owner[n] = o;
          next.push(n);
        } else if (dist[n] === d && owner[n] !== o) {
          const cur = owner[n];
          const curLen = cur >= 0 ? snakes[cur].body.length : owner[n] === -2 ? snakes[0].tie[n] : 0;
          const len = snakes[o].body.length;
          if (len > curLen) owner[n] = o;
          else if (len === curLen && cur >= 0) {
            owner[n] = -2;
            snakes[0].tie[n] = len;
          }
        }
      }
    }
    for (const n of next) if (owner[n] >= 0) area[owner[n]]++;
    frontier = next;
  }
  return { owner, dist, area };
}

// 只看自己：可到達的格數、能否追到自己的尾巴、最近食物距離
function solo(me, freeAt, food) {
  const [hx, hy] = me.body[0];
  const tail = me.body[me.body.length - 1];
  const tailCell = tail[1] * W + tail[0];
  const foodSet = new Set(food.map(f => f[1] * W + f[0]));
  const seen = new Uint8Array(W * H);
  let frontier = [hy * W + hx];
  seen[frontier[0]] = 1;
  let count = 0;
  let tailOk = false;
  let foodDist = Infinity;
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const c of frontier) {
      for (const n of neighbours(c)) {
        if (seen[n] || freeAt[n] > d) continue;
        seen[n] = 1;
        next.push(n);
        count++;
        if (n === tailCell) tailOk = true;
        if (d < foodDist && foodSet.has(n)) foodDist = d;
      }
    }
    frontier = next;
  }
  return { count, tailOk, foodDist };
}

// 依規則模擬一回合；snakes[0] 是自己
function simulate(snakes, moves, food) {
  const eaten = new Set();
  const moved = snakes.map((s, i) => {
    const head = [s.body[0][0] + moves[i][1], s.body[0][1] + moves[i][2]];
    const ate = food.some(f => f[0] === head[0] && f[1] === head[1]);
    const body = [head, ...s.body];
    if (ate) eaten.add(head[1] * W + head[0]);
    else body.pop();
    return { body, hunger: ate ? 0 : s.hunger + 1, tie: s.tie };
  });
  const dead = moved.map((s, i) => {
    const [x, y] = s.body[0];
    if (!inside(x, y) || s.hunger >= HUNGER_LIMIT) return true;
    return moved.some((o, j) => {
      for (let k = 1; k < o.body.length; k++) {
        if (o.body[k][0] === x && o.body[k][1] === y) return true;
      }
      return j !== i && o.body[0][0] === x && o.body[0][1] === y && o.body.length >= s.body.length;
    });
  });
  return {
    meDead: dead[0],
    alive: moved.filter((_, i) => !dead[i]),
    food: food.filter(f => !eaten.has(f[1] * W + f[0])),
  };
}

function evaluate(result, turn, othersBefore) {
  const { alive, food } = result;
  if (result.meDead) {
    // 大家一起出局比只有自己出局好一點
    return DEATH + (alive.length === 0 ? 2000 : 0) + (othersBefore - alive.length) * 500;
  }
  if (alive.length === 1) return WIN + alive[0].body.length;

  const me = alive[0];
  const len = me.body.length;
  const rivalLen = Math.max(...alive.slice(1).map(s => s.body.length));
  if (turn >= MAX_TURN) return len > rivalLen ? WIN : len < rivalLen ? DEATH : 0;

  const freeAt = buildFreeAt(alive);
  const vor = voronoi(alive, freeAt);
  const own = solo(me, freeAt, food);

  let score = 0;
  const myArea = vor.area[0];
  score += myArea * 3;
  score += own.count * 0.3;
  if (own.count < len && !own.tailOk) score -= 60000 - own.count * 300;
  else if (myArea < len) score -= (len - myArea) * (own.tailOk ? 25 : 120);

  for (let i = 1; i < alive.length; i++) {
    score -= vor.area[i] * 0.8;
    if (vor.area[i] < alive[i].body.length) score += (alive[i].body.length - vor.area[i]) * 15;
  }
  score += (othersBefore + 1 - alive.length) * 1500;

  // 長度：領先兩節以內時很想吃，領先夠多就以地盤為主
  const lead = len - rivalLen;
  const late = turn > 1200 ? 3 : 1;
  score += Math.min(lead, 3) * 60 * late + len * (lead <= 3 ? 45 : 15);

  let ownedFood = Infinity;
  for (const [x, y] of food) {
    const c = y * W + x;
    if (vor.owner[c] === 0 && vor.dist[c] < ownedFood) ownedFood = vor.dist[c];
  }
  const target = ownedFood < Infinity ? ownedFood : own.foodDist + 15;
  const want = lead <= 2 ? 4 : 0.8;
  score -= Math.min(target, 80) * want;
  if (me.hunger === 0) score += 4 * want;

  if (me.hunger > 100) {
    score -= Math.min(own.foodDist, 150) * (me.hunger - 100) * 0.6;
    if (own.foodDist >= HUNGER_LIMIT - me.hunger) score -= 30000;
  }

  // 短的時候離長蛇的頭遠一點
  const [hx, hy] = me.body[0];
  for (let i = 1; i < alive.length; i++) {
    const o = alive[i];
    const d = Math.abs(o.body[0][0] - hx) + Math.abs(o.body[0][1] - hy);
    if (o.body.length >= len && d < 4) score -= (4 - d) * 30;
  }
  return score;
}

function plausibleMoves(snake, freeAt) {
  const [hx, hy] = snake.body[0];
  const ok = DIRS.filter(([, dx, dy]) => {
    const x = hx + dx;
    const y = hy + dy;
    return inside(x, y) && freeAt[y * W + x] <= 1;
  });
  return ok.length ? ok : [DIRS[0]];
}

function move(state) {
  W = state.width;
  H = state.height;
  const tie = new Int16Array(W * H);
  const snakes = [
    { body: state.me.body, hunger: state.me.hunger, tie },
    // 對手的飢餓值看不到，當作 0
    ...state.others.map(o => ({ body: o.body, hunger: 0, tie })),
  ];
  const freeAt = buildFreeAt(snakes);
  const mine = plausibleMoves(snakes[0], freeAt);
  if (mine.length === 1) return mine[0][0];

  let combos = [[]];
  for (let i = 1; i < snakes.length; i++) {
    const options = plausibleMoves(snakes[i], freeAt);
    const next = [];
    for (const c of combos) for (const m of options) next.push([...c, m]);
    combos = next;
  }

  const start = Date.now();
  const stats = mine.map(() => ({ min: Infinity, sum: 0, n: 0 }));
  // 以對手組合為外層迴圈，超時時每個方向看過的情況仍然一樣多
  for (const combo of combos) {
    mine.forEach((m, i) => {
      const v = evaluate(simulate(snakes, [m, ...combo], state.food), state.turn + 1, state.others.length);
      const s = stats[i];
      s.min = Math.min(s.min, v);
      s.sum += v;
      s.n++;
    });
    if (Date.now() - start > 30) break;
  }

  let best = mine[0][0];
  let bestScore = -Infinity;
  stats.forEach((s, i) => {
    const score = s.min * 0.5 + (s.sum / s.n) * 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = mine[i][0];
    }
  });
  return best;
}

module.exports = { name: '佔地為王', move };
