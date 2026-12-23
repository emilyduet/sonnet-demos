// node tools/snake.js <bot1> <bot2> <bot3> <種子>：三條蛇一場，輸出 JSON（frames 可重播）
const load = require('./bot.js'), W = 40, H = 24, D = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const rnd = s => () => (s = s + 0x6D2B79F5 | 0, ((t => (t = Math.imul(t ^ t >>> 15, t | 1), t ^= t + Math.imul(t ^ t >>> 7, t | 61), (t ^ t >>> 14) >>> 0))(s)) / 4294967296);
module.exports = function play(files, seed) {
  const R = rnd(seed * 104729 + 7), bots = files.map(load), at = [[6, 6, 'right'], [33, 6, 'left'], [20, 18, 'up']];
  const S = at.map(([x, y, d], i) => ({ i, dir: d, hunger: 0, alive: true, slow: 0, err: 0, mx: 0, body: [0, 1, 2, 3].map(k => [x - D[d][0] * k, y - D[d][1] * k]) })), food = [], out = [], F = [];
  const feed = () => { while (food.length < 5) { const x = Math.floor(R() * W), y = Math.floor(R() * H); if (food.some(f => f[0] === x && f[1] === y) || S.some(s => s.alive && s.body.some(b => b[0] === x && b[1] === y))) continue; food.push([x, y]); } };
  feed(); let t = 0;
  for (; t < 1500; t++) { const L = S.filter(s => s.alive); if (L.length < 2) break;
    for (const s of L) { const a = bots[s.i].ask([{ width: W, height: H, turn: t, food, me: { body: s.body, hunger: s.hunger }, others: L.filter(o => o !== s).map(o => ({ body: o.body })) }], 500); s.mx = Math.max(s.mx, a.ms); if (a.ms > 50) s.slow++; if (a.err || !D[a.v]) s.err++; else s.next = a.v; s.next ||= s.dir; }
    for (const s of L) { s.dir = s.next; const h = [s.body[0][0] + D[s.dir][0], s.body[0][1] + D[s.dir][1]]; s.body.unshift(h); const k = food.findIndex(f => f[0] === h[0] && f[1] === h[1]); if (k >= 0) { s.ate = k; s.hunger = 0; } else { s.body.pop(); s.hunger++; } }
    const dead = new Map();
    for (const s of L) { const [x, y] = s.body[0]; if (x < 0 || y < 0 || x >= W || y >= H) dead.set(s, '撞牆'); else if (s.hunger >= 200) dead.set(s, '餓死'); else for (const o of L) { if (o.body.slice(1).some(b => b[0] === x && b[1] === y)) dead.set(s, o === s ? '撞到自己' : '撞到別人'); else if (o !== s && o.body[0][0] === x && o.body[0][1] === y && o.body.length >= s.body.length) dead.set(s, '頭撞頭'); } }
    for (const [s, w] of dead) { s.alive = false; out.push({ i: s.i, t, why: w, len: s.body.length }); }
    for (const s of L) if (s.ate !== undefined) { const h = s.body[0], k = food.findIndex(f => f[0] === h[0] && f[1] === h[1]); if (k >= 0) food.splice(k, 1); delete s.ate; } feed();
    F.push([S.map(s => s.alive ? s.body.flat() : 0), food.flat()]); }
  const L = S.filter(s => s.alive), m = Math.max(0, ...L.map(s => s.body.length)), w = L.filter(s => s.body.length === m);
  return { names: bots.map(b => b.name), seed, turns: t, win: w.length === 1 ? w[0].i : -1, len: S.map(s => s.body.length), out, slow: S.map(s => s.slow), err: S.map(s => s.err), maxMs: S.map(s => Math.round(s.mx)), frames: F };
};
if (require.main === module) { const a = process.argv.slice(2); console.log(JSON.stringify(module.exports(a.slice(0, 3), +a[3]))); }
