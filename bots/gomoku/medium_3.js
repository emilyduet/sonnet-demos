// Claude Sonnet 5.6（強度 medium，第 3 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const N = 15;
const CELLS = N * N;
const WIN = 10000000;
const MATE = 9000000;

// 單一方向的棋型
const NONE = 0, TWO = 1, OPEN2 = 2, THREE = 3, OPEN3 = 4, FOUR = 5, OPEN4 = 6, FIVE = 7;
const SHAPE_VALUE = [0, 4, 20, 30, 130, 160, 900, 6000];
// 一個點四個方向合併後的等級：7 連五、6 活四/雙四、5 四三、4 雙三、3 衝四、2 活三
const CLASS_BONUS = [0, 0, 0, 0, 600, 1200, 1500, 0];

const POW3 = [1, 3, 9, 27, 81, 243, 729, 2187];
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

const TABLE = buildTable();

function buildTable() {
  const table = new Int8Array(6561).fill(-1);
  const line = new Array(9);

  function hasFive() {
    let run = 0;
    for (let i = 0; i < 9; i++) {
      run = line[i] === 1 ? run + 1 : 0;
      if (run >= 5) return true;
    }
    return false;
  }

  function classify() {
    let code = 0;
    for (let i = 0, j = 0; i < 9; i++) {
      if (i !== 4) code += line[i] * POW3[j++];
    }
    if (table[code] >= 0) return table[code];
    let result = NONE;
    if (hasFive()) {
      result = FIVE;
    } else {
      let fivePoints = 0;
      for (let i = 0; i < 9; i++) {
        if (line[i] !== 0) continue;
        line[i] = 1;
        if (hasFive()) fivePoints++;
        line[i] = 0;
      }
      if (fivePoints >= 2) result = OPEN4;
      else if (fivePoints === 1) result = FOUR;
      else {
        let best = NONE;
        for (let i = 0; i < 9; i++) {
          if (line[i] !== 0) continue;
          line[i] = 1;
          const s = classify();
          line[i] = 0;
          if (s > best) best = s;
        }
        if (best === OPEN4) result = OPEN3;
        else if (best === FOUR) result = THREE;
        else if (best === OPEN3) result = OPEN2;
        else if (best === THREE) result = TWO;
      }
    }
    table[code] = result;
    return result;
  }

  for (let code = 0; code < 6561; code++) {
    let rest = code;
    for (let i = 0; i < 9; i++) {
      if (i === 4) { line[i] = 1; continue; }
      line[i] = rest % 3;
      rest = (rest - line[i]) / 3;
    }
    classify();
  }
  return table;
}

// 每個點在四個方向上的鄰居
const LINKS = [];
for (let p = 0; p < CELLS; p++) {
  const r = Math.floor(p / N), c = p % N;
  const list = [];
  for (let d = 0; d < 4; d++) {
    for (let k = -4; k <= 4; k++) {
      if (k === 0) continue;
      const rr = r + DIRS[d][0] * k, cc = c + DIRS[d][1] * k;
      if (rr < 0 || rr >= N || cc < 0 || cc >= N) continue;
      const back = -k;
      list.push({ q: rr * N + cc, d: d, w: POW3[back < 0 ? back + 4 : back + 3] });
    }
  }
  LINKS.push(list);
}

const NEAR = [];
for (let p = 0; p < CELLS; p++) {
  const r = Math.floor(p / N), c = p % N;
  const list = [];
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const rr = r + dr, cc = c + dc;
      if ((dr || dc) && rr >= 0 && rr < N && cc >= 0 && cc < N) list.push(rr * N + cc);
    }
  }
  NEAR.push(list);
}

function rand32() { return (Math.random() * 0x100000000) | 0; }
const Z1 = [], Z2 = [];
for (let i = 0; i < CELLS * 3; i++) { Z1.push(rand32()); Z2.push(rand32()); }
const SIDE1 = rand32(), SIDE2 = rand32();

const cells = new Int8Array(CELLS);
const near = new Int16Array(CELLS);
const codes = new Int32Array(3 * CELLS * 4);
const cellScore = new Int32Array(3 * CELLS);
const cellClass = new Int8Array(3 * CELLS);
const count = new Int32Array(3 * 8);
const total = [0, 0, 0];
let hash1 = 0, hash2 = 0, stones = 0;

function addCell(q) {
  for (let c = 1; c <= 2; c++) {
    const base = (c * CELLS + q) * 4;
    let score = 0, fours = 0, threes = 0, five = false, open4 = false;
    for (let d = 0; d < 4; d++) {
      const s = TABLE[codes[base + d]];
      score += SHAPE_VALUE[s];
      if (s === FIVE) five = true;
      else if (s === OPEN4) open4 = true;
      else if (s === FOUR) fours++;
      else if (s === OPEN3) threes++;
    }
    let cls = 0;
    if (five) cls = 7;
    else if (open4 || fours >= 2) cls = 6;
    else if (fours && threes) cls = 5;
    else if (threes >= 2) cls = 4;
    else if (fours) cls = 3;
    else if (threes) cls = 2;
    else if (score) cls = 1;
    score += CLASS_BONUS[cls];
    const i = c * CELLS + q;
    cellScore[i] = score;
    cellClass[i] = cls;
    total[c] += score;
    count[c * 8 + cls]++;
  }
}

function removeCell(q) {
  for (let c = 1; c <= 2; c++) {
    const i = c * CELLS + q;
    total[c] -= cellScore[i];
    count[c * 8 + cellClass[i]]--;
    cellScore[i] = 0;
    cellClass[i] = 0;
  }
}

function update(p, color, sign) {
  const links = LINKS[p];
  for (let n = 0; n < links.length; n++) {
    const link = links[n];
    const q = link.q;
    const empty = cells[q] === 0;
    if (empty) removeCell(q);
    for (let c = 1; c <= 2; c++) {
      codes[(c * CELLS + q) * 4 + link.d] += sign * link.w * (c === color ? 1 : 2);
    }
    if (empty) addCell(q);
  }
  const around = NEAR[p];
  for (let n = 0; n < around.length; n++) near[around[n]] += sign;
  hash1 ^= Z1[color * CELLS + p];
  hash2 ^= Z2[color * CELLS + p];
  stones += sign;
}

function place(p, color) {
  removeCell(p);
  cells[p] = color;
  update(p, color, 1);
}

function undo(p) {
  const color = cells[p];
  update(p, color, -1);
  cells[p] = 0;
  addCell(p);
}

function reset(board) {
  cells.fill(0);
  near.fill(0);
  cellScore.fill(0);
  cellClass.fill(0);
  count.fill(0);
  total[1] = total[2] = 0;
  hash1 = hash2 = stones = 0;
  // 棋盤外視為被擋住
  for (let p = 0; p < CELLS; p++) {
    const r = Math.floor(p / N), c = p % N;
    for (let d = 0; d < 4; d++) {
      let code = 0;
      for (let k = -4; k <= 4; k++) {
        if (k === 0) continue;
        const rr = r + DIRS[d][0] * k, cc = c + DIRS[d][1] * k;
        if (rr < 0 || rr >= N || cc < 0 || cc >= N) code += 2 * POW3[k < 0 ? k + 4 : k + 3];
      }
      codes[(CELLS + p) * 4 + d] = code;
      codes[(2 * CELLS + p) * 4 + d] = code;
    }
  }
  for (let p = 0; p < CELLS; p++) addCell(p);
  for (let p = 0; p < CELLS; p++) {
    const v = board[Math.floor(p / N)][p % N];
    if (v === 1 || v === 2) place(p, v);
  }
}

function findClass(color, cls) {
  const base = color * CELLS;
  for (let p = 0; p < CELLS; p++) {
    if (cells[p] === 0 && cellClass[base + p] === cls) return p;
  }
  return -1;
}

// ---------- 連續威脅搜尋 ----------

let deadline = 0;
let aborted = false;
let nodes = 0;
let threatMemo = new Map();

function timeUp() {
  if (!aborted && (++nodes & 63) === 0 && Date.now() >= deadline) aborted = true;
  return aborted;
}

// 輪到 s 下。回傳必勝的第一手，找不到回傳 -1。useThree=false 時只用衝四。
function threat(s, depth, useThree) {
  if (timeUp()) return -1;
  const o = 3 - s;
  if (count[s * 8 + 7] > 0) return findClass(s, 7);
  const mustBlock = count[o * 8 + 7] > 0;
  if (!mustBlock && count[s * 8 + 6] > 0) return findClass(s, 6);
  if (depth <= 0) return -1;

  const key = hash1 + ':' + hash2 + ':' + s + (useThree ? 't' : 'f');
  const known = threatMemo.get(key);
  if (known !== undefined && known >= depth) return -1;

  let moves = [];
  if (mustBlock) {
    moves.push(findClass(o, 7));
  } else {
    // 對方有活三時，只有衝四夠快
    const allowThree = useThree && count[o * 8 + 6] === 0;
    const base = s * CELLS;
    for (let p = 0; p < CELLS; p++) {
      if (cells[p] !== 0) continue;
      const cls = cellClass[base + p];
      if (cls >= 3 || (cls === 2 && allowThree)) moves.push(p);
    }
    moves.sort((a, b) => cellScore[base + b] - cellScore[base + a]);
  }

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    place(m, s);
    const won = defenderLoses(s, depth, useThree);
    undo(m);
    if (won) return m;
    if (aborted) return -1;
  }
  threatMemo.set(key, depth);
  return -1;
}

// s 剛下完，對手不論怎麼應都輸才回傳 true
function defenderLoses(s, depth, useThree) {
  const o = 3 - s;
  if (count[o * 8 + 7] > 0) return false;
  const replies = [];
  if (count[s * 8 + 7] > 0) {
    replies.push(findClass(s, 7));
  } else {
    if (!useThree || count[s * 8 + 6] === 0 || count[o * 8 + 6] > 0) return false;
    for (let p = 0; p < CELLS; p++) {
      if (cells[p] === 0 && (cellClass[s * CELLS + p] >= 3 || cellClass[o * CELLS + p] >= 3)) replies.push(p);
    }
  }
  for (let i = 0; i < replies.length; i++) {
    const m = replies[i];
    place(m, o);
    const next = threat(s, depth - 1, useThree);
    undo(m);
    if (next < 0) return false;
  }
  return replies.length > 0;
}

// 逐步加深；timedOut 表示沒有查完
function solve(s, maxDepth, useThree, limit) {
  deadline = Math.min(limit, hardLimit);
  aborted = Date.now() >= deadline;
  threatMemo = new Map();
  let move = -1;
  for (let depth = useThree ? 2 : 6; depth <= maxDepth && !aborted; depth += useThree ? 2 : 6) {
    move = threat(s, depth, useThree);
    if (move >= 0) break;
  }
  const timedOut = aborted && move < 0;
  aborted = false;
  return { move: move, timedOut: timedOut };
}

// ---------- alpha-beta ----------

let hardLimit = 0;
let table = new Map();

function orderedMoves(s, limit) {
  const o = 3 - s;
  const list = [];
  for (let p = 0; p < CELLS; p++) {
    if (cells[p] !== 0 || near[p] === 0) continue;
    const r = Math.floor(p / N), c = p % N;
    const center = 7 - Math.max(Math.abs(r - 7), Math.abs(c - 7));
    list.push({ p: p, k: cellScore[s * CELLS + p] * 1.15 + cellScore[o * CELLS + p] + center });
  }
  list.sort((a, b) => b.k - a.k);
  const out = [];
  for (let i = 0; i < list.length && i < limit; i++) out.push(list[i].p);
  return out;
}

function evaluate(s) {
  const o = 3 - s;
  let v = total[s] - total[o] * 0.85;
  const myFours = count[s * 8 + 3] + count[s * 8 + 5];
  if (count[o * 8 + 6] > 0) v -= myFours ? 500 : 1500;
  else if (count[s * 8 + 5] > 0) v += 4000;
  else if (count[s * 8 + 4] > 0) v += 1500;
  if (count[o * 8 + 5] > 0) v -= 1200;
  if (count[o * 8 + 4] > 0) v -= 500;
  return v | 0;
}

function search(s, depth, alpha, beta, ply) {
  if (timeUp()) return 0;
  const o = 3 - s;
  if (count[s * 8 + 7] > 0) return WIN - ply;
  const mustBlock = count[o * 8 + 7] > 0;
  if (!mustBlock && count[s * 8 + 6] > 0) return WIN - ply - 2;
  if (stones >= CELLS) return 0;
  if (ply >= 40 || (depth <= 0 && !mustBlock)) return evaluate(s);

  const k1 = s === 1 ? hash1 : hash1 ^ SIDE1;
  const k2 = s === 1 ? hash2 : hash2 ^ SIDE2;
  const entry = table.get(k1);
  let ttMove = -1;
  if (entry !== undefined && entry.check === k2) {
    ttMove = entry.move;
    if (entry.depth >= depth) {
      let v = entry.value;
      if (v > MATE) v -= ply; else if (v < -MATE) v += ply;
      if (entry.flag === 0) return v;
      if (entry.flag === 1 && v >= beta) return v;
      if (entry.flag === 2 && v <= alpha) return v;
    }
  }

  let moves;
  let nextDepth = depth - 1;
  if (mustBlock) {
    moves = [findClass(o, 7)];
    nextDepth = depth;
  } else if (count[o * 8 + 6] > 0) {
    moves = [];
    for (let p = 0; p < CELLS; p++) {
      if (cells[p] === 0 && (cellClass[o * CELLS + p] >= 3 || cellClass[s * CELLS + p] >= 3)) moves.push(p);
    }
    moves.sort((a, b) => cellScore[o * CELLS + b] + cellScore[s * CELLS + b] -
      cellScore[o * CELLS + a] - cellScore[s * CELLS + a]);
  } else {
    moves = orderedMoves(s, ply < 3 ? 14 : 9);
  }
  if (moves.length === 0) return evaluate(s);
  if (ttMove >= 0) {
    const at = moves.indexOf(ttMove);
    if (at > 0) { moves.splice(at, 1); moves.unshift(ttMove); }
  }

  const original = alpha;
  let best = -Infinity, bestMove = moves[0];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    place(m, s);
    let v;
    if (i === 0) {
      v = -search(o, nextDepth, -beta, -alpha, ply + 1);
    } else {
      v = -search(o, nextDepth, -alpha - 1, -alpha, ply + 1);
      if (v > alpha && v < beta && !aborted) v = -search(o, nextDepth, -beta, -alpha, ply + 1);
    }
    undo(m);
    if (aborted) return 0;
    if (v > best) { best = v; bestMove = m; }
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }

  let stored = best;
  if (stored > MATE) stored += ply; else if (stored < -MATE) stored -= ply;
  table.set(k1, {
    check: k2, depth: depth, value: stored, move: bestMove,
    flag: best <= original ? 2 : (best >= beta ? 1 : 0)
  });
  return best;
}

function searchRoot(me, moves, limit) {
  deadline = limit;
  aborted = Date.now() >= deadline;
  const order = moves.slice();
  let chosen = order[0];
  for (let depth = 2; depth <= 16 && !aborted && order.length > 1; depth += 2) {
    let alpha = -Infinity, best = -1;
    for (let i = 0; i < order.length; i++) {
      const m = order[i];
      place(m, me);
      let v;
      if (i === 0) {
        v = -search(3 - me, depth - 1, -Infinity, Infinity, 1);
      } else {
        v = -search(3 - me, depth - 1, -alpha - 1, -alpha, 1);
        if (v > alpha && !aborted) v = -search(3 - me, depth - 1, -Infinity, -alpha, 1);
      }
      undo(m);
      if (aborted) break;
      if (v > alpha) { alpha = v; best = m; }
    }
    // 全部都輸時保留前一層的選擇
    if (best >= 0 && alpha > -MATE) {
      chosen = best;
      order.splice(order.indexOf(best), 1);
      order.unshift(best);
    }
    if (!aborted && (alpha > MATE || alpha < -MATE)) break;
  }
  aborted = false;
  return chosen;
}

// ---------- 主流程 ----------

function think(me, start) {
  const opp = 3 - me;
  hardLimit = start + 850;
  table = new Map();

  if (stones === 0) return 7 * N + 7;
  if (count[me * 8 + 7] > 0) return findClass(me, 7);
  if (count[opp * 8 + 7] > 0) return findClass(opp, 7);
  if (count[me * 8 + 6] > 0) return findClass(me, 6);

  let r = solve(me, 30, false, start + 120);
  if (r.move >= 0) return r.move;
  r = solve(me, 10, true, start + 300);
  if (r.move >= 0) return r.move;

  let all = orderedMoves(me, CELLS);
  if (all.length === 0) {
    for (let p = 0; p < CELLS; p++) if (cells[p] === 0) return p;
  }
  let candidates = all.slice(0, 18);

  // 對手若有必勝手段，只考慮能化解的點
  const danger = solve(opp, 10, true, start + 380);
  if (danger.move >= 0) {
    const safe = [], unknown = [];
    const limit = start + 650;
    for (let i = 0; i < all.length && safe.length < 10 && Date.now() < limit; i++) {
      const m = all[i];
      place(m, me);
      const res = solve(opp, 8, true, Math.min(limit, Date.now() + 60));
      undo(m);
      if (res.move < 0) (res.timedOut ? unknown : safe).push(m);
    }
    if (safe.length) candidates = safe;
    else if (unknown.length) candidates = unknown;
    else if (all.indexOf(danger.move) >= 0) candidates = [danger.move].concat(candidates.filter(m => m !== danger.move));
  }

  let best = searchRoot(me, candidates, Math.max(start + 700, Date.now() + 50));

  // 檢查選出的著手是否讓對手有連續威脅可贏
  const rejected = [];
  while (Date.now() < hardLimit - 40) {
    place(best, me);
    const res = solve(opp, 10, true, Date.now() + 80);
    undo(best);
    if (res.move < 0) return best;
    rejected.push(best);
    candidates = candidates.filter(m => m !== best);
    if (candidates.length === 0) {
      candidates = all.filter(m => rejected.indexOf(m) < 0).slice(0, 8);
    }
    if (candidates.length === 0) break;
    best = searchRoot(me, candidates, Math.min(hardLimit - 40, Date.now() + 60));
  }
  // 時間用完：用排序最好且尚未被否決的點
  if (rejected.indexOf(best) >= 0) {
    return candidates.length ? candidates[0] : rejected[0];
  }
  return best;
}

module.exports = {
  name: '連環劫',
  move(board, me) {
    const start = Date.now();
    try {
      reset(board);
      const p = think(me, start);
      if (p >= 0 && board[Math.floor(p / N)][p % N] === 0) return [Math.floor(p / N), p % N];
    } catch (e) {
      // 出錯時退回任一合法點，避免直接判負
    }
    for (let d = 0; d <= 7; d++) {
      for (let r = 7 - d; r <= 7 + d; r++) {
        for (let c = 7 - d; c <= 7 + d; c++) {
          if (board[r][c] === 0) return [r, c];
        }
      }
    }
    return [7, 7];
  }
};
