// Claude Sonnet 5.6（強度 low，第 3 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const N = 15;
const CELLS = N * N;
const WIN = 1000000;
const TIMEOUT = { timeout: true };

// 所有可能連五的 5 格區段
const windows = [];
const cellWindows = Array.from({ length: CELLS }, () => []);
for (let r = 0; r < N; r++) {
  for (let c = 0; c < N; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const er = r + dr * 4;
      const ec = c + dc * 4;
      if (er < 0 || er >= N || ec < 0 || ec >= N) continue;
      const w = [];
      for (let k = 0; k < 5; k++) w.push((r + dr * k) * N + c + dc * k);
      for (const p of w) cellWindows[p].push(windows.length);
      windows.push(w);
    }
  }
}

const EVAL = [0, 1, 12, 90, 600, 100000];
const ATTACK = [1, 8, 60, 500, 20000];

const cells = new Int8Array(CELLS);
const count = [null, new Int8Array(windows.length), new Int8Array(windows.length)];
// live[color][k][p]：通過 p、有 k 顆己方子且沒有對方子的區段數
const live = [null, [], []];
for (let c = 1; c <= 2; c++) {
  for (let k = 0; k < 5; k++) live[c].push(new Int16Array(CELLS));
}
const fours = [0, 0, 0];
const score = [0, 0, 0];
const near = new Int16Array(CELLS);
const history = [];
let stones = 0;
let h1 = 0;
let h2 = 0;
let deadline = 0;
let nodes = 0;

let seed = 2463534242;
function random() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed >>> 0;
}
const Z1 = [null, [], []];
const Z2 = [null, [], []];
for (let c = 1; c <= 2; c++) {
  for (let p = 0; p < CELLS; p++) {
    Z1[c].push(random());
    Z2[c].push(random());
  }
}

function addLive(w, color, k, delta) {
  if (k >= 5) return;
  const a = live[color][k];
  const list = windows[w];
  for (let i = 0; i < 5; i++) a[list[i]] += delta;
  if (k === 4) fours[color] += delta;
}

function contribute(w, sign) {
  const b = count[1][w];
  const wh = count[2][w];
  if (wh === 0) {
    addLive(w, 1, b, sign);
    score[1] += sign * EVAL[b];
  }
  if (b === 0) {
    addLive(w, 2, wh, sign);
    score[2] += sign * EVAL[wh];
  }
}

function markNear(p, delta) {
  const r = (p / N) | 0;
  const c = p % N;
  for (let y = Math.max(0, r - 2); y <= Math.min(N - 1, r + 2); y++) {
    for (let x = Math.max(0, c - 2); x <= Math.min(N - 1, c + 2); x++) {
      near[y * N + x] += delta;
    }
  }
}

function change(p, color, delta) {
  const list = cellWindows[p];
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    contribute(w, -1);
    count[color][w] += delta;
    contribute(w, 1);
  }
  markNear(p, delta);
  h1 = (h1 ^ Z1[color][p]) >>> 0;
  h2 = (h2 ^ Z2[color][p]) >>> 0;
  stones += delta;
}

function play(p, color) {
  cells[p] = color;
  history.push(p);
  change(p, color, 1);
}

function undo() {
  const p = history.pop();
  const color = cells[p];
  cells[p] = 0;
  change(p, color, -1);
}

function unwind(mark) {
  while (history.length > mark) undo();
}

function reset(board) {
  cells.fill(0);
  count[1].fill(0);
  count[2].fill(0);
  near.fill(0);
  history.length = 0;
  stones = 0;
  h1 = 0;
  h2 = 0;
  for (let c = 1; c <= 2; c++) {
    for (let k = 0; k < 5; k++) live[c][k].fill(0);
    fours[c] = 0;
    score[c] = 0;
  }
  for (let w = 0; w < windows.length; w++) contribute(w, 1);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (board[r][c]) play(r * N + c, board[r][c]);
    }
  }
  history.length = 0;
}

function tick() {
  if ((++nodes & 63) === 0 && Date.now() > deadline) throw TIMEOUT;
}

function winningCells(color) {
  const out = [];
  if (fours[color] === 0) return out;
  const a = live[color][4];
  for (let p = 0; p < CELLS; p++) {
    if (a[p] > 0 && cells[p] === 0) out.push(p);
  }
  return out;
}

// 剛下在 p 之後，經過 p 的區段產生幾個成五點（最多數到 2）
function winsThrough(p, color) {
  let first = -1;
  const list = cellWindows[p];
  const other = 3 - color;
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    if (count[color][w] !== 4 || count[other][w] !== 0) continue;
    for (const q of windows[w]) {
      if (cells[q] !== 0) continue;
      if (first < 0) first = q;
      else if (q !== first) return { n: 2, cell: first };
    }
  }
  return { n: first < 0 ? 0 : 1, cell: first };
}

// color 是否有一手可形成活四或雙四
function hasOpenFour(color) {
  const a = live[color][3];
  for (let p = 0; p < CELLS; p++) {
    if (cells[p] !== 0 || a[p] < 2) continue;
    play(p, color);
    const n = winsThrough(p, color).n;
    undo();
    if (n >= 2) return true;
  }
  return false;
}

function priority(p, color) {
  const other = 3 - color;
  let mine = 0;
  let theirs = 0;
  for (let k = 0; k < 5; k++) {
    mine += live[color][k][p] * ATTACK[k];
    theirs += live[other][k][p] * ATTACK[k];
  }
  const r = (p / N) | 0;
  const c = p % N;
  return mine * 1.15 + theirs + (14 - Math.abs(r - 7) - Math.abs(c - 7));
}

function sortByPriority(list, color) {
  return list
    .map((p) => [p, priority(p, color)])
    .sort((a, b) => b[1] - a[1])
    .map((x) => x[0]);
}

// 連續威脅搜尋：useThrees 為 false 時只用衝四，回傳必勝的第一手或 -1
function threatSearch(att, depth, useThrees) {
  tick();
  const def = 3 - att;
  const mine = winningCells(att);
  if (mine.length) return mine[0];
  const forced = winningCells(def);
  if (forced.length > 1 || depth <= 0) return -1;
  let list = forced;
  if (!forced.length) {
    list = [];
    for (let p = 0; p < CELLS; p++) {
      if (cells[p] !== 0) continue;
      if (live[att][3][p] > 0 || (useThrees && live[att][2][p] >= 2)) list.push(p);
    }
    list = sortByPriority(list, att);
  }
  for (const p of list) {
    play(p, att);
    const w = winsThrough(p, att);
    let ok = false;
    if (w.n >= 2) {
      ok = true;
    } else if (w.n === 1) {
      play(w.cell, def);
      ok = threatSearch(att, depth - 1, useThrees) >= 0;
      undo();
    } else if (useThrees && hasOpenFour(att)) {
      ok = true;
      for (let d = 0; d < CELLS && ok; d++) {
        if (cells[d] !== 0) continue;
        if (live[att][3][d] === 0 && live[def][3][d] === 0) continue;
        play(d, def);
        ok = threatSearch(att, depth - 1, useThrees) >= 0;
        undo();
      }
    }
    undo();
    if (ok) return p;
  }
  return -1;
}

// 逐步加深；時間到回傳 -1
function findForced(att, maxDepth, useThrees, budget) {
  const saved = deadline;
  deadline = Math.min(saved, Date.now() + budget);
  const mark = history.length;
  let result = -1;
  try {
    for (let d = useThrees ? 2 : 4; d <= maxDepth && result < 0; d += 2) {
      result = threatSearch(att, d, useThrees);
    }
  } catch (e) {
    if (e !== TIMEOUT) throw e;
    unwind(mark);
  }
  deadline = saved;
  return result;
}

function candidates(color, limit) {
  const other = 3 - color;
  const win = winningCells(color);
  if (win.length) return [win[0]];
  const block = winningCells(other);
  if (block.length) return block;
  let mustDefend = false;
  const t = live[other][3];
  for (let p = 0; p < CELLS; p++) {
    if (cells[p] === 0 && t[p] >= 2) {
      mustDefend = hasOpenFour(other);
      break;
    }
  }
  const list = [];
  for (let p = 0; p < CELLS; p++) {
    if (cells[p] !== 0 || near[p] === 0) continue;
    if (mustDefend && t[p] === 0 && live[color][3][p] === 0) continue;
    list.push(p);
  }
  if (!list.length) {
    for (let p = 0; p < CELLS; p++) if (cells[p] === 0) list.push(p);
  }
  const sorted = sortByPriority(list, color);
  return mustDefend ? sorted : sorted.slice(0, limit);
}

function evaluate(color) {
  const other = 3 - color;
  return Math.round(score[color] * 1.3 - score[other]);
}

const table = new Map();

function negamax(color, depth, alpha, beta, ply) {
  tick();
  const other = 3 - color;
  if (fours[color] > 0) return WIN - ply;
  if (stones === CELLS) return 0;
  const blocking = fours[other] > 0;
  if (depth <= 0 && (!blocking || ply >= 20)) {
    if (!blocking && hasOpenFour(color)) return WIN - ply - 2;
    return evaluate(color);
  }
  const key = h1 * 2097152 + (h2 >>> 11);
  const hit = table.get(key);
  let hashMove = -1;
  if (hit && hit.color === color) {
    hashMove = hit.move;
    if (hit.depth >= depth) {
      let v = hit.value;
      if (v > WIN - 1000) v -= ply;
      else if (v < 1000 - WIN) v += ply;
      if (hit.flag === 0) return v;
      if (hit.flag === 1 && v >= beta) return v;
      if (hit.flag === 2 && v <= alpha) return v;
    }
  }
  const list = candidates(color, depth >= 4 ? 12 : 9);
  const i = list.indexOf(hashMove);
  if (i > 0) {
    list.splice(i, 1);
    list.unshift(hashMove);
  }
  const start = alpha;
  let best = -Infinity;
  let bestMove = list[0];
  for (const p of list) {
    play(p, color);
    // 只有被迫擋四時不扣深度
    const next = blocking && list.length === 1 && ply < 20 ? depth : depth - 1;
    let v;
    if (best === -Infinity) {
      v = -negamax(other, next, -beta, -alpha, ply + 1);
    } else {
      v = -negamax(other, next, -alpha - 1, -alpha, ply + 1);
      if (v > alpha && v < beta) v = -negamax(other, next, -beta, -alpha, ply + 1);
    }
    undo();
    if (v > best) {
      best = v;
      bestMove = p;
    }
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  let stored = best;
  if (stored > WIN - 1000) stored += ply;
  else if (stored < 1000 - WIN) stored -= ply;
  if (table.size > 200000) table.clear();
  table.set(key, {
    color,
    depth,
    value: stored,
    move: bestMove,
    flag: best <= start ? 2 : best >= beta ? 1 : 0,
  });
  return best;
}

// 回傳依強度排序的根節點著手
function rank(color, list, budget) {
  const saved = deadline;
  deadline = Math.min(saved, Date.now() + budget);
  const mark = history.length;
  let order = list.slice();
  try {
    for (let depth = 2; depth <= 14; depth += 2) {
      let alpha = -Infinity;
      const values = new Map();
      for (const p of order) {
        play(p, color);
        let v;
        if (alpha === -Infinity) {
          v = -negamax(3 - color, depth - 1, -Infinity, Infinity, 1);
        } else {
          v = -negamax(3 - color, depth - 1, -alpha - 1, -alpha, 1);
          if (v > alpha) v = -negamax(3 - color, depth - 1, -Infinity, -alpha, 1);
        }
        undo();
        if (v > alpha) {
          alpha = v;
          values.set(p, v);
          // 已搜完的更佳著手立即提前，超時也能用上
          order = [p, ...order.filter((q) => q !== p)];
        }
      }
      if (alpha > WIN - 1000) break;
      if (alpha < 1000 - WIN) break;
    }
  } catch (e) {
    if (e !== TIMEOUT) throw e;
    unwind(mark);
  }
  deadline = saved;
  return order;
}

function think(me) {
  const opp = 3 - me;
  const win = winningCells(me);
  if (win.length) return win[0];
  const block = winningCells(opp);
  if (block.length) return block[0];
  if (stones === 0) return 7 * N + 7;

  let p = findForced(me, 20, false, 100);
  if (p >= 0) return p;
  p = findForced(me, 10, true, 170);
  if (p >= 0) return p;

  const list = candidates(me, 22);
  const order = rank(me, list, 320);

  // 檢查對手在我下完後是否有連續威脅必勝，有就換一手
  const rest = order.slice();
  for (const q of sortByPriority(
    Array.from({ length: CELLS }, (_, i) => i).filter((i) => cells[i] === 0 && near[i] > 0),
    me
  )) {
    if (!rest.includes(q)) rest.push(q);
  }
  let fallback = order[0];
  let fallbackLevel = 0;
  for (const q of rest) {
    if (Date.now() > deadline - 20) break;
    play(q, me);
    let level = 2;
    if (findForced(opp, 16, false, 40) >= 0) level = 0;
    else if (findForced(opp, 8, true, 90) >= 0) level = 1;
    undo();
    if (level === 2) return q;
    if (level > fallbackLevel) {
      fallback = q;
      fallbackLevel = level;
    }
  }
  return fallback;
}

module.exports = {
  name: '步步殺機',
  move(board, me) {
    const start = Date.now();
    try {
      reset(board);
      table.clear();
      nodes = 0;
      deadline = start + 850;
      const p = think(me);
      // 搜尋途中不修改傳入的 board，因此可直接用它驗證
      const r = (p / N) | 0;
      const c = p % N;
      if (p >= 0 && board[r][c] === 0) return [r, c];
    } catch (e) {
      // 落到下面的保底著手
    }
    for (let d = 0; d < N; d++) {
      for (let r = 7 - d; r <= 7 + d; r++) {
        for (let c = 7 - d; c <= 7 + d; c++) {
          if (r >= 0 && r < N && c >= 0 && c < N && board[r][c] === 0) return [r, c];
        }
      }
    }
    return [7, 7];
  },
};
