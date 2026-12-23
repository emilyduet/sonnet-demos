// Claude Sonnet 5.6（強度 medium，第 2 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const DIRS = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]];
const MAX_TURN = 1500;
const STARVE = 200;

let W = 0, H = 0, N = 0;
let neigh, freeAt, dist, owner, queue, soloSeen, soloDist;
let memory = { turn: -1, food: new Set() };

function init(w, h) {
  if (w === W && h === H) return;
  W = w; H = h; N = w * h;
  neigh = new Int16Array(N * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d][1], ny = y + DIRS[d][2];
        neigh[(y * W + x) * 4 + d] = nx < 0 || ny < 0 || nx >= W || ny >= H ? -1 : ny * W + nx;
      }
    }
  }
  freeAt = new Int16Array(N);
  dist = new Int16Array(N);
  owner = new Int8Array(N);
  queue = new Int16Array(N);
  soloSeen = new Uint8Array(N);
  soloDist = new Int16Array(N);
}

// snakes[0] 一定是我。回傳每條蛇走完這一步的樣子。
function simulate(snakes, moves, food) {
  const next = snakes.map((s, i) => {
    const head = neigh[s.cells[0] * 4 + moves[i]];
    const ate = head >= 0 && food.has(head);
    const cells = [head].concat(s.cells);
    if (!ate && !s.justAte) cells.pop();
    return { cells, len: s.len + (ate ? 1 : 0), ate, justAte: ate, alive: head >= 0 };
  });

  const body = new Uint8Array(N);
  for (const s of next) {
    for (let j = 1; j < s.cells.length; j++) body[s.cells[j]] = 1;
  }
  const dead = next.map((s, i) => {
    if (!s.alive || body[s.cells[0]]) return true;
    return next.some((o, k) => k !== i && o.cells[0] === s.cells[0] && o.len >= s.len);
  });
  next.forEach((s, i) => { s.alive = !dead[i]; });
  return next;
}

function fillFreeAt(snakes) {
  freeAt.fill(0);
  for (const s of snakes) {
    if (!s.alive) continue;
    const k = s.cells.length;
    const extra = s.justAte ? 1 : 0;
    for (let j = 0; j < k; j++) {
      const c = s.cells[j];
      const t = k - j + extra;
      if (t > freeAt[c]) freeAt[c] = t;
    }
  }
}

// 只算自己：考慮身體會陸續讓開，能走到幾格、追不追得到尾巴。
function soloSpace(me) {
  soloSeen.fill(0);
  const start = me.cells[0];
  const tail = me.cells[me.cells.length - 1];
  soloSeen[start] = 1;
  soloDist[start] = 0;
  queue[0] = start;
  let h = 0, t = 1, reachTail = false;
  while (h < t) {
    const c = queue[h++];
    const d = soloDist[c] + 1;
    for (let k = 0; k < 4; k++) {
      const n = neigh[c * 4 + k];
      if (n < 0 || soloSeen[n] || freeAt[n] > d) continue;
      if (n === tail) reachTail = true;
      soloSeen[n] = 1;
      soloDist[n] = d;
      queue[t++] = n;
    }
  }
  return { count: t - 1, reachTail };
}

// 勢力範圍：誰先走到就是誰的；同時到時長的贏。
function territory(snakes) {
  dist.fill(-1);
  owner.fill(-1);
  const order = snakes.map((_, i) => i)
    .filter(i => snakes[i].alive)
    .sort((a, b) => snakes[b].len - snakes[a].len);
  let h = 0, t = 0;
  for (const i of order) {
    const c = snakes[i].cells[0];
    dist[c] = 0;
    owner[c] = i;
    queue[t++] = c;
  }
  const counts = snakes.map(() => 0);
  while (h < t) {
    const c = queue[h++];
    const o = owner[c];
    if (o < 0) continue;
    if (dist[c] > 0) counts[o]++;
    const d = dist[c] + 1;
    for (let k = 0; k < 4; k++) {
      const n = neigh[c * 4 + k];
      if (n < 0 || freeAt[n] > d) continue;
      if (dist[n] === -1) {
        dist[n] = d;
        owner[n] = o;
        queue[t++] = n;
      } else if (dist[n] === d && owner[n] >= 0 && owner[n] !== o &&
                 snakes[owner[n]].len === snakes[o].len) {
        owner[n] = -1;
      }
    }
  }
  return counts;
}

function evaluate(snakes, food, turn, hunger) {
  const me = snakes[0];
  const rivals = snakes.filter((s, i) => i > 0 && s.alive);
  if (snakes.length > 1 && rivals.length === 0) return 1e6;

  fillFreeAt(snakes);
  const space = soloSpace(me);
  const counts = territory(snakes);
  let score = 0;

  const need = me.len + 3;
  if (space.count < need) {
    const lack = 1 - space.count / need;
    score -= (space.reachTail ? 20000 : 150000) + 200000 * lack;
  }
  if (counts[0] < need) score -= (need - counts[0]) * (space.reachTail ? 60 : 400);
  if (space.reachTail) score += 300;

  score += counts[0] * 4 + Math.min(space.count, 200);
  let longest = 0;
  snakes.forEach((s, i) => {
    if (i === 0 || !s.alive) return;
    score -= counts[i] * 1.2;
    if (s.len > longest) longest = s.len;
  });
  // 少一個對手很有價值
  score += (snakes.length - 1 - rivals.length) * 3000;

  let foodDist = Infinity, anyDist = Infinity;
  for (const f of food) {
    if (me.ate && f === me.cells[0]) continue;
    const d = dist[f];
    if (d < 0) continue;
    if (d < anyDist) anyDist = d;
    if (owner[f] === 0 && d < foodDist) foodDist = d;
  }
  if (foodDist === Infinity) foodDist = anyDist + 10;

  const newHunger = me.ate ? 0 : hunger + 1;
  const slack = STARVE - newHunger;
  if (!me.ate && slack <= 0) return -900000;

  let want = 60;
  if (rivals.length && me.len <= longest + 2) want = 260;
  if (me.len < 8) want = Math.max(want, 220);
  if (turn > 1200 && me.len <= longest + 1) want = 600;
  if (newHunger > 100) want = Math.max(want, 60 + (newHunger - 100) * 12);

  if (me.ate) score += want * 1.3 + (hunger > 100 ? 2000 : 0);
  else if (foodDist < Infinity) score += want / (foodDist + 1) - foodDist * (want / 100);

  if (!me.ate && slack < anyDist + 25) score -= 30000 + Math.min(anyDist, 200) * 500;

  // 比對手長就靠過去壓迫；比較短就離遠一點
  const hx = me.cells[0] % W, hy = Math.floor(me.cells[0] / W);
  for (const r of rivals) {
    const d = Math.abs(r.cells[0] % W - hx) + Math.abs(Math.floor(r.cells[0] / W) - hy);
    if (me.len > r.len + 1) score -= d * 2;
    else if (d < 5) score -= (5 - d) * 15;
  }

  // 貼牆容易被封死
  if (hx === 0 || hy === 0 || hx === W - 1 || hy === H - 1) score -= 25;
  return score;
}

function plausibleMoves(snakes, i) {
  const blocked = new Uint8Array(N);
  for (const s of snakes) {
    const end = s.justAte ? s.cells.length : s.cells.length - 1;
    for (let j = 0; j < end; j++) blocked[s.cells[j]] = 1;
  }
  const res = [];
  for (let d = 0; d < 4; d++) {
    const n = neigh[snakes[i].cells[0] * 4 + d];
    if (n >= 0 && !blocked[n]) res.push(d);
  }
  return res;
}

function combos(lists) {
  return lists.reduce((acc, list) => {
    const out = [];
    for (const a of acc) for (const m of list) out.push(a.concat(m));
    return out;
  }, [[]]);
}

function decide(state) {
  init(state.width, state.height);
  const turn = state.turn;
  const food = new Set(state.food.map(f => f[1] * W + f[0]));
  const lastFood = turn === memory.turn + 1 ? memory.food : null;
  memory = { turn, food };

  const toSnake = body => {
    const cells = body.map(p => p[1] * W + p[0]);
    return { cells, len: cells.length, alive: true, ate: false, justAte: false };
  };
  const snakes = [toSnake(state.me.body)].concat(state.others.map(o => toSnake(o.body)));
  snakes[0].justAte = turn > 1 && state.me.hunger === 0;
  for (let i = 1; i < snakes.length; i++) {
    snakes[i].justAte = lastFood !== null && lastFood.has(snakes[i].cells[0]);
  }

  let mine = plausibleMoves(snakes, 0);
  if (mine.length === 0) mine = [0, 1, 2, 3].filter(d => neigh[snakes[0].cells[0] * 4 + d] >= 0);
  if (mine.length === 0) return 'up';

  const theirs = [];
  for (let i = 1; i < snakes.length; i++) {
    const m = plausibleMoves(snakes, i);
    theirs.push(m.length ? m : [0]);
  }
  const replies = combos(theirs);

  let best = mine[0], bestScore = -Infinity;
  for (const move of mine) {
    let deaths = 0, sum = 0, worst = Infinity, alive = 0;
    for (const reply of replies) {
      const next = simulate(snakes, [move].concat(reply), food);
      if (!next[0].alive) { deaths++; continue; }
      const v = evaluate(next, food, turn, state.me.hunger);
      alive++;
      sum += v;
      if (v < worst) worst = v;
    }
    let score = -2e6 * (deaths / replies.length);
    if (alive) score += 0.5 * worst + 0.5 * (sum / alive);
    if (score > bestScore) { bestScore = score; best = move; }
  }
  return DIRS[best][0];
}

module.exports = {
  name: '留後路',
  move(state) {
    return decide(state);
  }
};
