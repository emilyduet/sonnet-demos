// Claude Sonnet 5.6（強度 medium，第 1 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const N = 15, CELLS = N * N;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
const OFF = [-4, -3, -2, -1, 1, 2, 3, 4];
const POW = [1, 3, 9, 27, 81, 243, 729, 2187];

// 單一方向的棋型
const NONE = 0, S2 = 1, L2 = 2, S3 = 3, L3 = 4, F4 = 5, L4 = 6, FIVE = 7;
// 一個空點綜合四個方向後的威脅等級
const C_33 = 2, C_43 = 3, C_SURE = 4, C_FIVE = 5;

const SHAPE = new Int8Array(6561).fill(-1);

// 編碼：中心固定是自己，周圍 8 格 0=空 1=自己 2=擋住
function classify(code) {
  if (SHAPE[code] >= 0) return SHAPE[code];
  const line = [];
  let c = code;
  for (let i = 0; i < 8; i++) { line.push(c % 3); c = (c / 3) | 0; }
  line.splice(4, 0, 1);
  let run = 0, best = 0;
  for (let i = 0; i < 9; i++) {
    run = line[i] === 1 ? run + 1 : 0;
    if (run > best) best = run;
  }
  let result = NONE;
  if (best >= 5) {
    result = FIVE;
  } else {
    let fives = 0, live4 = false, four = false, live3 = false, three = false;
    for (let i = 0; i < 8; i++) {
      if (((code / POW[i]) | 0) % 3 !== 0) continue;
      const s = classify(code + POW[i]);
      if (s === FIVE) fives++;
      else if (s === L4) live4 = true;
      else if (s === F4) four = true;
      else if (s === L3) live3 = true;
      else if (s === S3) three = true;
    }
    if (fives >= 2) result = L4;
    else if (fives === 1) result = F4;
    else if (live4) result = L3;
    else if (four) result = S3;
    else if (live3) result = L2;
    else if (three) result = S2;
  }
  SHAPE[code] = result;
  return result;
}
for (let i = 0; i < 6561; i++) classify(i);

// 四個方向的棋型組合 -> 排序分、估值分、威脅等級、最強棋型
const ORD = new Int32Array(4096), EVA = new Int32Array(4096);
const CAT = new Int8Array(4096), MAXS = new Int8Array(4096);
(function buildCombos() {
  const V = [1, 6, 22, 30, 160, 190, 1000, 5000];
  for (let k = 0; k < 4096; k++) {
    const n = [0, 0, 0, 0, 0, 0, 0, 0];
    let sum = 0, max = 0;
    for (let d = 0; d < 4; d++) {
      const s = (k >> (3 * d)) & 7;
      n[s]++;
      sum += V[s];
      if (s > max) max = s;
    }
    let cat = 0, ord = sum, ev = sum;
    if (n[FIVE]) { cat = C_FIVE; ord = 100000; ev = 600; }
    else if (n[L4] || n[F4] >= 2) { cat = C_SURE; ord = 20000; ev = 600; }
    else if (n[F4] && n[L3]) { cat = C_43; ord = 10000; ev = 500; }
    else if (n[L3] >= 2) { cat = C_33; ord = 5000; ev = 400; }
    else {
      if (n[L3] && (n[S3] || n[L2])) ord += 120;
      if (n[F4] && (n[S3] || n[L2])) ord += 120;
      if (n[L2] >= 2) ord += 60;
      ev = Math.min(ord, 350);
    }
    ORD[k] = ord; EVA[k] = ev; CAT[k] = cat; MAXS[k] = max;
  }
})();

// ---------- 棋盤狀態（增量更新） ----------
const cells = new Int8Array(CELLS);
const near = new Int16Array(CELLS);
const code = [new Int16Array(CELLS * 4), new Int16Array(CELLS * 4)];
const combo = [new Int16Array(CELLS), new Int16Array(CELLS)];
const total = [0, 0];
const cnt = [new Int16Array(6), new Int16Array(6)];
const n4 = [0, 0];
const history = [];
let h1 = 0, h2 = 0;

let seed = 0x2545f491;
function rnd() {
  seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
  return seed | 0;
}
const Z1 = [], Z2 = [];
for (let c = 0; c < 2; c++) {
  Z1.push(new Int32Array(CELLS)); Z2.push(new Int32Array(CELLS));
  for (let p = 0; p < CELLS; p++) { Z1[c][p] = rnd(); Z2[c][p] = rnd(); }
}
const SIDE1 = rnd(), SIDE2 = rnd();

const LINK = [], NEAR = [];
for (let p = 0; p < CELLS; p++) {
  const r = (p / N) | 0, c = p % N;
  const link = [], nb = [];
  for (let d = 0; d < 4; d++) {
    for (let i = 0; i < 8; i++) {
      // q 看 p 的相對位置是 OFF[i]
      const y = r - OFF[i] * DIRS[d][0], x = c - OFF[i] * DIRS[d][1];
      if (y >= 0 && y < N && x >= 0 && x < N) link.push((y * N + x) * 4 + d, POW[i]);
    }
  }
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const y = r + dy, x = c + dx;
      if ((dy || dx) && y >= 0 && y < N && x >= 0 && x < N) nb.push(y * N + x);
    }
  }
  LINK.push(link); NEAR.push(nb);
}

function comboOf(s, q) {
  const a = code[s], b = q * 4;
  return SHAPE[a[b]] | (SHAPE[a[b + 1]] << 3) | (SHAPE[a[b + 2]] << 6) | (SHAPE[a[b + 3]] << 9);
}

function addCell(s, q) {
  const k = combo[s][q];
  total[s] += EVA[k];
  cnt[s][CAT[k]]++;
  if (MAXS[k] >= F4) n4[s]++;
}

function removeCell(s, q) {
  const k = combo[s][q];
  total[s] -= EVA[k];
  cnt[s][CAT[k]]--;
  if (MAXS[k] >= F4) n4[s]--;
}

function update(p, color, sign) {
  const link = LINK[p];
  const d0 = (color === 1 ? 1 : 2) * sign, d1 = (color === 2 ? 1 : 2) * sign;
  for (let i = 0; i < link.length; i += 2) {
    const idx = link[i], w = link[i + 1];
    code[0][idx] += d0 * w;
    code[1][idx] += d1 * w;
    const q = idx >> 2;
    for (let s = 0; s < 2; s++) {
      if (cells[q] === 0) removeCell(s, q);
      combo[s][q] = comboOf(s, q);
      if (cells[q] === 0) addCell(s, q);
    }
  }
}

function make(p, color) {
  removeCell(0, p); removeCell(1, p);
  cells[p] = color;
  update(p, color, 1);
  const nb = NEAR[p];
  for (let i = 0; i < nb.length; i++) near[nb[i]]++;
  h1 ^= Z1[color - 1][p]; h2 ^= Z2[color - 1][p];
  history.push(p);
}

function unmake() {
  const p = history.pop(), color = cells[p];
  update(p, color, -1);
  cells[p] = 0;
  addCell(0, p); addCell(1, p);
  const nb = NEAR[p];
  for (let i = 0; i < nb.length; i++) near[nb[i]]--;
  h1 ^= Z1[color - 1][p]; h2 ^= Z2[color - 1][p];
}

function rewind(len) {
  while (history.length > len) unmake();
}

function reset(board) {
  cells.fill(0); near.fill(0);
  history.length = 0; h1 = 0; h2 = 0;
  total[0] = total[1] = 0; n4[0] = n4[1] = 0;
  cnt[0].fill(0); cnt[1].fill(0);
  for (let p = 0; p < CELLS; p++) {
    const r = (p / N) | 0, c = p % N;
    for (let d = 0; d < 4; d++) {
      let v = 0;
      for (let i = 0; i < 8; i++) {
        const y = r + OFF[i] * DIRS[d][0], x = c + OFF[i] * DIRS[d][1];
        if (y < 0 || y >= N || x < 0 || x >= N) v += 2 * POW[i];
      }
      code[0][p * 4 + d] = v; code[1][p * 4 + d] = v;
    }
  }
  for (let p = 0; p < CELLS; p++) {
    for (let s = 0; s < 2; s++) { combo[s][p] = comboOf(s, p); addCell(s, p); }
  }
  for (let p = 0; p < CELLS; p++) {
    const v = board[(p / N) | 0][p % N];
    if (v === 1 || v === 2) make(p, v);
  }
}

// ---------- 時間控制 ----------
const TIMEOUT = { timeout: true };
let deadline = 0, ticks = 0;
function tick() {
  if ((++ticks & 63) === 0 && Date.now() > deadline) throw TIMEOUT;
}

// 限時執行；超時就把棋盤還原並回傳 fallback
function timed(limit, fallback, fn) {
  const len = history.length;
  deadline = limit;
  if (Date.now() >= limit) return fallback;
  try {
    return fn();
  } catch (e) {
    if (e !== TIMEOUT) throw e;
    rewind(len);
    return fallback;
  }
}

// ---------- 走法 ----------
function findCat(s, cat) {
  for (let p = 0; p < CELLS; p++) if (cells[p] === 0 && CAT[combo[s][p]] === cat) return p;
  return -1;
}

function movesWithShape(s, min) {
  const list = [];
  for (let p = 0; p < CELLS; p++) {
    if (cells[p] === 0 && MAXS[combo[s][p]] >= min) list.push(p);
  }
  return list.sort((a, b) => ORD[combo[s][b]] - ORD[combo[s][a]]);
}

// 對方有活三（下一手可成必勝四）時，只有擋點和自己的衝四有用
function defenses(me) {
  const s = me - 1, o = 1 - s, list = [];
  for (let p = 0; p < CELLS; p++) {
    if (cells[p] === 0 && (MAXS[combo[o][p]] >= F4 || MAXS[combo[s][p]] >= F4)) list.push(p);
  }
  return list.sort((a, b) => priority(s, b) - priority(s, a));
}

function priority(s, p) {
  return ORD[combo[s][p]] * 1.15 + ORD[combo[1 - s][p]];
}

function generate(me, limit) {
  const s = me - 1, list = [], key = [];
  for (let p = 0; p < CELLS; p++) {
    if (cells[p] === 0 && near[p] > 0) {
      const v = priority(s, p);
      if (list.length === limit && v <= key[limit - 1]) continue;
      let i = list.length < limit ? list.length : limit - 1;
      while (i > 0 && key[i - 1] < v) { key[i] = key[i - 1]; list[i] = list[i - 1]; i--; }
      key[i] = v; list[i] = p;
    }
  }
  return list;
}

// ---------- 殺棋搜尋 ----------
const failed = new Map();
function threatKey(att, kind) {
  const a = (h1 ^ (att === 1 ? SIDE1 : 0) ^ (kind ? SIDE2 : 0)) >>> 0;
  return a * 2097152 + (h2 >>> 11);
}

// 只用衝四的連續進攻；回傳第一手，沒有則 -1
function vcf(att, depth) {
  tick();
  const s = att - 1, o = 1 - s;
  if (cnt[s][C_FIVE]) return findCat(s, C_FIVE);
  if (depth <= 0 || cnt[o][C_FIVE] > 1 || n4[s] === 0) return -1;
  let moves;
  if (cnt[o][C_FIVE]) {
    const b = findCat(o, C_FIVE);
    if (MAXS[combo[s][b]] < F4) return -1;
    moves = [b];
  } else {
    if (cnt[s][C_SURE]) return findCat(s, C_SURE);
    moves = movesWithShape(s, F4);
  }
  const key = threatKey(att, 0);
  if (failed.get(key) >= depth) return -1;
  for (const m of moves) {
    make(m, att);
    let win = false;
    if (!cnt[o][C_FIVE]) {
      if (cnt[s][C_FIVE] > 1) win = true;
      else if (cnt[s][C_FIVE] === 1) {
        make(findCat(s, C_FIVE), 3 - att);
        win = vcf(att, depth - 1) >= 0;
        unmake();
      }
    }
    unmake();
    if (win) return m;
  }
  failed.set(key, depth);
  return -1;
}

// 衝四加活三的連續進攻
function vct(att, depth) {
  tick();
  const s = att - 1, o = 1 - s;
  if (cnt[s][C_FIVE]) return findCat(s, C_FIVE);
  if (cnt[o][C_FIVE] > 1 || depth <= 0) return -1;
  let moves;
  if (cnt[o][C_FIVE]) {
    moves = [findCat(o, C_FIVE)];
  } else {
    if (cnt[s][C_SURE]) return findCat(s, C_SURE);
    // 對方有活三時只能靠衝四保住先手
    moves = movesWithShape(s, cnt[o][C_SURE] ? F4 : L3);
  }
  const key = threatKey(att, 1);
  if (failed.get(key) >= depth) return -1;
  for (const m of moves) {
    make(m, att);
    const win = refuteAll(att, depth);
    unmake();
    if (win) return m;
  }
  failed.set(key, depth);
  return -1;
}

// 進攻方剛下完；守方所有應手都擋不住才回傳 true
function refuteAll(att, depth) {
  const s = att - 1, o = 1 - s, def = 3 - att;
  if (cnt[o][C_FIVE]) return false;
  let replies;
  if (cnt[s][C_FIVE] > 1) return true;
  if (cnt[s][C_FIVE] === 1) replies = [findCat(s, C_FIVE)];
  else if (cnt[s][C_SURE]) replies = defenses(def);
  else return false;
  for (const d of replies) {
    make(d, def);
    const ok = vct(att, depth - 1) >= 0;
    unmake();
    if (!ok) return false;
  }
  return true;
}

function deepVct(att, maxDepth, limit) {
  return timed(limit, -1, () => {
    for (let d = 2; d <= maxDepth; d += 2) {
      const m = vct(att, d);
      if (m >= 0) return m;
    }
    return -1;
  });
}

// ---------- α-β 搜尋 ----------
const WIN = 10000000, MATE = WIN - 1000;
const TT_SIZE = 1 << 18, TT_MASK = TT_SIZE - 1;
const ttA = new Int32Array(TT_SIZE), ttB = new Int32Array(TT_SIZE);
const ttScore = new Int32Array(TT_SIZE), ttMove = new Int16Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE), ttFlag = new Int8Array(TT_SIZE);

function evaluate(me) {
  const s = me - 1, o = 1 - s;
  let v = ((total[s] * 6 - total[o] * 5) / 5) | 0;
  if (cnt[o][C_SURE]) v -= 500;
  else {
    if (cnt[s][C_43]) v += 1500;
    else if (cnt[s][C_33] && n4[o] === 0) v += 800;
  }
  if (cnt[o][C_43]) v -= 300;
  if (cnt[o][C_33]) v -= 150;
  return v;
}

function search(me, depth, alpha, beta, ply) {
  tick();
  const s = me - 1, o = 1 - s;
  if (cnt[s][C_FIVE]) return WIN - ply;
  if (cnt[o][C_FIVE] > 1) return -(WIN - ply - 1);
  const forced = cnt[o][C_FIVE] === 1;
  if (!forced && cnt[s][C_SURE]) return WIN - ply - 2;
  if (history.length >= CELLS) return 0;
  if (ply >= 40) return evaluate(me);
  if (!forced && depth <= 0) {
    if (n4[s] && vcf(me, 8) >= 0) return WIN - ply - 20;
    return evaluate(me);
  }

  const k1 = h1 ^ (me === 1 ? SIDE1 : 0), k2 = h2 ^ (me === 1 ? SIDE2 : 0);
  const slot = k1 & TT_MASK;
  let hashMove = -1;
  if (ttFlag[slot] && ttA[slot] === k1 && ttB[slot] === k2) {
    hashMove = ttMove[slot];
    if (ttDepth[slot] >= depth) {
      let v = ttScore[slot];
      if (v > MATE) v -= ply; else if (v < -MATE) v += ply;
      const f = ttFlag[slot];
      if (f === 1 || (f === 2 && v >= beta) || (f === 3 && v <= alpha)) return v;
    }
  }

  let moves;
  if (forced) moves = [findCat(o, C_FIVE)];
  else if (cnt[o][C_SURE]) moves = defenses(me);
  else moves = generate(me, depth >= 6 ? 16 : depth >= 3 ? 12 : 9);
  if (moves.length === 0) return evaluate(me);
  if (hashMove >= 0 && cells[hashMove] === 0) {
    const i = moves.indexOf(hashMove);
    if (i > 0) { moves.splice(i, 1); moves.unshift(hashMove); }
  }

  const alpha0 = alpha;
  const next = forced ? depth : depth - 1;
  let best = -WIN, bestMove = moves[0];
  for (let i = 0; i < moves.length; i++) {
    make(moves[i], me);
    let v;
    if (i === 0) {
      v = -search(3 - me, next, -beta, -alpha, ply + 1);
    } else {
      v = -search(3 - me, next, -alpha - 1, -alpha, ply + 1);
      if (v > alpha && v < beta) v = -search(3 - me, next, -beta, -alpha, ply + 1);
    }
    unmake();
    if (v > best) { best = v; bestMove = moves[i]; }
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }

  let store = best;
  if (store > MATE) store += ply; else if (store < -MATE) store -= ply;
  ttA[slot] = k1; ttB[slot] = k2;
  ttScore[slot] = store; ttMove[slot] = bestMove;
  ttDepth[slot] = Math.max(0, depth);
  ttFlag[slot] = best >= beta ? 2 : best <= alpha0 ? 3 : 1;
  return best;
}

// ---------- 根節點 ----------
function think(me, start) {
  const s = me - 1, o = 1 - s, opp = 3 - me;
  if (history.length === 0) return 7 * N + 7;
  if (cnt[s][C_FIVE]) return findCat(s, C_FIVE);
  if (cnt[o][C_FIVE]) return findCat(o, C_FIVE);
  if (cnt[s][C_SURE]) return findCat(s, C_SURE);

  failed.clear();
  ttFlag.fill(0);

  let m = timed(start + 150, -1, () => vcf(me, 30));
  if (m >= 0) return m;
  m = deepVct(me, 10, start + 300);
  if (m >= 0) return m;

  let moves = cnt[o][C_SURE] ? defenses(me) : generate(me, 30);
  if (moves.length === 0) moves = generate(me, CELLS);
  if (moves.length === 0) return cells.indexOf(0);

  // 剔除下了之後對方能連續衝四取勝的走法
  const safe = [];
  for (const p of moves) {
    const lost = timed(start + 450, false, () => {
      make(p, me);
      const r = vcf(opp, 20) >= 0;
      unmake();
      return r;
    });
    if (!lost) safe.push(p);
  }
  // 所有常規走法都輸時，擴大到我方衝四與對方要點
  if (safe.length === 0) {
    for (const p of defenses(me)) {
      const lost = timed(start + 500, false, () => {
        make(p, me);
        const r = vcf(opp, 20) >= 0;
        unmake();
        return r;
      });
      if (!lost) safe.push(p);
    }
  }
  if (safe.length) moves = safe;

  // 對方若已有連續威脅的殺棋，優先選能化解的走法
  if (deepVct(opp, 8, Math.min(Date.now() + 80, start + 550)) >= 0) {
    const ok = [];
    for (const p of moves) {
      if (Date.now() >= start + 650) break;
      const len = history.length;
      make(p, me);
      // 超時視為未知，不當成安全
      const r = timed(Math.min(Date.now() + 30, start + 650), -2, () => {
        for (let d = 2; d <= 8; d += 2) if (vct(opp, d) >= 0) return 1;
        return 0;
      });
      rewind(len);
      if (r === 0) ok.push(p);
    }
    if (ok.length) moves = ok;
  }

  let best = moves[0];
  if (moves.length === 1) return best;
  const end = start + 850;
  for (let depth = 2; depth <= 20; depth += 1) {
    let iterBest = -1, alpha = -WIN - 1;
    const done = timed(end, false, () => {
      for (let i = 0; i < moves.length; i++) {
        make(moves[i], me);
        let v;
        if (i === 0) {
          v = -search(opp, depth - 1, -WIN - 1, -alpha, 1);
        } else {
          v = -search(opp, depth - 1, -alpha - 1, -alpha, 1);
          if (v > alpha) v = -search(opp, depth - 1, -WIN - 1, -alpha, 1);
        }
        unmake();
        if (v > alpha) { alpha = v; iterBest = moves[i]; }
      }
      return true;
    });
    // 上一輪最佳手排第一個，所以未完成的一輪結果也可採用
    if (iterBest >= 0) {
      best = iterBest;
      moves.splice(moves.indexOf(best), 1);
      moves.unshift(best);
    }
    if (!done || alpha > MATE) break;
    if (alpha < -MATE) break;
  }
  return best;
}

function fallbackMove(board) {
  let best = null, dist = Infinity;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const d = Math.abs(r - 7) + Math.abs(c - 7);
      if (board[r][c] === 0 && d < dist) { dist = d; best = [r, c]; }
    }
  }
  return best;
}

module.exports = {
  name: '連珠獵手',
  move(board, me) {
    const start = Date.now();
    try {
      reset(board);
      const p = think(me, start);
      if (p >= 0 && p < CELLS) {
        const r = (p / N) | 0, c = p % N;
        if (board[r][c] === 0) return [r, c];
      }
    } catch (e) {
      // 出錯就判輸，所以退回到簡單的合法走法
    }
    return fallbackMove(board);
  },
};
