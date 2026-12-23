// Claude Sonnet 5.6（強度 high，第 3 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const N = 15;
const CELLS = N * N;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
const POW3 = [1, 3, 9, 27, 81, 243, 729, 2187];
const WIN = 1000000;
const WIN_T = 900000;
const INF = 2000000;
const TIMEOUT = { timeout: true };

// 單一方向棋型：0無 1眠二 2活二 3眠三 4活三 5衝四 6活四 7五
const TYPE = new Uint8Array(6561);
(function buildTypes() {
  const done = new Uint8Array(6561);
  function isFive(line) {
    let run = 1;
    for (let i = 3; i >= 0 && line[i] === 1; i--) run++;
    for (let i = 5; i < 9 && line[i] === 1; i++) run++;
    return run >= 5;
  }
  function solve(line) {
    let key = 0;
    for (let j = 0; j < 8; j++) key += line[j < 4 ? j : j + 1] * POW3[j];
    if (done[key]) return TYPE[key];
    let t = 0;
    if (isFive(line)) {
      t = 7;
    } else {
      let fives = 0;
      for (let p = 0; p < 9; p++) {
        if (line[p] !== 0) continue;
        line[p] = 1;
        if (isFive(line)) fives++;
        line[p] = 0;
      }
      if (fives >= 2) t = 6;
      else if (fives === 1) t = 5;
      else {
        let best = 0;
        for (let p = 0; p < 9; p++) {
          if (line[p] !== 0) continue;
          line[p] = 1;
          const s = solve(line);
          line[p] = 0;
          if (s > best) best = s;
        }
        if (best === 6) t = 4;
        else if (best === 5) t = 3;
        else if (best === 4) t = 2;
        else if (best === 3) t = 1;
      }
    }
    TYPE[key] = t;
    done[key] = 1;
    return t;
  }
  for (let code = 0; code < 6561; code++) {
    const line = [0, 0, 0, 0, 1, 0, 0, 0, 0];
    let x = code;
    for (let j = 0; j < 8; j++) {
      line[j < 4 ? j : j + 1] = x % 3;
      x = (x / 3) | 0;
    }
    solve(line);
  }
})();

// 一個點四個方向合起來的等級：0無 1活三 2雙活三 3衝四 4四三 5活四或雙四 6五
const CAT = new Uint8Array(4096);
const VAL = new Int32Array(4096);
(function buildCombos() {
  const weight = [0, 2, 10, 12, 60, 70, 500, 3000];
  for (let idx = 0; idx < 4096; idx++) {
    const n = [0, 0, 0, 0, 0, 0, 0, 0];
    let v = 0;
    for (let d = 0; d < 4; d++) {
      const t = (idx >> (3 * d)) & 7;
      n[t]++;
      v += weight[t];
    }
    let c = 0;
    if (n[7]) c = 6;
    else if (n[6] || n[5] >= 2) { c = 5; v += 800; }
    else if (n[5] && n[4]) { c = 4; v += 500; }
    else if (n[5]) c = 3;
    else if (n[4] >= 2) { c = 2; v += 300; }
    else if (n[4]) c = 1;
    if (n[2] + n[3] + n[4] >= 2) v += 15;
    if (n[2] >= 2) v += 15;
    CAT[idx] = c;
    VAL[idx] = v;
  }
})();

const cells = new Int8Array(CELLS);
const code = new Int32Array(2 * CELLS * 4);
const cat = new Uint8Array(2 * CELLS);
const val = new Int32Array(2 * CELLS);
const cnt = new Int32Array(14);
const sum = [0, 0];
const near = new Int16Array(CELLS);
const stack = new Int16Array(CELLS + 8);
let sp = 0;
let h1 = 0;
let h2 = 0;

const NB = [];
const NEAR = [];
const BORDER = new Int32Array(CELLS * 4);
(function buildGeometry() {
  const inside = (r, c) => r >= 0 && r < N && c >= 0 && c < N;
  for (let m = 0; m < CELLS; m++) {
    const r = (m / N) | 0;
    const c = m % N;
    const list = [];
    for (let d = 0; d < 4; d++) {
      const dr = DIRS[d][0];
      const dc = DIRS[d][1];
      for (let k = -4; k <= 4; k++) {
        if (k === 0) continue;
        const p = POW3[k < 0 ? k + 4 : k + 3];
        if (inside(r - k * dr, c - k * dc)) {
          const n = (r - k * dr) * N + (c - k * dc);
          list.push(n, n * 4 + d, p);
        }
        if (!inside(r + k * dr, c + k * dc)) BORDER[m * 4 + d] += 2 * p;
      }
    }
    NB.push(Int32Array.from(list));
    const around = [];
    for (let i = -2; i <= 2; i++) {
      for (let j = -2; j <= 2; j++) {
        if ((i || j) && inside(r + i, c + j)) around.push((r + i) * N + c + j);
      }
    }
    NEAR.push(Int16Array.from(around));
  }
})();

const Z1 = new Int32Array(2 * CELLS);
const Z2 = new Int32Array(2 * CELLS);
(function buildZobrist() {
  let s = 0x2545f491;
  const rnd = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s | 0;
  };
  for (let i = 0; i < 2 * CELLS; i++) {
    Z1[i] = rnd();
    Z2[i] = rnd();
  }
})();

function comboIndex(col, m) {
  const b = col * CELLS * 4 + m * 4;
  return (TYPE[code[b]] << 9) | (TYPE[code[b + 1]] << 6) | (TYPE[code[b + 2]] << 3) | TYPE[code[b + 3]];
}

function refresh(m) {
  for (let col = 0; col < 2; col++) {
    const idx = comboIndex(col, m);
    const i = col * CELLS + m;
    const nc = CAT[idx];
    if (nc !== cat[i]) {
      cnt[col * 7 + cat[i]]--;
      cnt[col * 7 + nc]++;
      cat[i] = nc;
    }
    sum[col] += VAL[idx] - val[i];
    val[i] = VAL[idx];
  }
}

function addCell(m) {
  for (let col = 0; col < 2; col++) {
    const idx = comboIndex(col, m);
    const i = col * CELLS + m;
    cat[i] = CAT[idx];
    val[i] = VAL[idx];
    cnt[col * 7 + cat[i]]++;
    sum[col] += val[i];
  }
}

function removeCell(m) {
  for (let col = 0; col < 2; col++) {
    const i = col * CELLS + m;
    cnt[col * 7 + cat[i]]--;
    sum[col] -= val[i];
  }
}

function update(m, own, sign) {
  const list = NB[m];
  const a = own * CELLS * 4;
  const b = (1 - own) * CELLS * 4;
  for (let i = 0; i < list.length; i += 3) {
    const slot = list[i + 1];
    const p = list[i + 2] * sign;
    code[a + slot] += p;
    code[b + slot] += 2 * p;
    if (cells[list[i]] === 0) refresh(list[i]);
  }
  const around = NEAR[m];
  for (let i = 0; i < around.length; i++) near[around[i]] += sign;
}

function place(m, side) {
  const own = side - 1;
  removeCell(m);
  cells[m] = side;
  h1 ^= Z1[own * CELLS + m];
  h2 ^= Z2[own * CELLS + m];
  stack[sp++] = m;
  update(m, own, 1);
}

function undo() {
  const m = stack[--sp];
  const own = cells[m] - 1;
  cells[m] = 0;
  h1 ^= Z1[own * CELLS + m];
  h2 ^= Z2[own * CELLS + m];
  update(m, own, -1);
  addCell(m);
}

function reset() {
  cells.fill(0);
  near.fill(0);
  cnt.fill(0);
  sum[0] = 0;
  sum[1] = 0;
  sp = 0;
  h1 = 0;
  h2 = 0;
  for (let col = 0; col < 2; col++) code.set(BORDER, col * CELLS * 4);
  for (let m = 0; m < CELLS; m++) addCell(m);
}

function firstWith(col, level) {
  const base = col * CELLS;
  for (let m = 0; m < CELLS; m++) {
    if (cells[m] === 0 && cat[base + m] === level) return m;
  }
  return -1;
}

let deadline = 0;
let ticks = 0;
function tick() {
  if ((++ticks & 63) === 0 && Date.now() > deadline) throw TIMEOUT;
}

function guarded(limit, fallback, fn) {
  const base = sp;
  deadline = limit;
  try {
    return fn();
  } catch (e) {
    if (e !== TIMEOUT) throw e;
    while (sp > base) undo();
    return fallback;
  }
}

// ---------- 連續衝四 (VCF) ----------
let vcfBudget = 0;
function vcf(side, depth) {
  tick();
  const me = side - 1;
  const op = 1 - me;
  if (cnt[me * 7 + 6]) return firstWith(me, 6);
  let only = -1;
  if (cnt[op * 7 + 6]) {
    if (cnt[op * 7 + 6] > 1) return -1;
    only = firstWith(op, 6);
    if (cat[me * CELLS + only] < 3) return -1;
  } else if (cnt[me * 7 + 5]) {
    return firstWith(me, 5);
  }
  if (depth <= 0 || cnt[me * 7 + 3] + cnt[me * 7 + 4] + cnt[me * 7 + 5] === 0) return -1;
  for (let m = 0; m < CELLS; m++) {
    if (cells[m] !== 0 || cat[me * CELLS + m] < 3 || (only >= 0 && m !== only)) continue;
    if (--vcfBudget < 0) return -1;
    place(m, side);
    let won = false;
    if (!cnt[op * 7 + 6]) {
      const fives = cnt[me * 7 + 6];
      if (fives >= 2) won = true;
      else if (fives === 1) {
        place(firstWith(me, 6), 3 - side);
        won = vcf(side, depth - 1) >= 0;
        undo();
      }
    }
    undo();
    if (won) return m;
  }
  return -1;
}

// ---------- 連續威脅 (衝四 + 活三) ----------
let vctBudget = 0;
const failed = new Map();

function attack(side, depth) {
  tick();
  const me = side - 1;
  const op = 1 - me;
  if (cnt[me * 7 + 6]) return firstWith(me, 6);
  let moves;
  if (cnt[op * 7 + 6]) {
    if (cnt[op * 7 + 6] > 1 || depth <= 0) return -1;
    moves = [firstWith(op, 6)];
  } else {
    if (cnt[me * 7 + 5]) return firstWith(me, 5);
    if (depth <= 0) return -1;
    moves = [];
    for (let m = 0; m < CELLS; m++) {
      if (cells[m] === 0 && cat[me * CELLS + m] >= 1) moves.push(m);
    }
    const base = me * CELLS;
    moves.sort((a, b) => (cat[base + b] - cat[base + a]) || (val[base + b] - val[base + a]));
  }
  const key = (h1 >>> 0) * 2097152 + (h2 & 0x1fffff);
  const seen = failed.get(key);
  if (seen !== undefined && seen >= depth) return -1;
  for (let i = 0; i < moves.length; i++) {
    if (--vctBudget < 0) return -1;
    place(moves[i], side);
    const won = defend(side, depth);
    undo();
    if (won) return moves[i];
  }
  failed.set(key, depth);
  return -1;
}

function defend(side, depth) {
  const me = side - 1;
  const op = 1 - me;
  const other = 3 - side;
  if (cnt[op * 7 + 6]) return false;
  const fives = cnt[me * 7 + 6];
  if (fives >= 2) return true;
  if (fives === 1) {
    place(firstWith(me, 6), other);
    const won = attack(side, depth - 1) >= 0;
    undo();
    return won;
  }
  if (!cnt[me * 7 + 5]) return false;
  const replies = [];
  for (let m = 0; m < CELLS; m++) {
    if (cells[m] === 0 && (cat[me * CELLS + m] >= 3 || cat[op * CELLS + m] >= 3)) replies.push(m);
  }
  for (let i = 0; i < replies.length; i++) {
    place(replies[i], other);
    const won = attack(side, depth - 1) >= 0;
    undo();
    if (!won) return false;
  }
  return true;
}

function forcedWin(side, maxDepth, budget) {
  vcfBudget = budget;
  let m = vcf(side, 20);
  if (m >= 0) return m;
  failed.clear();
  vctBudget = budget;
  for (let d = 2; d <= maxDepth && vctBudget >= 0; d += 2) {
    m = attack(side, d);
    if (m >= 0) return m;
  }
  return -1;
}

// ---------- Alpha-Beta ----------
const TT_SIZE = 1 << 18;
const ttKey = new Int32Array(TT_SIZE);
const ttDepth = new Int8Array(TT_SIZE);
const ttFlag = new Int8Array(TT_SIZE);
const ttScore = new Int32Array(TT_SIZE);
const ttMove = new Int16Array(TT_SIZE);
const killers = new Int16Array(2 * 128);
const order = new Float64Array(CELLS);
const byOrder = (a, b) => order[b] - order[a];

function generate(side, limit) {
  const me = side - 1;
  const op = 1 - me;
  const mustBlock = cnt[op * 7 + 6] > 0;
  const mustAnswer = !mustBlock && cnt[op * 7 + 5] > 0;
  const list = [];
  for (let m = 0; m < CELLS; m++) {
    if (cells[m] !== 0) continue;
    const mine = cat[me * CELLS + m];
    const theirs = cat[op * CELLS + m];
    if (mustBlock) {
      if (theirs !== 6) continue;
    } else if (mustAnswer) {
      if (mine < 3 && theirs < 3) continue;
    } else if (near[m] === 0) continue;
    const center = 14 - Math.abs(((m / N) | 0) - 7) - Math.abs((m % N) - 7);
    order[m] = val[me * CELLS + m] * 1.15 + val[op * CELLS + m] + center * 0.3;
    list.push(m);
  }
  if (list.length === 0) {
    for (let m = 0; m < CELLS; m++) {
      if (cells[m] === 0) {
        order[m] = 0;
        list.push(m);
      }
    }
  }
  list.sort(byOrder);
  if (!mustAnswer && list.length > limit) list.length = limit;
  return list;
}

function evaluate(side) {
  const me = side - 1;
  const op = 1 - me;
  let s = Math.round(sum[me] * 1.2 - sum[op]);
  if (cnt[me * 7 + 4]) s += 3000;
  if (cnt[op * 7 + 5]) s -= 400;
  else if (cnt[op * 7 + 4]) s -= 600;
  if (cnt[me * 7 + 2]) s += 200;
  if (cnt[op * 7 + 2]) s -= 150;
  return Math.max(-WIN_T + 1000, Math.min(WIN_T - 1000, s));
}

function negamax(side, depth, alpha, beta, ply) {
  tick();
  const me = side - 1;
  const op = 1 - me;
  if (cnt[me * 7 + 6]) return WIN - ply - 1;
  const threatened = cnt[op * 7 + 6] > 0;
  if (!threatened && cnt[me * 7 + 5]) return WIN - ply - 3;
  if (sp >= CELLS) return 0;
  if (ply >= 40) return evaluate(side);
  if (depth <= 0 && !threatened) {
    if (cnt[me * 7 + 3] + cnt[me * 7 + 4] > 0) {
      vcfBudget = 40;
      if (vcf(side, 6) >= 0) return WIN - ply - 9;
    }
    return evaluate(side);
  }

  const key = side === 1 ? h2 : ~h2;
  const slot = (h1 ^ (side === 1 ? 0 : 0x5a5a5)) & (TT_SIZE - 1);
  let hashMove = -1;
  if (ttFlag[slot] && ttKey[slot] === key) {
    hashMove = ttMove[slot];
    if (ttDepth[slot] >= depth) {
      let s = ttScore[slot];
      if (s > WIN_T) s -= ply;
      else if (s < -WIN_T) s += ply;
      const f = ttFlag[slot];
      if (f === 1 || (f === 2 && s >= beta) || (f === 3 && s <= alpha)) return s;
    }
  }

  const moves = generate(side, ply < 3 ? 16 : 10);
  if (moves.length === 0) return 0;
  const preferred = [killers[ply * 2 + 1], killers[ply * 2], hashMove];
  for (let i = 0; i < preferred.length; i++) {
    const at = moves.indexOf(preferred[i]);
    if (at > 0) {
      moves.splice(at, 1);
      moves.unshift(preferred[i]);
    }
  }

  const next = threatened ? depth : depth - 1;
  const alpha0 = alpha;
  let best = -INF;
  let bestMove = moves[0];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    place(m, side);
    let s;
    if (i === 0) {
      s = -negamax(3 - side, next, -beta, -alpha, ply + 1);
    } else {
      s = -negamax(3 - side, next, -alpha - 1, -alpha, ply + 1);
      if (s > alpha && s < beta) s = -negamax(3 - side, next, -beta, -alpha, ply + 1);
    }
    undo();
    if (s > best) {
      best = s;
      bestMove = m;
    }
    if (s > alpha) alpha = s;
    if (alpha >= beta) {
      if (killers[ply * 2] !== m) {
        killers[ply * 2 + 1] = killers[ply * 2];
        killers[ply * 2] = m;
      }
      break;
    }
  }

  let stored = best;
  if (stored > WIN_T) stored += ply;
  else if (stored < -WIN_T) stored -= ply;
  ttKey[slot] = key;
  ttDepth[slot] = depth;
  ttScore[slot] = stored;
  ttMove[slot] = bestMove;
  ttFlag[slot] = best <= alpha0 ? 3 : best >= beta ? 2 : 1;
  return best;
}

function searchRoot(side, moves, limit) {
  let best = moves[0];
  if (moves.length === 1) return best;
  guarded(limit, null, () => {
    for (let depth = 2; depth <= 24; depth++) {
      let alpha = -INF;
      for (let i = 0; i < moves.length; i++) {
        const m = moves[i];
        place(m, side);
        let s;
        if (i === 0) {
          s = -negamax(3 - side, depth - 1, -INF, INF, 1);
        } else {
          s = -negamax(3 - side, depth - 1, -alpha - 1, -alpha, 1);
          if (s > alpha) s = -negamax(3 - side, depth - 1, -INF, -alpha, 1);
        }
        undo();
        if (s > alpha) {
          alpha = s;
          best = m;
          moves.splice(i, 1);
          moves.unshift(m);
        }
      }
      if (alpha > WIN_T || alpha < -WIN_T) break;
    }
  });
  return best;
}

function opponentWinsAfter(m, side, limit) {
  return guarded(limit, false, () => {
    place(m, side);
    const won = forcedWin(3 - side, 10, 2500) >= 0;
    undo();
    return won;
  });
}

function chooseMove(side, start) {
  const me = side - 1;
  const op = 1 - me;
  const other = 3 - side;

  if (sp === 0) return 7 * N + 7;
  if (cnt[me * 7 + 6]) return firstWith(me, 6);
  if (cnt[op * 7 + 6]) return generate(side, 1)[0];
  if (cnt[me * 7 + 5]) return firstWith(me, 5);

  let m = guarded(start + 80, -1, () => {
    vcfBudget = 30000;
    return vcf(side, 30);
  });
  if (m >= 0) return m;
  m = guarded(start + 260, -1, () => forcedWin(side, 16, 40000));
  if (m >= 0) return m;

  let moves = generate(side, 24);
  const danger = guarded(start + 360, false, () => forcedWin(other, 12, 12000) >= 0);
  if (danger) {
    const wide = generate(side, CELLS);
    const safe = [];
    for (let i = 0; i < wide.length && safe.length < 10; i++) {
      if (Date.now() > start + 500) break;
      const before = Date.now();
      if (!opponentWinsAfter(wide[i], side, Math.min(before + 40, start + 500))) safe.push(wide[i]);
    }
    if (safe.length) moves = safe;
  }

  ttFlag.fill(0);
  killers.fill(-1);
  let chosen = searchRoot(side, moves, start + 680);
  const first = chosen;
  while (opponentWinsAfter(chosen, side, start + 800)) {
    moves = moves.filter((x) => x !== chosen);
    if (moves.length === 0 || Date.now() > start + 780) return first;
    chosen = searchRoot(side, moves, Math.min(Date.now() + 40, start + 800));
  }
  return chosen;
}

function anyLegal(board) {
  for (let d = 0; d <= 7; d++) {
    for (let r = 7 - d; r <= 7 + d; r++) {
      for (let c = 7 - d; c <= 7 + d; c++) {
        if (board[r][c] === 0) return [r, c];
      }
    }
  }
  return [7, 7];
}

module.exports = {
  name: '步步殺機',
  move(board, me) {
    const start = Date.now();
    try {
      reset();
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          if (board[r][c] === 1 || board[r][c] === 2) place(r * N + c, board[r][c]);
        }
      }
      const m = chooseMove(me, start);
      if (m >= 0 && cells[m] === 0) {
        // 搜尋中斷時皆已還原，這裡的 cells 即為原盤面
        const r = (m / N) | 0;
        const c = m % N;
        if (board[r][c] === 0) return [r, c];
      }
    } catch (e) {
      return anyLegal(board);
    }
    return anyLegal(board);
  },
};
