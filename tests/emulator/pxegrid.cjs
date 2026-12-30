// usage: node pxegrid.cjs rom.bin name width rows [frame...] -> runs a PXE ROM (with its .sym.txt beside it) and at each frame given prints
// the bytes from the symbol `name` on, `width` a row and `rows` rows, read from the PXE program's memory (see pxepeek.cjs): the path
// finding's grid (pthgrid, see generators/bbasic/pathfind.js): . for 0 (open, not reached), # for 247 (a wall), 0 to 7 a settled cell's
// direction (248 plus it), + a cell in the open list.
const P = require('../lib/paths.cjs');
const fs = require('fs');
const Board = require(P.REPO + 'node_modules/6502.ts/lib/machine/stella/Board').default;
const Config = require(P.REPO + 'node_modules/6502.ts/lib/machine/stella/Config').default;
const makeCart = require('../lib/cart.cjs');
const {peekRam} = require('../lib/pxe-ram.cjs');
(async () => {
  const [, , rom, name, widthText, rowsText, ...frames] = process.argv;
  const sym = fs.readFileSync(rom.replace(/\.bin$/, '.sym.txt'), 'utf8');
  const m = sym.match(new RegExp('^' + name + '\\s+([0-9a-f]{4})', 'mi'));
  if (!m) throw new Error(`no ${name} in the symbols`);
  const base = parseInt(m[1], 16);
  const [width, rows] = [Number(widthText), Number(rowsText)];
  const cart = await makeCart(new Uint8Array(fs.readFileSync(rom)));
  const board = new Board(Config.create({tvMode: 0, enableAudio: false, randomSeed: 1}), cart);
  const surf = {buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; }, getHeight() { return 400; }};
  board.getVideoOutput().setSurfaceFactory(() => surf);
  let frame = 0;
  board.getVideoOutput().newFrame.addHandler(() => { frame++; });
  board.boot();
  const mark = (b) => (b === 0 ? '.' : b === 247 ? '#' : b >= 248 ? String(b - 248) : '+');
  for (const at of frames.map(Number)) {
    let guard = 0;
    while (frame < at && guard++ < 1e8) board.tick(500);
    console.log(`frame ${at}`);
    for (let r = 0; r < rows; r++) {
      console.log('  ' + Array.from({length: width}, (_, c) => mark(peekRam(cart, base + r * width + c))).join(''));
    }
  }
})();
