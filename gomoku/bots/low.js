// Claude Sonnet 5.6（強度 low，第 2 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const N = 15;
const CELLS = N * N;
const WIN = 1e8;
const TIMEOUT = { timeout: true };

// 所有可能連五的 5 格視窗
const WINDOWS = [];
const THROUGH = Array.from({ length: CELLS }, () => []);
for (let r = 0; r < N; r++) {
  for (let c = 0; c < N; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const er = r + 4 * dr, ec = c + 4 * dc;
      if (er < 0 || er >= N || ec < 0 || ec >= N) continue;
      const w = [];
      for (let k = 0; k < 5; k++) w.push((r + k * dr) * N + c + k * dc);
      for (const p of w) THROUGH[p].push(WINDOWS.length);
      WINDOWS.push(w);
    }
  }
}

const NEAR = [];
for (let p = 0; p < CELLS; p++) {
  const r = (p / N) | 0, c = p % N, list = [];
  for (let i = Math.max(0, r - 2); i <= Math.min(N - 1, r + 2); i++) {
    for (let j = Math.max(0, c - 2); j <= Math.min(N - 1, c + 2); j++) list.push(i * N + j);
  }
  NEAR.push(list);
}

const ZOBRIST = [];
let seed = 2463534242;
function rand() {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed >>> 0;
}
for (let i = 0; i < CELLS * 2; i++) ZOBRIST.push([rand(), rand() & 0x1fffff]);

const VALUE = [0, 1, 12, 90, 600, 0];
const ATTACK = [1, 12, 120, 1500, 100000];
const DEFEND = [1, 9, 90, 800, 30000];

let cell, count, near, score, fours, hashA, hashB, stones, deadline, nodes, table;

function reset() {
  cell = new Int8Array(CELLS);
  count = [null, new Int8Array(WINDOWS.length), new Int8Array(WINDOWS.length)];
  near = new Int16Array(CELLS);
  score = [0, 0, 0];
  fours = [0, 0, 0];
  hashA = 0;
  hashB = 0;
  stones = 0;
  nodes = 0;
  table = new Map();
}

function update(p, c, delta) {
  const o = 3 - c;
  const mine = count[c], theirs = count[o];
  for (const w of THROUGH[p]) {
    const a = mine[w], b = theirs[w], n = a + delta;
    mine[w] = n;
    if (b === 0) {
      score[c] += VALUE[n] - VALUE[a];
      if (a === 4) fours[c]--;
      if (n === 4) fours[c]++;
      // 這個視窗對手原本是空的，不需調整對手分數
    } else if (a === 0 && n > 0) {
      score[o] -= VALUE[b];
      if (b === 4) fours[o]--;
    } else if (a > 0 && n === 0) {
      score[o] += VALUE[b];
      if (b === 4) fours[o]++;
    }
  }
  for (const q of NEAR[p]) near[q] += delta;
  const z = ZOBRIST[p * 2 + c - 1];
  hashA = (hashA ^ z[0]) >>> 0;
  hashB ^= z[1];
  stones += delta;
}

function make(p, c) { cell[p] = c; update(p, c, 1); }
function undo(p, c) { cell[p] = 0; update(p, c, -1); }

function tick() {
  if ((++nodes & 63) === 0 && Date.now() > deadline) throw TIMEOUT;
}

// 在「只有 c 的棋、數量為 k」的視窗中的所有空點
function cellsWith(c, k, out = [], seen = new Uint8Array(CELLS)) {
  const mine = count[c], theirs = count[3 - c];
  for (let w = 0; w < WINDOWS.length; w++) {
    if (mine[w] !== k || theirs[w] !== 0) continue;
    for (const p of WINDOWS[w]) {
      if (cell[p] === 0 && !seen[p]) {
        seen[p] = 1;
        out.push(p);
      }
    }
  }
  return out;
}

function winCells(c) {
  return fours[c] > 0 ? cellsWith(c, 4) : [];
}

// c 是否有一手可形成兩個以上的成五點（活四或雙四）
function canMakeOpenFour(c) {
  const mine = count[c], theirs = count[3 - c];
  for (const p of cellsWith(c, 3)) {
    let first = -1;
    for (const w of THROUGH[p]) {
      if (mine[w] !== 3 || theirs[w] !== 0) continue;
      for (const q of WINDOWS[w]) {
        if (q === p || cell[q] !== 0) continue;
        if (first < 0) first = q;
        else if (q !== first) return true;
      }
    }
  }
  return false;
}

function priority(p, c) {
  const mine = count[c], theirs = count[3 - c];
  let s = 0;
  for (const w of THROUGH[p]) {
    const a = mine[w], b = theirs[w];
    if (b === 0) s += ATTACK[a];
    if (a === 0) s += DEFEND[b];
  }
  return s;
}

function sortByPriority(list, c) {
  return list
    .map(p => [p, priority(p, c)])
    .sort((x, y) => y[1] - x[1])
    .map(x => x[0]);
}

// 連續威脅搜尋：onlyFours 為 true 時只用衝四(VCF)，否則也用活三(VCT)。成功回傳第一手，否則 -1
function threat(a, depth, onlyFours) {
  tick();
  if (fours[a] > 0) return winCells(a)[0];
  if (depth <= 0) return -1;
  const d = 3 - a;
  let moves;
  if (fours[d] > 0) {
    moves = winCells(d);
    if (moves.length > 1) return -1;
  } else {
    const seen = new Uint8Array(CELLS);
    moves = sortByPriority(cellsWith(a, 3, [], seen), a);
    if (!onlyFours) moves = moves.concat(sortByPriority(cellsWith(a, 2, [], seen), a));
  }

  for (const m of moves) {
    make(m, a);
    try {
      if (fours[d] > 0) continue;
      const wins = winCells(a);
      if (wins.length >= 2) return m;
      if (wins.length === 1) {
        const reply = wins[0];
        make(reply, d);
        try {
          if (threat(a, depth - 1, onlyFours) >= 0) return m;
        } finally {
          undo(reply, d);
        }
      } else if (!onlyFours && canMakeOpenFour(a)) {
        const seen = new Uint8Array(CELLS);
        const replies = cellsWith(a, 3, [], seen);
        cellsWith(d, 3, replies, seen);
        let all = replies.length > 0;
        for (const reply of replies) {
          make(reply, d);
          try {
            if (threat(a, depth - 1, false) < 0) all = false;
          } finally {
            undo(reply, d);
          }
          if (!all) break;
        }
        if (all) return m;
      }
    } finally {
      undo(m, a);
    }
  }
  return -1;
}

// 逐步加深的威脅搜尋，逾時視為找不到
function findThreat(a, maxDepth, onlyFours, until) {
  deadline = until;
  try {
    for (let depth = onlyFours ? maxDepth : 2; depth <= maxDepth; depth++) {
      if (Date.now() > until) break;
      const m = threat(a, depth, onlyFours);
      if (m >= 0) return m;
    }
  } catch (e) {
    if (e !== TIMEOUT) throw e;
  }
  return -1;
}

function candidates(c, limit) {
  const list = [];
  for (let p = 0; p < CELLS; p++) {
    if (cell[p] === 0 && near[p] > 0) list.push([p, priority(p, c)]);
  }
  list.sort((x, y) => y[1] - x[1]);
  if (list.length > limit) list.length = limit;
  return list.map(x => x[0]);
}

function search(c, depth, alpha, beta, ply) {
  tick();
  const o = 3 - c;
  if (fours[c] > 0) return WIN - ply;
  if (stones >= CELLS) return 0;
  const forced = fours[o] > 0;
  if (depth <= 0 && (!forced || ply >= 24)) {
    return score[c] * 1.3 - score[o];
  }

  const key = hashA * 4194304 + (hashB << 1) + (c - 1);
  const entry = table.get(key);
  let moves;
  if (forced) {
    moves = winCells(o);
    if (moves.length > 1) return -(WIN - ply - 1);
  } else {
    moves = candidates(c, ply < 3 ? 14 : 9);
    if (entry !== undefined) {
      const i = moves.indexOf(entry);
      if (i > 0) moves.splice(i, 1);
      if (i !== 0) moves.unshift(entry);
    }
  }
  if (moves.length === 0) return 0;

  let best = -Infinity, bestMove = moves[0];
  for (const m of moves) {
    if (cell[m] !== 0) continue;
    make(m, c);
    let v;
    try {
      v = -search(o, forced ? depth : depth - 1, -beta, -alpha, ply + 1);
    } finally {
      undo(m, c);
    }
    if (v > best) {
      best = v;
      bestMove = m;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
  }
  table.set(key, bestMove);
  return best;
}

// 回傳依分數排序的根節點著手
function deepen(me, moves, until) {
  deadline = until;
  let ranked = moves.slice();
  try {
    for (let depth = 2; depth <= 12; depth += 2) {
      const results = [];
      let alpha = -Infinity;
      for (const m of ranked) {
        make(m, me);
        let v;
        try {
          v = -search(3 - me, depth - 1, -Infinity, -alpha, 1);
        } finally {
          undo(m, me);
        }
        // 未超過 alpha 的值只是上界，排序時放在後面
        results.push([m, v > alpha ? v : -Infinity]);
        if (v > alpha) alpha = v;
      }
      results.sort((x, y) => (x[1] === y[1] ? 0 : y[1] - x[1]));
      ranked = results.map(x => x[0]);
      if (alpha > WIN / 2 || alpha < -WIN / 2) break;
    }
  } catch (e) {
    if (e !== TIMEOUT) throw e;
  }
  return ranked;
}

function choose(me, start) {
  const opp = 3 - me;
  if (stones === 0) return 7 * N + 7;

  if (fours[me] > 0) return winCells(me)[0];
  if (fours[opp] > 0) return winCells(opp)[0];

  let m = findThreat(me, 20, true, start + 150);
  if (m >= 0) return m;
  m = findThreat(me, 10, false, start + 330);
  if (m >= 0) return m;

  let moves = candidates(me, 24);
  if (moves.length === 0) return cell.indexOf(0);

  // 排除下完後讓對手有連續衝四的著手
  const safe = [];
  const filterUntil = Date.now() + 150;
  for (const p of moves) {
    if (Date.now() > filterUntil) break;
    make(p, me);
    if (findThreat(opp, 16, true, filterUntil) < 0) safe.push(p);
    undo(p, me);
  }
  if (safe.length > 0) moves = safe;

  const ranked = deepen(me, moves.slice(0, 18), start + 680);

  // 依序確認對手沒有活三加衝四的必勝手段
  const end = start + 880;
  for (const p of ranked) {
    if (Date.now() >= end) break;
    make(p, me);
    const danger = findThreat(opp, 8, false, Math.min(end, Date.now() + 70));
    undo(p, me);
    if (danger < 0) return p;
  }
  return ranked[0];
}

module.exports = {
  name: '伏線',
  move(board, me) {
    const start = Date.now();
    reset();
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (board[r][c] === 1 || board[r][c] === 2) make(r * N + c, board[r][c]);
      }
    }
    let p = choose(me, start);
    if (!(p >= 0 && p < CELLS) || board[(p / N) | 0][p % N] !== 0) {
      p = 0;
      while (p < CELLS - 1 && board[(p / N) | 0][p % N] !== 0) p++;
    }
    return [(p / N) | 0, p % N];
  },
};
