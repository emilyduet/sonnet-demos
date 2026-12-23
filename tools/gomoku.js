// node tools/gomoku.js <黑 bot.js> <白 bot.js> <開局編號>：下一盤，輸出 JSON。開局先擺 3 黑 3 白，兩邊各當一次先手
const load = require('./bot.js'), N = 15;
const rnd = s => () => (s = s + 0x6D2B79F5 | 0, ((t => (t = Math.imul(t ^ t >>> 15, t | 1), t ^= t + Math.imul(t ^ t >>> 7, t | 61), (t ^ t >>> 14) >>> 0))(s)) / 4294967296);
const line = (b, r, c) => { const p = b[r][c]; for (const [y, x] of [[0, 1], [1, 0], [1, 1], [1, -1]]) { let k = 1; for (const d of [1, -1]) for (let i = 1; b[r + y * i * d]?.[c + x * i * d] === p; i++) k++; if (k >= 5) return true; } return false; };
const run = (b, r, c) => { let m = 0; for (const [y, x] of [[0, 1], [1, 0], [1, 1], [1, -1]]) { let k = 1; for (const d of [1, -1]) for (let i = 1; b[r + y * i * d]?.[c + x * i * d] === b[r][c]; i++) k++; m = Math.max(m, k); } return m; };
module.exports = function play(A, B, seed) {
  const R = rnd(seed * 7919 + 13), b = Array.from({ length: N }, () => Array(N).fill(0)), open = [];
  while (open.length < 6) { const r = 4 + Math.floor(R() * 7), c = 4 + Math.floor(R() * 7), p = open.length % 2 + 1; if (b[r][c]) continue; b[r][c] = p; if (run(b, r, c) > 2) { b[r][c] = 0; continue; } open.push([r, c, p]); }
  const bots = [null, load(A), load(B)], mv = [], mx = [0, 0, 0]; let win = 0, why = '下滿平手';
  for (let k = 0; k < N * N - 6; k++) { const p = k % 2 + 1, a = bots[p].ask([b, p], 3000); mx[p] = Math.max(mx[p], a.ms); const v = a.v;
    if (a.err || !Array.isArray(v) || b[v[0]]?.[v[1]] !== 0) { win = 3 - p; why = a.err ? (/timed out/.test(a.err) ? '超過 3 秒' : '程式出錯 ' + a.err) : '下在不合法的位置 ' + JSON.stringify(v); break; }
    b[v[0]][v[1]] = p; mv.push([v[0], v[1], p, Math.round(a.ms)]); if (line(b, v[0], v[1])) { win = p; why = '連成五顆'; break; } }
  return { names: [bots[1].name, bots[2].name], seed, open, mv, win, why, maxMs: mx.slice(1).map(Math.round) };
};
if (require.main === module) { const [, , a, b, s] = process.argv; console.log(JSON.stringify(module.exports(a, b, +s))); }
