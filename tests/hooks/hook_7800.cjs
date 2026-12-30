// Keeps the last 7800 build's symbols, program, list and ROM in window.__vcs7800 (and the program, built or not, in window.__vcs7800src, with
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
  s = s.replace(a, () => '  window.__vcs7800 = {symbols: result.symbols, source, list: result.list, rom: Array.from(result.output)}; // TEMP-DEBUG remove\n' + a);
}
// (And the program as soon as it is made, so a build that fails to assemble can be read too.)
const b = '  useGeneratedBasic().value = source;\n';
if (!s.includes(b)) throw new Error('anchor 2');
if (!s.includes('__vcs7800src')) s = s.replace(b, () => '  window.__vcs7800src = source; // TEMP-DEBUG remove\n' + b);
// (And the PNGs it reads, for tests/browser/dump7800.cjs: the program built again outside the app, at each ROM size.)
const d = '  let result;\n  let buildLines = [];\n';
if (!s.includes(d)) throw new Error('anchor 4');
if (!s.includes('__vcs7800files')) s = s.replace(d, () => '  window.__vcs7800files = graphicFiles(); // TEMP-DEBUG remove\n' + d);
// (And a preview's, with its ROM in rom, for tests/browser/titlepreview7800.cjs: a preview does not keep its ROM.)
const c = '  loadInEmulator(config, result.output, false);\n  appendCompileLog(\'Preview build succeeded.\', \'stage\');\n';
if (!s.includes(c)) throw new Error('anchor 3');
if (!s.includes('TEMP-DEBUG remove\n' + c)) {
  s = s.replace(c, () => '  window.__vcs7800 = {symbols: result.symbols, source, list: result.list, rom: Array.from(result.output)}; // TEMP-DEBUG remove\n' + c);
}
// (And a bank 1 that runs out of room by window.__vcs7800ForceOver bytes, for tests/browser/codebanks7800.cjs: the first build taken as
// failing so, and the program made again with the codeBanks option too, so that its routines are moved to the other banks although they fit.)
const e = '  try {\n    result = await compile7800basic(source, graphicFiles(), (text, level) => {\n';
if (!s.includes(e)) throw new Error('anchor 5');
const force = (symbols) => `if (window.__vcs7800ForceOver) throw Object.assign(new Error('forced'), {buildText: \`-\${window.__vcs7800ForceOver} bytes of ROM space left in the main area of bank 1\`${symbols}}); // TEMP-DEBUG remove\n`;
if (!s.includes('__vcs7800ForceOver')) {
  s = s.replace(e, () => '  try {\n    ' + force('') + e.slice('  try {\n'.length));
  const f = '    const baseBuilt = await quietBuild(base);\n';
  if (!s.includes(f)) throw new Error('anchor 6');
  s = s.replace(f, () => f + '    ' + force(', symbols: baseBuilt.result.symbols'));
}
if (crlf) s = s.replace(/\n/g, '\r\n');
fs.writeFileSync(p, s);
console.log('7800 hook on');
