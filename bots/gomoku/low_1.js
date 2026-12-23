// Claude Sonnet 5.6（強度 low，第 1 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const N = 15;
const CELLS = N * N;
const WIN = 1e9;
const MATE = WIN - 1000;
const TIMEOUT = {};

// 所有長度 5 的連線
const WINDOWS = [];
const THROUGH = Array.from({ length: CELLS }, () => []);
for (let r = 0; r < N; r++) {
  for (let c = 0; c < N; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const er = r + dr * 4;
      const ec = c + dc * 4;
      if (er < 0 || er >= N || ec < 0 || ec >= N) continue;
      const w = [];
      for (let k = 0; k < 5; k++) w.push((r + dr * k) * N + c + dc * k);
      for (const i of w) THROUGH[i].push(WINDOWS.length);
      WINDOWS.push(w);
    }
  }
}
const NW = WINDOWS.length;

function random32() {
  return (Math.random() * 4294967296) | 0;
}
const Z1 = [null, [], []];
const Z2 = [null, [], []];
for (let p = 1; p <= 2; p++) {
  for (let i = 0; i < CELLS; i++) {
    Z1[p].push(random32());
    Z2[p].push(random32());
  }
}

const VALUE = [0, 1, 12, 100, 400, 0];
const ATTACK = [1, 10, 80, 1200, 200000];
const DEFEND = [0, 8, 60, 700, 40000];

const board = new Int8Array(CELLS);
const count = [null, new Int8Array(NW), new Int8Array(NW)];
const total = [null, new Int32Array(6), new Int32Array(6)]; // 各種子數的「單色連線」數量
const score = [0, 0, 0];
const history = [];
const mark = new Int32Array(CELLS);
let stamp = 0;
let h1 = 0;
let h2 = 0;
let deadline = 0;
let nodes = 0;
let table = new Map();

function reset() {
  board.fill(0);
  count[1].fill(0);
  count[2].fill(0);
  total[1].fill(0);
  total[2].fill(0);
  score[1] = score[2] = 0;
  history.length = 0;
  h1 = h2 = 0;
  table = new Map();
}

function update(i, p, delta) {
  const o = 3 - p;
  const list = THROUGH[i];
  for (let k = 0; k < list.length; k++) {
    const w = list[k];
    const a = count[p][w];
    const b = count[o][w];
    const na = a + delta;
    if (b === 0) {
      if (a > 0) { total[p][a]--; score[p] -= VALUE[a]; }
      if (na > 0) { total[p][na]++; score[p] += VALUE[na]; }
    } else if (a === 0 && delta > 0) {
      total[o][b]--;
      score[o] -= VALUE[b];
    } else if (na === 0 && delta < 0) {
      total[o][b]++;
      score[o] += VALUE[b];
    }
    count[p][w] = na;
  }
}

function place(i, p) {
  board[i] = p;
  update(i, p, 1);
  h1 ^= Z1[p][i];
  h2 ^= Z2[p][i];
  history.push(i);
}

function undo() {
  const i = history.pop();
  const p = board[i];
  board[i] = 0;
  update(i, p, -1);
  h1 ^= Z1[p][i];
  h2 ^= Z2[p][i];
}

function undoTo(length) {
  while (history.length > length) undo();
}

function tick() {
  if ((++nodes & 63) === 0 && Date.now() > deadline) throw TIMEOUT;
}

// p 的「有 k 子且對方沒子」的連線上的所有空格
function cellsOf(p, k) {
  const out = [];
  if (total[p][k] === 0) return out;
  stamp++;
  const mine = count[p];
  const theirs = count[3 - p];
  for (let w = 0; w < NW; w++) {
    if (mine[w] !== k || theirs[w] !== 0) continue;
    for (const i of WINDOWS[w]) {
      if (board[i] === 0 && mark[i] !== stamp) {
        mark[i] = stamp;
        out.push(i);
      }
    }
  }
  return out;
}

// p 下在 i 是否形成活四（或雙四）
function makesOpenFour(i, p) {
  let first = -1;
  let found = false;
  place(i, p);
  const list = THROUGH[i];
  for (let k = 0; k < list.length && !found; k++) {
    const w = list[k];
    if (count[p][w] !== 4 || count[3 - p][w] !== 0) continue;
    for (const j of WINDOWS[w]) {
      if (board[j] !== 0) continue;
      if (first < 0) first = j;
      else if (first !== j) found = true;
    }
  }
  undo();
  return found;
}

function hasOpenFourMove(p) {
  if (total[p][3] < 2) return false;
  for (const i of cellsOf(p, 3)) {
    if (makesOpenFour(i, p)) return true;
  }
  return false;
}

function cellScore(i, p) {
  const mine = count[p];
  const theirs = count[3 - p];
  const list = THROUGH[i];
  let s = 0;
  for (let k = 0; k < list.length; k++) {
    const w = list[k];
    if (theirs[w] === 0) s += ATTACK[mine[w]];
    if (mine[w] === 0) s += DEFEND[theirs[w]];
  }
  const r = (i / N) | 0;
  const c = i % N;
  return s + 7 - Math.max(Math.abs(r - 7), Math.abs(c - 7));
}

function candidates(p, limit) {
  const list = [];
  for (let i = 0; i < CELLS; i++) {
    if (board[i] === 0) list.push([cellScore(i, p), i]);
  }
  list.sort((a, b) => b[0] - a[0]);
  if (list.length > limit) list.length = limit;
  return list.map(x => x[1]);
}

// 連續威脅搜尋。threes=false 只用衝四(VCF)；true 時也用活三(VCT)。回傳致勝第一手或 -1
function attack(p, depth, threes, memo) {
  tick();
  const o = 3 - p;
  if (total[p][4] > 0) return cellsOf(p, 4)[0];
  const mustBlock = cellsOf(o, 4);
  if (mustBlock.length > 1 || depth <= 0) return -1;

  const key = (h1 >>> 0) * 1048576 + (h2 & 1048575);
  if (memo.get(key) >= depth) return -1;

  const fours = cellsOf(p, 3);
  let moves;
  if (mustBlock.length === 1) {
    moves = mustBlock;
  } else if (threes) {
    const isFour = new Set(fours);
    const rest = cellsOf(p, 2).filter(i => !isFour.has(i));
    moves = fours.concat(rest.sort((a, b) => cellScore(b, p) - cellScore(a, p)));
  } else {
    moves = fours;
  }

  for (const m of moves) {
    place(m, p);
    let wins = false;
    const fives = cellsOf(p, 4);
    if (total[o][4] > 0) {
      wins = false;
    } else if (fives.length >= 2) {
      wins = true;
    } else if (fives.length === 1) {
      place(fives[0], o);
      wins = attack(p, depth - 1, threes, memo) >= 0;
      undo();
    } else if (threes && hasOpenFourMove(p)) {
      // 對方只能擋在三子連線上，或自己衝四反擊
      const replies = new Set(cellsOf(p, 3).concat(cellsOf(o, 3)));
      wins = true;
      for (const d of replies) {
        place(d, o);
        const ok = attack(p, depth - 1, threes, memo) >= 0;
        undo();
        if (!ok) { wins = false; break; }
      }
    }
    undo();
    if (wins) return m;
  }
  memo.set(key, depth);
  return -1;
}

// 在時限內逐步加深找必勝；逾時或找不到回傳 -1
function findForced(p, until, maxThreeDepth) {
  const saved = deadline;
  const base = history.length;
  deadline = until;
  let result = -1;
  try {
    if (Date.now() < until) {
      result = attack(p, 16, false, new Map());
      for (let d = 2; d <= maxThreeDepth && result < 0; d += 2) {
        result = attack(p, d, true, new Map());
      }
    }
  } catch (e) {
    if (e !== TIMEOUT) throw e;
    undoTo(base);
  }
  deadline = saved;
  return result;
}

function negamax(p, depth, alpha, beta, ply) {
  tick();
  const o = 3 - p;
  if (total[p][4] > 0) return WIN - ply;
  const mustBlock = cellsOf(o, 4);
  if (mustBlock.length > 1) return -(WIN - ply - 1);
  if (history.length >= CELLS) return 0;

  const forced = mustBlock.length === 1;
  if ((depth <= 0 && !forced) || ply >= 30) {
    if (hasOpenFourMove(p)) return 50000;
    return score[p] * 1.3 - score[o];
  }

  const key = (h1 >>> 0) * 1048576 + (h2 & 1048575);
  const entry = table.get(key);
  let best = -1;
  if (entry) {
    best = entry.move;
    if (entry.depth >= depth) {
      let v = entry.value;
      if (v > MATE) v -= ply;
      else if (v < -MATE) v += ply;
      if (entry.flag === 0) return v;
      if (entry.flag === 1 && v >= beta) return v;
      if (entry.flag === 2 && v <= alpha) return v;
    }
  }

  let moves;
  if (forced) {
    moves = mustBlock;
  } else {
    moves = candidates(p, ply < 3 ? 14 : 10);
    if (best >= 0) moves = [best].concat(moves.filter(m => m !== best));
  }

  const a0 = alpha;
  let value = -Infinity;
  for (let k = 0; k < moves.length; k++) {
    const m = moves[k];
    place(m, p);
    const next = forced ? depth : depth - 1;
    let v;
    if (k === 0) {
      v = -negamax(o, next, -beta, -alpha, ply + 1);
    } else {
      v = -negamax(o, next, -alpha - 1, -alpha, ply + 1);
      if (v > alpha && v < beta) v = -negamax(o, next, -beta, -alpha, ply + 1);
    }
    undo();
    if (v > value) { value = v; best = m; }
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }

  let stored = value;
  if (stored > MATE) stored += ply;
  else if (stored < -MATE) stored -= ply;
  table.set(key, { depth, value: stored, move: best, flag: value >= beta ? 1 : value <= a0 ? 2 : 0 });
  return value;
}

function rootSearch(p, moves, until) {
  const base = history.length;
  deadline = until;
  let order = moves.slice();
  const lost = new Set();
  try {
    for (let depth = 2; depth <= 20; depth += 1) {
      let alpha = -Infinity;
      let best = -1;
      for (const m of order) {
        if (lost.has(m)) continue;
        place(m, p);
        let v;
        if (best < 0) {
          v = -negamax(3 - p, depth - 1, -Infinity, Infinity, 1);
        } else {
          v = -negamax(3 - p, depth - 1, -alpha - 1, -alpha, 1);
          if (v > alpha) v = -negamax(3 - p, depth - 1, -Infinity, -alpha, 1);
        }
        undo();
        if (v < -MATE) lost.add(m);
        if (v > alpha) {
          alpha = v;
          best = m;
          // 立即提前，逾時也能保留本層找到的更佳手
          order = [m].concat(order.filter(x => x !== m));
        }
      }
      if (alpha > MATE || alpha < -MATE || order.length - lost.size <= 1) break;
    }
  } catch (e) {
    if (e !== TIMEOUT) throw e;
    undoTo(base);
  }
  return order.filter(m => !lost.has(m)).concat(order.filter(m => lost.has(m)));
}

function choose(me, start) {
  const opp = 3 - me;
  if (history.length === 0) return 7 * N + 7;

  const five = cellsOf(me, 4);
  if (five.length) return five[0];
  const block = cellsOf(opp, 4);
  if (block.length) return block[0];

  const win = findForced(me, start + 250, 12);
  if (win >= 0) return win;

  let moves = candidates(me, 24);
  // 對方若有連續威脅，把我方的衝四與擋點也納入考慮
  const extra = cellsOf(me, 3).concat(cellsOf(opp, 3));
  for (const m of extra) {
    if (!moves.includes(m)) moves.push(m);
  }

  const order = rootSearch(me, moves, start + 600);

  // 依序確認下完後對方沒有連續威脅必勝
  const until = start + 870;
  for (const m of order) {
    const now = Date.now();
    if (now >= until) break;
    place(m, me);
    let reply = -1;
    const fives = cellsOf(me, 4);
    if (fives.length === 1) {
      place(fives[0], opp);
      // 對方被迫擋子後輪到我方，若擋子反成四則需另行應對
      if (total[opp][4] > 0 && cellsOf(opp, 4).length > 1) reply = fives[0];
      undo();
    } else if (fives.length === 0) {
      reply = findForced(opp, Math.min(until, now + 120), 10);
    }
    undo();
    if (reply < 0) return m;
  }
  return order[0];
}

function move(input, me) {
  const start = Date.now();
  try {
    reset();
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (input[r][c] !== 0) place(r * N + c, input[r][c]);
      }
    }
    history.length = 0;
    for (let i = 0; i < CELLS; i++) {
      if (board[i] !== 0) history.push(i);
    }
    const i = choose(me, start);
    if (i >= 0 && input[(i / N) | 0][i % N] === 0) return [(i / N) | 0, i % N];
  } catch (e) {
    // 任何意外都退回到合法的一手
  }
  for (let d = 0; d < N; d++) {
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (input[r][c] === 0 && Math.max(Math.abs(r - 7), Math.abs(c - 7)) === d) return [r, c];
      }
    }
  }
  return [7, 7];
}

module.exports = { name: '連環計', move };
