// usage: KIND=std|dpc node audiotrace.cjs rom frames [out.txt] -> one line a frame with the sound as it stands on scanline 130 after VSYNC (in the
// picture, where the game's code does not run, so a change of the code's timing does not move a write across the line):
// the TIA's AUDC0/1, AUDF0/1, AUDV0/1 (on DPC+ without AUDV0, which the kernel writes the mixed chip sample to every scanline), and on DPC+
// each music voice's frequency, waveform number and the low nibbles of its 32 waveform bytes in display RAM (what it plays).
// Two builds of the same song that play the same give the same lines (the music player changes, the frames do not).
// RANGES=name:from-to,... (hex addresses, to not included) also prints, for each range, the CPU cycles spent in it (counted by the clock of the
// TIA, 3 a cycle, and rounded each frame): the total over the frames,
// the most in a frame and the mean (with the 6502's instruction pointer; a range of one bank can also match another bank's code at the same
// address, so give ranges of the bank the code is in only for ROMs whose other banks have nothing there that runs).
const P = require('../lib/paths.cjs');
const fs = require('fs');
const req = (m) => require(P.REPO + 'node_modules/' + m);
const Board = req('6502.ts/lib/machine/stella/Board').default;
const Config = req('6502.ts/lib/machine/stella/Config').default;
const CpuFactory = req('6502.ts/lib/machine/cpu/Factory').default;
const makeCart = require('../lib/cart.cjs');
const {matchDriverFractionalFetchers} = require(P.REPO + 'tools/stellerator/dpcplus-driver');
(async () => {
  const [, , file, frames = '600', out] = process.argv;
  const rom = new Uint8Array(fs.readFileSync(file));
  const kind = process.env.KIND || 'std';
  const cart = await makeCart(rom);
  if (kind === 'dpc') matchDriverFractionalFetchers(cart, rom);
  const config = Config.create({tvMode: 0, enableAudio: false, pcmAudio: false, emulatePaddles: false, randomSeed: 1, frameStart: 23,
    cpuType: CpuFactory.Type.stateMachine});
  const board = new Board(config, cart);
  board.getVideoOutput().setSurfaceFactory(() => ({buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; },
    getHeight() { return 400; }}));
  const bus = board.getBus();
  const tia = new Array(6).fill(0);
  const origWrite = bus.write.bind(bus);
  let t = 0;
  let vsyncAt = -1;
  bus.write = (address, value) => {
    const a = address & 0x1fff;
    if (!(a & 0x1080)) {
      const reg = a & 0x3f;
      if (reg >= 0x15 && reg <= 0x1a) tia[reg - 0x15] = value;
      if (reg === 0 && (value & 2) && vsyncAt < 0) vsyncAt = t;
    }
    return origWrite(address, value);
  };
  const lines = [];
  const cpu = board.getCpu();
  const ranges = (process.env.RANGES || '').split(',').filter(Boolean).map((r) => { const [name, span] = r.split(':'); const [a, b] = span.split('-');
    return {name, from: parseInt(a, 16), to: parseInt(b, 16), frame: 0, total: 0, most: 0}; });
  // (board.tick(1) is one color clock: 228 a scanline, 3 a CPU cycle.)
  const SAMPLE_AT = 228 * 130;
  const pcFrame = process.env.PCFRAME === undefined ? -1 : +process.env.PCFRAME;
  const pcCount = new Map();
  const sample = () => {
    const parts = kind === 'dpc' ? [tia[0], tia[1], tia[2], tia[3], tia[5]] : tia.slice();
    let line = parts.join(',');
    if (kind === 'dpc' && cart._musicFetchers) {
      line += ' |' + cart._musicFetchers.map((f) => {
        const wave = Array.from(cart._imageRam.slice(f.waveform << 5, (f.waveform << 5) + 32), (b) => (b & 15).toString(16)).join('');
        return ` ${f.frequency}:${f.waveform}:${wave}`;
      }).join('');
    }
    lines.push(line);
    ranges.forEach((r) => {
      // PEAK=n: the frames with more than n cycles in a range.
      const cycles = Math.round(r.frame / 3);
      if (process.env.PEAK && cycles > +process.env.PEAK) console.error(`frame ${lines.length - 1}: ${r.name} ${cycles}`);
      r.total += cycles; r.most = Math.max(r.most, cycles); r.frame = 0;
    });
  };
  if (kind === 'std') { cart.setCpuTimeProvider && cart.setCpuTimeProvider(() => board.getCpuTime()); board.boot(); } else board.reset();
  let guard = 0;
  while (lines.length < +frames && guard++ < 4e8) {
    board.tick(1);
    t++;
    if (vsyncAt >= 0 && t - vsyncAt >= SAMPLE_AT) { sample(); vsyncAt = -1; }
    if (ranges.length) {
      const pc = cpu.getLastInstructionPointer();
      ranges.forEach((r) => { if (pc >= r.from && pc < r.to) r.frame++; });
      if (pcFrame >= 0 && lines.length === pcFrame && ranges.some((r) => pc >= r.from && pc < r.to)) pcCount.set(pc, (pcCount.get(pc) || 0) + 1);
    }
  }
  // PCFRAME=n (with RANGES and SYM=the build's symbol file): the cycles of frame n in the ranges by the label before each address.
  if (pcFrame >= 0) {
    const labels = [...fs.readFileSync(process.env.SYM, 'utf8').matchAll(/^(\S+)\s+([0-9a-f]{4})\b/gm)].map((m) => [parseInt(m[2], 16), m[1]])
        .sort((a, b) => a[0] - b[0]);
    const byLabel = new Map();
    pcCount.forEach((n, pc) => {
      let name = '?';
      for (const [at, label] of labels) { if (at > pc) break; if (!/^\.L\d+$|^\d+\.\.L/.test(label)) name = label; }
      byLabel.set(name, (byLabel.get(name) || 0) + n);
    });
    [...byLabel.entries()].sort((a, b) => b[1] - a[1]).forEach(([name, n]) => console.error(`${Math.round(n / 3)} ${name}`));
  }
  ranges.forEach((r) => console.error(`${r.name}: ${r.total} cycles in ${lines.length} frames, most ${r.most} a frame, mean ${(r.total / lines.length).toFixed(1)}`));
  const text = lines.map((l, i) => `${i} ${l}`).join('\n') + '\n';
  if (out) fs.writeFileSync(out, text); else process.stdout.write(text);
})();
