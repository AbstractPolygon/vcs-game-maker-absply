// Keeps the last 7800 build's symbols, program and list in window.__vcs7800 (src/hooks/rom-7800.js), for tests/browser/build7800.cjs.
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
if (crlf) s = s.replace(/\n/g, '\r\n');
fs.writeFileSync(p, s);
console.log('7800 hook on');
