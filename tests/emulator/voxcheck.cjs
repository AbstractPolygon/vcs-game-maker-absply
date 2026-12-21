// usage: node voxcheck.cjs rom.bin [frames] [speakjet.wasm] -> runs a ROM on 6502.ts with the AtariVox of tools/stellerator/atarivox.js in the
// right port, as the app's worker does (the program's SWCHA and SWACNT writes with their CPU cycle, the speech rendered once a frame), and prints
// the bytes the chip was sent, its sample rate and how much speech it made. The chip is public/js/speakjet.wasm unless another is given.
// PEEK=hex,hex,... also prints those RAM addresses after the last frame (hex values).
const P = require('../lib/paths.cjs');
const fs = require('fs');
const path = require('path');
const ROOT = P.REPO + '';
const req = (m) => require(ROOT + 'node_modules/' + m);
const Board = req('6502.ts/lib/machine/stella/Board').default;
const Config = req('6502.ts/lib/machine/stella/Config').default;
const CpuFactory = req('6502.ts/lib/machine/cpu/Factory').default;
const CF = req('6502.ts/lib/machine/stella/cartridge/CartridgeFactory').default;
const {cartridgeTypeOf} = require(ROOT + 'tools/stellerator/dpcplus-driver');

// What the worker has and node does not: importScripts for the Go glue, fetch for the wasm.
const [, , file, frames = '300', wasmArg] = process.argv;
const wasmFile = wasmArg || ROOT + 'public/js/speakjet.wasm';
globalThis.self = globalThis;
self.importScripts = (name) => require(path.join(ROOT, 'public/js', name));
// (DPC+'s ARM emulator then takes Node for a worker and reads its location.)
self.location = {href: ''};
globalThis.fetch = async () => new Response(fs.readFileSync(wasmFile), {headers: {'content-type': 'application/wasm'}});
const {createAtariVox} = require(ROOT + 'tools/stellerator/atarivox');

(async () => {
  const rom = new Uint8Array(fs.readFileSync(file));
  const cart = await new CF().createCartridge(rom, cartridgeTypeOf(rom));
  const config = Config.create({tvMode: 0, enableAudio: false, pcmAudio: false, emulatePaddles: false, randomSeed: 1, frameStart: 23, cpuType: CpuFactory.Type.stateMachine});
  const board = new Board(config, cart);
  board.getVideoOutput().setSurfaceFactory(() => ({buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; }, getHeight() { return 400; }}));
  const vox = createAtariVox();
  await vox.attach();
  vox.state.chip.reset();
  // (a chip built before SpeakJet 0.5 has no sampleRate: it made 8192 samples a second)
  if (!vox.state.chip.sampleRate) vox.state.chip.sampleRate = 8192;
  // The bus as the worker wraps it (worker-entry.js, installAtariVoxBus).
  const bus = board.getBus();
  const read = bus.read.bind(bus);
  const write = bus.write.bind(bus);
  const riotRegister = (address) => {
    const masked = address & 0x1fff;
    if ((masked & 0x1000) || !(masked & 0x80) || !(masked & 0x200) || (masked & 0x4)) return -1;
    return masked & 3;
  };
  let frameDone = false; let vs = false;
  bus.read = (address) => {
    const value = read(address);
    return riotRegister(address) === 0 ? vox.read(value) : value;
  };
  bus.write = (address, value) => {
    const register = riotRegister(address);
    if (register === 0 || register === 1) vox.write(register, value & 0xff, board._cpuCycles);
    if (!(address & 0x1080) && (address & 0x3f) === 0) {
      const on = !!(value & 2);
      if (on && !vs) frameDone = true;
      vs = on;
    }
    return write(address, value);
  };
  board.reset();
  let samples = 0; let sounding = 0; let peak = 0; let renderMs = 0;
  for (let f = 0; f < Number(frames); f++) {
    frameDone = false;
    let g = 0;
    while (!frameDone && g++ < 1e5) board.tick(100);
    vox.flush(board._cpuCycles);
    const t0 = process.hrtime.bigint();
    const out = vox.render(1000 / 60);
    renderMs += Number(process.hrtime.bigint() - t0) / 1e6;
    if (out) {
      samples += out.length;
      for (const v of out) { if (Math.abs(v) > 0.001) sounding++; peak = Math.max(peak, Math.abs(v)); }
    }
  }
  const rate = vox.sampleRate;
  console.log(`${path.basename(file)} ${frames} frames: sent [${vox.state.sent.join(' ')}] rate ${rate} samples ${samples} sounding ${(sounding / rate).toFixed(2)}s ` +
    `peak ${peak.toFixed(3)} render ${(renderMs / Number(frames)).toFixed(3)} ms/frame`);
  if (process.env.PEEK) console.log('peek ' + process.env.PEEK.split(',').map((a) => bus.peek(parseInt(a, 16)).toString(16)).join('/'));
  process.exit(0);
})();
