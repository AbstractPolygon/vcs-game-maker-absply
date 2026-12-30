// usage: node tests/emulator/timerwatch.cjs rom.bin [frames] -> the variables of a projects/mktimer.cjs project (standard, DPC+, PXE; the .sym.txt of
// browser/loadsym.cjs beside the ROM) by frame: a line when the seconds or outs (the times the timer ran out) change, "fc outs tm:ts.tt score", and
// at the end the most scanlines a frame took. (The score: its three bytes, while the game runs.) The 7800: js7800/ramwatch.cjs with the same names.
const fs = require('fs');
const P = require('../lib/paths.cjs');
const Board = require(P.REPO + 'node_modules/6502.ts/lib/machine/stella/Board').default;
const Config = require(P.REPO + 'node_modules/6502.ts/lib/machine/stella/Config').default;
const {peekRam} = require('../lib/pxe-ram.cjs');
(async () => {
  const [, , rom, framesText = '330'] = process.argv;
  const sym = fs.readFileSync(rom.replace(/\.bin$/, '.sym.txt'), 'utf8');
  const address = (name) => parseInt((sym.match(new RegExp('^' + name + '\\s+([0-9a-f]{4})', 'm')) || [])[1], 16);
  const bytes = new Uint8Array(fs.readFileSync(rom));
  const cart = await require('../lib/cart.cjs')(bytes);
  const pxe = bytes[0] === 0x7f && bytes[1] === 0x45;
  const board = new Board(Config.create({tvMode: 0, enableAudio: false, randomSeed: 1}), cart);
  const surface = {buf: new Uint32Array(160 * 400), getBuffer: () => surface.buf, getWidth: () => 160, getHeight: () => 400};
  board.getVideoOutput().setSurfaceFactory(() => surface);
  const bus = board.getBus();
  const read = (name, offset = 0) => (pxe ? peekRam(cart, address(name) + offset) : bus.peek(address(name) + offset));
  let [ticks, last, most, frame, sync, before] = [0, 0, 0, 0, false, ''];
  const write = bus.write.bind(bus);
  bus.write = (a, v) => {
    if (!(a & 0x1080) && (a & 0x3f) === 0) {
      const on = !!(v & 2);
      if (on && !sync) {
        frame++;
        if (frame > 60) most = Math.max(most, Math.round((ticks - last) / 228));
        last = ticks;
        const now = `${read('outs')} ${read('tm')}:${read('ts')}`;
        const score = [0, 1, 2].map((i) => read('score', i).toString(16).padStart(2, '0')).join('');
        if (now !== before || frame === Number(framesText)) console.log(`frame ${frame} fc ${read('fc')} outs ${now}.${read('tt')} score ${score}`);
        before = now;
      }
      sync = on;
    }
    return write(a, v);
  };
  board.boot();
  while (frame < Number(framesText)) {
    board.tick(1);
    ticks++;
  }
  console.log(`lines ${most}`);
})();
