// usage: node pxeprof.cjs rom.bin [frames] [top] -> runs a PXE ROM on 6502.ts and, for each frame whose game code takes more than LIMIT (default
// 200000) ARM cycles (CartridgePXE's count, 1.75 cycles a thumbulator instruction), prints the cycles and where the software 6502 was: its program
// the last address of its program the ARM read (the ARM instructions after it count for it), grouped by the nearest label below it in rom.sym.txt (when beside the ROM), the top N (default 12).
// Frames over the limit are printed up to MAX (default 6). The worst frame of the run is printed at the end.
const P = require('../lib/paths.cjs');
const fs = require('fs');
const req = (m) => require(P.REPO + 'node_modules/' + m);
const Board = req('6502.ts/lib/machine/stella/Board').default;
const Config = req('6502.ts/lib/machine/stella/Config').default;
const CpuFactory = req('6502.ts/lib/machine/cpu/Factory').default;
const mkcart = require('../lib/cart.cjs');
(async () => {
  const [, , file, framesArg = '600', topArg = '12'] = process.argv;
  const limit = Number(process.env.LIMIT || 200000);
  const maxShown = Number(process.env.MAX || 6);
  const symPath = file.replace(/\.bin$/, '.sym.txt');
  const labels = [];
  if (fs.existsSync(symPath)) {
    for (const line of fs.readFileSync(symPath, 'utf8').split(/\r?\n/)) {
      // (Local labels are listed as 0.name; bB's L0123, skipL0123 and condpart12 are left out, the code counts for the named label above.)
      const m = line.replace(/^\d+\./, '').match(/^(\S+)\s+([0-9a-f]{4})\b/i);
      if (m && !/^\.|^(L\d+|skipL\d+|condpart\d+|L\d+jumptable(hi|lo))$/.test(m[1])) { const v = parseInt(m[2], 16); if (v >= 0x1000) labels.push([v, m[1]]); }
    }
    labels.sort((a, b) => a[0] - b[0]);
  }
  const labelOf = (pc) => {
    let lo = 0; let hi = labels.length - 1; let best = null;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (labels[mid][0] <= pc) { best = labels[mid]; lo = mid + 1; } else hi = mid - 1; }
    return best ? `${best[1]}+${pc - best[0]}` : `$${pc.toString(16)}`;
  };
  const cart = await mkcart(new Uint8Array(fs.readFileSync(file)));
  const config = Config.create({tvMode: 0, enableAudio: false, pcmAudio: false, emulatePaddles: false, randomSeed: 1, frameStart: 23, cpuType: CpuFactory.Type.stateMachine});
  const board = new Board(config, cart);
  board.getVideoOutput().setSurfaceFactory(() => ({buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; }, getHeight() { return 400; }}));
  if (cart.init) await cart.init();
  cart.onOverrun = () => {};
  const symbols = cart._linked.symbols;
  let samples = new Map();
  // The 6502 program is the ROM image linked at _binary_rom_bin_start (its addresses are the offsets); the ARM reads it 2 or 4 bytes at a time.
  const romStart = symbols._binary_rom_bin_start; const romEnd = symbols._binary_rom_bin_end;
  // The last program address read above $1000 (the 6502 code and tables; below it are the RAM and the stack) takes the ARM instructions run
  // until the next such read: the coprocessor's functions count for the code that called them.
  const read = cart._read.bind(cart);
  let last = 0;
  cart._read = (address, size) => {
    if (address >= romStart + 0x1000 && address < romEnd) last = address - romStart;
    return read(address, size);
  };
  const SAMPLE = 16;
  const run = cart._run.bind(cart);
  cart._run = (budget) => {
    if (!cart._counting) return run(budget);
    let left = budget;
    for (;;) {
      const step = Math.min(SAMPLE, left);
      const result = cart._thumb.run(step);
      const n = result !== 0 ? step >> 1 : step;
      cart._counted += n;
      samples.set(last, (samples.get(last) || 0) + n);
      if (result !== 0) return result;
      left -= step;
      if (left <= 0) return 0;
    }
  };
  let frame = 0; let shown = 0; let worst = {cycles: 0};
  const overblank = cart._runOverblank.bind(cart);
  cart._runOverblank = (done) => {
    samples = new Map();
    overblank(done);
    const cycles = cart._counted * 1.75;
    const report = () => {
      const byLabel = new Map();
      for (const [pc, n] of samples) { const l = labelOf(pc).replace(/\+\d+$/, ''); byLabel.set(l, (byLabel.get(l) || 0) + n); }
      const total = [...samples.values()].reduce((a, b) => a + b, 0) || 1;
      return [...byLabel].sort((a, b) => b[1] - a[1]).slice(0, Number(topArg)).map(([l, n]) => `  ${(n / total * 100).toFixed(1).padStart(5)}% ${l}`).join('\n');
    };
    if (cycles > worst.cycles) worst = {cycles, frame, text: report()};
    if (cycles > limit && shown < maxShown) { shown++; console.log(`frame ${frame}: ${Math.round(cycles / 1000)}K cycles\n${report()}`); }
  };
  const bus = board.getBus(); const write = bus.write.bind(bus); let vs = false;
  bus.write = (a, v) => { if (!(a & 0x1080) && (a & 0x3f) === 0) { const on = !!(v & 2); if (on && !vs) frame++; vs = on; } return write(a, v); };
  board.reset();
  let g = 0;
  while (frame < Number(framesArg) && g++ < 1e7) board.tick(500);
  console.log(`worst: frame ${worst.frame}, ${Math.round(worst.cycles / 1000)}K cycles\n${worst.text || ''}`);
  process.exit(0);
})();
