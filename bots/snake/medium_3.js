// Claude Sonnet 5.6（強度 medium，第 3 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const DIRS = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]];
const STARVE = 200;

let lastTurn = -10;
let lastFood = new Set();

let W = 40;
let H = 24;

function inside(x, y) {
  return x >= 0 && y >= 0 && x < W && y < H;
}

// 每格要再過幾步才會空出來（0 代表現在就是空的）
function freeTimes(snakes) {
  const t = new Int16Array(W * H);
  for (const s of snakes) {
    const len = s.body.length;
    for (let i = 0; i < len; i++) {
      const [x, y] = s.body[i];
      if (!inside(x, y)) continue;
      const v = len - i + s.grow;
      const c = y * W + x;
      if (v > t[c]) t[c] = v;
    }
  }
  return t;
}

function neighbors(c) {
  const x = c % W;
  const out = [];
  if (c >= W) out.push(c - W);
  if (c < W * (H - 1)) out.push(c + W);
  if (x > 0) out.push(c - 1);
  if (x < W - 1) out.push(c + 1);
  return out;
}

// 只看自己能走到哪裡；碰得到已經讓開的自己身體，代表可以追著尾巴走
function flood(me, t) {
  const own = new Set(me.body.map(([x, y]) => y * W + x));
  const dist = new Int16Array(W * H).fill(-1);
  const start = me.body[0][1] * W + me.body[0][0];
  const queue = [start];
  dist[start] = 0;
  let escape = false;
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    const d = dist[c] + 1;
    for (const n of neighbors(c)) {
      if (dist[n] >= 0 || d < t[n]) continue;
      dist[n] = d;
      queue.push(n);
      if (own.has(n)) escape = true;
    }
  }
  return { area: queue.length - 1, dist, escape };
}

// 所有蛇頭同時往外擴張，算各自的地盤；同時到達時歸較長的蛇，一樣長就沒人拿
function territory(snakes, t) {
  const owner = new Int8Array(W * H).fill(-1);
  const dist = new Int16Array(W * H).fill(-1);
  const count = snakes.map(() => 0);
  let frontier = snakes.map((s, i) => {
    const c = s.body[0][1] * W + s.body[0][0];
    owner[c] = i;
    dist[c] = 0;
    return c;
  });
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const c of frontier) {
      const i = owner[c];
      if (i < 0) continue;
      for (const n of neighbors(c)) {
        if (d < t[n]) continue;
        if (dist[n] < 0) {
          dist[n] = d;
          owner[n] = i;
          next.push(n);
        } else if (dist[n] === d && owner[n] !== i) {
          const j = owner[n];
          const li = snakes[i].body.length;
          if (j < 0) continue;
          const lj = snakes[j].body.length;
          if (li > lj) owner[n] = i;
          else if (li === lj) owner[n] = -2;
        }
      }
    }
    for (const n of next) if (owner[n] >= 0) count[owner[n]]++;
    frontier = next;
  }
  return { owner, dist, count };
}

// 模擬所有蛇同時走一步，snakes[0] 是自己
function simulate(snakes, moves, food) {
  const next = snakes.map((s, i) => {
    const x = s.body[0][0] + DIRS[moves[i]][1];
    const y = s.body[0][1] + DIRS[moves[i]][2];
    const ate = food.has(y * W + x) && inside(x, y);
    const body = [[x, y]].concat(s.body);
    if (!ate) body.pop();
    return { body, grow: ate ? 1 : 0, ate, dead: !inside(x, y) };
  });

  for (let i = 0; i < next.length; i++) {
    const [x, y] = next[i].body[0];
    for (let j = 0; j < next.length; j++) {
      const other = next[j].body;
      for (let k = 1; k < other.length; k++) {
        if (other[k][0] === x && other[k][1] === y) next[i].dead = true;
      }
      if (i !== j && other[0][0] === x && other[0][1] === y &&
          next[i].body.length <= other.length) {
        next[i].dead = true;
      }
    }
  }
  return next;
}

function evaluate(next, food, hunger) {
  const me = next[0];
  const alive = next.filter(s => !s.dead);
  const starved = !me.ate && hunger + 1 >= STARVE;
  if (me.dead || starved) {
    // 同歸於盡比只有自己出局好一點
    return alive.length === 0 ? -8e8 : -1e9;
  }
  if (alive.length === 1 && next.length > 1) return 1e8;

  const t = freeTimes(alive);
  const solo = flood(me, t);
  const vor = territory(alive, t);
  const len = me.body.length;
  const [hx, hy] = me.body[0];

  let score = (next.length - alive.length) * 4000;

  if (solo.area < len + 2) {
    score -= solo.escape ? 3000 : 60000 + (len + 2 - solo.area) * 2000;
  }

  const mine = vor.count[0];
  score += mine * 8;
  if (mine < len * 1.5) score -= (len * 1.5 - mine) * (solo.escape ? 40 : 150);

  let longest = 0;
  for (let i = 1; i < alive.length; i++) {
    score -= vor.count[i] * 3;
    const l = alive[i].body.length;
    if (l > longest) longest = l;
    const [ox, oy] = alive[i].body[0];
    const gap = Math.abs(ox - hx) + Math.abs(oy - hy);
    if (l >= len && gap <= 3) score -= (4 - gap) * 120;
  }

  const newHunger = me.ate ? 0 : hunger + 1;
  let weight = len <= longest + 3 ? 22 : 6;
  if (newHunger > 80) weight += (newHunger - 80) * 2;

  if (me.ate) {
    score += 50 * Math.max(len <= longest + 3 ? 22 : 6, hunger > 80 ? 22 + (hunger - 80) * 2 : 0);
  } else {
    let owned = Infinity;
    let any = Infinity;
    for (const c of food) {
      const d = solo.dist[c];
      if (d < 0) continue;
      if (d < any) any = d;
      if (vor.owner[c] === 0 && d < owned) owned = d;
    }
    if (owned < Infinity) score += weight * Math.max(0, 45 - owned);
    else if (any < Infinity) score += weight * Math.max(0, 45 - any) * (newHunger > 130 ? 0.9 : 0.35);
  }

  // 稍微偏好中央，遠離牆角
  score -= (Math.abs(hx - (W - 1) / 2) + Math.abs(hy - (H - 1) / 2)) * 2;
  return score;
}

function legalMoves(s, t) {
  const out = [];
  for (let m = 0; m < 4; m++) {
    const x = s.body[0][0] + DIRS[m][1];
    const y = s.body[0][1] + DIRS[m][2];
    if (inside(x, y) && t[y * W + x] <= 1) out.push(m);
  }
  return out;
}

function choose(state) {
  const started = Date.now();
  W = state.width;
  H = state.height;

  const consecutive = state.turn === lastTurn + 1;
  const prevFood = consecutive ? lastFood : new Set();
  lastTurn = state.turn;
  lastFood = new Set(state.food.map(([x, y]) => y * W + x));
  const food = lastFood;

  // grow = 1：剛吃到食物，保守假設尾巴這回合不會移開
  const me = {
    body: state.me.body,
    grow: state.turn > 0 && state.me.hunger === 0 && state.me.body.length > 1 && consecutive ? 1 : 0
  };
  const others = state.others.map(o => ({
    body: o.body,
    grow: prevFood.has(o.body[0][1] * W + o.body[0][0]) ? 1 : 0
  }));
  const snakes = [me].concat(others);
  const t = freeTimes(snakes);

  const options = snakes.map(s => {
    const moves = legalMoves(s, t);
    return moves.length ? moves : [0];
  });

  let combos = [[]];
  for (let i = 1; i < snakes.length; i++) {
    const grown = [];
    for (const c of combos) for (const m of options[i]) grown.push(c.concat(m));
    combos = grown;
  }

  let best = null;
  let bestScore = -Infinity;
  for (const m of legalMoves(me, t)) {
    let worst = Infinity;
    let sum = 0;
    let n = 0;
    for (const c of combos) {
      const v = evaluate(simulate(snakes, [m].concat(c), food), food, state.me.hunger);
      if (v < worst) worst = v;
      sum += v;
      n++;
      if (Date.now() - started > 35) break;
    }
    const score = 0.5 * worst + 0.5 * (sum / n);
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
    if (Date.now() - started > 35 && best !== null && bestScore > -1e8) break;
  }

  if (best !== null) return DIRS[best][0];

  // 沒有確定安全的走法：挑場內、最快會空出來的格子賭一把
  let fallback = 'up';
  let soonest = Infinity;
  for (const [name, dx, dy] of DIRS) {
    const x = me.body[0][0] + dx;
    const y = me.body[0][1] + dy;
    if (inside(x, y) && t[y * W + x] < soonest) {
      soonest = t[y * W + x];
      fallback = name;
    }
  }
  return fallback;
}

module.exports = {
  name: '佔地為王',
  move(state) {
    return choose(state);
  }
};
