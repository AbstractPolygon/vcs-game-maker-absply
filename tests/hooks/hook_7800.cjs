// Keeps the last 7800 build's symbols, program and list in window.__vcs7800 (and the program, built or not, in window.__vcs7800src, with
// the PNGs it reads in window.__vcs7800files) (src/hooks/rom-7800.js), for tests/browser/build7800.cjs;
// a preview's too, with its ROM (rom), for tests/browser/titlepreview7800.cjs.
// node tests/hooks/unhook.cjs takes the line out again.
const P = require('../lib/paths.cjs');
const fs = require('fs');
const p = P.REPO + 'src/hooks/rom-7800.js';
let s = fs.readFileSync(p, 'utf8');
const crlf = s.includes('\r\n');
if (crlf) s = s.replace(/\r\n/g, '\n');
const a = '  setCompiledRomBytes(result);\n';
if (!s.includes(a)) throw new Error('anchor');
if (!s.includes('__vcs7800')) {
  s = s.replace(a, () => '  window.__vcs7800 = {symbols: result.symbols, source, list: result.list}; // TEMP-DEBUG remove\n' + a);
}
// (And the program as soon as it is made, so a build that fails to assemble can be read too.)
const b = '  useGeneratedBasic().value = source;\n';
if (!s.includes(b)) throw new Error('anchor 2');
if (!s.includes('__vcs7800src')) s = s.replace(b, () => '  window.__vcs7800src = source; // TEMP-DEBUG remove\n' + b);
// (And the PNGs it reads, for tests/browser/dump7800.cjs: the program built again outside the app, at each ROM size.)
const d = '  let result;\n  const buildLines = [];\n';
if (!s.includes(d)) throw new Error('anchor 4');
if (!s.includes('__vcs7800files')) s = s.replace(d, () => '  window.__vcs7800files = graphicFiles(); // TEMP-DEBUG remove\n' + d);
// (And a preview's, with its ROM in rom, for tests/browser/titlepreview7800.cjs: a preview does not keep its ROM.)
const c = '  loadInEmulator(config, result.output, false);\n  appendCompileLog(\'Preview build succeeded.\', \'stage\');\n';
if (!s.includes(c)) throw new Error('anchor 3');
if (!s.includes('rom: Array.from(result.output)')) {
  s = s.replace(c, () => '  window.__vcs7800 = {symbols: result.symbols, source, list: result.list, rom: Array.from(result.output)}; // TEMP-DEBUG remove\n' + c);
}
if (crlf) s = s.replace(/\n/g, '\r\n');
fs.writeFileSync(p, s);
console.log('7800 hook on');
