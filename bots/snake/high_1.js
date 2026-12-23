// Claude Sonnet 5.6（強度 high，第 1 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const NAMES = ['up', 'down', 'left', 'right'];
const BUDGET_MS = 22;
const MAX_DEPTH = 24;
const PAD = 64;
const STARVE = 200;
const LAST_TURN = 1500;
const DECIDED = 500000;
const TIMEOUT = {};

const now = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();

let W = 0;
let N = 0;
let OFF, wall, occ, food, freeBase, freeAt, owner, dist, queue, occStack, foodStack, snakes, saved;
let turn = 0;
let deadline = 0;
let canAbort = false;
const far = [false, false, false];

function allocate(width, height) {
  W = width + 2;
  N = W * (height + 2);
  OFF = [-W, W, -1, 1];
  wall = new Uint8Array(N);
  freeBase = new Int16Array(N);
  for (let c = 0; c < N; c++) {
    const x = c % W;
    const y = (c / W) | 0;
    if (x === 0 || x === W - 1 || y === 0 || y === height + 1) {
      wall[c] = 1;
      freeBase[c] = 32767;
    }
  }
  occ = new Uint8Array(N);
  food = new Uint8Array(N);
  freeAt = new Int16Array(N);
  owner = new Int8Array(N);
  dist = new Int16Array(N);
  queue = new Int16Array(N);
  occStack = [];
  foodStack = [];
  for (let p = 0; p <= MAX_DEPTH; p++) {
    occStack.push(new Uint8Array(N));
    foodStack.push(new Uint8Array(N));
  }
  saved = new Int32Array((MAX_DEPTH + 1) * 15);
  snakes = [0, 1, 2].map(() => ({
    cells: new Int16Array(N + PAD * 2),
    h: PAD, len: 0, hunger: 0, alive: false, eatPly: 0,
  }));
}

function load(state) {
  if (W !== state.width + 2 || N !== (state.width + 2) * (state.height + 2)) {
    allocate(state.width, state.height);
  }
  occ.fill(0);
  food.fill(0);
  turn = state.turn;
  const index = (p) => (p[1] + 1) * W + p[0] + 1;
  for (const f of state.food) food[index(f)] = 1;
  const all = [state.me, ...state.others];
  for (let i = 0; i < 3; i++) {
    const s = snakes[i];
    s.h = PAD;
    s.eatPly = 0;
    s.alive = i < all.length;
    s.len = s.alive ? all[i].body.length : 0;
    s.hunger = i === 0 ? state.me.hunger : 0;
    for (let k = 0; k < s.len; k++) {
      const c = index(all[i].body[k]);
      s.cells[PAD + k] = c;
      occ[c]++;
    }
  }
}

function apply(dirs, ply) {
  occStack[ply].set(occ);
  foodStack[ply].set(food);
  for (let i = 0; i < 3; i++) {
    const s = snakes[i];
    const b = ply * 15 + i * 5;
    saved[b] = s.h;
    saved[b + 1] = s.len;
    saved[b + 2] = s.hunger;
    saved[b + 3] = s.alive ? 1 : 0;
    saved[b + 4] = s.eatPly;
    if (!s.alive) continue;
    const head = s.cells[s.h] + OFF[dirs[i]];
    s.cells[--s.h] = head;
    if (food[head]) {
      s.len++;
      s.hunger = 0;
      if (!s.eatPly) s.eatPly = ply + 1;
    } else {
      s.hunger++;
      occ[s.cells[s.h + s.len]]--;
    }
  }

  let dying = 0;
  for (let i = 0; i < 3; i++) {
    const s = snakes[i];
    if (!s.alive) continue;
    const head = s.cells[s.h];
    let dies = wall[head] === 1 || occ[head] > 0 || s.hunger >= STARVE;
    for (let j = 0; j < 3 && !dies; j++) {
      const o = snakes[j];
      if (j !== i && o.alive && o.cells[o.h] === head && o.len >= s.len) dies = true;
    }
    if (dies) dying |= 1 << i;
  }

  for (let i = 0; i < 3; i++) {
    const s = snakes[i];
    if (!s.alive) continue;
    const head = s.cells[s.h];
    food[head] = 0;
    if (dying & (1 << i)) {
      s.alive = false;
      for (let k = 1; k < s.len; k++) occ[s.cells[s.h + k]]--;
    } else {
      occ[head]++;
    }
  }
}

function undo(ply) {
  occ.set(occStack[ply]);
  food.set(foodStack[ply]);
  for (let i = 0; i < 3; i++) {
    const s = snakes[i];
    const b = ply * 15 + i * 5;
    s.h = saved[b];
    s.len = saved[b + 1];
    s.hunger = saved[b + 2];
    s.alive = saved[b + 3] === 1;
    s.eatPly = saved[b + 4];
  }
}

function isTail(c) {
  if (occ[c] !== 1) return false;
  for (let i = 0; i < 3; i++) {
    const s = snakes[i];
    if (s.alive && s.cells[s.h + s.len - 1] === c) return true;
  }
  return false;
}

function candidates(i) {
  const s = snakes[i];
  const head = s.cells[s.h];
  const list = [];
  for (let d = 0; d < 4; d++) {
    const c = head + OFF[d];
    if (!wall[c] && (occ[c] === 0 || isTail(c))) list.push(d);
  }
  return list;
}

function manhattan(a, b) {
  return Math.abs((a % W) - (b % W)) + Math.abs(((a / W) | 0) - ((b / W) | 0));
}

function foodGap(c) {
  let best = 999;
  for (let f = W + 1; f < N - W - 1; f++) {
    if (food[f]) {
      const m = manhattan(c, f);
      if (m < best) best = m;
    }
  }
  return best;
}

function opponentMoves(i) {
  const s = snakes[i];
  if (!s.alive) return [0];
  const list = candidates(i);
  if (list.length === 0) return [0];
  if (list.length === 1) return list;
  const head = s.cells[s.h];
  if (far[i]) {
    let best = list[0];
    let bestGap = Infinity;
    for (const d of list) {
      const gap = foodGap(head + OFF[d]);
      if (gap < bestGap) {
        bestGap = gap;
        best = d;
      }
    }
    return [best];
  }
  // Moves toward my head go first so that alpha-beta cuts earlier.
  const mine = snakes[0].cells[snakes[0].h];
  return list.sort((a, b) => manhattan(head + OFF[a], mine) - manhattan(head + OFF[b], mine));
}

function terminal(ply) {
  const me = snakes[0];
  const a = snakes[1];
  const b = snakes[2];
  if (!me.alive) return (a.alive || b.alive ? -1000000 : -800000) + ply * 1000;
  if (!a.alive && !b.alive) return 1000000 - ply * 1000;
  if (turn + ply >= LAST_TURN) {
    const longest = Math.max(a.alive ? a.len : 0, b.alive ? b.len : 0);
    if (me.len > longest) return 900000;
    return me.len === longest ? 0 : -900000;
  }
  return null;
}

function evaluate(ply) {
  freeAt.set(freeBase);
  owner.fill(-1);
  const order = [];
  for (let i = 0; i < 3; i++) {
    const s = snakes[i];
    if (!s.alive) continue;
    order.push(i);
    for (let k = 0; k < s.len; k++) {
      const c = s.cells[s.h + k];
      if (s.len - k > freeAt[c]) freeAt[c] = s.len - k;
    }
  }
  // Longer snakes claim tied cells first; I lose ties against equal length.
  order.sort((x, y) => snakes[y].len - snakes[x].len || (x === 0 ? 1 : y === 0 ? -1 : 0));

  const area = [0, 0, 0];
  let qh = 0;
  let qt = 0;
  for (const i of order) {
    const c = snakes[i].cells[snakes[i].h];
    owner[c] = i;
    dist[c] = 0;
    queue[qt++] = c;
  }
  let foodDist = -1;
  while (qh < qt) {
    const c = queue[qh++];
    const i = owner[c];
    const d = dist[c] + 1;
    for (let k = 0; k < 4; k++) {
      const n = c + OFF[k];
      if (owner[n] !== -1 || freeAt[n] > d) continue;
      owner[n] = i;
      dist[n] = d;
      area[i]++;
      if (i === 0 && foodDist < 0 && food[n]) foodDist = d;
      queue[qt++] = n;
    }
  }

  const me = snakes[0];
  const tailReach = owner[me.cells[me.h + me.len - 1]] === 0;
  let score = area[0];
  let longest = 0;
  for (let i = 1; i < 3; i++) {
    const o = snakes[i];
    if (!o.alive) {
      score += 300;
      continue;
    }
    if (o.len > longest) longest = o.len;
    score -= 0.35 * area[i];
    if (area[i] < o.len && owner[o.cells[o.h + o.len - 1]] !== i) score += 150;
  }

  const need = me.len + 3;
  if (area[0] < need) {
    const deficit = (need - area[0]) / need;
    score -= tailReach ? 200 * deficit : 2000 + 3000 * deficit;
  } else if (!tailReach && area[0] < me.len * 2) {
    score -= 40;
  }

  const lead = me.len - longest;
  const late = turn > 1200;
  score += 25 * Math.min(lead, 4) + 2 * Math.max(0, Math.min(lead, 12) - 4);
  if (late) score += 60 * Math.min(lead, 6);

  let foodWeight = lead < 4 || (late && lead < 6) ? 2 : 0.2;
  if (me.hunger > 90) foodWeight = Math.max(foodWeight, (me.hunger - 90) / 8);

  if (me.eatPly) {
    score += foodWeight * 8 - me.eatPly;
  } else {
    const d = foodDist < 0 ? 70 : foodDist;
    score -= foodWeight * d;
    if (me.hunger > 120 && me.hunger + d >= STARVE - 3) score -= 3000;
  }
  return score;
}

function maxNode(ply, depth, alpha, beta) {
  if (canAbort && now() > deadline) throw TIMEOUT;
  const list = candidates(0);
  if (list.length === 0) list.push(0);
  let best = -Infinity;
  for (const m of list) {
    const v = minNode(m, ply, depth, alpha, beta);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

function minNode(mine, ply, depth, alpha, beta) {
  const first = opponentMoves(1);
  const second = opponentMoves(2);
  let best = Infinity;
  for (const a of first) {
    for (const b of second) {
      if (canAbort && now() > deadline) throw TIMEOUT;
      apply([mine, a, b], ply);
      let v = terminal(ply + 1);
      if (v === null) {
        v = depth <= 1 ? evaluate(ply + 1) : maxNode(ply + 1, depth - 1, alpha, Math.min(beta, best));
      }
      undo(ply);
      if (v < best) best = v;
      if (best <= alpha) return best;
    }
  }
  return best;
}

function move(state) {
  deadline = now() + BUDGET_MS;
  load(state);

  const moves = candidates(0);
  if (moves.length === 0) return 'up';
  if (moves.length === 1) return NAMES[moves[0]];

  const head = snakes[0].cells[snakes[0].h];
  for (let i = 1; i < 3; i++) {
    const s = snakes[i];
    far[i] = s.alive && manhattan(head, s.cells[s.h]) > 8;
  }

  let best = moves[0];
  for (let depth = 1; depth <= MAX_DEPTH; depth++) {
    // Depth 1 always completes so there is a sound answer to fall back on.
    canAbort = depth > 1;
    let current = -1;
    let currentValue = -Infinity;
    try {
      for (const m of moves) {
        const v = minNode(m, 0, depth, currentValue, Infinity);
        if (v > currentValue) {
          currentValue = v;
          current = m;
        }
      }
    } catch (e) {
      if (e !== TIMEOUT) throw e;
      // The previous best is searched first, so a partial improvement is valid.
      if (current >= 0 && currentValue > -DECIDED) best = current;
      break;
    }
    // If every move loses under worst-case play, trust the shallower, less paranoid answer.
    if (currentValue < -DECIDED && depth > 1) break;
    best = current;
    if (currentValue > DECIDED) break;
    moves.splice(moves.indexOf(best), 1);
    moves.unshift(best);
  }
  return NAMES[best];
}

module.exports = { name: '圈地蛇', move };
