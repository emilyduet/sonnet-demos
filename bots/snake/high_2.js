// Claude Sonnet 5.6（強度 high，第 2 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const DIRS = ['up', 'right', 'down', 'left'];
const BUDGET_MS = 28;
const WIN = 1e7;
const TIMEOUT = { timeout: true };

let W = 0, H = 0, N = 0;
let NB, freeAt, owner, dist, queue, soloDist, soloQueue, blocked;

let prevFood = new Set();
let prevTurn = -10;

let deadline = 0;
// 只在本回合開始時決定，讓整棵搜尋樹用同一套權重
let foodWeight = 3;
let eatBonus = 150;
let pend = [];

function setup(w, h) {
  if (w === W && h === H) return;
  W = w; H = h; N = w * h;
  NB = new Int16Array(N * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = y * W + x;
      NB[c * 4] = y > 0 ? c - W : -1;
      NB[c * 4 + 1] = x < W - 1 ? c + 1 : -1;
      NB[c * 4 + 2] = y < H - 1 ? c + W : -1;
      NB[c * 4 + 3] = x > 0 ? c - 1 : -1;
    }
  }
  freeAt = new Int16Array(N);
  owner = new Int8Array(N);
  dist = new Int16Array(N);
  queue = new Int16Array(N);
  soloDist = new Int16Array(N);
  soloQueue = new Int16Array(N);
  blocked = new Uint8Array(N);
}

function manhattan(a, b) {
  return Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
}

// 目前可走的格子；會移開的尾巴視為可走
function legalMoves(st, i, ply) {
  blocked.fill(0);
  for (let j = 0; j < st.s.length; j++) {
    const s = st.s[j];
    if (!s.alive) continue;
    const keepTail = ply === 0 && pend[j];
    const end = keepTail ? s.b.length : s.b.length - 1;
    for (let k = 0; k < end; k++) blocked[s.b[k]] = 1;
  }
  const b = st.s[i].b;
  const out = [];
  for (let d = 0; d < 4; d++) {
    const n = NB[b[0] * 4 + d];
    if (n < 0 || blocked[n] || (b.length > 1 && n === b[1])) continue;
    out.push(n);
  }
  return out;
}

// 不在附近的對手只假設一種走法：能直走就直走
function likelyMove(st, i, ply) {
  const moves = legalMoves(st, i, ply);
  if (moves.length === 0) return -1;
  const b = st.s[i].b;
  if (b.length > 1) {
    const straight = 2 * b[0] - b[1];
    if (moves.indexOf(straight) >= 0) return straight;
  }
  return moves[0];
}

function replies(st, ply, radius) {
  const myHead = st.s[0].b[0];
  let combos = [[0]];
  for (let i = 1; i < st.s.length; i++) {
    const s = st.s[i];
    let list;
    if (!s.alive) {
      list = [-1];
    } else if (manhattan(myHead, s.b[0]) <= radius) {
      list = legalMoves(st, i, ply);
      if (list.length === 0) list = [-1];
      else list.sort((a, b) => manhattan(a, myHead) - manhattan(b, myHead));
    } else {
      list = [likelyMove(st, i, ply)];
    }
    const next = [];
    for (const c of combos) {
      for (const m of list) next.push(c.concat(m));
    }
    combos = next;
  }
  return combos;
}

function simulate(st, moves, ply) {
  const snakes = [];
  let food = st.f;
  const eaten = [];
  for (let i = 0; i < st.s.length; i++) {
    const s = st.s[i];
    if (!s.alive) { snakes.push(s); continue; }
    const head = moves[i];
    const eats = head >= 0 && st.f.indexOf(head) >= 0;
    const b = [head];
    const keep = eats ? s.b.length : s.b.length - 1;
    for (let k = 0; k < keep; k++) b.push(s.b[k]);
    let eat = s.eat;
    if (eats) {
      eaten.push(head);
      if (i === 0) eat += eatBonus - ply * 3;
    }
    snakes.push({ b, alive: true, h: eats ? 0 : s.h + 1, eat });
  }
  if (eaten.length) food = st.f.filter((f) => eaten.indexOf(f) < 0);

  blocked.fill(0);
  for (let i = 0; i < snakes.length; i++) {
    const s = snakes[i];
    if (!s.alive) continue;
    for (let k = 1; k < s.b.length; k++) blocked[s.b[k]] = 1;
    if (ply === 0 && pend[i]) blocked[st.s[i].b[st.s[i].b.length - 1]] = 1;
  }

  const dead = [];
  for (let i = 0; i < snakes.length; i++) {
    const s = snakes[i];
    if (!s.alive) continue;
    const head = s.b[0];
    let dies = head < 0 || blocked[head] === 1 || (i === 0 && s.h >= 200);
    for (let j = 0; j < snakes.length && !dies; j++) {
      const o = snakes[j];
      if (j === i || !o.alive || o.b[0] !== head) continue;
      const otherLen = o.b.length + (ply === 0 && j > 0 && pend[j] ? 1 : 0);
      if (s.b.length <= otherLen) dies = true;
    }
    if (dies) dead.push(i);
  }
  for (const i of dead) {
    const s = snakes[i];
    snakes[i] = { b: s.b, alive: false, h: s.h, eat: s.eat };
  }
  return { s: snakes, f: food };
}

function terminal(st, ply) {
  let others = 0;
  for (let i = 1; i < st.s.length; i++) if (st.s[i].alive) others++;
  if (!st.s[0].alive) return (others === 0 ? -WIN / 2 : -WIN) + ply * 1e4;
  if (others === 0) return WIN - ply * 1e4;
  return null;
}

function evaluate(st, ply) {
  const end = terminal(st, ply);
  if (end !== null) return end;

  const snakes = st.s;
  const me = snakes[0];
  const myLen = me.b.length;
  const myHead = me.b[0];

  freeAt.fill(0);
  const order = [];
  for (let i = 0; i < snakes.length; i++) {
    const s = snakes[i];
    if (!s.alive) continue;
    order.push(i);
    const L = s.b.length;
    for (let k = L - 1; k >= 0; k--) freeAt[s.b[k]] = L - k;
  }
  order.sort((a, b) => snakes[b].b.length - snakes[a].b.length);

  // 地盤：考慮尾巴會移開的多源 BFS，同時到達時長蛇得，一樣長則無主
  owner.fill(-1);
  const area = [0, 0, 0, 0, 0, 0];
  let qh = 0, qt = 0;
  for (const i of order) {
    const h = snakes[i].b[0];
    owner[h] = i;
    dist[h] = 0;
    queue[qt++] = h;
  }
  while (qh < qt) {
    const c = queue[qh++];
    const o = owner[c];
    if (o < 0) continue;
    area[o]++;
    const d = dist[c] + 1;
    for (let k = c * 4, e = k + 4; k < e; k++) {
      const n = NB[k];
      if (n < 0 || freeAt[n] > d) continue;
      const cur = owner[n];
      if (cur === -1) {
        owner[n] = o;
        dist[n] = d;
        queue[qt++] = n;
      } else if (cur >= 0 && cur !== o && dist[n] === d && snakes[cur].b.length === snakes[o].b.length) {
        owner[n] = -2;
      }
    }
  }

  // 只算自己一條蛇能走到的空間
  soloDist.fill(-1);
  soloDist[myHead] = 0;
  soloQueue[0] = myHead;
  let sh = 0, stl = 1;
  while (sh < stl) {
    const c = soloQueue[sh++];
    const d = soloDist[c] + 1;
    for (let k = c * 4, e = k + 4; k < e; k++) {
      const n = NB[k];
      if (n < 0 || soloDist[n] >= 0 || freeAt[n] > d) continue;
      soloDist[n] = d;
      soloQueue[stl++] = n;
    }
  }
  const space = stl - 1;
  const myArea = area[0] - 1;

  let score = me.eat;
  let maxOppLen = 0, maxOppArea = 0;
  for (let i = 1; i < snakes.length; i++) {
    const s = snakes[i];
    if (!s.alive) { score += 3000; continue; }
    const L = s.b.length;
    if (L > maxOppLen) maxOppLen = L;
    if (area[i] > maxOppArea) maxOppArea = area[i];
    if (area[i] - 1 < L) score += 150 + (L - area[i]) * 5;
    const gap = manhattan(myHead, s.b[0]);
    if (gap <= 3) score += L >= myLen ? -(4 - gap) * 20 : (4 - gap) * 6;
  }

  if (space < myLen) score -= 20000 + (myLen - space) * 300;
  if (myArea < myLen) {
    const tail = me.b[myLen - 1];
    let tailOk = false;
    for (let k = tail * 4, e = k + 4; k < e; k++) {
      const n = NB[k];
      if (n >= 0 && owner[n] === 0) tailOk = true;
    }
    const shortage = 1500 + (myLen - myArea) * 60;
    score -= tailOk ? shortage * 0.25 : shortage;
  }

  score += (250 * myArea - 100 * maxOppArea) / N;
  score += 35 * Math.max(-6, Math.min(myLen - maxOppLen, 5));

  let foodDist = 45;
  for (const f of st.f) {
    let d = 45;
    if (owner[f] === 0) d = dist[f];
    else if (soloDist[f] >= 0) d = soloDist[f] + 15;
    if (d < foodDist) foodDist = d;
  }
  score -= foodWeight * foodDist;
  if (me.h + foodDist > 185) score -= 4000 + (me.h + foodDist - 185) * 100;

  const x = myHead % W, y = (myHead / W) | 0;
  if (x === 0 || y === 0 || x === W - 1 || y === H - 1) score -= 6;

  return score;
}

function maxNode(st, depth, ply, alpha, beta, radius) {
  const end = terminal(st, ply);
  if (end !== null) return end;
  if (depth === 0) return evaluate(st, ply);
  if (Date.now() > deadline) throw TIMEOUT;

  const moves = legalMoves(st, 0, ply);
  if (moves.length === 0) return -WIN + (ply + 1) * 1e4;
  let best = -Infinity;
  for (const m of moves) {
    const v = minNode(st, m, depth, ply, alpha, beta, radius);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function minNode(st, myMove, depth, ply, alpha, beta, radius) {
  let best = Infinity;
  for (const combo of replies(st, ply, radius)) {
    if (Date.now() > deadline) throw TIMEOUT;
    combo[0] = myMove;
    const v = maxNode(simulate(st, combo, ply), depth - 1, ply + 1, alpha, beta, radius);
    if (v < best) best = v;
    if (best < beta) beta = best;
    if (beta <= alpha) break;
  }
  return best;
}

function search(st) {
  const head = st.s[0].b[0];
  const moves = legalMoves(st, 0, 0);
  if (moves.length === 0) return -1;
  if (moves.length === 1) return moves[0];

  // 第一層完整展開，同時取最壞值與平均值
  const roots = moves.map((m) => {
    let min = Infinity, sum = 0, count = 0;
    for (const combo of replies(st, 0, W + H)) {
      combo[0] = m;
      const v = evaluate(simulate(st, combo, 0), 1);
      if (v < min) min = v;
      sum += v;
      count++;
    }
    const avg = sum / count;
    return { m, avg, score: 0.75 * min + 0.25 * avg };
  });
  roots.sort((a, b) => b.score - a.score);
  let choice = roots[0].m;

  try {
    for (let depth = 2; depth <= 10; depth++) {
      const radius = Math.min(2 * depth + 2, 14);
      let best = -Infinity, bestRoot = null;
      for (const r of roots) {
        const threshold = (best - 0.25 * r.avg) / 0.75;
        const v = minNode(st, r.m, depth, 0, threshold, Infinity, radius);
        const score = 0.75 * v + 0.25 * r.avg;
        if (bestRoot === null || (v > threshold && score > best)) {
          best = score;
          bestRoot = r;
        }
      }
      // 最壞情況必死時，沿用上一層較有區別力的判斷
      if (best < -WIN / 4) break;
      choice = bestRoot.m;
      roots.splice(roots.indexOf(bestRoot), 1);
      roots.unshift(bestRoot);
      if (best > WIN / 2) break;
    }
  } catch (e) {
    if (e !== TIMEOUT) throw e;
  }
  return choice >= 0 ? choice : head;
}

function directionTo(from, to) {
  for (let d = 0; d < 4; d++) if (NB[from * 4 + d] === to) return DIRS[d];
  return null;
}

// 出錯或無路可走時的保底走法
function fallback(state) {
  const [hx, hy] = state.me.body[0];
  const taken = new Set();
  for (const s of [state.me, ...state.others]) {
    for (let k = 0; k < s.body.length - 1; k++) taken.add(s.body[k][0] + ',' + s.body[k][1]);
  }
  const steps = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let d = 0; d < 4; d++) {
    const x = hx + steps[d][0], y = hy + steps[d][1];
    if (x >= 0 && y >= 0 && x < state.width && y < state.height && !taken.has(x + ',' + y)) return DIRS[d];
  }
  return 'up';
}

module.exports = {
  name: '圍地龍',

  move(state) {
    try {
      deadline = Date.now() + BUDGET_MS;
      setup(state.width, state.height);
      const id = (p) => p[1] * W + p[0];

      const all = [state.me, ...state.others];
      const st = {
        s: all.map((s, i) => ({
          b: s.body.map(id),
          alive: true,
          h: i === 0 ? state.me.hunger : 0,
          eat: 0,
        })),
        f: state.food.map(id),
      };

      const consecutive = state.turn === prevTurn + 1;
      pend = st.s.map((s, i) => {
        if (i === 0) return state.turn > 1 && state.me.hunger === 0;
        return consecutive && prevFood.has(s.b[0]);
      });
      prevFood = new Set(st.f);
      prevTurn = state.turn;

      const myLen = st.s[0].b.length;
      let maxOpp = 0;
      for (let i = 1; i < st.s.length; i++) maxOpp = Math.max(maxOpp, st.s[i].b.length);
      const lead = myLen - maxOpp;
      foodWeight = lead < 3 ? 3.5 : lead < 7 ? 1.5 : 0.3;
      if (state.turn > 1250 && lead < 3) foodWeight = 7;
      const hunger = state.me.hunger;
      if (hunger > 80) foodWeight = Math.max(foodWeight, 3 + (hunger - 80) / 8);
      eatBonus = 30 + 45 * foodWeight;

      const target = search(st);
      return (target >= 0 && directionTo(st.s[0].b[0], target)) || fallback(state);
    } catch (e) {
      return fallback(state);
    }
  },
};
