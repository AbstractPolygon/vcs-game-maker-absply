// usage: node tests/emulator/slide.cjs rom.bin|rom.a78 -> how Player 0 of a projects/mkslide.cjs project goes round its room (the .sym.txt of
// browser/loadsym.cjs, or the .sym of browser/build7800.cjs, beside the ROM; standard, DPC+ and PXE kernels and the Atari 7800).
// 1. Two directions held at a time, from corner to corner: the place at the end of each (up-left into the first corner, then along each
//    side both ways: ur the ceiling, dr the right wall, dl the floor, ul the left wall, then back). "slid" tells whether the player went
//    from one end of the side to the other: all 8 must.
// 2. 1500 frames of directions that change (always the same ones), round the block in the middle too: "stuck" the frames in which two
//    directions were held and the player went nowhere with neither side of it in a corner of the room; "in" the frames it was in the
//    playfield (on the standard and PXE kernels the TIA's collision flag; on DPC+, whose kernel leaves none to read, and
//    on the 7800 its box against the cells); both must be 0.
// 3. The most scanlines a frame took (2600): 262 or as many as a build without the block's third try.
const fs = require('fs');
const path = require('path');
const {spawnSync} = require('child_process');
const P = require('../lib/paths.cjs');
const rom = process.argv[2];
const is7800 = /\.a78$/.test(rom);
const START = 60;
// (Each side is at most 176 pixels long.)
const steps = ['ul', 'ur', 'dr', 'dl', 'ul', 'dl', 'dr', 'ur', 'ul'].map((held) => ({held, frames: 190}));
let seed = 7;
const random = (n) => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return Math.floor(seed / 65536) % n;
};
const walk = Array.from({length: 75}, () => ({held: ['ul', 'ur', 'dl', 'dr', 'ul', 'ur', 'dl', 'dr', 'u', 'd', 'l', 'r'][random(12)], frames: 20}));
const plan = [...steps, ...walk];
const heldAt = plan.flatMap(({held, frames}) => Array(frames).fill(held));
const total = START + heldAt.length;

// Each gives [{x, y, hit}] by frame (from 0) and the most lines.
const run2600 = async () => {
  const Board = require(P.REPO + 'node_modules/6502.ts/lib/machine/stella/Board').default;
  const Config = require(P.REPO + 'node_modules/6502.ts/lib/machine/stella/Config').default;
  const {peekRam} = require('../lib/pxe-ram.cjs');
  const sym = fs.readFileSync(rom.replace(/\.bin$/, '.sym.txt'), 'utf8');
  const address = (name) => parseInt(sym.match(new RegExp('^' + name + '\\s+([0-9a-f]{4})', 'mi'))[1], 16);
  const cart = await require('../lib/cart.cjs')(new Uint8Array(fs.readFileSync(rom)));
  const board = new Board(Config.create({tvMode: 0, enableAudio: false, randomSeed: 1}), cart);
  const surface = {buf: new Uint32Array(160 * 400), getBuffer() {
    return this.buf;
  }, getWidth() {
    return 160;
  }, getHeight() {
    return 400;
  }};
  board.getVideoOutput().setSurfaceFactory(() => surface);
  const bus = board.getBus();
  const pxe = /_pxe_/.test(rom);
  const read = (name) => (pxe ? peekRam(cart, address(name)) : bus.peek(address(name)));
  const joy = board.getJoystick0();
  const buttons = {u: joy.getUp(), d: joy.getDown(), l: joy.getLeft(), r: joy.getRight()};
  const frames = [];
  let ticks = 0;
  let last = 0;
  let most = 0;
  let sync = false;
  const write = bus.write.bind(bus);
  bus.write = (a, v) => {
    if (!(a & 0x1080) && (a & 0x3f) === 0) {
      const on = !!(v & 2);
      if (on && !sync) {
        if (frames.length > START) most = Math.max(most, Math.round((ticks - last) / 228));
        last = ticks;
        // (CXP0FB, bit 7: Player 0 met the playfield in the picture just drawn.)
        const [x, y] = [read('player0x'), read('player0y')];
        // (DPC+: a box of 8 by 16 at x - 16, y on cells of 4 by 8; clear from column 1 to 30, row 1 to 22; the block 14 to 17, 11 and 12.)
        const box = {x1: (x - 16) >> 2, x2: (x - 9) >> 2, y1: y >> 3, y2: (y + 15) >> 3};
        const inCells = box.x1 < 1 || box.x2 > 30 || box.y1 < 1 || box.y2 > 22 || (box.x2 >= 14 && box.x1 <= 17 && box.y2 >= 11 && box.y1 <= 12);
        frames.push({x, y, hit: /_dpc_/.test(rom) ? inCells : !!(bus.peek(2) & 128)});
        const held = heldAt[frames.length - START] || '';
        Object.keys(buttons).forEach((key) => buttons[key].toggle(held.includes(key)));
      }
      sync = on;
    }
    return write(a, v);
  };
  board.boot();
  while (frames.length <= total) {
    board.tick(1);
    ticks++;
  }
  return {frames, most};
};
const run7800 = () => {
  const names = {u: 'up', d: 'down', l: 'left', r: 'right'};
  const input = [];
  heldAt.forEach((held, i) => Object.keys(names).forEach((key) => {
    const was = (heldAt[i - 1] || '').includes(key);
    if (held.includes(key) !== was) input.push(`${START + i}:${names[key]}:${was ? 'up' : 'down'}`);
  }));
  const out = spawnSync('node', [path.join(__dirname, '..', 'js7800', 'ramwatch.cjs'), rom, rom.replace(/\.a78$/, '.sym'), '_sprx,_spry', '1', String(total)],
      {env: {...process.env, INPUT: input.join(',')}, encoding: 'utf8', maxBuffer: 1 << 26}).stdout;
  const frames = [{x: 0, y: 0, hit: false}];
  out.split('\n').forEach((line) => {
    const m = /^\d+ (\d+) (\d+)$/.exec(line.trim());
    if (!m) return;
    const [x, y] = [Number(m[1]), Number(m[2])];
    // (The room: clear from 8, 16 to 151, 159; the block 72 to 87, 80 to 95.)
    frames.push({x, y, hit: frames.length > START && (x < 8 || x + 7 > 151 || y < 16 || y + 7 > 159 || (x + 7 >= 72 && x <= 87 && y + 7 >= 80 && y <= 95))});
  });
  return {frames, most: null};
};
(async () => {
  const {frames, most} = is7800 ? run7800() : await run2600();
  // (A move shows a frame or two after the joystick was read: the places are read just before the next step, the walk's a few frames in.)
  let at = START;
  const ends = steps.map(({frames: count}) => {
    at += count;
    return frames[at - 1];
  });
  const slid = ends.slice(1).filter((end, i) => Math.abs(end.x - ends[i].x) > 60 || Math.abs(end.y - ends[i].y) > 60).length;
  console.log(steps.map(({held}, i) => `${held} ${ends[i].x},${ends[i].y}`).join('  '));
  const xs = ends.map(({x}) => x);
  const ys = ends.map(({y}) => y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let stuck = 0;
  const places = new Set();
  walk.forEach(({held, frames: count}) => {
    if (held.length === 2) {
      for (let i = at + 6; i < at + count; i++) {
        const [now, was] = [frames[i], frames[i - 1]];
        // (With 3 pixels a frame a side can be 2 pixels off.)
        const cornered = (held.includes('l') ? now.x <= left + 2 : now.x >= right - 2) && (held.includes('u') ? now.y <= top + 2 : now.y >= bottom - 2);
        if (now.x === was.x && now.y === was.y && !cornered) {
          stuck++;
          places.add(`${held} ${now.x},${now.y}`);
        }
      }
    }
    at += count;
  });
  console.log(`slid ${slid} of 8, stuck ${stuck}${places.size ? ` (${[...places].slice(0, 6).join('; ')})` : ''}, in ${frames.slice(START).filter(({hit}) => hit).length}` +
    `${most === null ? '' : `, lines ${most}`}`);
})();
