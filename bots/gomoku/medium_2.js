// Claude Sonnet 5.6（強度 medium，第 2 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const N = 15, CELLS = N * N;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
const POW3 = [1, 3, 9, 27, 81, 243, 729, 2187];

// 棋型
const TWO = 1, OPEN2 = 2, THREE = 3, OPEN3 = 4, FOUR = 5, OPEN4 = 6, FIVE = 7;
const SHAPE_VAL = [0, 3, 14, 16, 70, 90, 500, 5000];

// 格子旗標
const F_FIVE = 1, F_FLEX = 2, F_FOUR = 4, F_OPEN3 = 8, F_43 = 16, F_33 = 32;

const WIN = 10000000, WIN_BOUND = WIN - 1000;

// 9 格線段（中心為己方）→ 棋型；0 空、1 己、2 擋
const TABLE = (function () {
  const memo = new Map();
  function isFive(a) {
    let run = 0;
    for (let i = 0; i < 9; i++) {
      if (a[i] === 1) { if (++run >= 5) return true; } else run = 0;
    }
    return false;
  }
  function classify(a) {
    let key = 0;
    for (let i = 0; i < 9; i++) key = key * 3 + a[i];
    let res = memo.get(key);
    if (res !== undefined) return res;
    if (isFive(a)) res = FIVE;
    else {
      let n = 0;
      for (let i = 0; i < 9; i++) {
        if (a[i] !== 0) continue;
        a[i] = 1;
        if (isFive(a)) n++;
        a[i] = 0;
      }
      if (n >= 2) res = OPEN4;
      else if (n === 1) res = FOUR;
      else {
        const seen = [0, 0, 0, 0, 0, 0, 0, 0];
        for (let i = 0; i < 9; i++) {
          if (a[i] !== 0) continue;
          a[i] = 1;
          seen[classify(a)] = 1;
          a[i] = 0;
        }
        res = seen[OPEN4] ? OPEN3 : seen[FOUR] ? THREE : seen[OPEN3] ? OPEN2 : seen[THREE] ? TWO : 0;
      }
    }
    memo.set(key, res);
    return res;
  }
  const t = new Uint8Array(6561);
  const a = [0, 0, 0, 0, 1, 0, 0, 0, 0];
  for (let code = 0; code < 6561; code++) {
    let x = code;
    for (let j = 0; j < 8; j++) {
      a[j < 4 ? j : j + 1] = x % 3;
      x = (x / 3) | 0;
    }
    t[code] = classify(a);
  }
  return t;
})();

// NB[p*32+d*8+j]：落子在 p 時受影響的格子 q，p 位於 q 的第 j 個鄰位
const NB = new Int16Array(CELLS * 32);
const NEAR = [];
for (let p = 0; p < CELLS; p++) {
  const r = (p / N) | 0, c = p % N;
  for (let d = 0; d < 4; d++) {
    for (let j = 0; j < 8; j++) {
      const k = j < 4 ? j - 4 : j - 3;
      const y = r - k * DIRS[d][0], x = c - k * DIRS[d][1];
      NB[p * 32 + d * 8 + j] = (y >= 0 && y < N && x >= 0 && x < N) ? y * N + x : -1;
    }
  }
  const list = [];
  for (let y = Math.max(0, r - 2); y <= Math.min(N - 1, r + 2); y++) {
    for (let x = Math.max(0, c - 2); x <= Math.min(N - 1, c + 2); x++) {
      if (y !== r || x !== c) list.push(y * N + x);
    }
  }
  NEAR.push(list);
}

const rand32 = () => (Math.random() * 4294967296) | 0;
const Z1 = [null, [], []], Z2 = [null, [], []];
for (let s = 1; s <= 2; s++) {
  for (let p = 0; p < CELLS; p++) { Z1[s].push(rand32()); Z2[s].push(rand32()); }
}
const SIDE1 = rand32(), SIDE2 = rand32();

const cell = new Uint8Array(CELLS);
const near = new Int16Array(CELLS);
const code = [null, new Int32Array(CELLS * 4), new Int32Array(CELLS * 4)];
const F = [null, new Uint8Array(CELLS), new Uint8Array(CELLS)];
const V = [null, new Int32Array(CELLS), new Int32Array(CELLS)];
const sum = [0, 0, 0];
const nFive = [0, 0, 0], nFlex = [0, 0, 0], n43 = [0, 0, 0], n33 = [0, 0, 0];
const history = [null, new Int32Array(CELLS), new Int32Array(CELLS)];
let h1 = 0, h2 = 0, stones = 0;
let deadline = 0, stopped = false, ticks = 0;
let tt = new Map();

function setDeadline(t) { deadline = t; stopped = false; }
function timeUp() {
  if (!stopped && (++ticks & 63) === 0 && Date.now() >= deadline) stopped = true;
  return stopped;
}

function refresh(p, s) {
  const oldF = F[s][p];
  if (oldF) {
    if (oldF & F_FIVE) nFive[s]--;
    if (oldF & F_FLEX) nFlex[s]--;
    if (oldF & F_43) n43[s]--;
    if (oldF & F_33) n33[s]--;
  }
  let f = 0, v = 0;
  if (cell[p] === 0) {
    let fours = 0, threes = 0, open4 = false;
    const cs = code[s];
    for (let d = 0; d < 4; d++) {
      const sh = TABLE[cs[p * 4 + d]];
      v += SHAPE_VAL[sh];
      if (sh === FIVE) f |= F_FIVE;
      else if (sh === OPEN4) { open4 = true; fours++; }
      else if (sh === FOUR) fours++;
      else if (sh === OPEN3) threes++;
    }
    if (fours) f |= F_FOUR;
    if (threes) f |= F_OPEN3;
    if (open4 || fours >= 2) { f |= F_FLEX; v += 2000; }
    else if (fours && threes) { f |= F_43; v += 1000; }
    else if (threes >= 2) { f |= F_33; v += 400; }
  }
  if (f) {
    if (f & F_FIVE) nFive[s]++;
    if (f & F_FLEX) nFlex[s]++;
    if (f & F_43) n43[s]++;
    if (f & F_33) n33[s]++;
  }
  F[s][p] = f;
  sum[s] += v - V[s][p];
  V[s][p] = v;
}

function update(p, s, sign) {
  const o = 3 - s;
  for (let d = 0; d < 4; d++) {
    for (let j = 0; j < 8; j++) {
      const q = NB[p * 32 + d * 8 + j];
      if (q < 0) continue;
      const i = q * 4 + d;
      code[s][i] += sign * POW3[j];
      code[o][i] += sign * 2 * POW3[j];
      if (cell[q] === 0) { refresh(q, 1); refresh(q, 2); }
    }
  }
  const list = NEAR[p];
  for (let i = 0; i < list.length; i++) near[list[i]] += sign;
  h1 ^= Z1[s][p];
  h2 ^= Z2[s][p];
  stones += sign;
}

function play(p, s) {
  cell[p] = s;
  refresh(p, 1); refresh(p, 2);
  update(p, s, 1);
}

function undo(p) {
  const s = cell[p];
  cell[p] = 0;
  update(p, s, -1);
  refresh(p, 1); refresh(p, 2);
}

function init(board) {
  cell.fill(0); near.fill(0);
  for (let s = 1; s <= 2; s++) {
    F[s].fill(0); V[s].fill(0); history[s].fill(0);
    sum[s] = nFive[s] = nFlex[s] = n43[s] = n33[s] = 0;
  }
  h1 = h2 = stones = 0;
  for (let p = 0; p < CELLS; p++) {
    const r = (p / N) | 0, c = p % N;
    for (let d = 0; d < 4; d++) {
      let v = 0;
      for (let j = 0; j < 8; j++) {
        const k = j < 4 ? j - 4 : j - 3;
        const y = r + k * DIRS[d][0], x = c + k * DIRS[d][1];
        if (y < 0 || y >= N || x < 0 || x >= N) v += 2 * POW3[j];
      }
      code[1][p * 4 + d] = v;
      code[2][p * 4 + d] = v;
    }
  }
  for (let p = 0; p < CELLS; p++) { refresh(p, 1); refresh(p, 2); }
  for (let p = 0; p < CELLS; p++) {
    const s = board[(p / N) | 0][p % N];
    if (s === 1 || s === 2) play(p, s);
  }
}

function findFlag(s, flag) {
  const f = F[s];
  for (let p = 0; p < CELLS; p++) if (f[p] & flag) return p;
  return -1;
}

// 連續衝四取勝，回傳第一手或 -1
function vcf(s, depth) {
  if (nFive[s]) return findFlag(s, F_FIVE);
  const o = 3 - s;
  if (depth <= 0 || nFive[o] >= 2 || timeUp()) return -1;
  let moves;
  if (nFive[o]) {
    const b = findFlag(o, F_FIVE);
    if (!(F[s][b] & F_FOUR)) return -1;
    moves = [b];
  } else {
    moves = [];
    for (let p = 0; p < CELLS; p++) if (F[s][p] & F_FOUR) moves.push(p);
    moves.sort((a, b) => V[s][b] - V[s][a]);
  }
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    let won = false;
    play(m, s);
    if (!nFive[o]) {
      if (nFive[s] >= 2) won = true;
      else if (nFive[s] === 1) {
        const d = findFlag(s, F_FIVE);
        play(d, o);
        won = vcf(s, depth - 1) >= 0;
        undo(d);
      }
    }
    undo(m);
    if (won) return m;
    if (stopped) break;
  }
  return -1;
}

// 連續威脅（衝四＋活三）取勝，回傳第一手或 -1
function vct(s, depth) {
  if (nFive[s]) return findFlag(s, F_FIVE);
  const o = 3 - s;
  if (nFive[o] >= 2 || timeUp()) return -1;
  if (!nFive[o] && nFlex[s]) return findFlag(s, F_FLEX);
  const quick = vcf(s, 12);
  if (quick >= 0) return quick;
  if (depth <= 0) return -1;
  let moves;
  if (nFive[o]) {
    const b = findFlag(o, F_FIVE);
    if (!(F[s][b] & (F_FOUR | F_OPEN3))) return -1;
    moves = [b];
  } else {
    const mask = nFlex[o] ? F_FOUR : (F_FOUR | F_OPEN3);
    moves = [];
    for (let p = 0; p < CELLS; p++) if (F[s][p] & mask) moves.push(p);
    moves.sort((a, b) => V[s][b] - V[s][a]);
  }
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    play(m, s);
    const won = vctDefend(s, depth);
    undo(m);
    if (won) return m;
    if (stopped) break;
  }
  return -1;
}

// 輪到守方，攻方 s 是否仍必勝
function vctDefend(s, depth) {
  const o = 3 - s;
  if (nFive[o] || timeUp()) return false;
  if (nFive[s] >= 2) return true;
  if (nFive[s] === 1) {
    const b = findFlag(s, F_FIVE);
    play(b, o);
    const r = vct(s, depth - 1) >= 0;
    undo(b);
    return r;
  }
  if (!nFlex[s] || nFlex[o]) return false;
  const defs = [];
  for (let p = 0; p < CELLS; p++) {
    if ((F[s][p] & (F_FLEX | F_FOUR)) || (F[o][p] & F_FOUR)) defs.push(p);
  }
  defs.sort((a, b) => (V[s][b] + V[o][b]) - (V[s][a] + V[o][a]));
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i];
    play(d, o);
    const r = vct(s, depth - 1) >= 0;
    undo(d);
    if (!r) return false;
  }
  return defs.length > 0;
}

function genMoves(s, width, first) {
  const o = 3 - s;
  const forced = nFlex[o] > 0;
  const list = [];
  for (let p = 0; p < CELLS; p++) {
    if (cell[p] !== 0) continue;
    if (forced) {
      if (!(F[o][p] & (F_FLEX | F_FOUR)) && !(F[s][p] & F_FOUR)) continue;
    } else if (near[p] === 0) continue;
    const r = (p / N) | 0, c = p % N;
    let score = V[s][p] * 12 + V[o][p] * 10 + Math.min(history[s][p], 500) +
      14 - Math.abs(r - 7) - Math.abs(c - 7);
    if (p === first) score += 1e8;
    list.push({ p, score });
  }
  list.sort((a, b) => b.score - a.score);
  const moves = [];
  const n = forced ? list.length : Math.min(width, list.length);
  for (let i = 0; i < n; i++) moves.push(list[i].p);
  if (!moves.length) {
    for (let p = 0; p < CELLS; p++) if (cell[p] === 0) { moves.push(p); break; }
  }
  return moves;
}

function evaluate(s) {
  const o = 3 - s;
  let v = sum[s] * 1.2 - sum[o];
  if (n43[s]) v += 4000;
  if (nFlex[o]) v -= 900;
  else {
    if (n43[o]) v -= 500;
    if (n33[s]) v += 600;
  }
  return v | 0;
}

function search(s, depth, alpha, beta, ply) {
  if (timeUp()) return 0;
  const o = 3 - s;
  if (nFive[s]) return WIN - ply;
  if (stones >= CELLS) return 0;
  if (nFive[o]) {
    if (nFive[o] >= 2) return -(WIN - ply - 1);
    const b = findFlag(o, F_FIVE);
    if (ply >= 40) return evaluate(s);
    play(b, s);
    const v = -search(o, depth - 1 > 0 ? depth - 1 + (ply < 20 ? 1 : 0) : 0, -beta, -alpha, ply + 1);
    undo(b);
    return v;
  }
  if (nFlex[s]) return WIN - ply - 2;
  if (depth <= 0 || ply >= 40) {
    if (vcf(s, 8) >= 0) return WIN - ply - 10;
    return evaluate(s);
  }

  const key = ((h1 ^ (s === 2 ? SIDE1 : 0)) >>> 0) * 2097152 + ((h2 ^ (s === 2 ? SIDE2 : 0)) & 0x1fffff);
  const entry = tt.get(key);
  let first = -1;
  if (entry !== undefined) {
    first = entry.m;
    if (entry.d >= depth) {
      let v = entry.v;
      if (v > WIN_BOUND) v -= ply; else if (v < -WIN_BOUND) v += ply;
      if (entry.f === 0) return v;
      if (entry.f === 1 && v >= beta) return v;
      if (entry.f === 2 && v <= alpha) return v;
    }
  }

  const moves = genMoves(s, ply < 3 ? 16 : 10, first);
  const origAlpha = alpha;
  let best = -Infinity, bestMove = moves[0];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    play(m, s);
    let v;
    if (i === 0) v = -search(o, depth - 1, -beta, -alpha, ply + 1);
    else {
      v = -search(o, depth - 1, -alpha - 1, -alpha, ply + 1);
      if (v > alpha && v < beta) v = -search(o, depth - 1, -beta, -alpha, ply + 1);
    }
    undo(m);
    if (stopped) return 0;
    if (v > best) { best = v; bestMove = m; }
    if (v > alpha) alpha = v;
    if (alpha >= beta) { history[s][m] += depth * depth; break; }
  }
  let stored = best;
  if (stored > WIN_BOUND) stored += ply; else if (stored < -WIN_BOUND) stored -= ply;
  tt.set(key, { d: depth, v: stored, f: best >= beta ? 1 : best <= origAlpha ? 2 : 0, m: bestMove });
  return best;
}

function think(me, t0) {
  const op = 3 - me;
  if (stones === 0) return 7 * N + 7;
  if (nFive[me]) return findFlag(me, F_FIVE);
  if (nFive[op]) return findFlag(op, F_FIVE);
  if (nFlex[me]) return findFlag(me, F_FLEX);

  // 自己的必勝手順
  setDeadline(t0 + 150);
  let m = vcf(me, 30);
  if (m >= 0) return m;
  setDeadline(t0 + 280);
  for (let d = 2; d <= 10 && !stopped; d += 2) {
    m = vct(me, d);
    if (m >= 0) return m;
  }

  let root = genMoves(me, 28, -1);

  // 對手若有必勝威脅，只留下能化解的著手
  setDeadline(Math.min(Date.now() + 100, t0 + 380));
  if (nFlex[op] || vct(op, 6) >= 0) {
    const all = genMoves(me, CELLS, -1);
    const safe = [];
    const limit = t0 + 600;
    for (let i = 0; i < all.length && safe.length < 14 && Date.now() < limit; i++) {
      play(all[i], me);
      setDeadline(Math.min(Date.now() + 35, limit));
      const w = vct(op, 6);
      undo(all[i]);
      if (w < 0) safe.push(all[i]);
    }
    if (safe.length) root = safe;
  }
  if (root.length === 1) return root[0];

  setDeadline(t0 + 780);
  let best = root[0], bestScore = 0;
  for (let depth = 2; depth <= 24; depth += 1) {
    let alpha = -Infinity, iterBest = -1;
    for (let i = 0; i < root.length; i++) {
      const p = root[i];
      play(p, me);
      let v;
      if (i === 0) v = -search(op, depth - 1, -Infinity, -alpha, 1);
      else {
        v = -search(op, depth - 1, -alpha - 1, -alpha, 1);
        if (!stopped && v > alpha) v = -search(op, depth - 1, -Infinity, -alpha, 1);
      }
      undo(p);
      if (stopped) break;
      if (v > alpha) { alpha = v; iterBest = p; }
    }
    if (iterBest >= 0) {
      best = iterBest;
      bestScore = alpha;
      root.splice(root.indexOf(best), 1);
      root.unshift(best);
    }
    if (stopped || Math.abs(bestScore) > WIN_BOUND) break;
  }
  if (bestScore > WIN_BOUND) return best;

  // 最後驗證：下完後對手不能有必勝手順
  if (bestScore < -WIN_BOUND) root = genMoves(me, 28, best);
  const limit = t0 + 880;
  for (let i = 0; i < root.length && Date.now() < limit; i++) {
    play(root[i], me);
    setDeadline(Math.min(Date.now() + 60, limit));
    const w = vct(op, 8);
    undo(root[i]);
    if (w < 0) return root[i];
  }
  return best;
}

module.exports = {
  name: '步步為營',
  move(board, me) {
    const t0 = Date.now();
    let p = -1;
    try {
      tt = new Map();
      init(board);
      p = think(me, t0);
    } catch (e) {
      p = -1;
    }
    if (p >= 0 && board[(p / N) | 0][p % N] === 0) return [(p / N) | 0, p % N];
    // 保底：離中心最近的空位
    let best = [7, 7], dist = Infinity;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const d = Math.abs(r - 7) + Math.abs(c - 7);
        if (board[r][c] === 0 && d < dist) { dist = d; best = [r, c]; }
      }
    }
    return best;
  }
};
