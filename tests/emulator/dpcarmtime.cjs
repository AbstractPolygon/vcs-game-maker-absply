// usage: node dpcarmtime.cjs rom.bin [frames] -> runs a DPC+ ROM on 6502.ts with the input of tools/gopher2600-wasm/armtime (Fire held on frames
// 90 to 95 and 200 to 205) and prints, like it, a line for each CALLFN ("call n instructions [6507 cycles waited]") and for each frame ("frame n
// lines", VSYNC to VSYNC). The instructions are thumbulator's count of the ARM's run (in steps of CHUNK, 1 by default: exact), with the ARM
// run at once, as 6502.ts has it. TIMED=1: the ARM time of the app's worker (tools/stellerator/dpcplus-arm-time.js), and the call line is
// "call n armCycles waited", its ARM cycles and the 6507 cycles the cartridge kept the 6507 waiting. CPU=instruction: 6502.ts's 6507 of
// instruction accuracy (the app's "instruction" CPU setting). GOPHER=file (the output of armtime for the same ROM): instead prints, for the
// calls of both, the ARM cycles of gopher2600 per instruction of 6502.ts (TIMED=1: per ARM cycle of the app; 1 is right), with TIMED=1 the
// difference of the 6507 cycles waited, and the frames whose lines differ.
const P = require('../lib/paths.cjs');
const fs = require('fs');
const req = (m) => require(P.REPO + 'node_modules/' + m);
const Board = req('6502.ts/lib/machine/stella/Board').default;
const Config = req('6502.ts/lib/machine/stella/Config').default;
const CpuFactory = req('6502.ts/lib/machine/cpu/Factory').default;
const makeCart = require('../lib/cart.cjs');
const {matchDriverFractionalFetchers} = require(P.REPO + 'tools/stellerator/dpcplus-driver');

const run = async (file, frames) => {
  const rom = new Uint8Array(fs.readFileSync(file));
  if (!process.env.TIMED) process.env.ARMTIME = '0';
  const cart = await makeCart(rom);
  matchDriverFractionalFetchers(cart, rom);
  const out = [];
  const chunk = +(process.env.CHUNK || 1);
  let timing = null;
  if (process.env.TIMED) {
    timing = require(P.REPO + 'tools/stellerator/dpcplus-arm-time').timeDpcPlusArm(cart);
  } else {
    const soc = cart._soc;
    const thumb = soc.getThumbulator();
    soc.run = (entry) => {
      thumb.reset();
      thumb.enableDebug(false);
      for (let i = 0; i <= 12; i++) thumb.writeRegister(i, 0);
      thumb.writeRegister(13, 0x40001fb4);
      thumb.writeRegister(14, 32772 + 1);
      thumb.writeRegister(15, entry);
      soc._armMamcr = 0;
      let counted = 0;
      for (;;) {
        const result = thumb.run(chunk);
        if (result !== 0) {
          counted += chunk === 1 ? 1 : chunk >> 1;
          break;
        }
        counted += chunk;
        if (counted > 2000000) break;
      }
      out.push(`call ${out.filter((line) => line.startsWith('call')).length + 1} ${counted}`);
    };
  }
  const board = new Board(Config.create({tvMode: 0, enableAudio: false, randomSeed: 1,
    cpuType: process.env.CPU === 'instruction' ? CpuFactory.Type.batchedAccess : CpuFactory.Type.stateMachine}), cart);
  board.getVideoOutput().setSurfaceFactory(() => ({buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; },
    getHeight() { return 400; }}));
  if (timing) timing.onCall = (armCycles, waited) => out.push(`call ${out.filter((line) => line.startsWith('call')).length + 1} ${Math.round(armCycles)} ${waited}`);
  const bus = board.getBus();
  let ticks = 0;
  let last = 0;
  let vsync = false;
  let frame = 0;
  const write = bus.write.bind(bus);
  const fire = board.getJoystick0().getFire();
  bus.write = (address, value) => {
    if (!(address & 0x1080) && (address & 0x3f) === 0) {
      const on = !!(value & 2);
      if (on && !vsync) {
        if (frame > 0) out.push(`frame ${frame} ${Math.round((ticks - last) / 228)}`);
        frame++;
        last = ticks;
        fire.toggle((frame >= 90 && frame < 96) || (frame >= 200 && frame < 206));
      }
      vsync = on;
    }
    return write(address, value);
  };
  board.reset();
  let guard = 0;
  while (frame <= frames && guard++ < 2e9) {
    board.tick(1);
    ticks++;
  }
  return out;
};

(async () => {
  const [, , file, frames = '600'] = process.argv;
  const out = await run(file, +frames);
  if (!process.env.GOPHER) {
    console.log(out.join('\n'));
    return;
  }
  const gopher = fs.readFileSync(process.env.GOPHER, 'utf8').split(/\r?\n/);
  const calls = (lines) => lines.filter((line) => line.startsWith('call ')).map((line) => line.split(' ').map(Number));
  const lines = (lines) => new Map(lines.filter((line) => line.startsWith('frame ')).map((line) => line.split(' ').slice(1).map(Number)));
  const g = calls(gopher);
  const t = calls(out);
  const ratios = [];
  for (let i = 0; i < Math.min(g.length, t.length); i++) if (t[i][2] > 0) ratios.push(g[i][3] / t[i][2]);
  ratios.sort((a, b) => a - b);
  const mean = ratios.reduce((s, r) => s + r, 0) / (ratios.length || 1);
  console.log(`calls gopher2600 ${g.length}, 6502.ts ${t.length}; ARM cycles of gopher2600 per instruction of 6502.ts: min ${ratios[0]?.toFixed(3)}` +
    ` median ${ratios[ratios.length >> 1]?.toFixed(3)} max ${ratios[ratios.length - 1]?.toFixed(3)} mean ${mean.toFixed(3)}`);
  if (process.env.TIMED) {
    const waits = [];
    for (let i = 0; i < Math.min(g.length, t.length); i++) waits.push(t[i][3] - g[i][2]);
    waits.sort((a, b) => a - b);
    console.log(`6507 cycles waited, 6502.ts minus gopher2600: min ${waits[0]} median ${waits[waits.length >> 1]} max ${waits[waits.length - 1]}`);
  }
  const gl = lines(gopher);
  const tl = lines(out);
  const differ = [...tl.keys()].filter((f) => gl.has(f) && gl.get(f) !== tl.get(f));
  console.log(`frames ${tl.size}; lines differ in ${differ.length}${differ.length ? ': ' + differ.slice(0, 10).map((f) => `${f} (${gl.get(f)} / ${tl.get(f)})`).join(', ') : ''}`);
})();
