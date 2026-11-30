// usage: [ALL=1] node linepos.cjs rom sym frame name,name,... -> where on the screen each label is first reached in that frame (every time with ALL): the line, and the CPU cycle
// of the line (the TIA's colour clock / 3), and the same for the instruction after each "sta WSYNC" that follows it. For checking how much room a
// stretch of kernel code has before the line it must finish in ends (e.g. the text kernel's row fill before its first line, text12b.asm).
const P = require('../lib/paths.cjs');
const fs = require('fs');
const ROOT = P.REPO + '';
const req = (m) => require(ROOT + 'node_modules/' + m);
const Board = req('6502.ts/lib/machine/stella/Board').default;
const Config = req('6502.ts/lib/machine/stella/Config').default;
const CpuFactory = req('6502.ts/lib/machine/cpu/Factory').default;
const CF = req('6502.ts/lib/machine/stella/cartridge/CartridgeFactory').default;
const {matchDriverFractionalFetchers, cartridgeTypeOf} = require(ROOT + 'tools/stellerator/dpcplus-driver');
(async () => {
  const [, , file, symFile, frame = '60', names = ''] = process.argv;
  const symText = fs.readFileSync(symFile, 'utf8');
  const sym = (name) => { const m = new RegExp('^(?:\\d+\\.)?' + name + '[ \\t]+([0-9a-f]+)', 'm').exec(symText); return m ? parseInt(m[1], 16) : null; };
  const watch = names.split(',').filter(Boolean).map((name) => ({name, addr: sym(name)}));
  watch.filter((w) => w.addr === null).forEach((w) => console.log('no symbol', w.name));
  const rom = new Uint8Array(fs.readFileSync(file));
  const cart = await new CF().createCartridge(rom, cartridgeTypeOf(rom)); matchDriverFractionalFetchers(cart, rom);
  const config = Config.create({tvMode: 0, enableAudio: false, pcmAudio: false, emulatePaddles: false, randomSeed: 1, frameStart: 23, cpuType: CpuFactory.Type.stateMachine});
  const board = new Board(config, cart); let n = 0;
  board.getVideoOutput().setSurfaceFactory(() => ({buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; }, getHeight() { return 400; }}));
  board.getVideoOutput().newFrame.addHandler(() => { n++; });
  const cpu = board.getCpu(); const tia = board._tia;
  const seen = new Set();
  board.reset(); let g = 0; let last = -1;
  while (n <= +frame && g++ < 2e8) {
    board.tick(1);
    const pc = cpu.getLastInstructionPointer();
    if (pc !== last && n === +frame) {
      watch.forEach((w) => {
        if ((w.addr & 0x1fff) === (pc & 0x1fff) && (process.env.ALL || !seen.has(w.name))) {
          seen.add(w.name);
          console.log(`${w.name}: line ${tia._frameManager.getCurrentLine()}, cycle ${Math.floor(tia._hctr / 3)}`);
        }
      });
    }
    last = pc;
  }
})();
