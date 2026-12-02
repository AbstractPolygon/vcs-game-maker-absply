// usage: node pxeoverrun.cjs [frames] rom.bin... -> runs each PXE ROM on 6502.ts (tools/stellerator/pxe/CartridgePXE.js) and prints whether its game code
// took longer than the routine in RAM gives it (CartridgePXE's onOverrun: gopher2600 crashes such a ROM, as a cartridge would), with the frame.
// Against gopher2600: tools/gopher2600-wasm (a native build of its elf cartridge; on 2026-11-30 the same 6 of the 69 PXE test projects failed in both).
const P = require('../lib/paths.cjs');
const fs = require('fs');
const req = (m) => require(P.REPO + 'node_modules/' + m);
const Board = req('6502.ts/lib/machine/stella/Board').default;
const Config = req('6502.ts/lib/machine/stella/Config').default;
const CpuFactory = req('6502.ts/lib/machine/cpu/Factory').default;
const mkcart = require('../lib/cart.cjs');
(async () => {
  const [, , framesArg, ...files] = process.argv;
  for (const file of files) {
    const cart = await mkcart(new Uint8Array(fs.readFileSync(file)));
    const config = Config.create({tvMode: 0, enableAudio: false, pcmAudio: false, emulatePaddles: false, randomSeed: 1, frameStart: 23, cpuType: CpuFactory.Type.stateMachine});
    const board = new Board(config, cart);
    board.getVideoOutput().setSurfaceFactory(() => ({buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; }, getHeight() { return 400; }}));
    if (cart.init) await cart.init();
    let frame = 0; let report = null;
    cart.onOverrun = (message) => { report = `frame ${frame}: ${message}`; };
    const bus = board.getBus(); const write = bus.write.bind(bus); let vs = false;
    bus.write = (a, v) => { if (!(a & 0x1080) && (a & 0x3f) === 0) { const on = !!(v & 2); if (on && !vs) frame++; vs = on; } return write(a, v); };
    board.reset();
    const t0 = Date.now();
    let g = 0;
    while (frame < Number(framesArg) && g++ < 1e7) board.tick(500);
    console.log(file.split(/[\/]/).pop().padEnd(30), report ? 'OVERRUN ' + report.slice(0, 140) : 'ok', `(${((Date.now() - t0) / frame).toFixed(2)} ms/frame)`);
  }
  process.exit(0);
})();
