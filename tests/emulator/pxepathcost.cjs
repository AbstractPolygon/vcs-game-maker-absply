// usage: node pxepathcost.cjs [frames] rom.bin... -> for PXE ROMs with the path blocks (rom.sym.txt beside each), the ARM cycles of each step of the
// path finding at the end of a frame (from one pass of the step loop's head, _pthsl, to the next pass or the loop's end, _pthslx), by the kind
// _pfcost gives it as the step starts (generators/bbasic/pathfind.js): begin (no search running: one starts or none), wall (a cell of the
// walls found first), expand (a cell taken from the open list), push (one of its neighbors), corner (a cell of the path followed for its
// corners). Prints the most and the average a kind took, in ARM cycles (1.75 a thumbulator instruction, see CartridgePXE.js), and the steps
// counted. For PXE_PATH_COSTS (a cost of n is n * 1024 cycles). Slow: the instructions are counted one at a time while the game code runs.
const P = require('../lib/paths.cjs');
const fs = require('fs');
const req = (m) => require(P.REPO + 'node_modules/' + m);
const Board = req('6502.ts/lib/machine/stella/Board').default;
const Config = req('6502.ts/lib/machine/stella/Config').default;
const CpuFactory = req('6502.ts/lib/machine/cpu/Factory').default;
const mkcart = require('../lib/cart.cjs');
const {peekRam} = require('../lib/pxe-ram.cjs');
(async () => {
  const [, , framesArg, ...files] = process.argv;
  const total = new Map();
  for (const file of files) {
    const sym = fs.readFileSync(file.replace(/\.bin$/, '.sym.txt'), 'utf8');
    const address = (name) => {
      const m = sym.match(new RegExp('^(?:\\d+\\.)?' + name + '\\s+([0-9a-f]{4})', 'mi'));
      return m ? parseInt(m[1], 16) : null;
    };
    const head = address('_pthsl');
    const ends = ['_pthslx'].map(address).filter((a) => a !== null);
    const [obj, st, cl, k, lvAt, boxHit] = ['pthobj', 'pthst', 'pthcl', 'pthk', 'pthlv', 'pfboxhit'].map(address);
    if (head === null || obj === null) { console.log(file, 'no step loop'); continue; }
    const cart = await mkcart(new Uint8Array(fs.readFileSync(file)));
    const board = new Board(Config.create({tvMode: 0, enableAudio: false, randomSeed: 1, frameStart: 23, cpuType: CpuFactory.Type.stateMachine}), cart);
    board.getVideoOutput().setSurfaceFactory(() => ({buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; }, getHeight() { return 400; }}));
    if (cart.init) await cart.init();
    cart.onOverrun = () => {};
    const symbols = cart._linked.symbols;
    const byte = (a) => peekRam(cart, a);
    let count = 0; let open = null; let lastPc = -1;
    const stats = new Map();
    const close = () => {
      if (!open) return;
      const cycles = (count - open.at) * 1.75;
      // (GROUP=1: each kind split by the heap levels its entry moved, pthlv, and a wall step by whether the cell was a wall, pfboxhit.)
      const key = !process.env.GROUP ? open.kind : open.kind === 'wall' ? `wall:${byte(boxHit) ? 'hit' : 'clear'}` :
        `${open.kind}:${lvAt === null ? '?' : byte(lvAt)}`;
      const s = stats.get(key) || {max: 0, sum: 0, n: 0};
      if (process.env.OVER && cycles > Number(process.env.OVER)) console.log(`  ${open.kind} ${Math.round(cycles)} (k ${open.k}, open list ${open.hn}, after: st ${byte(st)} k ${byte(k)} hn ${byte(address("pthhn"))})`);
      s.max = Math.max(s.max, cycles); s.sum += cycles; s.n++;
      stats.set(key, s);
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
              // (As _pfcost picks it.)
              const kind = !byte(obj) ? 'begin' : byte(st) !== 1 ? 'corner' : byte(cl) ? 'wall' : !byte(k) ? 'expand' : byte(k) === 10 ? 'scan' : 'push';
              frameSteps += kind[0];
              open = {kind, at: count, k: byte(k), hn: byte(address("pthhn"))};
            }
          }
        }
        if (result !== 0) return result;
        if (--left <= 0) return 0;
      }
    };
    const overblank = cart._runOverblank.bind(cart);
    // (TIMELINE=1: each frame's steps, a letter a step: b begin, w wall, e expand, s scan, p push, c corner.)
    let frameSteps = '';
    cart._runOverblank = (done) => {
      overblank(done); close();
      if (process.env.TIMELINE && frameSteps) console.log(`  frame ${frame}: ${frameSteps}`);
      frameSteps = '';
    };
    let frame = 0;
    const bus = board.getBus(); const write = bus.write.bind(bus); let vs = false;
    bus.write = (a, v) => { if (!(a & 0x1080) && (a & 0x3f) === 0) { const on = !!(v & 2); if (on && !vs) frame++; vs = on; } return write(a, v); };
    board.reset();
    let g = 0;
    while (frame < Number(framesArg) && g++ < 1e7) board.tick(500);
    const line = [...stats].sort(([a], [b]) => a.localeCompare(b, 'en', {numeric: true})).map(([k, s]) => `${k} max ${Math.round(s.max)} avg ${Math.round(s.sum / s.n)} (${s.n})`).join(', ');
    console.log(file.split(/[\\/]/).pop().padEnd(28), line);
    for (const [k, s] of stats) {
      const t = total.get(k) || {max: 0, sum: 0, n: 0};
      t.max = Math.max(t.max, s.max); t.sum += s.sum; t.n += s.n; total.set(k, t);
    }
  }
  if (files.length > 1) console.log('all'.padEnd(28), [...total].map(([k, s]) => `${k} max ${Math.round(s.max)} avg ${Math.round(s.sum / s.n)}`).join(', '));
  process.exit(0);
})();
