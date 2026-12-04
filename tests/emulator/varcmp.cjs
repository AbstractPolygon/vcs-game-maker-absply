// usage: node varcmp.cjs romA symA romB symB frames [seed] -> runs two DPC+ ROMs of one project (built differently) with framecmp.cjs's joystick input
// and compares the variables in RAM ($80-$FF) by name at the end of every frame (a name at another address in each build is still compared);
// prints the first frames where a name differs, with the values (NORNG=1: DPC+'s random number generator held still; SKIP=a,b: names left out;
// FROM=n: frames before n left out, e.g. a title screen; ONLY=regex: only the names it matches, e.g. the kernel's, whose meaning is the same in
// both builds, where the letters and the short names of the project's variables can be given out differently; PRINT=first-last: every value
// compared in those frames; VSYNC=1: frames from VSYNC to VSYNC, as in rollcheck.cjs).
const P = require('../lib/paths.cjs');
const fs = require('fs');
const ROOT = P.REPO + '';
const req = (m) => require(ROOT + 'node_modules/' + m);
const Board = req('6502.ts/lib/machine/stella/Board').default;
const Config = req('6502.ts/lib/machine/stella/Config').default;
const CpuFactory = req('6502.ts/lib/machine/cpu/Factory').default;
const CF = req('6502.ts/lib/machine/stella/cartridge/CartridgeFactory').default;
const {matchDriverFractionalFetchers, cartridgeTypeOf} = require(ROOT + 'tools/stellerator/dpcplus-driver');

// The names of the RAM bytes: every symbol from $80 to $FF (the first name of an address when several share it, in sorted order).
const namesOf = (sym) => {
  const byName = {};
  fs.readFileSync(sym, 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*(?:0\.)?([A-Za-z_][\w.]*)\s+([0-9a-f]{4})\b/i);
    if (!m) return;
    const address = parseInt(m[2], 16);
    if (address >= 0x80 && address <= 0xff) byName[m[1]] = address;
  });
  return byName;
};

const run = async (file, frames, seed, addresses) => {
  const rom = new Uint8Array(fs.readFileSync(file));
  const cart = await new CF().createCartridge(rom, cartridgeTypeOf(rom));
  matchDriverFractionalFetchers(cart, rom);
  const config = Config.create({tvMode: 0, enableAudio: false, pcmAudio: false, emulatePaddles: false, randomSeed: 1, frameStart: 23, cpuType: CpuFactory.Type.stateMachine});
  const board = new Board(config, cart); let n = 0; const states = [];
  if (process.env.NORNG && cart._advanceRng) { cart._advanceRng = () => {}; cart._rewindRng = () => {}; }
  board.getVideoOutput().setSurfaceFactory(() => ({buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; }, getHeight() { return 400; }}));
  const J = board.getJoystick0(); const bus = board.getBus();
  let r = seed * 7919 + 13; const rnd = () => (r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let held = {};
  const step = () => {
    n++;
    states.push(addresses.map((a) => bus.peek(a)));
    if (n % 15 === 0) held = {fire: rnd() < 0.3, left: rnd() < 0.3, right: rnd() < 0.3, up: rnd() < 0.2, down: rnd() < 0.1};
    J.getFire().toggle(!!held.fire); J.getLeft().toggle(!!held.left && !held.right); J.getRight().toggle(!!held.right && !held.left);
    J.getUp().toggle(!!held.up); J.getDown().toggle(!!held.down && !held.up);
  };
  // VSYNC=1: a frame is from the start of one VSYNC to the next, as in rollcheck.cjs (the game's frames, also when a long one is split in two by
  // the emulated TV), else the TV's frames as in framecmp.cjs.
  if (process.env.VSYNC) {
    const write = bus.write.bind(bus); let vs = false;
    bus.write = (a, v) => {
      if (!(a & 0x1080) && (a & 0x3f) === 0) {
        if ((v & 2) && !vs) step();
        vs = !!(v & 2);
      }
      return write(a, v);
    };
  } else board.getVideoOutput().newFrame.addHandler(step);
  board.reset();
  let g = 0; while (n < frames && g++ < 1e9) board.tick(2000);
  return states;
};

(async () => {
  const [, , romA, symA, romB, symB, frames = '3000', seed = '1'] = process.argv;
  const skip = new Set((process.env.SKIP || '').split(',').filter(Boolean));
  const a = namesOf(symA); const b = namesOf(symB);
  const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
  const names = Object.keys(a).filter((name) => b[name] !== undefined && !skip.has(name) && (!only || only.test(name))).sort();
  const sa = await run(romA, +frames, +seed, names.map((name) => a[name]));
  const sb = await run(romB, +frames, +seed, names.map((name) => b[name]));
  // PRINT=first-last: the values of every name compared in those frames, A/B.
  if (process.env.PRINT) {
    const [first, last] = process.env.PRINT.split('-').map(Number);
    for (let f = first - 1; f < Math.min(last, sa.length); f++) console.log(`frame ${f + 1}: ` + names.map((name, i) => `${name} ${sa[f][i]}/${sb[f][i]}`).join(', '));
  }
  const from = +(process.env.FROM || 1);
  let shown = 0;
  for (let f = from - 1; f < sa.length && shown < 12; f++) {
    const differ = names.filter((name, i) => sa[f][i] !== sb[f][i]);
    if (differ.length) {
      shown++;
      console.log(`frame ${f + 1}: ` + differ.slice(0, 12).map((name) => `${name} ${sa[f][names.indexOf(name)]}/${sb[f][names.indexOf(name)]}`).join(', '));
    }
  }
  console.log(`${names.length} names compared, frames ${sa.length}` + (shown ? '' : ', no difference'));
})();
