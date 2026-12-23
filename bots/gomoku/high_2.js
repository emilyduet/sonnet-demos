// Claude Sonnet 5.6（強度 high，第 2 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const N = 15;
const CELLS = N * N;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

// 棋型：0 死路 1 活一 2 眠二 3 活二 4 眠三 5 活三 6 衝四 7 活四 8 連五
const PAT_VALUE = [0, 2, 8, 40, 45, 200, 240, 2000, 10000];
// 格子等級：0 無 1 活三 2 雙活三 3 衝四 4 四三 5 必勝四（活四或雙四） 6 連五
const C_THREE = 1, C_33 = 2, C_FOUR = 3, C_43 = 4, C_WIN4 = 5, C_FIVE = 6;

const WIN = 10000000;
const MATE = WIN - 1000;
const INF = 2 * WIN;
const TIMEOUT = { timeout: true };

// ---------- 預先算好的棋型表 ----------

function buildPatternTables() {
  const memo = new Int8Array(19683).fill(-1);
  const line = new Array(9).fill(0);

  function isFive() {
    let n = 1;
    for (let i = 3; i >= 0 && line[i] === 1; i--) n++;
    for (let i = 5; i < 9 && line[i] === 1; i++) n++;
    return n >= 5;
  }

  function classify() {
    let key = 0;
    for (let i = 0; i < 9; i++) key = key * 3 + line[i];
    if (memo[key] >= 0) return memo[key];
    let result = 0;
    if (isFive()) {
      result = 8;
    } else {
      let fives = 0;
      for (let p = 0; p < 9; p++) {
        if (line[p] !== 0) continue;
        line[p] = 1;
        if (isFive()) fives++;
        line[p] = 0;
      }
      if (fives >= 2) result = 7;
      else if (fives === 1) result = 6;
      else {
        let best = 0;
        for (let p = 0; p < 9; p++) {
          if (line[p] !== 0) continue;
          line[p] = 1;
          const t = classify();
          line[p] = 0;
          const r = t === 7 ? 5 : t === 6 ? 4 : t === 5 ? 3 : t === 4 ? 2 : (t === 3 || t === 2) ? 1 : 0;
          if (r > best) best = r;
        }
        result = best;
      }
    }
    memo[key] = result;
    return result;
  }

  const tables = [new Uint8Array(65536), new Uint8Array(65536)];
  for (let color = 1; color <= 2; color++) {
    for (let code = 0; code < 65536; code++) {
      for (let i = 0; i < 8; i++) {
        const v = (code >> (2 * i)) & 3;
        line[i < 4 ? i : i + 1] = v === 0 ? 0 : v === color ? 1 : 2;
      }
      line[4] = 1;
      tables[color - 1][code] = classify();
    }
  }
  return tables;
}

const PAT = buildPatternTables();

const COMB_SCORE = new Int32Array(6561);
const COMB_CLASS = new Uint8Array(6561);
(function () {
  for (let idx = 0; idx < 6561; idx++) {
    const n = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    let x = idx, score = 0;
    for (let d = 0; d < 4; d++) {
      const p = x % 9;
      x = (x / 9) | 0;
      n[p]++;
      score += PAT_VALUE[p];
    }
    let cls = 0;
    if (n[8]) cls = C_FIVE;
    else if (n[7] || n[6] >= 2) { cls = C_WIN4; score += 5000; }
    else if (n[6] && n[5]) { cls = C_43; score += 3000; }
    else if (n[6]) cls = C_FOUR;
    else if (n[5] >= 2) { cls = C_33; score += 1200; }
    else if (n[5]) cls = C_THREE;
    else if (n[3] + n[4] >= 2) score += 80;
    COMB_SCORE[idx] = score;
    COMB_CLASS[idx] = cls;
  }
})();

// ---------- 棋盤幾何 ----------

const WALL_CODE = new Int32Array(CELLS * 4);
const LINKS = [];
const NEAR = [];
const CENTER_BONUS = new Int32Array(CELLS);

for (let r = 0; r < N; r++) {
  for (let c = 0; c < N; c++) {
    const cell = r * N + c;
    const links = [];
    for (let d = 0; d < 4; d++) {
      for (let k = -4; k <= 4; k++) {
        if (k === 0) continue;
        const rr = r + k * DIRS[d][0], cc = c + k * DIRS[d][1];
        if (rr < 0 || rr >= N || cc < 0 || cc >= N) {
          const slot = k < 0 ? k + 4 : k + 3;
          WALL_CODE[cell * 4 + d] |= 3 << (2 * slot);
        } else {
          // 從鄰格看回來，本格的位移是 -k
          const slot = -k < 0 ? -k + 4 : -k + 3;
          links.push(rr * N + cc, d, 2 * slot);
        }
      }
    }
    LINKS.push(Int32Array.from(links));
    const near = [];
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const rr = r + dr, cc = c + dc;
        if ((dr || dc) && rr >= 0 && rr < N && cc >= 0 && cc < N) near.push(rr * N + cc);
      }
    }
    NEAR.push(Int32Array.from(near));
    CENTER_BONUS[cell] = 7 - Math.max(Math.abs(r - 7), Math.abs(c - 7));
  }
}

// ---------- 局面狀態（增量更新） ----------

let seed = 0x2545f491;
function rand32() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed | 0;
}
const Z1 = new Int32Array(CELLS * 3);
const Z2 = new Int32Array(CELLS * 3);
for (let i = 0; i < CELLS * 3; i++) { Z1[i] = rand32(); Z2[i] = rand32(); }
const SIDE1 = rand32(), SIDE2 = rand32();

const bd = new Int8Array(CELLS);
const code = new Int32Array(CELLS * 4);
const nearCount = new Int16Array(CELLS);
const sc = [null, new Int32Array(CELLS), new Int32Array(CELLS)];
const cl = [null, new Uint8Array(CELLS), new Uint8Array(CELLS)];
const cnt = [null, new Int32Array(7), new Int32Array(7)];
const total = [0, 0, 0];
const hist = [];
let hash1 = 0, hash2 = 0, stones = 0;

function computeCell(c) {
  const b = c * 4;
  const a = code[b], e = code[b + 1], f = code[b + 2], g = code[b + 3];
  for (let color = 1; color <= 2; color++) {
    const t = PAT[color - 1];
    const idx = t[a] + 9 * t[e] + 81 * t[f] + 729 * t[g];
    const s = COMB_SCORE[idx], k = COMB_CLASS[idx];
    sc[color][c] = s;
    cl[color][c] = k;
    total[color] += s;
    cnt[color][k]++;
  }
}

function removeCell(c) {
  total[1] -= sc[1][c];
  total[2] -= sc[2][c];
  cnt[1][cl[1][c]]--;
  cnt[2][cl[2][c]]--;
}

function make(c, color) {
  removeCell(c);
  bd[c] = color;
  hash1 ^= Z1[c * 3 + color];
  hash2 ^= Z2[c * 3 + color];
  stones++;
  hist.push(c);
  const links = LINKS[c];
  for (let i = 0; i < links.length; i += 3) {
    const n = links[i];
    code[n * 4 + links[i + 1]] += color << links[i + 2];
    if (bd[n] === 0) { removeCell(n); computeCell(n); }
  }
  const near = NEAR[c];
  for (let i = 0; i < near.length; i++) nearCount[near[i]]++;
}

function unmake() {
  const c = hist.pop();
  const color = bd[c];
  bd[c] = 0;
  hash1 ^= Z1[c * 3 + color];
  hash2 ^= Z2[c * 3 + color];
  stones--;
  const links = LINKS[c];
  for (let i = 0; i < links.length; i += 3) {
    const n = links[i];
    code[n * 4 + links[i + 1]] -= color << links[i + 2];
    if (bd[n] === 0) { removeCell(n); computeCell(n); }
  }
  const near = NEAR[c];
  for (let i = 0; i < near.length; i++) nearCount[near[i]]--;
  computeCell(c);
}

function unwind(len) {
  while (hist.length > len) unmake();
}

function reset(board) {
  bd.fill(0);
  nearCount.fill(0);
  code.set(WALL_CODE);
  cnt[1].fill(0);
  cnt[2].fill(0);
  total[1] = total[2] = 0;
  hist.length = 0;
  hash1 = hash2 = stones = 0;
  for (let c = 0; c < CELLS; c++) computeCell(c);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (board[r][c] === 1 || board[r][c] === 2) make(r * N + c, board[r][c]);
    }
  }
  hist.length = 0;
}

function findClass(color, k) {
  const a = cl[color];
  for (let c = 0; c < CELLS; c++) {
    if (a[c] === k && bd[c] === 0) return c;
  }
  return -1;
}

let nodes = 0;
let limit = 0;
function tick() {
  if ((++nodes & 127) === 0 && Date.now() > limit) throw TIMEOUT;
}

// ---------- 連續威脅搜尋（VCF / VCT） ----------

const failed = new Map();

function threatens(att, fourOnly) {
  return cnt[att][C_FIVE] > 0 || (!fourOnly && cnt[att][C_WIN4] > 0);
}

// 輪到進攻方：找得到必勝手順就回傳第一手，否則 -1
function attack(att, depth, fourOnly) {
  tick();
  const def = 3 - att;
  if (cnt[att][C_FIVE]) return findClass(att, C_FIVE);
  if (cnt[def][C_FIVE]) {
    if (cnt[def][C_FIVE] > 1 || depth <= 0) return -1;
    const m = findClass(def, C_FIVE);
    make(m, att);
    const ok = threatens(att, fourOnly) && defend(att, depth - 1, fourOnly);
    unmake();
    return ok ? m : -1;
  }
  if (cnt[att][C_WIN4]) return findClass(att, C_WIN4);
  if (depth <= 0) return -1;

  const key = (hash1 & 0x1fffff) * 4294967296 + (hash2 >>> 0);
  const seen = failed.get(key);
  if (seen !== undefined && seen >= depth) return -1;

  const minClass = (fourOnly || cnt[def][C_WIN4]) ? C_FOUR : C_THREE;
  const moves = [];
  for (let c = 0; c < CELLS; c++) {
    if (bd[c] === 0 && cl[att][c] >= minClass) moves.push(c);
  }
  moves.sort((x, y) => sc[att][y] - sc[att][x]);
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    make(m, att);
    const ok = threatens(att, fourOnly) && defend(att, depth - 1, fourOnly);
    unmake();
    if (ok) return m;
  }
  failed.set(key, depth);
  return -1;
}

// 輪到防守方：所有應手都擋不住才回傳 true
function defend(att, depth, fourOnly) {
  tick();
  const def = 3 - att;
  if (cnt[def][C_FIVE]) return false;
  if (cnt[att][C_FIVE] > 1) return true;
  const replies = [];
  if (cnt[att][C_FIVE]) {
    replies.push(findClass(att, C_FIVE));
  } else {
    for (let c = 0; c < CELLS; c++) {
      if (bd[c] === 0 && (cl[att][c] >= C_FOUR || cl[def][c] >= C_FOUR)) replies.push(c);
    }
  }
  for (let i = 0; i < replies.length; i++) {
    make(replies[i], def);
    const w = attack(att, depth, fourOnly);
    unmake();
    if (w < 0) return false;
  }
  return replies.length > 0;
}

// 回傳 >=0 必勝手；-1 沒找到；-2 時間到未能判定
function solve(att, fourOnly, maxDepth, until) {
  const base = hist.length;
  limit = until;
  try {
    for (let d = fourOnly ? maxDepth : 2; d <= maxDepth; d += 2) {
      failed.clear();
      const m = attack(att, d, fourOnly);
      if (m >= 0) return m;
    }
    return -1;
  } catch (e) {
    if (e !== TIMEOUT) throw e;
    unwind(base);
    return -2;
  }
}

function opponentWins(opp, until) {
  let w = solve(opp, true, 24, until);
  if (w === -1) w = solve(opp, false, 10, until);
  return w;
}

// ---------- Alpha-Beta ----------

const TT_SIZE = 1 << 19;
const ttKey = new Int32Array(TT_SIZE);
const ttScore = new Int32Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE);
const ttFlag = new Uint8Array(TT_SIZE);
const ttMove = new Int16Array(TT_SIZE);

function orderedMoves(side, width) {
  const opp = 3 - side;
  const moves = [];
  const keys = [];
  for (let c = 0; c < CELLS; c++) {
    if (bd[c] !== 0 || nearCount[c] === 0) continue;
    const k = sc[side][c] * 11 + sc[opp][c] * 10 + CENTER_BONUS[c];
    if (moves.length === width && k <= keys[width - 1]) continue;
    let i = moves.length < width ? moves.length : width - 1;
    while (i > 0 && keys[i - 1] < k) {
      keys[i] = keys[i - 1];
      moves[i] = moves[i - 1];
      i--;
    }
    keys[i] = k;
    moves[i] = c;
  }
  return moves;
}

// 對方有活三時，只有擋住或自己衝四才有用
function defenseMoves(side) {
  const opp = 3 - side;
  const moves = [];
  for (let c = 0; c < CELLS; c++) {
    if (bd[c] === 0 && (cl[opp][c] >= C_FOUR || cl[side][c] >= C_FOUR)) moves.push(c);
  }
  moves.sort((x, y) => (sc[side][y] + sc[opp][y]) - (sc[side][x] + sc[opp][x]));
  return moves;
}

function evaluate(side) {
  const opp = 3 - side;
  let v = total[side] - ((total[opp] * 4 / 5) | 0);
  if (cnt[side][C_43]) v += 4000;
  else if (cnt[side][C_33] && !cnt[opp][C_WIN4]) v += 1500;
  if (cnt[opp][C_WIN4]) v -= 500;
  if (cnt[opp][C_43]) v -= 600;
  return v;
}

function search(side, depth, alpha, beta, ply) {
  tick();
  const opp = 3 - side;
  if (cnt[side][C_FIVE]) return WIN - ply - 1;
  if (stones >= CELLS) return 0;
  if (cnt[opp][C_FIVE]) {
    if (cnt[opp][C_FIVE] > 1) return -(WIN - ply - 2);
    if (ply >= 50) return evaluate(side);
    make(findClass(opp, C_FIVE), side);
    // 被迫應手不扣深度
    const v = -search(opp, depth, -beta, -alpha, ply + 1);
    unmake();
    return v;
  }
  if (cnt[side][C_WIN4]) return WIN - ply - 3;
  if (depth <= 0 || ply >= 50) return evaluate(side);

  const h1 = side === 2 ? hash1 ^ SIDE1 : hash1;
  const h2 = side === 2 ? hash2 ^ SIDE2 : hash2;
  const slot = h1 & (TT_SIZE - 1);
  let hint = -1;
  if (ttFlag[slot] && ttKey[slot] === h2) {
    hint = ttMove[slot];
    if (ttDepth[slot] >= depth) {
      let s = ttScore[slot];
      if (s > MATE) s -= ply; else if (s < -MATE) s += ply;
      const f = ttFlag[slot];
      if (f === 1 || (f === 2 && s >= beta) || (f === 3 && s <= alpha)) return s;
    }
  }

  const moves = cnt[opp][C_WIN4] ? defenseMoves(side) : orderedMoves(side, ply <= 2 ? 16 : 10);
  if (moves.length === 0) return evaluate(side);
  if (hint >= 0 && bd[hint] === 0) {
    const at = moves.indexOf(hint);
    if (at > 0) moves.splice(at, 1);
    if (at !== 0) moves.unshift(hint);
  }

  const alpha0 = alpha;
  let best = -INF, bestMove = moves[0];
  for (let i = 0; i < moves.length; i++) {
    make(moves[i], side);
    let v;
    if (i === 0) {
      v = -search(opp, depth - 1, -beta, -alpha, ply + 1);
    } else {
      v = -search(opp, depth - 1, -alpha - 1, -alpha, ply + 1);
      if (v > alpha && v < beta) v = -search(opp, depth - 1, -beta, -alpha, ply + 1);
    }
    unmake();
    if (v > best) {
      best = v;
      bestMove = moves[i];
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
  }

  let stored = best;
  if (stored > MATE) stored += ply; else if (stored < -MATE) stored -= ply;
  ttKey[slot] = h2;
  ttScore[slot] = stored;
  ttDepth[slot] = depth;
  ttMove[slot] = bestMove;
  ttFlag[slot] = best >= beta ? 2 : best <= alpha0 ? 3 : 1;
  return best;
}

function rootSearch(side, rootMoves, until) {
  const opp = 3 - side;
  const moves = rootMoves.slice();
  const base = hist.length;
  let chosen = moves[0], chosenScore = 0;
  if (moves.length === 1) return { move: chosen, score: 0 };
  limit = until;
  try {
    for (let depth = 2; depth <= 24; depth += 2) {
      let alpha = -INF, best = -1;
      for (let i = 0; i < moves.length; i++) {
        make(moves[i], side);
        let v;
        if (i === 0) {
          v = -search(opp, depth - 1, -INF, -alpha, 1);
        } else {
          v = -search(opp, depth - 1, -alpha - 1, -alpha, 1);
          if (v > alpha) v = -search(opp, depth - 1, -INF, -alpha, 1);
        }
        unmake();
        if (v > alpha) {
          alpha = v;
          best = moves[i];
          // 全盤皆輸時保留淺層的選擇，通常抵抗較久
          if (v > -MATE) { chosen = best; chosenScore = v; }
        }
      }
      if (alpha > MATE || alpha < -MATE) { chosenScore = alpha; break; }
      moves.splice(moves.indexOf(best), 1);
      moves.unshift(best);
    }
  } catch (e) {
    if (e !== TIMEOUT) throw e;
    unwind(base);
  }
  return { move: chosen, score: chosenScore };
}

// ---------- 決策流程 ----------

function think(me, start) {
  const opp = 3 - me;
  if (stones === 0) return 7 * N + 7;
  if (cnt[me][C_FIVE]) return findClass(me, C_FIVE);
  if (cnt[opp][C_FIVE]) return findClass(opp, C_FIVE);
  if (cnt[me][C_WIN4]) return findClass(me, C_WIN4);

  let win = solve(me, true, 30, start + 130);
  if (win >= 0) return win;
  win = solve(me, false, 14, start + 300);
  if (win >= 0) return win;

  ttFlag.fill(0);
  let roots = cnt[opp][C_WIN4] ? defenseMoves(me) : orderedMoves(me, 30);
  if (roots.length === 0) {
    for (let c = 0; c < CELLS; c++) if (bd[c] === 0) return c;
  }

  // 假如現在換對方下就能連續威脅取勝，先濾出真正擋得住的點
  if (opponentWins(opp, Math.min(Date.now() + 100, start + 420)) >= 0) {
    const all = orderedMoves(me, CELLS);
    const safe = [];
    const until = start + 600;
    for (let i = 0; i < all.length && Date.now() < until && safe.length < 16; i++) {
      make(all[i], me);
      const w = opponentWins(opp, Math.min(Date.now() + 50, until));
      unmake();
      if (w === -1) safe.push(all[i]);
    }
    if (safe.length) roots = safe;
  }

  let result = rootSearch(me, roots, start + 780);

  // 最後檢查：這手下完後，對方不能有連續威脅的殺棋
  const first = result.move;
  while (result.score < MATE && Date.now() < start + 850) {
    make(result.move, me);
    const w = opponentWins(opp, start + 870);
    unmake();
    if (w < 0) return result.move;
    roots = roots.filter(m => m !== result.move);
    if (roots.length === 0) return first;
    result = rootSearch(me, roots, Math.min(Date.now() + 60, start + 860));
  }
  return result.move;
}

module.exports = {
  name: '伏線',
  move(board, me) {
    const start = Date.now();
    let m = -1;
    try {
      reset(board);
      m = think(me, start);
    } catch (e) {
      m = -1;
    }
    if (m >= 0 && board[(m / N) | 0][m % N] === 0) return [(m / N) | 0, m % N];
    // 保底：挑離中央最近的空點
    let best = null, bestScore = -1;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (board[r][c] === 0 && CENTER_BONUS[r * N + c] > bestScore) {
          bestScore = CENTER_BONUS[r * N + c];
          best = [r, c];
        }
      }
    }
    return best;
  }
};
