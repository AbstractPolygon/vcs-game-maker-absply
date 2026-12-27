// The preview emulator's Atari 7800 backend. JS7800 (https://github.com/raz0red/js7800, GPL v2)
// is a JavaScript port of the ProSystem emulator; this worker runs its core (the prosystem
// modules, without the page, control bar or cartridge screen of its site) and speaks the same
// messages as public/js/stellerator-worker.js, so the page (public/index.html) drives it the
// same way as the 2600 emulators:
//
//   in:  {type: 'tick', timestamp}          one per display refresh; runs the frames that are due
//        {type: 'call', name, args}         loadRom, powerOn, pressReset ... (see CALLS below)
//        {type: 'key', code, down}          a keyboard press or release, mapped by setKeyMapping
//        {type: 'setting', name, value}     palette7800: which of JS7800's palettes the picture is in (0 to 6, see
//                                           Region.js: 0 ProSystem's, 1 to 3 Cool, Warm and Hot dark, 4 to 6 light);
//                                           debugOverlay, debugWatch and debugIdle7800: the debug info (see postDebug below)
//        {type: 'pointer', x, y, dx, dy, buttons}   the mouse over the picture (see setControllers below): x and y where
//                                           it is (0 to 1 across and down), dx and dy how far it moved since the last
//                                           one (dx in pixels, 160 across, dy in lines, 240 down), buttons the ones held
//                                           (1 the left, 2 the right)
//   out: {type: 'ready'}, {type: 'tickDone'}, {type: 'blank', width, height, aspect},
//        {type: 'frame', width, height, aspect, pixels}   RGBA, 320 pixels wide
//        {type: 'audio', frequency, samples}              mono float32 in -1..1
//        {type: 'auxaudio', frequency, samples}           the AtariVox's speech, as the 2600 workers send it
//        {type: 'peek', id, values}                       the bytes a peek call asked for
//        {type: 'debug', pc, a, x, y, s, flags, scanlines, cpuCycles, busyCycles, dmaCycles, frame, variables}
//                                                         the debug info, after the frames of a tick while it is on
//        {type: 'crash', frame, pc, s, background, memory}  once, the first frame the CPU is jammed (a KIL opcode: 7800basic's
//                                                         crash screens end on one): where it stopped, the stack pointer, the
//                                                         background color (7800basic's: $1A a BRK, $45 the stack canary) and
//                                                         what the CPU sees of the RAM, the stack and the
//                                                         cartridge (the banks in), 64K by address
//
// aspect is how wide a pixel is shown, over how tall: a 7800 pixel (320 to a line) is half a TIA
// color clock, so it is one NTSC pixel, 0.91 as wide as tall.
//
// Build: `npm run build:js7800 -- <path of a js7800 checkout>` (tools/js7800/build.js).
//
// Copyright (C) the VCS Game Maker contributors. This file is built into one program with JS7800,
// so it is under the same license: the GNU General Public License, version 2 or (at your option)
// any later version. See public/js7800/LICENSE.

import * as Events from 'js7800/events.js';
import * as ProSystem from 'js7800/prosystem/ProSystem.js';
import * as Cartridge from 'js7800/prosystem/Cartridge.js';
import * as Database from 'js7800/prosystem/Database.js';
import * as Region from 'js7800/prosystem/Region.js';
import * as Maria from 'js7800/prosystem/Maria.js';
import * as Sound from 'js7800/prosystem/Sound.js';
import * as Memory from 'js7800/prosystem/Memory.js';
import * as Riot from 'js7800/prosystem/Riot.js';
import * as Tia from 'js7800/prosystem/Tia.js';
import * as Pokey from 'js7800/prosystem/Pokey.js';
// (The second POKEY of a dual POKEY cartridge: build.js makes './Pokey2.js' a second copy of Pokey.js, whoever imports it.)
import * as Pokey2 from './Pokey2.js';
import * as Sally from 'js7800/prosystem/Sally.js';
import {hooks as audioHooks} from './stubs/audio.js';
import {createAtariVox} from '../stellerator/atarivox.js';

const WIDTH = 320;
const HEIGHT = 240;
// The rows of Maria's surface the picture starts at (as JS7800's web/video.js shows them).
const TOP_ROW = {ntsc: 2, pal: 26};
const SURFACE_ROWS = 300;
const PIXEL_ASPECT = 0.91;
// The palette the picture starts in, until the page says otherwise (setting palette7800): ProSystem's, the colors the app's editors
// show (src/utils/palette-7800.js). JS7800 itself starts at 3 (Hot, dark).
const PALETTE_DEFAULT = 0;
Region.setPaletteIndex(PALETTE_DEFAULT);

// A refresh this early still counts as due, and after a stall only this many frames are run to
// catch up (as the 6502.ts worker does).
const TOLERANCE = 3;
const MAX_FRAMES_PER_TICK = 2;
const STALL_MS = 100;

// JS7800's input array: 0-5 are the left joystick (right, left, down, up, button 1, button 2),
// 6-11 the right one, then reset, select, pause, and the two difficulty switches (set is B).
const INPUT = {
  right: 0, left: 1, down: 2, up: 3, fire: 4, fire2: 5,
  reset: 12, select: 13, pause: 14, leftDifficulty: 15, rightDifficulty: 16,
};
const PORT_OFFSET = {left: 0, right: 6};
// A bit at 19200 baud in the CPU cycles the core counts (its RIOT's clock, 1.79 MHz): 7800basic's speech driver waits 1.5 times as long as
// the 2600's for its 62 cycles a bit.
const ATARIVOX_CYCLES_PER_BIT = 1789772.5 / 19200;

const state = {
  rom: null,
  poweredOn: true,
  running: false,
  input: new Array(17).fill(false),
  keyMapping: [],
  difficultyPro: {left: true, right: true},
  framePeriod: 1000 / 60,
  accumulator: 0,
  lastTimestamp: null,
  sampleRate: 31440,
  audio: [],
  audioLength: 0,
  // The two high-pass filter values that take the DC offset out of the unipolar samples.
  hpIn: 0,
  hpOut: 0,
  palette: new Uint32Array(256),
  topRow: TOP_ROW.ntsc,
  // The AtariVox (tools/stellerator/atarivox.js): whether one is plugged into the right port, and the one of the console that runs.
  atariVoxPlugged: false,
  atariVox: null,
  // The debug info (App.vue shows it over the picture): whether it is on, the variables it shows ([{name, address}]), the program's
  // waits for the screen ([[from, to]], addresses: see postDebug), the frames run, and the last frame's CPU time.
  debug: false,
  debugWatch: [],
  debugIdle: [],
  frames: 0,
  frameTime: {busy: 0, dma: 0},
};

const surface = new Array(WIDTH * SURFACE_ROWS).fill(0);

const post = (message, transfer) => self.postMessage(message, transfer || []);

const blank = () => post({type: 'blank', width: WIDTH, height: HEIGHT, aspect: PIXEL_ASPECT});

// ---- The core's page hooks -----------------------------------------------------------------------
audioHooks.onReinit = (rate) => {
  state.sampleRate = rate;
  Sound.SetSampleRate(rate);
};

Sound.SetStoreSoundCallback((samples, ym, length) => {
  const chunk = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    // As JS7800's web/audio.js mixes them: TIA and POKEY are 0..255, the YM2151 is signed.
    const level = ym ? ((samples[i] / 255) + (ym[i] / 128)) / 2 : samples[i] / 255;
    // A first-order high-pass (about 20 Hz) so silence sits at 0 and not at a DC level.
    const out = 0.996 * (state.hpOut + level - state.hpIn);
    state.hpIn = level;
    state.hpOut = out;
    chunk[i] = out;
  }
  state.audio.push(chunk);
  state.audioLength += length;
});

Maria.SetSurface(surface);

// Cartridge, Riot and Sound finish setting up on JS7800's "init" event; Cartridge reads the
// region constants from it.
Events.fireEvent('init', {Region, keyboardData: state.input});

// There is no high score cartridge: a game that asks for one goes on without it.
Events.fireEvent('highScoreCallbackChanged', {
  getRom: () => null,
  loadSram: (callback) => callback(null),
  write: () => {},
});

// ---- Picture and sound -----------------------------------------------------------------------------
const loadPalette = () => {
  const pal = Cartridge.GetRegion() === Region.REGION_PAL;
  const colors = pal ? Region.getPalPalette() : Region.getNtscPalette();
  for (let i = 0; i < 256; i++) {
    const r = colors[i * 3] & 0xff;
    const g = colors[i * 3 + 1] & 0xff;
    const b = colors[i * 3 + 2] & 0xff;
    // RGBA bytes in a little-endian Uint32.
    state.palette[i] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
  }
  state.topRow = pal ? TOP_ROW.pal : TOP_ROW.ntsc;
};

const postFrame = () => {
  const pixels = new Uint32Array(WIDTH * HEIGHT);
  const palette = state.palette;
  let src = state.topRow * WIDTH;
  for (let i = 0; i < pixels.length; i++) pixels[i] = palette[surface[src++] & 0xff];
  post({type: 'frame', width: WIDTH, height: HEIGHT, aspect: PIXEL_ASPECT, pixels: pixels.buffer}, [pixels.buffer]);
};

const postAudio = () => {
  if (!state.audioLength) return;
  const samples = new Float32Array(state.audioLength);
  let at = 0;
  state.audio.forEach((chunk) => {
    samples.set(chunk, at);
    at += chunk.length;
  });
  state.audio = [];
  state.audioLength = 0;
  post({type: 'audio', frequency: state.sampleRate, samples: samples.buffer}, [samples.buffer]);
};

// ---- Paddles, driving controllers, trak-balls and mice -------------------------------------------------
// What is plugged into each port (setControllers: the build says what the program reads, see generators/b7800.js controllerSetup),
// driven by the mouse over the picture (the page's 'pointer' messages), as 7800basic reads them (its std_routines.asm):
//   paddles: the capacitor of paddle A (B) of the left port charges on INPT0 (INPT1), of the right port on INPT2 (INPT3), from the moment
//     the program stops dumping it (VBLANK bit 7 off); 7800basic counts the time it takes in INTIM's 64-cycle steps (its timer starts at
//     171 and stops at 10, less 10: about 160 when charged by its first read, 0 when not charged by the end). Paddle A follows the mouse
//     across (right: charged soonest, the largest number), paddle B the mouse down. A capacitor takes POT_MIN_CYCLES at least, so the
//     first read sees it charging. Their buttons are the left port's SWCHA bits 7 and 6 (the right port's 3 and 2), held to 0: the left
//     mouse button holds paddle A's (the program's Fire), the right one paddle B's (Fire 2).
//   driving controller: a 2-bit Gray code on SWCHA bits 5 and 4 (the right port's 1 and 0), a step for each 4 pixels across;
//   trak-ball: X on bits 5 and 4 (bit 4 the way, bit 5 changing at each step), Y on bits 7 and 6 (bit 6 the way); 7800basic counts 2
//     for each step;
//   ST mouse: the 2-bit Gray codes of X (bits 5, 4) and Y (bits 7, 6); Amiga mouse: the same lines in another order.
// A trak-ball and a mouse take a step for each pixel across and each 2 lines down (a pixel is about 2 lines wide; 7800basic doubles a
// mouse's Y steps, so its Y follows the lines).
// The steps reach the lines one a read of SWCHA, and one each STEP_CYCLES at most (7800basic's loops read the lines several times in
// that time), so every step is seen: two at once would turn a 2-bit code back to where it was. And only while 7800basic reads that port:
// each of its reads of paddles, trak-balls and the mouse routine starts by setting the RIOT's timer (SETTIM64T, the only writer of
// TIM64T), the right port's before the left's, so the timer writes of a frame tell which port is being read. The left mouse button is the button of
// the driving controller and the trak-ball (the joystick's fire line, pin 6) and the mouse's left button; a mouse's right button is on
// pin 9 (INPT1 or INPT3, 0 while it is held): 7800basic reads it as the program's Fire and the left button as Fire 2.
const POT_RANGE_CYCLES = 161 * 64;
const POT_MIN_CYCLES = 100;
const STEP_CYCLES = 128;
// The +1 order of a 2-bit Gray code, as 7800basic's rotationalcompare counts it (old 00, new 10: +1).
const GRAY = [0, 2, 3, 1];
const RELATIVE = ['driving', 'trakball', 'stmouse', 'amigamouse'];
const newPort = (kind) => ({kind, keys: new Set(), x: {target: 0, at: 0, last: 0, way: 0}, y: {target: 0, at: 0, last: 0, way: 0}});
const ports = [newPort('joystick'), newPort('joystick')];
const pointer = {x: 0.5, y: 0.5, left: false, right: false};
// The ports read in turn this frame (their indexes, the right port first), the one being read (its place in that list, -1 before the
// first), and the cycle of the last timer write (writes close together are one setting).
const reading = {order: [], at: -1, lastTimer: -Infinity};
const TIMER_GAP_CYCLES = 200;
const startFrameReads = () => {
  reading.order = [1, 0].filter((index) => ports[index].kind === 'paddle' || RELATIVE.includes(ports[index].kind));
  reading.at = -1;
  reading.lastTimer = -Infinity;
};
// The paddles' capacitors: the cycle the dump stopped (null while it dumps).
const pots = {released: null};

// ---- Keypads -----------------------------------------------------------------------------------------
// A port the program reads as a keypad (setControllers' 'keypad'): its keys are the keypad bindings of the key mapping for that port, and
// the joystick bindings of that port are off (as on the 2600, see handleKey). 7800basic scans a keypad a row a frame (its keypadrowselect
// and keypadcolumnread): it drives the row low on SWCHA (the left port's bits 4 to 7 are the rows 1 2 3, 4 5 6, 7 8 9 and * 0 #, the right
// port's bits 0 to 3), and a held key of a low row pulls its column low: INPT0, INPT1 and INPT4 (the right port's INPT2, INPT3 and INPT5)
// are the left, middle and right column. What the RIOT drives on SWCHA: the program's last writes to SWCHA (its output register) and CTLSWA
// (which lines are outputs; an input line is not driven, so reads 1).
const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
const riotA = {dra: 0, ctlswa: 0};
const keypadColumnLow = (index, column) => {
  const out = (~riotA.ctlswa | riotA.dra) & 0xFF;
  const rows = index ? out & 0xF : out >> 4;
  for (let row = 0; row < 4; row++) {
    if (!(rows & (1 << row)) && ports[index].keys.has(KEYPAD_KEYS[row * 3 + column])) return true;
  }
  return false;
};

// A step of an axis toward where the mouse took it, when the last was STEP_CYCLES ago or more; its way (1 for +1) is the trak-ball's
// direction line, which changes only with a step (7800basic counts any change of the lines as a step, and starts from 0).
const stepAxis = (axis, cycle) => {
  if (axis.at === axis.target || cycle - axis.last < STEP_CYCLES) return;
  axis.way = axis.target > axis.at ? 1 : 0;
  axis.at += axis.way ? 1 : -1;
  axis.last = cycle;
};
// A port's four lines (as the left port's SWCHA bits 7 to 4, 1 when not pulled down), or null when it leaves them alone.
const portLines = (port, index, cycle) => {
  if (port.kind === 'paddle') return 0xF & ~(pointer.left ? 8 : 0) & ~(pointer.right ? 4 : 0);
  if (!RELATIVE.includes(port.kind)) return null;
  if (reading.order[reading.at] === index) {
    stepAxis(port.x, cycle);
    stepAxis(port.y, cycle);
  }
  const x = GRAY[port.x.at & 3];
  const y = GRAY[port.y.at & 3];
  switch (port.kind) {
    case 'driving':
      return 0xC | x;
    case 'trakball':
      return ((port.y.at & 1) << 3) | (port.y.way << 2) | ((port.x.at & 1) << 1) | port.x.way;
    case 'stmouse':
      return (y << 2) | x;
    default: {
      // (The Amiga mouse's lines, as 7800basic's amigatoataribits puts them back: bit 3 the X code's low bit, 2 the Y code's low bit, 1 the
      // X code's high bit, 0 the Y code's high bit.)
      return ((x & 1) << 3) | ((y & 1) << 2) | (x & 2) | ((y >> 1) & 1);
    }
  }
};
const controllerSwcha = (value) => {
  const cycle = Riot.GetCycles();
  let out = value;
  ports.forEach((port, index) => {
    const lines = portLines(port, index, cycle);
    if (lines === null) return;
    const shift = index ? 0 : 4;
    out &= ~(0xF << shift) | (lines << shift);
  });
  return out & 0xFF;
};
Memory.SetPotHook({
  vblank: (value, cycle) => {
    if (value & 0x80) pots.released = null;
    else if (pots.released === null) pots.released = cycle;
  },
  // Bit 7 of INPTn (0 to 5): whether paddle n's capacitor has charged; a mouse's pin 9 line (INPT1, INPT3: its right button, 0 while held)
  // and pin 5 (not grounded); a keypad's column (above: 0 while a held key's row is driven low); null for the others, INPTn as JS7800 has
  // it (INPT4 and INPT5, the fire buttons, but for a keypad).
  pot: (n, cycle) => {
    const index = n < 4 ? n >> 1 : n - 4;
    const port = ports[index];
    if (port.kind === 'keypad') return !keypadColumnLow(index, n < 4 ? n & 1 : 2);
    if (n >= 4) return null;
    if (/mouse/.test(port.kind)) return n & 1 ? !pointer.right : true;
    if (port.kind !== 'paddle') return null;
    if (pots.released === null) return false;
    const position = n & 1 ? pointer.y : pointer.x;
    return cycle - pots.released >= POT_MIN_CYCLES + Math.round((1 - Math.max(0, Math.min(1, position))) * POT_RANGE_CYCLES);
  },
});
// The mouse moved: the steps of the driving controllers, trak-balls and mice, and the left button (the joystick's fire line for them; a
// paddle's button is on its lines).
const handlePointer = (message) => {
  pointer.x = Number(message.x) || 0;
  pointer.y = Number(message.y) || 0;
  const buttons = Number(message.buttons) || 0;
  pointer.left = !!(buttons & 1);
  pointer.right = !!(buttons & 2);
  ports.forEach((port, index) => {
    if (!RELATIVE.includes(port.kind)) return;
    const per = port.kind === 'driving' ? 4 : 1;
    port.x.carry = (port.x.carry || 0) + (Number(message.dx) || 0) / per;
    port.y.carry = (port.y.carry || 0) + (Number(message.dy) || 0) / 2;
    const dx = Math.trunc(port.x.carry);
    const dy = Math.trunc(port.y.carry);
    port.x.carry -= dx;
    port.y.carry -= dy;
    port.x.target += dx;
    port.y.target += dy;
    state.input[INPUT.fire + PORT_OFFSET[index ? 'right' : 'left']] = pointer.left;
  });
};

// ---- AtariVox ----------------------------------------------------------------------------------------
// The program's writes to SWCHA and CTLSWA are the serial line to the speech chip and the memory's bus, and a read of SWCHA shows the chip's
// READY line on bit 1 and the memory's data line on bit 2 (see tools/js7800/build.js, which has the core call the hook); then the lines of a
// driving controller, trak-ball or mouse (above). The writes also select a keypad's row (above).
Memory.SetPortHook({
  write: (register, value, cycle) => {
    riotA[register ? 'ctlswa' : 'dra'] = value;
    if (state.atariVox) state.atariVox.write(register, value, cycle);
  },
  read: (value) => controllerSwcha(state.atariVox ? state.atariVox.read(value) : value),
  timer: (address, cycle) => {
    if (cycle - reading.lastTimer > TIMER_GAP_CYCLES) reading.at++;
    reading.lastTimer = cycle;
  },
});

// A new AtariVox for the console that has just started (the chip loads in the background; what the program sends meanwhile waits). Its
// memory is kept for as long as the worker lives.
const plugAtariVox = () => {
  // (The chip's files are the 2600 workers', in public/js.)
  const vox = createAtariVox({cyclesPerBit: ATARIVOX_CYCLES_PER_BIT, chipBase: '../js/'});
  state.atariVox = vox;
  vox.attach().then(() => {
    if (state.atariVox === vox) vox.state.chip.reset();
  }).catch((error) => console.error('JS7800 worker: ' + (error && error.message ? error.message : error)));
};

// The speech of the frame just run goes to the page as the same auxiliary audio the 2600 workers send.
const postAtariVox = () => {
  const vox = state.atariVox;
  if (!vox) return;
  vox.flush(Riot.GetCycles());
  const samples = vox.render(state.framePeriod);
  if (samples) post({type: 'auxaudio', frequency: vox.sampleRate, samples: samples.buffer}, [samples.buffer]);
};

// ---- Running -----------------------------------------------------------------------------------------
const applySwitches = () => {
  state.input[INPUT.leftDifficulty] = !state.difficultyPro.left;
  state.input[INPUT.rightDifficulty] = !state.difficultyPro.right;
};

const stop = () => {
  if (ProSystem.IsActive()) ProSystem.Close();
  state.running = false;
  state.audio = [];
  state.audioLength = 0;
};

// Loads the ROM into a fresh console and switches it on, as JS7800's startEmu does. Returns
// whether the cartridge was accepted.
const start = () => {
  stop();
  if (!state.rom || !state.poweredOn) {
    blank();
    return false;
  }
  const data = Array.from(state.rom);
  if (Cartridge.Load(data, data.length) === false || !Cartridge.IsLoaded()) {
    console.error('JS7800 worker: the cartridge was not accepted');
    blank();
    return false;
  }
  Database.Load(Cartridge.GetDigest());
  Events.fireEvent('onCartridgeLoaded', Cartridge);
  state.input.fill(false);
  applySwitches();
  state.hpIn = state.hpOut = 0;
  surface.fill(0);
  // (The console's cycle count starts again at 0: so does the AtariVox's line.)
  state.atariVox = null;
  if (state.atariVoxPlugged) plugAtariVox();
  riotA.dra = 0;
  riotA.ctlswa = 0;
  ProSystem.Reset(() => {
    state.running = true;
  });
  loadPalette();
  state.framePeriod = 1000 / (ProSystem.GetFrequency() || 60);
  state.frames = 0;
  state.crashPosted = false;
  state.accumulator = 0;
  state.lastTimestamp = null;
  return true;
};

// ---- The debug info -------------------------------------------------------------------------------
// The CPU's time in a frame, counted an instruction at a time while the debug info is on (the core's step hook, see tools/js7800/build.js),
// in the core's clocks (4 to a CPU cycle): busy is the program's work, the interrupts' too; idle the time it spends in its waits for the
// screen, the addresses the page gives (debugIdle7800: 7800basic's drawscreen and drawwait loops, from the build's symbols); the rest of
// a frame Maria holds the CPU (its DMA, counted by the core) or the CPU waits for the end of a line (WSYNC).
const frameCount = {busy: 0, idle: 0};
const stepHook = (pc, clocks) => {
  const idle = state.debugIdle;
  for (let i = 0; i < idle.length; i++) {
    if (pc >= idle[i][0] && pc < idle[i][1]) {
      frameCount.idle += clocks;
      return;
    }
  }
  frameCount.busy += clocks;
};
const applyDebug = () => ProSystem.SetCpuStepHook(state.debug ? stepHook : null);

// Registers, the program counter, the lines of a frame, the last frame's CPU cycles (all, the program's, Maria's) and the variables'
// values. Only sent while the debug info is on.
const postDebug = () => {
  if (!state.debug) return;
  const scanlines = ProSystem.GetScanlines();
  post({
    type: 'debug',
    pc: Sally.GetSallyPC().getW(),
    a: Sally.GetSallyA(), x: Sally.GetSallyX(), y: Sally.GetSallyY(), s: Sally.GetSallyS(), flags: Sally.GetSallyP(),
    scanlines,
    cpuCycles: Math.round(scanlines * ProSystem.CYCLES_PER_SCANLINE / 4),
    busyCycles: Math.round(state.frameTime.busy / 4),
    dmaCycles: Math.round(state.frameTime.dma / 4),
    frame: state.frames,
    variables: state.debugWatch.map(({name, address}) => [name, Memory.Read(address & 0xFFFF) & 0xFF]),
  });
};

// The crash, once (see the 'crash' message above). App.vue says in the build log what crashed and where (hooks/rom-7800.js).
const postCrash = () => {
  if (state.crashPosted || !Sally.IsSallyJammed()) return;
  state.crashPosted = true;
  const memory = new Uint8Array(0x10000);
  // (The RAM, the stack and the cartridge: the TIA's, MARIA's and the RIOT's registers are left at 0, a read of some changes them.)
  [[0x40, 0x100], [0x140, 0x200], [0x1800, 0x2800], [0x4000, 0x10000]].forEach(([from, to]) => {
    for (let address = from; address < to; address++) memory[address] = Memory.Read(address) & 0xFF;
  });
  post({type: 'crash', frame: state.frames, pc: Sally.GetSallyPC().getW(), s: Sally.GetSallyS(), background: Memory.Read(0x20) & 0xFF,
    memory: memory.buffer}, [memory.buffer]);
};

const stepFrame = () => {
  startFrameReads();
  frameCount.busy = 0;
  frameCount.idle = 0;
  ProSystem.ExecuteFrame(state.input);
  state.frames++;
  if (state.debug) state.frameTime = {busy: frameCount.busy, dma: ProSystem.GetDebugMariaCycles()};
  Sound.Store();
  postAtariVox();
  postCrash();
};

const runTick = (timestamp) => {
  if (!state.running || !ProSystem.IsActive()) return;
  let elapsed = state.lastTimestamp === null ? state.framePeriod : timestamp - state.lastTimestamp;
  state.lastTimestamp = timestamp;
  if (elapsed > STALL_MS || elapsed < 0) elapsed = state.framePeriod;
  state.accumulator += elapsed;
  let ran = 0;
  while (state.accumulator >= state.framePeriod - TOLERANCE && ran < MAX_FRAMES_PER_TICK) {
    state.accumulator -= state.framePeriod;
    stepFrame();
    ran++;
  }
  if (state.accumulator > state.framePeriod) state.accumulator = state.framePeriod;
  if (ran) {
    postFrame();
    postAudio();
    postDebug();
  }
};

// A key's bindings: a port's keypad bindings while it is a keypad (its keys held, by their name: '1' to '9', '*', '0', '#'), its joystick
// bindings while it is not (a key can be both, the default mapping's are).
const handleKey = (code, down) => {
  state.keyMapping.filter((entry) => entry.code === code).forEach((binding) => {
    const side = binding.port === 'right' ? 'right' : 'left';
    const port = ports[side === 'right' ? 1 : 0];
    if ((binding.kind === 'keypad') !== (port.kind === 'keypad')) return;
    if (port.kind === 'keypad') {
      if (!KEYPAD_KEYS.includes(binding.control)) return;
      if (down) port.keys.add(binding.control);
      else port.keys.delete(binding.control);
      return;
    }
    const index = INPUT[binding.control];
    if (index === undefined || index > INPUT.fire2) return;
    state.input[index + PORT_OFFSET[side]] = !!down;
  });
};

const CALLS = {
  loadRom: (bytes) => {
    state.rom = new Uint8Array(bytes);
    start();
  },
  powerOn: () => {
    state.poweredOn = true;
    start();
  },
  powerOff: () => {
    state.poweredOn = false;
    stop();
    blank();
  },
  clearRom: () => {
    state.rom = null;
    stop();
    blank();
  },
  pressReset: () => {
    state.input[INPUT.reset] = true;
  },
  releaseReset: () => {
    state.input[INPUT.reset] = false;
  },
  pressSelect: () => {
    state.input[INPUT.select] = true;
  },
  releaseSelect: () => {
    state.input[INPUT.select] = false;
  },
  pressPause: () => {
    state.input[INPUT.pause] = true;
  },
  releasePause: () => {
    state.input[INPUT.pause] = false;
  },
  // The 7800 has no color switch (its place on the console is the pause button).
  setColorMode: () => {},
  setDifficulty: (port, pro) => {
    state.difficultyPro[port === 'right' ? 'right' : 'left'] = !!pro;
    applySwitches();
  },
  // (The keypads are plugged in by setControllers, from what the build reads: see above.)
  setKeypadMode: () => {},
  setAtariVox: (enabled) => {
    state.atariVoxPlugged = !!enabled;
    if (!enabled) state.atariVox = null;
    else if (state.running && !state.atariVox) plugAtariVox();
  },
  // What is plugged into the ports: {0: kind, 1: kind} (the left and right port), each 'paddle', 'driving', 'trakball', 'stmouse',
  // 'amigamouse', 'keypad' or a joystick for anything else (see above).
  setControllers: (kinds) => {
    [0, 1].forEach((index) => {
      const kind = kinds && kinds[index];
      ports[index] = newPort(['paddle', 'keypad', ...RELATIVE].includes(kind) ? kind : 'joystick');
    });
  },
  setKeyMapping: (mapping) => {
    state.keyMapping = Array.isArray(mapping) ? mapping : [];
  },
  // The bytes at the addresses (the 7800's memory map, as the 6502 reads it: RAM, its mirrors, the cartridge), posted back
  // with the id; for a watch of a game's variables by symbol (tests/js7800/ramwatch.cjs).
  peek: (addresses, id) => {
    post({type: 'peek', id, values: (Array.isArray(addresses) ? addresses : []).map((address) => Memory.Read(address & 0xFFFF) & 0xFF)});
  },
  // For the tests: the TIA's sound registers as last written (AUDC0, AUDC1, AUDF0, AUDF1, AUDV0, AUDV1; they cannot be read by the
  // program), and the bytes the AtariVox's speech chip has been sent (the last 128).
  tiaSound: (id) => {
    post({type: 'peek', id, values: Tia.GetSoundRegisters()});
  },
  // For the tests: the 16 registers of the POKEY and of the second POKEY (at $440) as last written, 32 numbers.
  pokeySound: (id) => {
    post({type: 'peek', id, values: [...Pokey.registers.slice(0, 16), ...Pokey2.registers.slice(0, 16)].map((v) => (v === undefined ? 0 : v))});
  },
  atariVoxSent: (id) => {
    post({type: 'peek', id, values: state.atariVox ? state.atariVox.state.sent.slice() : []});
  },
};

const handle = (message) => {
  switch (message.type) {
    case 'tick':
      runTick(message.timestamp);
      post({type: 'tickDone'});
      break;
    case 'call': {
      const fn = CALLS[message.name];
      if (typeof fn !== 'function') break;
      const args = (message.args || []).map((arg) => (arg instanceof ArrayBuffer ? new Uint8Array(arg) : arg));
      fn(...args);
      break;
    }
    case 'key':
      handleKey(message.code, message.down);
      break;
    case 'pointer':
      handlePointer(message);
      break;
    case 'setting':
      if (message.name === 'debugOverlay') {
        state.debug = !!message.value;
        applyDebug();
      }
      if (message.name === 'debugWatch') state.debugWatch = Array.isArray(message.value) ? message.value : [];
      if (message.name === 'debugIdle7800') state.debugIdle = Array.isArray(message.value) ? message.value : [];
      if (message.name === 'palette7800') {
        const index = Number(message.value);
        Region.setPaletteIndex(Number.isInteger(index) && index >= 0 && index <= 6 ? index : PALETTE_DEFAULT);
        loadPalette();
      }
      break;
  }
};

self.onmessage = (event) => {
  try {
    handle(event.data);
  } catch (error) {
    console.error('JS7800 worker:', error);
    post({type: 'crashed', message: String((error && error.message) || error)});
  }
};

blank();
post({type: 'ready'});
