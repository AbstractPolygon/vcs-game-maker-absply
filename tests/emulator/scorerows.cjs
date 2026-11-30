// usage: KIND=std|dpc node scorerows.cjs rom [frame] -> the score of a frame (60) as text, for comparing two ROMs whatever line the score is on: of the lines
// from 150 to 260 that have a pixel of another color than the line's most common one, the last ones that follow each other (the score, below the
// picture), a "#" for each such pixel of the 160.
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
  const [, , file, frame = '60'] = process.argv;
  const rom = new Uint8Array(fs.readFileSync(file));
  const kind = process.env.KIND || 'dpc';
  const cart = await new CF().createCartridge(rom, cartridgeTypeOf(rom));
  if (kind === 'dpc') matchDriverFractionalFetchers(cart, rom);
  const config = Config.create({tvMode: 0, enableAudio: false, pcmAudio: false, emulatePaddles: false, randomSeed: 1, frameStart: 23, cpuType: CpuFactory.Type.stateMachine});
  const board = new Board(config, cart); let n = 0; let picture = null;
  board.getVideoOutput().setSurfaceFactory(() => ({buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; }, getHeight() { return 400; }}));
  board.getVideoOutput().newFrame.addHandler((s) => {
    n++;
    if (n === +frame) picture = Uint32Array.from(s.getBuffer());
  });
  if (kind === 'std') { cart.setCpuTimeProvider && cart.setCpuTimeProvider(() => board.getCpuTime()); board._tia._frameManager._kernelLines = 200; board.boot(); } else board.reset();
  let g = 0;
  while (!picture && g++ < 3e8) board.tick(2000);
  const rows = [];
  for (let y = 150; y < 260; y++) {
    const row = picture.slice(y * 160, y * 160 + 160);
    const counts = new Map();
    row.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
    const common = [...counts].sort((a, b) => b[1] - a[1])[0][0];
    const text = Array.from(row, (v) => (v === common ? '.' : '#')).join('');
    if (text.includes('#')) rows.push({y, text});
  }
  // (The score: the last lines that follow each other, below the picture.)
  let start = rows.length - 1;
  while (start > 0 && rows[start - 1].y === rows[start].y - 1) start--;
  rows.slice(start).forEach(({text}) => console.log(text));
})();
