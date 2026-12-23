// Claude Sonnet 5.6（強度 high，第 1 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const N = 15;
const CELLS = 225;
const WIN = 100000000;
const MATE = WIN - 1000;
const INF = 1000000000;
const MAXPLY = 40;
const TIMEOUT = { timeout: true };

// 單一方向的棋型
const S_NONE = 0, S_TWO = 1, S_OPEN2 = 2, S_THREE = 3, S_OPEN3 = 4, S_FOUR = 5, S_OPEN4 = 6, S_FIVE = 7;
// 一個點四個方向合起來的威脅等級
const C_OPEN3 = 2, C_FOUR = 3, C_33 = 4, C_43 = 5, C_OPEN4 = 6, C_FIVE = 7;

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
const OFF = [-4, -3, -2, -1, 1, 2, 3, 4];

const SHAPE = [new Uint8Array(65536), new Uint8Array(65536)];
(function buildShapes() {
  const memo = new Map();
  function classify(a) {
    let key = 0;
    for (let i = 0; i < 9; i++) key = key * 3 + a[i];
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    let l = 4, r = 4;
    while (l > 0 && a[l - 1] === 1) l--;
    while (r < 8 && a[r + 1] === 1) r++;
    let res = S_NONE;
    if (r - l + 1 >= 5) {
      res = S_FIVE;
    } else {
      let fives = 0, best = S_NONE;
      for (let i = 0; i < 9; i++) {
        if (a[i] !== 0) continue;
        a[i] = 1;
        const s = classify(a);
        a[i] = 0;
        if (s === S_FIVE) fives++;
        else if (s > best) best = s;
      }
      if (fives >= 2) res = S_OPEN4;
      else if (fives === 1) res = S_FOUR;
      else if (best === S_OPEN4) res = S_OPEN3;
      else if (best === S_FOUR) res = S_THREE;
      else if (best === S_OPEN3) res = S_OPEN2;
      else if (best === S_THREE) res = S_TWO;
    }
    memo.set(key, res);
    return res;
  }
  const a = new Array(9);
  for (let color = 1; color <= 2; color++) {
    for (let code = 0; code < 65536; code++) {
      for (let i = 0; i < 8; i++) {
        const v = (code >> (2 * i)) & 3;
        a[i < 4 ? i : i + 1] = v === 0 ? 0 : (v === color ? 1 : 2);
      }
      a[4] = 1;
      SHAPE[color - 1][code] = classify(a);
    }
  }
})();

const CLS = new Uint8Array(4096);
const ORDER = new Int32Array(4096);
const EVAL = new Int32Array(4096);
(function buildCombos() {
  const orderDir = [0, 4, 12, 15, 60, 70, 500, 5000];
  const evalDir = [0, 2, 6, 7, 28, 24, 60, 80];
  const orderBonus = [0, 0, 0, 0, 5000, 10000, 20000, 100000];
  const evalBonus = [0, 0, 0, 0, 60, 90, 120, 150];
  for (let x = 0; x < 4096; x++) {
    const n = [0, 0, 0, 0, 0, 0, 0, 0];
    let order = 0, ev = 0;
    for (let d = 0; d < 4; d++) {
      const s = (x >> (3 * d)) & 7;
      n[s]++;
      order += orderDir[s];
      ev += evalDir[s];
    }
    let c = 0;
    if (n[S_FIVE]) c = C_FIVE;
    else if (n[S_OPEN4] || n[S_FOUR] >= 2) c = C_OPEN4;
    else if (n[S_FOUR] && n[S_OPEN3]) c = C_43;
    else if (n[S_OPEN3] >= 2) c = C_33;
    else if (n[S_FOUR]) c = C_FOUR;
    else if (n[S_OPEN3]) c = C_OPEN3;
    else if (n[S_THREE] || n[S_OPEN2]) c = 1;
    CLS[x] = c;
    ORDER[x] = order + orderBonus[c];
    EVAL[x] = ev + evalBonus[c];
  }
})();

// 每個點影響到的鄰居，以及空盤時的邊界編碼
const NB = [];
const WALL = new Int32Array(CELLS * 4);
(function buildNeighbors() {
  for (let p = 0; p < CELLS; p++) {
    const r = Math.floor(p / N), c = p % N;
    const list = [];
    for (let d = 0; d < 4; d++) {
      for (let i = 0; i < 8; i++) {
        const wr = r + OFF[i] * DIRS[d][0], wc = c + OFF[i] * DIRS[d][1];
        if (wr < 0 || wr >= N || wc < 0 || wc >= N) WALL[p * 4 + d] |= 3 << (2 * i);
        const qr = r - OFF[i] * DIRS[d][0], qc = c - OFF[i] * DIRS[d][1];
        if (qr >= 0 && qr < N && qc >= 0 && qc < N) list.push(qr * N + qc, d, 2 * i);
      }
    }
    NB.push(Int32Array.from(list));
  }
})();

let seed = 0x2545f491;
function rand32() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed | 0;
}
const Z1 = new Int32Array(CELLS * 2);
const Z2 = new Int32Array(CELLS * 2);
for (let i = 0; i < CELLS * 2; i++) { Z1[i] = rand32(); Z2[i] = rand32(); }
const SIDE1 = rand32(), SIDE2 = rand32(), ATK1 = rand32(), ATK2 = rand32(), VCF1 = rand32(), VCF2 = rand32();

const cell = new Uint8Array(CELLS);
const code = new Int32Array(CELLS * 4);
const shape = new Uint8Array(2 * CELLS * 4);
const comb = new Int32Array(2 * CELLS);
const cls = new Uint8Array(2 * CELLS);
const cnt = new Int32Array(16);
const val = new Int32Array(2);
const stack = new Int32Array(CELLS);
let sp = 0, h1 = 0, h2 = 0;

function addCell(p) {
  for (let c = 0; c < 2; c++) {
    let x = 0;
    for (let d = 0; d < 4; d++) {
      const s = SHAPE[c][code[p * 4 + d]];
      shape[c * 900 + p * 4 + d] = s;
      x |= s << (3 * d);
    }
    const i = c * CELLS + p;
    comb[i] = x;
    cls[i] = CLS[x];
    cnt[c * 8 + CLS[x]]++;
    val[c] += EVAL[x];
  }
}

function removeCell(p) {
  for (let c = 0; c < 2; c++) {
    const i = c * CELLS + p;
    cnt[c * 8 + cls[i]]--;
    val[c] -= EVAL[comb[i]];
  }
}

function refresh(q, d) {
  const k = code[q * 4 + d];
  for (let c = 0; c < 2; c++) {
    const s = SHAPE[c][k];
    const j = c * 900 + q * 4 + d;
    if (shape[j] === s) continue;
    shape[j] = s;
    const i = c * CELLS + q;
    const old = comb[i];
    const x = (old & ~(7 << (3 * d))) | (s << (3 * d));
    comb[i] = x;
    val[c] += EVAL[x] - EVAL[old];
    cnt[c * 8 + cls[i]]--;
    cls[i] = CLS[x];
    cnt[c * 8 + CLS[x]]++;
  }
}

// c: 0 黑, 1 白
function make(p, c) {
  removeCell(p);
  cell[p] = c + 1;
  const nb = NB[p];
  for (let i = 0; i < nb.length; i += 3) {
    const q = nb[i], d = nb[i + 1];
    code[q * 4 + d] += (c + 1) << nb[i + 2];
    if (cell[q] === 0) refresh(q, d);
  }
  h1 ^= Z1[c * CELLS + p];
  h2 ^= Z2[c * CELLS + p];
  stack[sp++] = p;
}

function undo() {
  const p = stack[--sp];
  const v = cell[p];
  cell[p] = 0;
  const nb = NB[p];
  for (let i = 0; i < nb.length; i += 3) {
    const q = nb[i], d = nb[i + 1];
    code[q * 4 + d] -= v << nb[i + 2];
    if (cell[q] === 0) refresh(q, d);
  }
  h1 ^= Z1[(v - 1) * CELLS + p];
  h2 ^= Z2[(v - 1) * CELLS + p];
  addCell(p);
}

function setup(board) {
  cell.fill(0);
  code.set(WALL);
  cnt.fill(0);
  val.fill(0);
  sp = 0; h1 = 0; h2 = 0;
  for (let p = 0; p < CELLS; p++) addCell(p);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (board[r][c] === 1 || board[r][c] === 2) make(r * N + c, board[r][c] - 1);
    }
  }
}

let deadline = 0, nodes = 0;
function tick() {
  if ((++nodes & 127) === 0 && Date.now() > deadline) throw TIMEOUT;
}

function firstCell(c, k) {
  if (cnt[c * 8 + k] === 0) return -1;
  const base = c * CELLS;
  for (let p = 0; p < CELLS; p++) {
    if (cell[p] === 0 && cls[base + p] === k) return p;
  }
  return -1;
}

function makesFour(k) {
  return k === C_FOUR || k >= C_43;
}

/* ---------- 連續迫著搜尋：onlyFour 為 VCF，否則為 VCT ---------- */

const memo = new Map();
let threatMove = -1;

function attack(a, depth, onlyFour) {
  tick();
  const d = a ^ 1;
  let p = firstCell(a, C_FIVE);
  if (p >= 0) { threatMove = p; return true; }
  if (cnt[d * 8 + C_FIVE]) {
    if (depth <= 0) return false;
    const b = firstCell(d, C_FIVE);
    make(b, a);
    const r = defend(a, depth - 1, onlyFour);
    undo();
    if (r) threatMove = b;
    return r;
  }
  p = firstCell(a, C_OPEN4);
  if (p >= 0) { threatMove = p; return true; }
  if (depth <= 0) return false;

  const threes = !onlyFour && cnt[d * 8 + C_OPEN4] === 0;
  const base = a * CELLS;
  if (!cnt[a * 8 + C_FOUR] && !cnt[a * 8 + C_43] &&
      !(threes && (cnt[a * 8 + C_33] || cnt[a * 8 + C_OPEN3]))) return false;

  const k1 = h1 ^ (a ? ATK1 : 0) ^ (onlyFour ? VCF1 : 0);
  const k2 = h2 ^ (a ? ATK2 : 0) ^ (onlyFour ? VCF2 : 0);
  const key = (k1 >>> 0) * 2097152 + (k2 >>> 11);
  const failed = memo.get(key);
  if (failed !== undefined && failed >= depth) return false;

  const moves = [];
  for (let q = 0; q < CELLS; q++) {
    if (cell[q] !== 0) continue;
    const k = cls[base + q];
    if (k === C_FOUR || k === C_43 || (threes && (k === C_33 || k === C_OPEN3))) moves.push(q);
  }
  moves.sort((x, y) => ORDER[comb[base + y]] - ORDER[comb[base + x]]);
  for (let i = 0; i < moves.length; i++) {
    make(moves[i], a);
    const r = defend(a, depth - 1, onlyFour);
    undo();
    if (r) { threatMove = moves[i]; return true; }
  }
  memo.set(key, depth);
  return false;
}

function defend(a, depth, onlyFour) {
  tick();
  const d = a ^ 1;
  if (cnt[d * 8 + C_FIVE]) return false;
  const fives = cnt[a * 8 + C_FIVE];
  if (fives >= 2) return true;
  if (fives === 1) {
    make(firstCell(a, C_FIVE), d);
    const r = attack(a, depth, onlyFour);
    undo();
    return r;
  }
  if (onlyFour || !cnt[a * 8 + C_OPEN4] || depth <= 0) return false;
  // 守方所有可能的應手：擋對方的成四點，或自己反衝四
  const moves = [];
  for (let q = 0; q < CELLS; q++) {
    if (cell[q] === 0 && (makesFour(cls[a * CELLS + q]) || makesFour(cls[d * CELLS + q]))) moves.push(q);
  }
  for (let i = 0; i < moves.length; i++) {
    make(moves[i], d);
    const r = attack(a, depth - 1, onlyFour);
    undo();
    if (!r) return false;
  }
  return moves.length > 0;
}

// 回傳 a（輪到他下）的必勝第一手；找不到或超時回傳 -1
function findThreat(a, onlyFour, until) {
  const base = sp, saved = deadline;
  deadline = until;
  let result = -1;
  try {
    if (Date.now() < until) {
      const depths = onlyFour ? [12, 40] : [4, 6, 8, 10, 12, 16];
      for (let i = 0; i < depths.length; i++) {
        if (attack(a, depths[i], onlyFour)) { result = threatMove; break; }
      }
    }
  } catch (e) {
    if (e !== TIMEOUT) throw e;
  } finally {
    while (sp > base) undo();
    deadline = saved;
  }
  return result;
}

/* ---------- alpha-beta ---------- */

const TT_SIZE = 1 << 18;
const ttKey = new Int32Array(TT_SIZE);
const ttScore = new Int32Array(TT_SIZE);
const ttMove = new Int16Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE);
const ttFlag = new Uint8Array(TT_SIZE);

const moveBuf = [], prioBuf = [];
for (let i = 0; i <= MAXPLY + 1; i++) {
  moveBuf.push(new Int32Array(CELLS));
  prioBuf.push(new Int32Array(CELLS));
}

function genMoves(stm, width, first, list, prio) {
  const o = stm ^ 1;
  const forced = cnt[o * 8 + C_OPEN4] > 0;
  const limit = forced ? CELLS : width;
  let n = 0;
  for (let p = 0; p < CELLS; p++) {
    if (cell[p] !== 0) continue;
    if (forced && !makesFour(cls[o * CELLS + p]) && !makesFour(cls[stm * CELLS + p])) continue;
    let v = ORDER[comb[stm * CELLS + p]] * 5 + ORDER[comb[o * CELLS + p]] * 4;
    if (v === 0 && !forced) continue;
    v += 7 - Math.max(Math.abs(Math.floor(p / N) - 7), Math.abs(p % N - 7));
    if (p === first) v = INF;
    let i;
    if (n < limit) i = n++;
    else if (v > prio[limit - 1]) i = limit - 1;
    else continue;
    while (i > 0 && prio[i - 1] < v) {
      list[i] = list[i - 1];
      prio[i] = prio[i - 1];
      i--;
    }
    list[i] = p;
    prio[i] = v;
  }
  return n;
}

function evaluate(stm) {
  const o = stm ^ 1;
  const m = stm * 8, e = o * 8;
  let s = ((val[stm] * 9) >> 3) - val[o];
  if (cnt[m + C_43]) s += 1500;
  if (cnt[m + C_33] && !cnt[e + C_OPEN4]) s += 600;
  s -= 150 * cnt[e + C_OPEN4];
  if (cnt[e + C_43]) s -= 400;
  if (cnt[e + C_33]) s -= 200;
  return s;
}

function search(stm, depth, alpha, beta, ply) {
  tick();
  const o = stm ^ 1;
  if (cnt[stm * 8 + C_FIVE]) return WIN - ply;
  if (cnt[o * 8 + C_FIVE]) {
    if (cnt[o * 8 + C_FIVE] >= 2) return -(WIN - ply - 1);
    if (ply >= MAXPLY) return evaluate(stm);
    make(firstCell(o, C_FIVE), stm);
    const v = -search(o, depth, -beta, -alpha, ply + 1);
    undo();
    return v;
  }
  if (cnt[stm * 8 + C_OPEN4]) return WIN - ply - 2;
  if (depth <= 0 || ply >= MAXPLY) {
    if ((cnt[stm * 8 + C_43] || cnt[stm * 8 + C_FOUR]) && attack(stm, 10, true)) return WIN - ply - 12;
    return evaluate(stm);
  }

  const k1 = h1 ^ (stm ? SIDE1 : 0);
  const k2 = h2 ^ (stm ? SIDE2 : 0);
  const idx = k1 & (TT_SIZE - 1);
  let first = -1;
  if (ttFlag[idx] && ttKey[idx] === k2) {
    first = ttMove[idx];
    if (ttDepth[idx] >= depth) {
      let v = ttScore[idx];
      if (v > MATE) v -= ply;
      else if (v < -MATE) v += ply;
      const f = ttFlag[idx];
      if (f === 1 || (f === 2 && v >= beta) || (f === 3 && v <= alpha)) return v;
    }
  }

  const list = moveBuf[ply];
  const forced = cnt[o * 8 + C_OPEN4] > 0;
  const n = genMoves(stm, depth >= 6 ? 16 : (depth >= 3 ? 12 : 10), first, list, prioBuf[ply]);
  if (n === 0) return 0;

  let best = -INF, bestMove = list[0], a = alpha;
  for (let i = 0; i < n; i++) {
    const m = list[i];
    const quiet = !forced && cls[stm * CELLS + m] < C_FOUR && cls[o * CELLS + m] < C_FOUR;
    make(m, stm);
    let v;
    if (i === 0) {
      v = -search(o, depth - 1, -beta, -a, ply + 1);
    } else {
      const reduce = (quiet && depth >= 3 && i >= 5) ? 1 : 0;
      v = -search(o, depth - 1 - reduce, -a - 1, -a, ply + 1);
      if (v > a && (reduce || v < beta)) v = -search(o, depth - 1, -beta, -a, ply + 1);
    }
    undo();
    if (v > best) {
      best = v;
      bestMove = m;
      if (v > a) a = v;
      if (a >= beta) break;
    }
  }

  let store = best;
  if (store > MATE) store += ply;
  else if (store < -MATE) store -= ply;
  ttKey[idx] = k2;
  ttScore[idx] = store;
  ttMove[idx] = bestMove;
  ttDepth[idx] = depth;
  ttFlag[idx] = best <= alpha ? 3 : (best >= beta ? 2 : 1);
  return best;
}

// 回傳依好壞排序的根節點著手
function rootSearch(stm, cands, until) {
  const o = stm ^ 1;
  const base = sp;
  let order = cands.slice();
  deadline = until;
  for (let depth = 2; depth <= 20; depth += 2) {
    let alpha = -INF, best = -1;
    try {
      for (let i = 0; i < order.length; i++) {
        make(order[i], stm);
        let v;
        if (i === 0) {
          v = -search(o, depth - 1, -INF, INF, 1);
        } else {
          v = -search(o, depth - 1, -alpha - 1, -alpha, 1);
          if (v > alpha) v = -search(o, depth - 1, -INF, -alpha, 1);
        }
        undo();
        if (v > alpha) { alpha = v; best = order[i]; }
      }
    } catch (e) {
      if (e !== TIMEOUT) throw e;
      while (sp > base) undo();
      if (best >= 0 && alpha > -MATE) order = [best].concat(order.filter(m => m !== best));
      break;
    }
    // 全部都輸時保留上一層的選擇，拖得比較久
    if (alpha < -MATE) break;
    order = [best].concat(order.filter(m => m !== best));
    if (alpha > MATE) break;
  }
  return order;
}

function choose(me, start) {
  const opp = me ^ 1;
  let p = firstCell(me, C_FIVE);
  if (p >= 0) return p;
  p = firstCell(opp, C_FIVE);
  if (p >= 0) return p;
  p = firstCell(me, C_OPEN4);
  if (p >= 0) return p;

  p = findThreat(me, true, start + 150);
  if (p >= 0) return p;
  p = findThreat(me, false, start + 330);
  if (p >= 0) return p;

  const list = new Int32Array(CELLS), prio = new Int32Array(CELLS);
  const n = genMoves(me, 40, -1, list, prio);
  let cands = Array.from(list.subarray(0, n));
  if (cands.length === 0) return -1;

  const danger = findThreat(opp, false, start + 450);
  if (danger >= 0) {
    if (cell[danger] === 0) cands = [danger].concat(cands.filter(m => m !== danger));
    const safe = [];
    for (let i = 0; i < cands.length; i++) {
      const now = Date.now();
      if (now > start + 660 || (safe.length >= 10 && now > start + 580)) break;
      make(cands[i], me);
      const w = findThreat(opp, false, Math.min(now + 50, start + 670));
      undo();
      if (w < 0) safe.push(cands[i]);
    }
    if (safe.length) cands = safe;
  }
  cands = cands.slice(0, 24);
  if (cands.length === 1) return cands[0];

  const ordered = rootSearch(me, cands, start + 820);

  // 交出去之前再確認對手沒有迫著必勝
  for (let i = 0; i < ordered.length && Date.now() < start + 890; i++) {
    make(ordered[i], me);
    const w = findThreat(opp, false, Math.min(Date.now() + 50, start + 900));
    undo();
    if (w < 0) return ordered[i];
  }
  return ordered[0];
}

function fallback(board) {
  let best = null, bestDist = INF;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const dist = Math.abs(r - 7) + Math.abs(c - 7);
      if (board[r][c] === 0 && dist < bestDist) { best = [r, c]; bestDist = dist; }
    }
  }
  return best;
}

module.exports = {
  name: '步步進逼',
  move(board, me) {
    const start = Date.now();
    try {
      if (board.every(row => row.every(v => v === 0))) return [7, 7];
      setup(board);
      memo.clear();
      nodes = 0;
      deadline = start + 900;
      const p = choose(me - 1, start);
      if (p >= 0 && board[Math.floor(p / N)][p % N] === 0) return [Math.floor(p / N), p % N];
    } catch (e) {
      // 任何意外都退回合法著手，避免直接判輸
    }
    return fallback(board);
  }
};
