// 把 bot.js 放進隔離的環境執行：不能讀檔、不能連網、不能載入套件，超時會被中斷
const fs = require('fs'), vm = require('vm'), { performance } = require('perf_hooks');
module.exports = file => {
  const box = { module: { exports: {} }, console: { log() {}, warn() {}, error() {} }, performance: { now: () => performance.now() } }; box.exports = box.module.exports; box.globalThis = box;
  const c = vm.createContext(box); new vm.Script(fs.readFileSync(file, 'utf8'), { filename: file }).runInContext(c, { timeout: 5000 });
  const name = String(box.module.exports.name || '沒取名字'); if (typeof box.module.exports.move !== 'function') throw Error('沒有 move');
  const call = new vm.Script('JSON.stringify(module.exports.move(...JSON.parse(__a)))');
  return { name, ask(args, ms) { box.__a = JSON.stringify(args); const t = performance.now(); try { const s = call.runInContext(c, { timeout: ms }); return { v: s === undefined ? undefined : JSON.parse(s), ms: performance.now() - t }; } catch (e) { return { err: String(e && e.message || e).slice(0, 160), ms: performance.now() - t }; } } };
};
