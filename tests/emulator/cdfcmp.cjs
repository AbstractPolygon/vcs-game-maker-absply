// usage: node cdfcmp.cjs rom.bin [frames] [seed] -> runs a CDFJ ROM on 6502.ts's CartridgeCDF and on the app's CartridgeCDFJPlus
// (tools/stellerator/cdf, which runs CDFJ when asked to), with the same joystick input (a pattern of fire and directions from the seed), and
// compares every frame's picture and every byte the cartridge gives the 6507 (a hash of the addresses and values of each frame's reads, which
// takes in the fast fetches, the jump streams and the audio amplitude). Prints the first frames that differ and how many.
// ROM=plus: only the app's cartridge, for a CDFJ+ ROM (6502.ts has none): prints each 300th frame's hash and the traps.
const P = require('../lib/paths.cjs');
const fs = require('fs');
const crypto = require('crypto');
const req = (m) => require(P.REPO + 'node_modules/' + m);
const Board = req('6502.ts/lib/machine/stella/Board').default;
const Config = req('6502.ts/lib/machine/stella/Config').default;
const CpuFactory = req('6502.ts/lib/machine/cpu/Factory').default;
const CF = req('6502.ts/lib/machine/stella/cartridge/CartridgeFactory').default;
const CartridgeCDFJPlus = require(P.REPO + 'tools/stellerator/cdf/CartridgeCDFJPlus');

const run = async (rom, frames, seed, ours) => {
  const cart = ours ? new CartridgeCDFJPlus(rom) : await new CF().createCartridge(rom);
  if (ours) await cart.init();
  const traps = [];
  cart.trap.addHandler((payload) => traps.push(payload.message));
  const config = Config.create({tvMode: 0, enableAudio: false, pcmAudio: false, emulatePaddles: false, randomSeed: 1, frameStart: 23,
    cpuType: CpuFactory.Type.stateMachine});
  const board = new Board(config, cart);
  let reads = crypto.createHash('md5');
  const read = cart.read.bind(cart);
  cart.read = (address) => {
    const value = read(address);
    reads.update(Uint8Array.of(address & 255, (address >> 8) & 31, value));
    return value;
  };
  board.getVideoOutput().setSurfaceFactory(() => ({buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; },
    getHeight() { return 400; }}));
  const J = board.getJoystick0();
  let r = seed * 7919 + 13;
  const rnd = () => (r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let held = {};
  const out = [];
  board.getVideoOutput().newFrame.addHandler((s) => {
    out.push({picture: crypto.createHash('md5').update(Buffer.from(s.getBuffer().buffer)).digest('hex'), reads: reads.digest('hex')});
    reads = crypto.createHash('md5');
    if (out.length % 15 === 0) held = {fire: rnd() < 0.3, left: rnd() < 0.3, right: rnd() < 0.3, up: rnd() < 0.2, down: rnd() < 0.1};
    J.getFire().toggle(!!held.fire); J.getLeft().toggle(!!held.left && !held.right); J.getRight().toggle(!!held.right && !held.left);
    J.getUp().toggle(!!held.up); J.getDown().toggle(!!held.down && !held.up);
  });
  board.reset();
  let g = 0;
  while (out.length < frames && g++ < 1e7 && traps.length === 0) board.tick(2000);
  return {out, traps};
};

(async () => {
  const [, , file, frames = '1000', seed = '1'] = process.argv;
  const rom = new Uint8Array(fs.readFileSync(file));
  if (process.env.ROM === 'plus') {
    const b = await run(rom, +frames, +seed, true);
    b.out.forEach((f, i) => { if ((i + 1) % 300 === 0) console.log(i + 1, f.picture); });
    console.log('frames', b.out.length, 'traps', JSON.stringify(b.traps.slice(0, 3)));
    return;
  }
  const a = await run(rom, +frames, +seed, false);
  const b = await run(rom, +frames, +seed, true);
  const n = Math.min(a.out.length, b.out.length);
  const pictures = [];
  const reads = [];
  for (let i = 0; i < n; i++) {
    if (a.out[i].picture !== b.out[i].picture) pictures.push(i + 1);
    if (a.out[i].reads !== b.out[i].reads) reads.push(i + 1);
  }
  console.log(`frames ${a.out.length} / ${b.out.length}; pictures differ ${pictures.length}${pictures.length ? ' first ' + pictures.slice(0, 6).join(',') : ''};` +
    ` reads differ ${reads.length}${reads.length ? ' first ' + reads.slice(0, 6).join(',') : ''}; traps 6502.ts ${JSON.stringify(a.traps.slice(0, 2))}` +
    ` app ${JSON.stringify(b.traps.slice(0, 2))}`);
})();
