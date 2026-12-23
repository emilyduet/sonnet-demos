// Claude Sonnet 5.6（強度 low，第 3 次）寫的。EmilyDuet 實測，CC BY-NC 4.0。https://github.com/emilyduet/sonnet-demos
const DIRS = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]];

function neighbors(c, W, H) {
  const x = c % W, y = (c / W) | 0;
  const out = [];
  if (y > 0) out.push(c - W);
  if (y < H - 1) out.push(c + W);
  if (x > 0) out.push(c - 1);
  if (x < W - 1) out.push(c + 1);
  return out;
}

// freeAt[c] = 最早第幾步可以走進 c
function freeTimes(snakes, W, H) {
  const freeAt = new Int16Array(W * H);
  for (const body of snakes) {
    const L = body.length;
    for (let i = 0; i < L; i++) freeAt[body[i]] = Math.max(freeAt[body[i]], L - i);
  }
  return freeAt;
}

// 只算自己的可達空間（考慮身體會隨時間移開）
function flood(body, freeAt, W, H) {
  const seen = new Uint8Array(W * H);
  const tail = body[body.length - 1];
  let frontier = [body[0]], count = 0, tailReach = false;
  seen[body[0]] = 1;
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const c of frontier) {
      for (const n of neighbors(c, W, H)) {
        if (seen[n] || freeAt[n] > d) continue;
        seen[n] = 1;
        count++;
        if (n === tail) tailReach = true;
        next.push(n);
      }
    }
    frontier = next;
  }
  return { count, tailReach };
}

// 各蛇同時擴張的地盤；同時抵達時長的蛇拿走，一樣長就沒人拿
function territory(snakes, freeAt, W, H) {
  const owner = new Int8Array(W * H).fill(-1);
  const dist = new Int16Array(W * H).fill(-1);
  const area = snakes.map(() => 0);
  const best = new Int16Array(W * H);
  let frontier = snakes.map((b, i) => [b[0], i]);
  for (const [c] of frontier) dist[c] = 0;
  for (let d = 1; frontier.length; d++) {
    const claimed = [];
    for (const [c, i] of frontier) {
      for (const n of neighbors(c, W, H)) {
        if (freeAt[n] > d) continue;
        if (dist[n] === -1) {
          dist[n] = d;
          owner[n] = i;
          claimed.push(n);
        } else if (dist[n] === d && owner[n] !== i) {
          if (snakes[i].length > best[n]) owner[n] = i;
          else if (snakes[i].length === best[n]) owner[n] = -2;
        }
        if (dist[n] === d) best[n] = Math.max(best[n], snakes[i].length);
      }
    }
    frontier = [];
    for (const n of claimed) {
      if (owner[n] >= 0) {
        area[owner[n]]++;
        frontier.push([n, owner[n]]);
      }
    }
  }
  return { owner, dist, area };
}

// snakes[0] 是自己
function evaluate(snakes, food, hunger, W, H) {
  const me = snakes[0];
  const len = me.length;
  const freeAt = freeTimes(snakes, W, H);
  const space = flood(me, freeAt, W, H);
  const t = territory(snakes, freeAt, W, H);
  let score = 0;

  if (space.count < len + 2) {
    score -= space.tailReach ? 300 : 5000 + (len + 2 - space.count) * 200;
  }
  score += Math.min(space.count, len * 3) * 2;
  score += t.area[0] * 1.5;
  if (t.area[0] < len) score -= (len - t.area[0]) * (space.tailReach ? 4 : 20);

  let longest = 0;
  for (let i = 1; i < snakes.length; i++) {
    score -= t.area[i] * 0.5;
    longest = Math.max(longest, snakes[i].length);
  }
  score -= (snakes.length - 1) * 400;

  // 吃東西：比最長的對手多 3 節之前都積極，快餓死時最優先
  let mine = Infinity, any = Infinity;
  for (const f of food) {
    // 用全場 BFS 的距離；對手先到的食物打折
    let d = Infinity;
    if (t.owner[f] === 0) d = t.dist[f];
    if (f === me[0]) d = 0;
    mine = Math.min(mine, d);
    any = Math.min(any, Math.abs(f % W - me[0] % W) + Math.abs(((f / W) | 0) - ((me[0] / W) | 0)));
  }
  const target = mine < Infinity ? mine : any + 20;
  let want = len < longest + 3 ? 6 : 2;
  if (hunger > 80) want += (hunger - 80) * 0.4;
  if (hunger > 150) want += (hunger - 150) * 5;
  if (target < Infinity) score -= target * want;
  if (hunger === 0) score += 60 * (len < longest + 3 ? 3 : 1);
  score += Math.min(len - longest, 4) * 30;

  return score;
}

function decide(state) {
  const W = state.width, H = state.height;
  const id = p => p[1] * W + p[0];
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const me = state.me.body.map(id);
  const others = state.others.map(o => o.body.map(id));
  const food = state.food.map(id);
  const foodSet = new Set(food);
  const all = [me, ...others];

  // 本回合一定還在的格子（尾巴會移開）
  const solid = new Set();
  for (const b of all) for (let i = 0; i < b.length - 1; i++) solid.add(b[i]);

  const movesOf = body => {
    const hx = body[0] % W, hy = (body[0] / W) | 0;
    const out = [];
    for (const [name, dx, dy] of DIRS) {
      const x = hx + dx, y = hy + dy;
      if (inside(x, y) && !solid.has(y * W + x)) out.push({ name, cell: y * W + x });
    }
    return out;
  };

  const oppMoves = others.map(body => {
    const moves = movesOf(body);
    const near = c => Math.min(999, ...food.map(f =>
      Math.abs(f % W - c % W) + Math.abs(((f / W) | 0) - ((c / W) | 0))));
    const now = near(body[0]);
    for (const m of moves) m.w = near(m.cell) < now ? 2 : 1;
    const total = moves.reduce((s, m) => s + m.w, 0);
    for (const m of moves) m.w /= total;
    return moves.length ? moves : [{ cell: -1, w: 1 }];
  });

  let combos = [{ cells: [], w: 1 }];
  for (const moves of oppMoves) {
    const next = [];
    for (const c of combos) {
      for (const m of moves) next.push({ cells: [...c.cells, m.cell], w: c.w * m.w });
    }
    combos = next;
  }

  let best = null, bestScore = -Infinity;
  for (const mv of movesOf(me)) {
    let death = 0, sum = 0, weight = 0, worst = Infinity;
    for (const combo of combos) {
      const heads = [mv.cell, ...combo.cells];
      const moved = all.map((b, i) => {
        if (heads[i] < 0) return null;
        const nb = [heads[i], ...b];
        if (!foodSet.has(heads[i])) nb.pop();
        return nb;
      });
      const occupied = new Set();
      for (const b of moved) if (b) for (let k = 1; k < b.length; k++) occupied.add(b[k]);
      const alive = moved.map((b, i) => {
        if (!b || occupied.has(b[0])) return false;
        return !moved.some((o, j) => j !== i && o && o[0] === b[0] && o.length >= b.length);
      });
      if (!alive[0]) {
        // 同歸於盡比自己單獨出局好一點
        death += combo.w * (alive.some(Boolean) ? 1 : 0.8);
        continue;
      }
      const snakes = moved.filter((b, i) => alive[i]);
      let v;
      if (others.length && snakes.length === 1) v = 100000;
      else {
        const left = food.filter(f => !heads.some((h, i) => i > 0 && h === f));
        const hunger = foodSet.has(mv.cell) ? 0 : state.me.hunger + 1;
        v = evaluate(snakes, left, hunger, W, H);
      }
      sum += v * combo.w;
      weight += combo.w;
      worst = Math.min(worst, v);
    }
    const value = weight > 0 ? 0.65 * (sum / weight) + 0.35 * worst : 0;
    const score = value - death * 100000 - (weight > 0 ? 0 : 1e6);
    if (score > bestScore) {
      bestScore = score;
      best = mv.name;
    }
  }
  return best || 'up';
}

module.exports = {
  name: '佔地為王',
  move(state) {
    return decide(state);
  }
};
