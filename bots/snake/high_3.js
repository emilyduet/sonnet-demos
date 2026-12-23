// Claude Sonnet 5.6（強度 high，第 3 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
'use strict';

const DIRS = ['up', 'down', 'left', 'right'];
const DX = [0, 0, -1, 1];
const DY = [-1, 1, 0, 0];

const TIME_BUDGET = 22;
const MAX_DEPTH = 12;
const STARVE = 200;
const MAX_TURN = 1500;
const WIN = 1e6;
const LOSS = -1e6;
const NEAR = 8;

let W = 0, H = 0, N = 0;
let NB, freeAt, mine, foodMark, seen, occ, owner, claimLen, dist, queue;
let stamp = 0, occStamp = 0;
let memory = null;
let deadline = 0, canAbort = false, aborted = false;
let weights = null;

function setup(width, height) {
  if (width === W && height === H) return;
  W = width; H = height; N = W * H;
  NB = new Int32Array(N * 4);
  for (let c = 0; c < N; c++) {
    const x = c % W, y = (c / W) | 0;
    for (let k = 0; k < 4; k++) {
      const nx = x + DX[k], ny = y + DY[k];
      NB[c * 4 + k] = nx < 0 || ny < 0 || nx >= W || ny >= H ? -1 : ny * W + nx;
    }
  }
  freeAt = new Int16Array(N);
  mine = new Uint8Array(N);
  foodMark = new Uint8Array(N);
  seen = new Int32Array(N);
  occ = new Int32Array(N);
  owner = new Int8Array(N);
  claimLen = new Int16Array(N);
  dist = new Int16Array(N);
  queue = new Int32Array(N);
}

function manhattan(a, b) {
  return Math.abs(a % W - b % W) + Math.abs(((a / W) | 0) - ((b / W) | 0));
}

// Marks every body cell that will still be there after the next step.
function markBlocked(snakes) {
  occStamp++;
  for (const s of snakes) {
    if (!s.alive) continue;
    const end = s.grow ? s.b.length : s.b.length - 1;
    for (let i = 0; i < end; i++) occ[s.b[i]] = occStamp;
  }
}

function legalCells(s) {
  const out = [];
  const h = s.b[0];
  for (let k = 0; k < 4; k++) {
    const n = NB[h * 4 + k];
    if (n >= 0 && occ[n] !== occStamp) out.push(n);
  }
  return out;
}

function guessMove(s, cells, food) {
  const h = s.b[0];
  const straight = s.b.length > 1 ? 2 * h - s.b[1] : -1;
  let best = -1, bestScore = -Infinity;
  for (const n of cells) {
    let room = 0;
    for (let k = 0; k < 4; k++) {
      const m = NB[n * 4 + k];
      if (m >= 0 && occ[m] !== occStamp) room++;
    }
    let near = 99;
    for (const f of food) near = Math.min(near, manhattan(n, f));
    const score = Math.min(room, 2) * 100 - near + (n === straight ? 0.5 : 0);
    if (score > bestScore) { bestScore = score; best = n; }
  }
  return best;
}

// All joint moves of the opponents; distant ones get a single predicted move.
function replies(node, myCell) {
  markBlocked(node.s);
  const myHead = node.s[0].b[0];
  let combos = [[myCell]];
  for (let i = 1; i < node.s.length; i++) {
    const s = node.s[i];
    let options;
    if (!s.alive) {
      options = [-1];
    } else {
      options = legalCells(s);
      if (options.length === 0) options = [-1];
      else if (options.length > 1) {
        if (manhattan(myHead, s.b[0]) > NEAR) options = [guessMove(s, options, node.food)];
        else options.sort((a, b) => manhattan(a, myCell) - manhattan(b, myCell));
      }
    }
    const next = [];
    for (const c of combos) for (const o of options) next.push(c.concat(o));
    combos = next;
  }
  return combos;
}

function simulate(node, moves) {
  const snakes = [];
  const eaten = [];
  for (let i = 0; i < node.s.length; i++) {
    const s = node.s[i];
    if (!s.alive) { snakes.push(s); continue; }
    const h = moves[i];
    const ate = h >= 0 && node.food.indexOf(h) >= 0;
    const b = s.b.slice(0, ate || s.grow ? s.b.length : s.b.length - 1);
    b.unshift(h);
    if (ate) eaten.push(h);
    const hunger = ate ? 0 : s.hunger + 1;
    snakes.push({ b, hunger, grow: false, alive: true });
  }

  occStamp++;
  for (let i = 0; i < snakes.length; i++) {
    if (!node.s[i].alive) continue;
    const b = snakes[i].b;
    for (let j = 1; j < b.length; j++) if (b[j] >= 0) occ[b[j]] = occStamp;
  }

  const dead = [];
  for (let i = 0; i < snakes.length; i++) {
    if (!node.s[i].alive) continue;
    const s = snakes[i];
    const h = s.b[0];
    let die = h < 0 || occ[h] === occStamp || s.hunger >= STARVE;
    for (let j = 0; !die && j < snakes.length; j++) {
      if (j !== i && node.s[j].alive && snakes[j].b[0] === h && snakes[j].b.length >= s.b.length) die = true;
    }
    if (die) dead.push(i);
  }
  for (const i of dead) snakes[i].alive = false;

  const food = eaten.length ? node.food.filter(f => eaten.indexOf(f) < 0) : node.food;
  return { s: snakes, food };
}

function evaluate(node, ply) {
  const snakes = node.s;
  const me = snakes[0];
  let alive = 0;
  for (let i = 1; i < snakes.length; i++) if (snakes[i].alive) alive++;
  if (!me.alive) return LOSS + ply * 1000 + (alive === 0 ? 100000 : 0);
  if (snakes.length > 1 && alive === 0) return WIN - ply * 1000;

  freeAt.fill(0);
  mine.fill(0);
  foodMark.fill(0);
  for (const f of node.food) foodMark[f] = 1;
  const order = [];
  for (let i = 0; i < snakes.length; i++) {
    const s = snakes[i];
    if (!s.alive) continue;
    order.push(i);
    const L = s.b.length, extra = s.grow ? 1 : 0;
    for (let j = L - 1; j >= 0; j--) {
      freeAt[s.b[j]] = L - j + extra;
      if (i === 0) mine[s.b[j]] = 1;
    }
  }

  const head = me.b[0];
  const len = me.b.length;

  // Space reachable if the opponents stood still, letting tails recede over time.
  stamp++;
  seen[head] = stamp;
  queue[0] = head;
  let qh = 0, qt = 1, d = 0;
  let space = 0, escape = false, soloFood = -1;
  while (qh < qt) {
    d++;
    const end = qt;
    for (; qh < end; qh++) {
      const c = queue[qh] * 4;
      for (let k = 0; k < 4; k++) {
        const n = NB[c + k];
        if (n < 0 || seen[n] === stamp || freeAt[n] > d) continue;
        seen[n] = stamp;
        queue[qt++] = n;
        space++;
        if (mine[n]) escape = true;
        if (soloFood < 0 && foodMark[n]) soloFood = d;
      }
    }
  }

  // Territory: cells each head reaches first; on a tie the longer snake wins.
  order.sort((a, b) => snakes[b].b.length - snakes[a].b.length);
  stamp++;
  qt = 0;
  for (const i of order) {
    const h = snakes[i].b[0];
    seen[h] = stamp;
    owner[h] = i;
    claimLen[h] = snakes[i].b.length;
    dist[h] = 0;
    queue[qt++] = h;
  }
  qh = 0;
  d = 0;
  while (qh < qt) {
    d++;
    const end = qt;
    for (; qh < end; qh++) {
      const c = queue[qh];
      const o = owner[c], l = claimLen[c];
      for (let k = 0; k < 4; k++) {
        const n = NB[c * 4 + k];
        if (n < 0 || freeAt[n] > d) continue;
        if (seen[n] !== stamp) {
          seen[n] = stamp;
          owner[n] = o;
          claimLen[n] = l;
          dist[n] = d;
          queue[qt++] = n;
        } else if (dist[n] === d && owner[n] !== o) {
          if (l > claimLen[n]) { owner[n] = o; claimLen[n] = l; }
          else if (l === claimLen[n]) owner[n] = -1;
        }
      }
    }
  }

  const terr = [0, 0, 0, 0, 0, 0, 0, 0];
  let myFood = -1, terrEscape = false;
  for (let q = order.length; q < qt; q++) {
    const c = queue[q];
    const o = owner[c];
    if (o < 0) continue;
    terr[o]++;
    if (o === 0) {
      if (mine[c]) terrEscape = true;
      if (myFood < 0 && foodMark[c]) myFood = dist[c];
    }
  }

  let v = 0;
  if (!escape && space < len) {
    v -= 20000 + 800000 * (len - space) / len;
  } else if (!terrEscape && terr[0] < len) {
    v -= 2000 + 20000 * (len - terr[0]) / len;
  }

  v += 15 * Math.sqrt(terr[0]);
  v += weights.len * len;
  v += 1500 * (weights.opponents - alive);

  if (myFood >= 0) v += weights.food * Math.max(0, 1 - myFood / 62);
  else if (soloFood >= 0) v += weights.food * 0.3 * Math.max(0, 1 - soloFood / 62);

  if (me.hunger > 70) {
    const fd = myFood >= 0 ? myFood : soloFood >= 0 ? soloFood + 15 : 80;
    v -= (me.hunger - 70) * (fd + 1) * 0.1;
    const slack = STARVE - me.hunger;
    if (slack < 80 && (soloFood < 0 || soloFood >= slack)) v -= 300000;
    else if (slack < 50 && (myFood < 0 || myFood >= slack)) v -= 5000;
  }

  for (let i = 1; i < snakes.length; i++) {
    const s = snakes[i];
    if (!s.alive) continue;
    v -= 5 * Math.sqrt(terr[i]);
    if (terr[i] < s.b.length) v += 150;
    const md = manhattan(head, s.b[0]);
    if (md <= 4) v += s.b.length >= len ? -(5 - md) * 6 : (5 - md) * 2;
  }

  // When room is tight, hug walls and bodies so that space is not split up.
  if (terr[0] < 2 * len) {
    for (let k = 0; k < 4; k++) {
      const n = NB[head * 4 + k];
      if (n < 0 || freeAt[n] > 1) v += 4;
    }
  }

  v -= 0.15 * (Math.abs(head % W - (W - 1) / 2) + Math.abs(((head / W) | 0) - (H - 1) / 2));
  return v;
}

function timeUp() {
  if (canAbort && Date.now() >= deadline) aborted = true;
  return aborted;
}

function search(node, depth, ply, alpha, beta) {
  if (timeUp()) return 0;
  const me = node.s[0];
  if (!me.alive || depth === 0 || (node.s.length > 1 && node.s.every((s, i) => i === 0 || !s.alive))) {
    return evaluate(node, ply);
  }
  markBlocked(node.s);
  const cells = legalCells(me);
  if (cells.length === 0) return LOSS + (ply + 1) * 1000;

  let best = -Infinity;
  for (const cell of cells) {
    let worst = Infinity;
    for (const moves of replies(node, cell)) {
      const v = search(simulate(node, moves), depth - 1, ply + 1, alpha, Math.min(beta, worst));
      if (aborted) return 0;
      if (v < worst) worst = v;
      if (worst <= alpha) break;
    }
    if (worst > best) best = worst;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

// Finds snakes that ate last turn but have not grown yet, so their tail will stay.
function readState(state) {
  const toIdx = p => p[1] * W + p[0];
  const food = state.food.map(toIdx);
  const raw = [state.me].concat(state.others);
  const prev = memory && state.turn === memory.turn + 1 ? memory : null;

  const snakes = raw.map((r, i) => {
    const b = r.body.map(toIdx);
    const L = b.length;
    let grow = false;
    if (prev && L > 1) {
      const before = prev.snakes.find(p => p.head === b[1]);
      grow = !!before && before.len === L && prev.food.indexOf(b[0]) >= 0;
    }
    // A doubled tail segment already keeps the cell occupied after one pop.
    if (L > 1 && b[L - 1] === b[L - 2]) grow = false;
    return { b, hunger: i === 0 ? state.me.hunger : 0, grow, alive: true };
  });

  memory = {
    turn: state.turn,
    food,
    snakes: snakes.map(s => ({ head: s.b[0], len: s.b.length })),
  };
  return { s: snakes, food };
}

function chooseWeights(state, root) {
  const len = root.s[0].b.length;
  let longest = 0;
  for (let i = 1; i < root.s.length; i++) longest = Math.max(longest, root.s[i].b.length);

  const late = state.turn > MAX_TURN - 350;
  const behind = len <= longest + (late ? 2 : 4);
  const need = behind || len < 12;
  return {
    opponents: root.s.length - 1,
    len: need ? (late ? 70 : 40) : 12,
    food: need ? (late ? 55 : 32) : 8,
  };
}

function think(state) {
  const start = Date.now();
  setup(state.width, state.height);
  const root = readState(state);
  weights = chooseWeights(state, root);
  deadline = start + TIME_BUDGET;
  aborted = false;

  const head = root.s[0].b[0];
  markBlocked(root.s);
  let cells = legalCells(root.s[0]);
  if (cells.length === 0) cells = Array.from(NB.subarray(head * 4, head * 4 + 4)).filter(n => n >= 0);
  if (cells.length === 0) return 'up';

  let bestCell = cells[0];
  for (let depth = 1; depth <= MAX_DEPTH; depth++) {
    canAbort = depth > 1;
    let top = -Infinity, topCell = bestCell;
    for (const cell of cells) {
      let worst = Infinity, sum = 0, count = 0;
      for (const moves of replies(root, cell)) {
        const v = search(simulate(root, moves), depth - 1, 1, -Infinity, Infinity);
        if (aborted) break;
        worst = Math.min(worst, v);
        sum += v;
        count++;
      }
      if (aborted) break;
      // Pure worst case is too timid, since opponents rarely pick the most harmful move.
      const score = 0.6 * worst + 0.4 * sum / count;
      if (score > top) { top = score; topCell = cell; }
    }
    if (aborted) break;
    bestCell = topCell;
    cells = [bestCell].concat(cells.filter(c => c !== bestCell));
    if (top <= LOSS / 2 && depth > 4) break;
    if (Date.now() - start > TIME_BUDGET / 2) break;
  }

  for (let k = 0; k < 4; k++) if (NB[head * 4 + k] === bestCell) return DIRS[k];
  return 'up';
}

module.exports = {
  name: '圈地蛇',
  move(state) {
    return think(state);
  },
};
