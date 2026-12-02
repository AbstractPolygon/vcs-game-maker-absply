// usage: node pxestepcost.cjs [frames] rom.bin... -> for PXE ROMs with the Draw blocks' engine (rom.sym.txt beside each), the ARM cycles of each
// step of the engine at the end of a frame (from one pass of the step loop's head, _pfd_stu, to the next pass or the loop's end: _pfd_stx, _pfd_sty or _pfd_stz), by the kind
// being drawn as the step starts (pfdState / 32; 0 is a record starting) and, for kind 7, by the fill (operation 0, 1) or the gravity (2).
// Prints the most and the average a kind took, in ARM cycles (1.75 a thumbulator instruction, see CartridgePXE.js), and the steps counted.
// For the cost table of the PXE step loop (generators/bbasic/pf-draw.js, PXE_STEP_COSTS). The instructions are counted one at a time while the
// game code runs (slow: about a second a hundred frames).
const P = require('../lib/paths.cjs');
const fs = require('fs');
const req = (m) => require(P.REPO + 'node_modules/' + m);
const Board = req('6502.ts/lib/machine/stella/Board').default;
const Config = req('6502.ts/lib/machine/stella/Config').default;
const CpuFactory = req('6502.ts/lib/machine/cpu/Factory').default;
const mkcart = require('../lib/cart.cjs');
const KINDS = ['start', 'pixel', 'sline', 'terrain', 'area', 'line', 'circle', 'fill', 'gravity'];
(async () => {
  const [, , framesArg, ...files] = process.argv;
  const total = new Map();
  for (const file of files) {
    const sym = fs.readFileSync(file.replace(/\.bin$/, '.sym.txt'), 'utf8');
    const address = (name) => {
      const m = sym.match(new RegExp('^(?:\\d+\\.)?' + name + '\\s+([0-9a-f]{4})', 'mi'));
      return m ? parseInt(m[1], 16) : null;
    };
    const head = address('_pfd_stu'); const stateAt = address('pfdState');
    // (The loop ends at _pfd_stx, or at _pfd_sty and _pfd_stz when a step finds the budget or the steps used up.)
    const ends = ['_pfd_stx', '_pfd_sty', '_pfd_stz'].map(address).filter((a) => a !== null);
    if (head === null || stateAt === null) { console.log(file, 'no step loop'); continue; }
    const cart = await mkcart(new Uint8Array(fs.readFileSync(file)));
    const board = new Board(Config.create({tvMode: 0, enableAudio: false, randomSeed: 1, frameStart: 23, cpuType: CpuFactory.Type.stateMachine}), cart);
    board.getVideoOutput().setSurfaceFactory(() => ({buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; }, getHeight() { return 400; }}));
    if (cart.init) await cart.init();
    cart.onOverrun = () => {};
    const symbols = cart._linked.symbols;
    const pram = () => cart._read(symbols.pRAM, 4) >>> 0;
    const byte = (a) => cart._read(pram() + a, 2) & 255;
    let count = 0; let open = null; let lastPc = -1;
    const stats = new Map();
    const close = () => {
      if (!open) return;
      const cycles = (count - open.at) * 1.75;
      const s = stats.get(open.kind) || {max: 0, sum: 0, n: 0};
      s.max = Math.max(s.max, cycles); s.sum += cycles; s.n++;
      stats.set(open.kind, s);
      open = null;
    };
    // The software 6502's program counter: 16 bits at cpu + PC_OFFSET (found by comparing the field with the addresses of the program the ARM
    // reads: it matched 82% of them, the others being operands and data). Read after each ARM instruction while the game code runs.
    const PC_OFFSET = 0x222c;
    cart._run = (budget) => {
      if (!cart._counting) return cart._thumb.run(budget);
      let left = budget;
      for (;;) {
        const result = cart._thumb.run(1);
        count++; cart._counted++;
        const pc = cart._read(symbols.cpu + PC_OFFSET, 2) & 0xffff;
        if (pc !== lastPc) {
          lastPc = pc;
          if (pc === head || ends.includes(pc)) {
            close();
            if (pc === head) {
              const state = byte(stateAt);
              let kind = state >> 5;
              // (Kind 7: the gravity has the operation 2, bits 4-3.)
              if (kind === 7 && ((state >> 3) & 3) === 2) kind = 8;
              open = {kind: KINDS[kind], at: count};
            }
          }
        }
        if (result !== 0) return result;
        if (--left <= 0) return 0;
      }
    };
    const overblank = cart._runOverblank.bind(cart);
    cart._runOverblank = (done) => { overblank(done); close(); };
    let frame = 0;
    const bus = board.getBus(); const write = bus.write.bind(bus); let vs = false;
    bus.write = (a, v) => { if (!(a & 0x1080) && (a & 0x3f) === 0) { const on = !!(v & 2); if (on && !vs) frame++; vs = on; } return write(a, v); };
    board.reset();
    let g = 0;
    while (frame < Number(framesArg) && g++ < 1e7) board.tick(500);
    const line = [...stats].map(([k, s]) => `${k} max ${Math.round(s.max)} avg ${Math.round(s.sum / s.n)} (${s.n})`).join(', ');
    console.log(file.split(/[\\/]/).pop().padEnd(28), line);
    for (const [k, s] of stats) {
      const t = total.get(k) || {max: 0, sum: 0, n: 0};
      t.max = Math.max(t.max, s.max); t.sum += s.sum; t.n += s.n; total.set(k, t);
    }
  }
  if (files.length > 1) console.log('all'.padEnd(28), [...total].map(([k, s]) => `${k} max ${Math.round(s.max)} avg ${Math.round(s.sum / s.n)}`).join(', '));
  process.exit(0);
})();
