'use strict';

// The preview emulator's second Atari 7800 backend: test7800 (https://github.com/jetsetilly/test7800, GPL v3), a WebAssembly build
// (tools/test7800-wasm) run off the page's main thread. Built into public/js/test7800-worker.js by tools/test7800-wasm/build.js
// (npm run build:test7800), with the AtariVox (tools/stellerator/atarivox.js). It speaks the same messages as the JS7800 worker
// (public/js7800/js7800-worker.js, see tools/js7800/worker-entry.js), so the page (public/index.html) drives it the same way:
//
//   in:  {type: 'tick', timestamp}          one per display refresh; runs the frames that are due
//        {type: 'call', name, args}         loadRom, powerOn, pressReset ... (see CALLS below)
//        {type: 'key', code, down}          a keyboard press or release, mapped by setKeyMapping (a keypad's keys while
//                                           setControllers has plugged one into that port, its joystick's the rest of the time)
//        {type: 'setting', name, value}     mapper7800: test7800's cartridge type ('AUTO' from the .a78 header, 'A78', 'ELF', 'SN',
//                                           'EAGLE'); bios7800: run the console's BIOS first. A change starts the ROM again.
//                                           debugOverlay, debugWatch and debugIdle7800: the debug info (see postDebug below)
//        {type: 'pointer', x, y, dx, dy, buttons}   the mouse over the picture, which drives the paddles, driving controllers,
//                                           trak-balls and mice setControllers plugs in (as the JS7800 worker's)
//   out: {type: 'ready'}, {type: 'tickDone'}, {type: 'blank', width, height, aspect},
//        {type: 'frame', width, height, aspect, pixels}   RGBA, 320 pixels wide
//        {type: 'audio', frequency, samples}              mono float32 in -1..1
//        {type: 'peek', id, values}                       the bytes a peek call asked for
//        {type: 'crash', frame, pc, s, background, memory}  once, the first frame the CPU is jammed (as the JS7800 worker's)
//        {type: 'loadError', message}                     test7800 did not take the ROM (the page puts it in the build log)
//        {type: 'debug', pc, a, x, y, s, flags, scanlines, cpuCycles, busyCycles, dmaCycles, frame, variables}
//                                                         the debug info, after the frames of a tick while it is on
//        {type: 'auxaudio', frequency, samples}           the AtariVox's speech, as the other workers send it

const {createAtariVox} = require('../stellerator/atarivox');

importScripts('wasm_exec.js');

const WIDTH = 320;
const HEIGHT = 240;
// A 7800 pixel (320 to a line) is half a TIA color clock: one NTSC pixel, 0.91 as wide as tall.
const PIXEL_ASPECT = 0.91;
const TOLERANCE = 3;
const MAX_FRAMES_PER_TICK = 2;
const STALL_MS = 100;
const MAPPERS = ['AUTO', 'A78', 'ELF', 'SN', 'EAGLE'];
// A bit at 19200 baud in the CPU cycles the controllers' clock counts (1.79 MHz, as the JS7800 worker has it).
const ATARIVOX_CYCLES_PER_BIT = 1789772.5 / 19200;
const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

const state = {
  rom: null,
  poweredOn: true,
  running: false,
  mapper: 'AUTO',
  bios: false,
  keyMapping: [],
  difficultyPro: {left: true, right: true},
  // What setControllers plugged into each port ('keypad' and the others, see tools/test7800-wasm/controllers.go).
  controllers: ['', ''],
  // The AtariVox: whether one is plugged into the right port, and the one of the console that runs (its chip and memory).
  atariVoxPlugged: false,
  atariVox: null,
  // The debug info: whether it is on, the variables it shows ([{name, address}]) and the program's waits for the screen
  // ([[from, to]], addresses).
  debug: false,
  debugWatch: [],
  debugIdle: [],
  framePeriod: 1000 / 60,
  accumulator: 0,
  lastTimestamp: null,
};

const post = (message, transfer) => self.postMessage(message, transfer || []);
const blank = () => post({type: 'blank', width: WIDTH, height: HEIGHT, aspect: PIXEL_ASPECT});

// The Go program's calls back (see tools/test7800-wasm/main.go).
self.t78PostFrame = (width, height, pixels) => {
  post({type: 'frame', width, height, aspect: PIXEL_ASPECT, pixels: pixels.buffer}, [pixels.buffer]);
};
self.t78PostAudio = (frequency, bytes) => {
  post({type: 'audio', frequency, samples: bytes.buffer}, [bytes.buffer]);
};
self.t78PostCrash = (frame, pc, s, background, memory) => {
  post({type: 'crash', frame, pc, s, background, memory: memory.buffer}, [memory.buffer]);
};
self.t78Crashed = (message) => {
  post({type: 'crashed', message});
};

const input = (port, action, down) => self.test7800.input(port, action, !!down);

// ---- AtariVox ----------------------------------------------------------------------------------------
// The program's writes to SWCHA and CTLSWA come from the Go side with their cycle (see controllers.go), and it takes back what the
// AtariVox drives on the right port's lines (SWCHA bits 3 to 0): READY on bit 1, the memory's data line on bit 2.
self.t78VoxWrite = (register, value, cycle) => {
  const vox = state.atariVox;
  if (!vox) return 0x0F;
  vox.write(register, value, cycle);
  return vox.read(0xFF) & 0x0F;
};
self.t78VoxRead = () => (state.atariVox ? state.atariVox.read(0xFF) & 0x0F : 0x0F);

// A new AtariVox for the console that has just started (the chip loads in the background; what the program sends meanwhile waits). Its
// memory is kept for as long as the worker lives.
const plugAtariVox = () => {
  const vox = createAtariVox({cyclesPerBit: ATARIVOX_CYCLES_PER_BIT});
  state.atariVox = vox;
  vox.attach().then(() => {
    if (state.atariVox === vox) vox.state.chip.reset();
  }).catch((error) => console.error('test7800 worker: ' + (error && error.message ? error.message : error)));
};

// The speech of the frame just run goes to the page as the same auxiliary audio the other workers send.
const postAtariVox = () => {
  const vox = state.atariVox;
  const cycle = self.test7800.cycle();
  if (!vox || cycle < 0) return;
  vox.flush(cycle);
  const samples = vox.render(state.framePeriod);
  if (samples) post({type: 'auxaudio', frequency: vox.sampleRate, samples: samples.buffer}, [samples.buffer]);
};

const applySwitches = () => {
  input('panel', 'leftPro', state.difficultyPro.left);
  input('panel', 'rightPro', state.difficultyPro.right);
};

const stop = () => {
  state.running = false;
  if (self.test7800) self.test7800.clear();
};

// A fresh console with the ROM, switched on. The .a78 header says whether the ROM is a PAL one (50 frames a second).
const start = () => {
  stop();
  if (!state.rom || !state.poweredOn) {
    blank();
    return;
  }
  // (The console's clock starts again at 0: so does the AtariVox's line.)
  state.atariVox = null;
  if (state.atariVoxPlugged) plugAtariVox();
  const error = self.test7800.load(state.rom, state.mapper, state.bios);
  if (error) {
    console.error('test7800 worker: the cartridge was not accepted: ' + error);
    post({type: 'loadError', message: error});
    blank();
    return;
  }
  const header = state.rom.length > 0x40 && String.fromCharCode(...state.rom.slice(1, 10)) === 'ATARI7800';
  state.framePeriod = header && (state.rom[0x39] & 1) ? 20 : 1000 / 60;
  applyDebug();
  applySwitches();
  state.accumulator = 0;
  state.lastTimestamp = null;
  state.running = true;
};

const runTick = (timestamp) => {
  if (!state.running) return;
  let elapsed = state.lastTimestamp === null ? state.framePeriod : timestamp - state.lastTimestamp;
  state.lastTimestamp = timestamp;
  if (elapsed > STALL_MS || elapsed < 0) elapsed = state.framePeriod;
  state.accumulator += elapsed;
  let ran = 0;
  while (state.accumulator >= state.framePeriod - TOLERANCE && ran < MAX_FRAMES_PER_TICK) {
    state.accumulator -= state.framePeriod;
    ran++;
    // Only the last frame of a tick is drawn; the ones before it still make their sound.
    self.test7800.stepFrame(ran === MAX_FRAMES_PER_TICK || state.accumulator < state.framePeriod - TOLERANCE);
    postAtariVox();
    if (!self.test7800.isRunning()) {
      state.running = false;
      break;
    }
  }
  if (state.accumulator > state.framePeriod) state.accumulator = state.framePeriod;
  if (ran && state.running) postDebug();
};

// ---- The debug info -------------------------------------------------------------------------------
// test7800 counts the CPU's time a frame while it is on (tools/test7800-wasm/main.go): the program's work, the interrupts' too, but
// for the time it spends in its waits for the screen; the rest of a frame MARIA holds the CPU (its DMA) or the CPU waits for the end
// of a line (WSYNC).
const applyDebug = () => {
  if (self.test7800) self.test7800.setDebug(state.debug, state.debugIdle.flat());
};

// Registers, the program counter, the lines of a frame, the last frame's CPU cycles (all, the program's, MARIA's) and the
// variables' values, as the JS7800 worker sends them. Only sent while the debug info is on.
const postDebug = () => {
  if (!state.debug) return;
  const info = self.test7800.debugInfo();
  if (!info) return;
  const values = state.debugWatch.length ? Array.from(self.test7800.peek(state.debugWatch.map(({address}) => address & 0xFFFF))) : [];
  post({type: 'debug', ...info, variables: state.debugWatch.map(({name}, i) => [name, values[i]])});
};

// A key's bindings: a port's keypad bindings while it is a keypad (its keys held, by their name: '1' to '9', '*', '0', '#'), its joystick
// bindings while it is not (a key can be both, the default mapping's are), as the JS7800 worker has them.
const STICK_CONTROLS = ['up', 'down', 'left', 'right', 'fire', 'fire2'];
const handleKey = (code, down) => {
  if (!state.running) return;
  state.keyMapping.filter((entry) => entry.code === code).forEach((binding) => {
    const side = binding.port === 'right' ? 'right' : 'left';
    const index = side === 'right' ? 1 : 0;
    const keypad = state.controllers[index] === 'keypad';
    if ((binding.kind === 'keypad') !== keypad) return;
    if (keypad) {
      if (KEYPAD_KEYS.includes(binding.control)) self.test7800.keypad(index, binding.control, !!down);
      return;
    }
    if (STICK_CONTROLS.includes(binding.control)) input(side, binding.control, down);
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
  pressReset: () => state.running && input('panel', 'reset', true),
  releaseReset: () => state.running && input('panel', 'reset', false),
  pressSelect: () => state.running && input('panel', 'select', true),
  releaseSelect: () => state.running && input('panel', 'select', false),
  pressPause: () => state.running && input('panel', 'pause', true),
  releasePause: () => state.running && input('panel', 'pause', false),
  // The 7800 has no color switch (its place on the console is the pause button).
  setColorMode: () => {},
  setDifficulty: (port, pro) => {
    state.difficultyPro[port === 'right' ? 'right' : 'left'] = !!pro;
    if (state.running) applySwitches();
  },
  // (The keypads are plugged in by setControllers, from what the build reads.)
  setKeypadMode: () => {},
  setAtariVox: (enabled) => {
    state.atariVoxPlugged = !!enabled;
    if (!enabled) state.atariVox = null;
    else if (state.running && !state.atariVox) plugAtariVox();
    self.test7800.setAtariVox(!!enabled);
  },
  // What is plugged into the ports: {0: kind, 1: kind} (the left and right port), each 'paddle', 'driving', 'trakball', 'stmouse',
  // 'amigamouse', 'keypad' or a joystick for anything else. A joystick port keeps what test7800 plugged in from the .a78 header.
  setControllers: (kinds) => {
    state.controllers = [0, 1].map((index) => String((kinds && kinds[index]) || ''));
    self.test7800.setControllers(...state.controllers);
  },
  setKeyMapping: (mapping) => {
    state.keyMapping = Array.isArray(mapping) ? mapping : [];
  },
  // The bytes at the addresses, as the CPU sees them, posted back with the id (tests/test7800/ramwatch.cjs).
  peek: (addresses, id) => {
    const list = (Array.isArray(addresses) ? addresses : []).map((address) => address & 0xFFFF);
    post({type: 'peek', id, values: state.running ? Array.from(self.test7800.peek(list)) : list.map(() => 0)});
  },
  // For the tests: the bytes the AtariVox's speech chip has been sent (the last 128), as the JS7800 worker's call.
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
      self.test7800.pointer(Number(message.x) || 0, Number(message.y) || 0, Number(message.dx) || 0, Number(message.dy) || 0,
          Number(message.buttons) || 0);
      break;
    case 'setting':
      if (message.name === 'debugOverlay') {
        state.debug = !!message.value;
        applyDebug();
      }
      if (message.name === 'debugWatch') state.debugWatch = Array.isArray(message.value) ? message.value : [];
      if (message.name === 'debugIdle7800') {
        state.debugIdle = Array.isArray(message.value) ? message.value : [];
        applyDebug();
      }
      if (message.name === 'mapper7800') {
        const mapper = MAPPERS.includes(message.value) ? message.value : 'AUTO';
        if (mapper !== state.mapper) {
          state.mapper = mapper;
          if (state.rom) start();
        }
      }
      if (message.name === 'bios7800' && !!message.value !== state.bios) {
        state.bios = !!message.value;
        if (state.rom) start();
      }
      break;
  }
};

// Messages that arrive while the WebAssembly module is still loading wait here.
const queued = [];
let ready = false;
self.onmessage = (event) => {
  if (!ready) {
    queued.push(event.data);
    return;
  }
  try {
    handle(event.data);
  } catch (error) {
    console.error('test7800 worker:', error);
    post({type: 'crashed', message: String((error && error.message) || error)});
  }
};

self.t78Ready = () => {
  ready = true;
  blank();
  post({type: 'ready'});
  queued.splice(0).forEach((message) => self.onmessage({data: message}));
};

const go = new Go();
fetch('test7800.wasm')
    .then((response) => response.arrayBuffer())
    .then((bytes) => WebAssembly.instantiate(bytes, go.importObject))
    .then((result) => go.run(result.instance))
    .then(() => post({type: 'exited'}))
    .catch((error) => {
      console.error('test7800-wasm failed:', error);
      post({type: 'crashed', message: String((error && error.message) || error)});
    });
