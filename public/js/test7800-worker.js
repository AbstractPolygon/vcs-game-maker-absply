/* test7800 worker (GPL v3, https://github.com/jetsetilly/test7800) - built by tools/test7800-wasm/build.js from tools/test7800-wasm/worker-entry.js. */
"use strict";
(() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __commonJS = (cb, mod) => function __require() {
    try {
      return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
    } catch (e) {
      throw mod = 0, e;
    }
  };

  // tools/stellerator/atarivox.js
  var require_atarivox = __commonJS({
    "tools/stellerator/atarivox.js"(exports, module) {
      "use strict";
      var CYCLES_PER_BIT = 62;
      var DEFAULT_SAMPLE_RATE = 48e3;
      var DOUBLE_CODES = /* @__PURE__ */ new Set([20, 21, 22, 23, 24, 25, 26, 28, 29, 30]);
      var LOAD_ERROR = "the AtariVox speech chip did not load";
      var EEPROM_SIZE = 32768;
      var eeprom = new Uint8Array(EEPROM_SIZE).fill(255);
      var SDA = 4;
      var SCL = 8;
      var chipPromise = null;
      var loadChip = (base = "") => {
        if (chipPromise) return chipPromise;
        chipPromise = (async () => {
          self.importScripts(base + "wasm_exec.js");
          const go2 = new self.Go();
          const { instance } = await WebAssembly.instantiateStreaming(fetch(base + "speakjet.wasm"), go2.importObject);
          go2.run(instance);
          if (!self.speakjetChip) throw new Error(LOAD_ERROR);
          return self.speakjetChip;
        })().catch((error) => {
          chipPromise = null;
          throw error;
        });
        return chipPromise;
      };
      var createAtariVox2 = ({ cyclesPerBit = CYCLES_PER_BIT, chipBase = "" } = {}) => {
        const vox = {
          chip: null,
          // The line: SWACNT bit 0 (output), the last SWCHA written, and the edges of the level with the cycle they came at.
          output: false,
          cnt: 0,
          // The output latch of SWCHA is 0 after a reset: a program that never writes it (the AtariVox programmer's guide driver, and the games that
          // use it, only switch bit 0 of SWACNT between output and input) sends a 0 on its line while the pin is an output.
          swcha: 0,
          level: 1,
          edges: [],
          // The byte being received: the cycle its start bit began, or null.
          start: null,
          consumed: 0,
          // A double code waiting for its second byte.
          pushed: null,
          ready: true,
          fraction: 0,
          quiet: true,
          // Bytes received before the chip had loaded.
          waiting: [],
          sent: [],
          // The I2C bus: the levels the program drives (a pin that is not an output is released and reads high) and what the memory drives.
          sda: 1,
          scl: 1,
          slaveSda: 1,
          // The memory as a slave: idle, recv (a byte from the program), ack (driving the acknowledge), send (a byte to the program), mack (the
          // program's acknowledge).
          i2c: "idle",
          kind: "dev",
          after: "recv",
          bits: 0,
          shift: 0,
          reading: false,
          address: 0,
          current: 0
        };
        const levelAt = (cycle) => {
          let level = 1;
          for (const edge of vox.edges) {
            if (edge.cycle > cycle) break;
            level = edge.level;
          }
          return level;
        };
        const command = (byte) => {
          if (vox.pushed !== null) {
            const code = vox.pushed;
            vox.pushed = null;
            write(code, byte);
          } else if (DOUBLE_CODES.has(byte)) {
            vox.pushed = byte;
          } else {
            write(byte, 0);
          }
        };
        const write = (code, data) => {
          vox.sent.push(code);
          if (vox.sent.length > 128) vox.sent.shift();
          if (vox.chip) {
            vox.chip.write(code, data);
            vox.ready = !vox.chip.bufferHalfFull();
          } else {
            vox.waiting.push([code, data]);
          }
        };
        const decode = (now) => {
          for (; ; ) {
            if (vox.start === null) {
              const next = vox.edges.find((edge) => edge.level === 0 && edge.cycle >= vox.consumed);
              if (!next) break;
              vox.start = next.cycle;
            }
            const stopMiddle = vox.start + cyclesPerBit * 9.5;
            if (now < stopMiddle) break;
            let byte = 0;
            for (let bit = 0; bit < 8; bit++) {
              if (levelAt(vox.start + cyclesPerBit * (1.5 + bit))) byte |= 1 << bit;
            }
            if (levelAt(vox.start + cyclesPerBit / 2) !== 0) {
              vox.consumed = vox.start + cyclesPerBit / 2;
              vox.start = null;
              continue;
            }
            const framed = levelAt(vox.start) === 0 && levelAt(stopMiddle) === 1;
            vox.consumed = vox.start + cyclesPerBit * 9;
            vox.start = null;
            if (framed) command(byte);
          }
          const keep = vox.edges.findIndex((edge) => edge.cycle > vox.consumed);
          if (keep > 1) vox.edges.splice(0, keep - 1);
          else if (keep === -1 && vox.edges.length > 1) vox.edges.splice(0, vox.edges.length - 1);
        };
        const i2cByte = () => {
          const byte = vox.shift;
          vox.shift = 0;
          vox.bits = 0;
          if (vox.kind === "dev") {
            if ((byte & 254) !== 160) {
              vox.i2c = "idle";
              return;
            }
            vox.reading = (byte & 1) === 1;
            vox.after = vox.reading ? "send" : "recv";
            vox.kind = "ahi";
          } else if (vox.kind === "ahi") {
            vox.address = byte << 8 & 32512;
            vox.kind = "alo";
            vox.after = "recv";
          } else if (vox.kind === "alo") {
            vox.address |= byte;
            vox.kind = "data";
            vox.after = "recv";
          } else {
            eeprom[vox.address] = byte;
            vox.address = (vox.address + 1) % EEPROM_SIZE;
          }
          vox.i2c = "ack";
          vox.slaveSda = 0;
        };
        const i2cLoad = () => {
          vox.current = eeprom[vox.address];
          vox.address = (vox.address + 1) % EEPROM_SIZE;
          vox.bits = 1;
          vox.slaveSda = vox.current >> 7 & 1;
          vox.i2c = "send";
        };
        const i2cLines = (sda, scl) => {
          const oldSda = vox.sda;
          const oldScl = vox.scl;
          vox.sda = sda;
          vox.scl = scl;
          if (oldScl && scl && oldSda !== sda) {
            if (!sda) {
              vox.i2c = "recv";
              vox.kind = "dev";
              vox.bits = 0;
              vox.shift = 0;
              vox.slaveSda = 1;
            } else {
              vox.i2c = "idle";
              vox.slaveSda = 1;
            }
            return;
          }
          if (!oldScl && scl) {
            if (vox.i2c === "recv") {
              vox.shift = (vox.shift << 1 | sda) & 255;
              vox.bits++;
            } else if (vox.i2c === "mack") {
              vox.acked = sda === 0;
            }
          } else if (oldScl && !scl) {
            if (vox.i2c === "recv" && vox.bits === 8) {
              i2cByte();
            } else if (vox.i2c === "ack") {
              vox.slaveSda = 1;
              vox.i2c = vox.after;
              if (vox.after === "send") i2cLoad();
            } else if (vox.i2c === "send") {
              if (vox.bits < 8) {
                vox.slaveSda = vox.current >> 7 - vox.bits & 1;
                vox.bits++;
              } else {
                vox.slaveSda = 1;
                vox.i2c = "mack";
                vox.acked = false;
              }
            } else if (vox.i2c === "mack") {
              if (vox.acked) i2cLoad();
              else vox.i2c = "idle";
            }
          }
        };
        const setLevel = (cycle) => {
          const driven = (mask) => vox.cnt & mask ? vox.swcha & mask ? 1 : 0 : 1;
          i2cLines(driven(SDA), driven(SCL));
          const level = vox.output ? vox.swcha & 1 : 1;
          if (level === vox.level) return;
          vox.level = level;
          vox.edges.push({ cycle, level });
          decode(cycle);
        };
        return {
          state: vox,
          // The program wrote SWCHA or SWACNT (register 0 or 1), at CPU cycle `cycle`.
          write: (register, value, cycle) => {
            if (register === 0) vox.swcha = value;
            else {
              vox.output = (value & 1) === 1;
              vox.cnt = value;
            }
            setLevel(cycle);
          },
          // What reading SWCHA shows: READY on bit 1.
          read: (value) => {
            const ready2 = vox.ready ? value | 2 : value & ~2;
            return vox.sda && vox.slaveSda ? ready2 | SDA : ready2 & ~SDA;
          },
          // End of a frame: bytes that finished since the last write are decoded now.
          flush: (cycle) => decode(cycle),
          attach: async () => {
            vox.chip = await loadChip(chipBase);
            vox.waiting.forEach(([code, data]) => vox.chip.write(code, data));
            vox.waiting = [];
            vox.ready = !vox.chip.bufferHalfFull();
          },
          // The speech for `milliseconds` of emulated time, as the Float32Array the page plays, or null while the chip is silent.
          render: (milliseconds) => {
            if (!vox.chip) return null;
            vox.fraction += vox.chip.sampleRate * milliseconds / 1e3;
            const count = Math.floor(vox.fraction);
            vox.fraction -= count;
            if (count <= 0) return null;
            const bytes = vox.chip.render(count);
            vox.ready = !vox.chip.bufferHalfFull();
            const speaking = vox.chip.speaking();
            if (!speaking && vox.quiet) return null;
            vox.quiet = !speaking;
            return new Float32Array(bytes.buffer, bytes.byteOffset, count);
          },
          // The samples a second of what render() gives (the chip's rate; render() gives nothing before the chip has loaded).
          get sampleRate() {
            return vox.chip ? vox.chip.sampleRate : DEFAULT_SAMPLE_RATE;
          }
        };
      };
      module.exports = { createAtariVox: createAtariVox2 };
    }
  });

  // tools/test7800-wasm/worker-entry.js
  var { createAtariVox } = require_atarivox();
  importScripts("wasm_exec.js");
  var WIDTH = 320;
  var HEIGHT = 240;
  var PIXEL_ASPECT = 0.91;
  var TOLERANCE = 3;
  var MAX_FRAMES_PER_TICK = 2;
  var STALL_MS = 100;
  var MAPPERS = ["AUTO", "A78", "ELF", "SN", "EAGLE"];
  var ATARIVOX_CYCLES_PER_BIT = 17897725e-1 / 19200;
  var KEYPAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
  var state = {
    rom: null,
    poweredOn: true,
    running: false,
    mapper: "AUTO",
    bios: false,
    keyMapping: [],
    difficultyPro: { left: true, right: true },
    // What setControllers plugged into each port ('keypad' and the others, see tools/test7800-wasm/controllers.go).
    controllers: ["", ""],
    // The AtariVox: whether one is plugged into the right port, and the one of the console that runs (its chip and memory).
    atariVoxPlugged: false,
    atariVox: null,
    // The debug info: whether it is on, the variables it shows ([{name, address}]) and the program's waits for the screen
    // ([[from, to]], addresses).
    debug: false,
    debugWatch: [],
    debugIdle: [],
    framePeriod: 1e3 / 60,
    accumulator: 0,
    lastTimestamp: null
  };
  var post = (message, transfer) => self.postMessage(message, transfer || []);
  var blank = () => post({ type: "blank", width: WIDTH, height: HEIGHT, aspect: PIXEL_ASPECT });
  self.t78PostFrame = (width, height, pixels) => {
    post({ type: "frame", width, height, aspect: PIXEL_ASPECT, pixels: pixels.buffer }, [pixels.buffer]);
  };
  self.t78PostAudio = (frequency, bytes) => {
    post({ type: "audio", frequency, samples: bytes.buffer }, [bytes.buffer]);
  };
  self.t78PostCrash = (frame, pc, s, background, memory) => {
    post({ type: "crash", frame, pc, s, background, memory: memory.buffer }, [memory.buffer]);
  };
  self.t78Crashed = (message) => {
    post({ type: "crashed", message });
  };
  var input = (port, action, down) => self.test7800.input(port, action, !!down);
  self.t78VoxWrite = (register, value, cycle) => {
    const vox = state.atariVox;
    if (!vox) return 15;
    vox.write(register, value, cycle);
    return vox.read(255) & 15;
  };
  self.t78VoxRead = () => state.atariVox ? state.atariVox.read(255) & 15 : 15;
  var plugAtariVox = () => {
    const vox = createAtariVox({ cyclesPerBit: ATARIVOX_CYCLES_PER_BIT });
    state.atariVox = vox;
    vox.attach().then(() => {
      if (state.atariVox === vox) vox.state.chip.reset();
    }).catch((error) => console.error("test7800 worker: " + (error && error.message ? error.message : error)));
  };
  var postAtariVox = () => {
    const vox = state.atariVox;
    const cycle = self.test7800.cycle();
    if (!vox || cycle < 0) return;
    vox.flush(cycle);
    const samples = vox.render(state.framePeriod);
    if (samples) post({ type: "auxaudio", frequency: vox.sampleRate, samples: samples.buffer }, [samples.buffer]);
  };
  var applySwitches = () => {
    input("panel", "leftPro", state.difficultyPro.left);
    input("panel", "rightPro", state.difficultyPro.right);
  };
  var stop = () => {
    state.running = false;
    if (self.test7800) self.test7800.clear();
  };
  var start = () => {
    stop();
    if (!state.rom || !state.poweredOn) {
      blank();
      return;
    }
    state.atariVox = null;
    if (state.atariVoxPlugged) plugAtariVox();
    const error = self.test7800.load(state.rom, state.mapper, state.bios);
    if (error) {
      console.error("test7800 worker: the cartridge was not accepted: " + error);
      post({ type: "loadError", message: error });
      blank();
      return;
    }
    const header = state.rom.length > 64 && String.fromCharCode(...state.rom.slice(1, 10)) === "ATARI7800";
    state.framePeriod = header && state.rom[57] & 1 ? 20 : 1e3 / 60;
    applyDebug();
    applySwitches();
    state.accumulator = 0;
    state.lastTimestamp = null;
    state.running = true;
  };
  var runTick = (timestamp) => {
    if (!state.running) return;
    let elapsed = state.lastTimestamp === null ? state.framePeriod : timestamp - state.lastTimestamp;
    state.lastTimestamp = timestamp;
    if (elapsed > STALL_MS || elapsed < 0) elapsed = state.framePeriod;
    state.accumulator += elapsed;
    let ran = 0;
    while (state.accumulator >= state.framePeriod - TOLERANCE && ran < MAX_FRAMES_PER_TICK) {
      state.accumulator -= state.framePeriod;
      ran++;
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
  var applyDebug = () => {
    if (self.test7800) self.test7800.setDebug(state.debug, state.debugIdle.flat());
  };
  var postDebug = () => {
    if (!state.debug) return;
    const info = self.test7800.debugInfo();
    if (!info) return;
    const values = state.debugWatch.length ? Array.from(self.test7800.peek(state.debugWatch.map(({ address }) => address & 65535))) : [];
    post({ type: "debug", ...info, variables: state.debugWatch.map(({ name }, i) => [name, values[i]]) });
  };
  var STICK_CONTROLS = ["up", "down", "left", "right", "fire", "fire2"];
  var handleKey = (code, down) => {
    if (!state.running) return;
    state.keyMapping.filter((entry) => entry.code === code).forEach((binding) => {
      const side = binding.port === "right" ? "right" : "left";
      const index = side === "right" ? 1 : 0;
      const keypad = state.controllers[index] === "keypad";
      if (binding.kind === "keypad" !== keypad) return;
      if (keypad) {
        if (KEYPAD_KEYS.includes(binding.control)) self.test7800.keypad(index, binding.control, !!down);
        return;
      }
      if (STICK_CONTROLS.includes(binding.control)) input(side, binding.control, down);
    });
  };
  var CALLS = {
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
    pressReset: () => state.running && input("panel", "reset", true),
    releaseReset: () => state.running && input("panel", "reset", false),
    pressSelect: () => state.running && input("panel", "select", true),
    releaseSelect: () => state.running && input("panel", "select", false),
    pressPause: () => state.running && input("panel", "pause", true),
    releasePause: () => state.running && input("panel", "pause", false),
    // The 7800 has no color switch (its place on the console is the pause button).
    setColorMode: () => {
    },
    setDifficulty: (port, pro) => {
      state.difficultyPro[port === "right" ? "right" : "left"] = !!pro;
      if (state.running) applySwitches();
    },
    // (The keypads are plugged in by setControllers, from what the build reads.)
    setKeypadMode: () => {
    },
    setAtariVox: (enabled) => {
      state.atariVoxPlugged = !!enabled;
      if (!enabled) state.atariVox = null;
      else if (state.running && !state.atariVox) plugAtariVox();
      self.test7800.setAtariVox(!!enabled);
    },
    // What is plugged into the ports: {0: kind, 1: kind} (the left and right port), each 'paddle', 'driving', 'trakball', 'stmouse',
    // 'amigamouse', 'keypad' or a joystick for anything else. A joystick port keeps what test7800 plugged in from the .a78 header.
    setControllers: (kinds) => {
      state.controllers = [0, 1].map((index) => String(kinds && kinds[index] || ""));
      self.test7800.setControllers(...state.controllers);
    },
    setKeyMapping: (mapping) => {
      state.keyMapping = Array.isArray(mapping) ? mapping : [];
    },
    // The bytes at the addresses, as the CPU sees them, posted back with the id (tests/test7800/ramwatch.cjs).
    peek: (addresses, id) => {
      const list = (Array.isArray(addresses) ? addresses : []).map((address) => address & 65535);
      post({ type: "peek", id, values: state.running ? Array.from(self.test7800.peek(list)) : list.map(() => 0) });
    },
    // For the tests: the bytes the AtariVox's speech chip has been sent (the last 128), as the JS7800 worker's call.
    atariVoxSent: (id) => {
      post({ type: "peek", id, values: state.atariVox ? state.atariVox.state.sent.slice() : [] });
    }
  };
  var handle = (message) => {
    switch (message.type) {
      case "tick":
        runTick(message.timestamp);
        post({ type: "tickDone" });
        break;
      case "call": {
        const fn = CALLS[message.name];
        if (typeof fn !== "function") break;
        const args = (message.args || []).map((arg) => arg instanceof ArrayBuffer ? new Uint8Array(arg) : arg);
        fn(...args);
        break;
      }
      case "key":
        handleKey(message.code, message.down);
        break;
      case "pointer":
        self.test7800.pointer(
          Number(message.x) || 0,
          Number(message.y) || 0,
          Number(message.dx) || 0,
          Number(message.dy) || 0,
          Number(message.buttons) || 0
        );
        break;
      case "setting":
        if (message.name === "debugOverlay") {
          state.debug = !!message.value;
          applyDebug();
        }
        if (message.name === "debugWatch") state.debugWatch = Array.isArray(message.value) ? message.value : [];
        if (message.name === "debugIdle7800") {
          state.debugIdle = Array.isArray(message.value) ? message.value : [];
          applyDebug();
        }
        if (message.name === "mapper7800") {
          const mapper = MAPPERS.includes(message.value) ? message.value : "AUTO";
          if (mapper !== state.mapper) {
            state.mapper = mapper;
            if (state.rom) start();
          }
        }
        if (message.name === "bios7800" && !!message.value !== state.bios) {
          state.bios = !!message.value;
          if (state.rom) start();
        }
        break;
    }
  };
  var queued = [];
  var ready = false;
  self.onmessage = (event) => {
    if (!ready) {
      queued.push(event.data);
      return;
    }
    try {
      handle(event.data);
    } catch (error) {
      console.error("test7800 worker:", error);
      post({ type: "crashed", message: String(error && error.message || error) });
    }
  };
  self.t78Ready = () => {
    ready = true;
    blank();
    post({ type: "ready" });
    queued.splice(0).forEach((message) => self.onmessage({ data: message }));
  };
  var go = new Go();
  fetch("test7800.wasm").then((response) => response.arrayBuffer()).then((bytes) => WebAssembly.instantiate(bytes, go.importObject)).then((result) => go.run(result.instance)).then(() => post({ type: "exited" })).catch((error) => {
    console.error("test7800-wasm failed:", error);
    post({ type: "crashed", message: String(error && error.message || error) });
  });
})();
