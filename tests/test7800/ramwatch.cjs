// The variables of a 7800 game in the second 7800 emulator (test7800): runs public/js/test7800-worker.js in Node, loads the .a78 and
// asks the worker for the bytes (its peek call) after every frame, as tests/js7800/ramwatch.cjs does for JS7800.
//
//   node tests/test7800/ramwatch.cjs rom.a78 rom.sym name[,name...] [from] [to] [every]
//
// rom.sym is DASM's symbol file of the build; a name is a symbol, a symbol+offset (lst+3) or a hex address ($2200). Prints a line for each
// frame from `from` to `to` (1 and 60) whose number is a multiple of `every` (1): the frame and the values in decimal (HEX=1: hex).
// INPUT presses and lets go of controls at frames: "frame:control:down|up,..." with up, down, left, right, fire, fire2 of the left
// joystick (r.up ... of the right one) and the console's reset, select and pause, e.g. INPUT=30:fire:down,32:fire:up; and the keys of a
// keypad, k0.1 to k0.9, k0.*, k0.0, k0.# for the left port's (k1. for the right one's): they play while the port is a keypad
// (CONTROLLERS=0:keypad).
// AVOX=1 plugs an AtariVox into the right port and prints at the end the bytes its speech chip was sent (the chip loads in Node too).
// MAPPER sets the cartridge type (AUTO, A78, ELF, SN, EAGLE), BIOS=1 runs the console's BIOS first.
// CONTROLLERS plugs paddles, driving controllers, trak-balls or mice in (the worker's setControllers): "port:kind,...", e.g.
// CONTROLLERS=0:paddle,1:stmouse. POINTER moves the mouse over the picture at frames (the page's pointer message):
// "frame:x:y:dx:dy:buttons,..." with x and y 0 to 1, dx in pixels (160 across), dy in lines, buttons 1 the left held, 2 the right, 3 both
// (as tests/js7800/ramwatch.cjs has them).
// DEBUG=1 turns the debug info on and prints, for each frame printed, the worker's debug message (IDLE=from-to,... in hex: the waits for
// the screen, e.g. the build's drawscreen loop).
// FRAMES=1 also prints, for each frame printed, the picture's size and how many of its pixels are not black; SOUND=1 how many audio
// samples came and the loudest.
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const [romPath, symPath, namesArg, fromArg, toArg, everyArg] = process.argv.slice(2);
if (!romPath || !symPath || !namesArg) {
  console.log('usage: node tests/test7800/ramwatch.cjs rom.a78 rom.sym name[,name...] [from] [to] [every]');
  process.exit(1);
}
const from = Number(fromArg || 1);
const to = Number(toArg || 60);
const every = Number(everyArg || 1);
const hex = !!process.env.HEX;

const symbols = new Map();
fs.readFileSync(symPath, 'utf8').split(/\r?\n/).forEach((line) => {
  const m = /^(\S+)\s+([0-9a-fA-F]{4})\b/.exec(line);
  if (m) symbols.set(m[1], parseInt(m[2], 16));
});
const addressOf = (name) => {
  if (/^\$[0-9a-fA-F]+$/.test(name)) return parseInt(name.slice(1), 16);
  const m = /^([^+]+)(?:\+(\d+))?$/.exec(name);
  if (!m || !symbols.has(m[1])) throw new Error('no symbol ' + name);
  return symbols.get(m[1]) + Number(m[2] || 0);
};
const names = namesArg.split(',').filter(Boolean);
const addresses = names.map(addressOf);

const publicJs = path.join(__dirname, '..', '..', 'public', 'js');
const out = [];
globalThis.self = globalThis;
globalThis.postMessage = (m) => out.push(m);
globalThis.importScripts = (file) => vm.runInThisContext(fs.readFileSync(path.join(publicJs, file), 'utf8'), {filename: file});
const realFetch = globalThis.fetch;
globalThis.fetch = (url) => (String(url).endsWith('.wasm') ?
  Promise.resolve(new Response(fs.readFileSync(path.join(publicJs, String(url))), {headers: {'content-type': 'application/wasm'}})) :
  realFetch(url));
vm.runInThisContext(fs.readFileSync(path.join(publicJs, 'test7800-worker.js'), 'utf8'), {filename: 'test7800-worker.js'});
const send = (data) => globalThis.onmessage({data});

const inputs = (process.env.INPUT || '').split(',').filter(Boolean).map((entry) => {
  const [frame, control, how] = entry.split(':');
  return {frame: Number(frame), control, down: how !== 'up'};
});
const PANEL = {reset: 'Reset', select: 'Select', pause: 'Pause'};
const press = ({control, down}) => {
  if (PANEL[control]) {
    send({type: 'call', name: (down ? 'press' : 'release') + PANEL[control], args: []});
    return;
  }
  const right = control.startsWith('r.');
  send({type: 'key', code: 'T78' + control, down});
  return right;
};

// PNG=file.png@frame writes that frame's picture (RGBA, as the worker posts it).
const writePng = (file, width, height, rgba) => {
  const zlib = require('zlib');
  const crcTable = Array.from({length: 256}, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
    for (let x = 0; x < width; x++) raw[y * (width * 4 + 1) + 1 + x * 4 + 3] = 255;
  }
  fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
};

const waitReady = () => new Promise((resolve, reject) => {
  const started = Date.now();
  const poll = () => {
    if (out.some((m) => m.type === 'ready')) return resolve();
    const crashed = out.find((m) => m.type === 'crashed' || m.type === 'exited');
    if (crashed) return reject(new Error('worker ' + crashed.type + ': ' + crashed.message));
    if (Date.now() - started > 30000) return reject(new Error('the worker did not start'));
    setTimeout(poll, 20);
  };
  poll();
});

(async () => {
  await waitReady();
  // Each control bound to a key named after it, on its port.
  const controls = ['up', 'down', 'left', 'right', 'fire', 'fire2'];
  send({type: 'call', name: 'setKeyMapping', args: [[...controls.map((control) => ({code: 'T78' + control, port: 'left', kind: 'joystick', control})),
    ...controls.map((control) => ({code: 'T78r.' + control, port: 'right', kind: 'joystick', control})),
    ...['0', '1'].flatMap((pad) => [...'123456789*0#'].map((control) =>
      ({code: `T78k${pad}.${control}`, port: pad === '1' ? 'right' : 'left', kind: 'keypad', control})))]]});
  if (process.env.AVOX) send({type: 'call', name: 'setAtariVox', args: [true]});
  if (process.env.MAPPER) send({type: 'setting', name: 'mapper7800', value: process.env.MAPPER});
  if (process.env.BIOS) send({type: 'setting', name: 'bios7800', value: true});
  if (process.env.CONTROLLERS) {
    const kinds = {};
    process.env.CONTROLLERS.split(',').forEach((item) => {
      const [port, kind] = item.split(':');
      kinds[port] = kind;
    });
    send({type: 'call', name: 'setControllers', args: [kinds]});
  }
  const pointerAt = new Map();
  (process.env.POINTER || '').split(',').filter(Boolean).forEach((item) => {
    const [frame, x, y, dx, dy, buttons] = item.split(':').map(Number);
    pointerAt.set(frame, {type: 'pointer', x, y, dx, dy, buttons});
  });
  if (process.env.DEBUG) {
    send({type: 'setting', name: 'debugOverlay', value: true});
    send({type: 'setting', name: 'debugWatch', value: names.map((name, i) => ({name, address: addresses[i]}))});
    send({type: 'setting', name: 'debugIdle7800', value: (process.env.IDLE || '').split(',').filter(Boolean)
        .map((range) => range.split('-').map((a) => parseInt(a, 16)))});
  }
  const rom = fs.readFileSync(romPath);
  send({type: 'call', name: 'loadRom', args: [rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.length)]});
  const loadError = out.find((m) => m.type === 'loadError');
  if (loadError) {
    console.log('load error: ' + loadError.message);
    process.exit(2);
  }
  const period = rom[0x39] & 1 ? 20 : 1000 / 60;
  let timestamp = 0;
  for (let frame = 1; frame <= to; frame++) {
    inputs.filter((i) => i.frame === frame).forEach(press);
    if (pointerAt.has(frame)) send(pointerAt.get(frame));
    out.length = 0;
    timestamp += period;
    send({type: 'tick', timestamp});
    if (frame < from || frame % every) continue;
    send({type: 'call', name: 'peek', args: [addresses, frame]});
    const peek = out.find((m) => m.type === 'peek');
    const values = peek ? peek.values.map((v) => (hex ? v.toString(16).padStart(2, '0') : String(v))) : [];
    let line = frame + ' ' + names.map((name, i) => name + '=' + values[i]).join(' ');
    if (process.env.FRAMES) {
      const f = out.find((m) => m.type === 'frame');
      if (f) {
        const px = new Uint32Array(f.pixels);
        let lit = 0;
        for (let i = 0; i < px.length; i++) if ((px[i] & 0xffffff) !== 0) lit++;
        line += ` frame=${f.width}x${f.height} lit=${lit}`;
      } else line += ' frame=none';
    }
    if (process.env.SOUND) {
      const chunks = out.filter((m) => m.type === 'audio');
      let count = 0;
      let peak = 0;
      chunks.forEach((m) => {
        const s = new Float32Array(m.samples);
        count += s.length;
        s.forEach((v) => {
          peak = Math.max(peak, Math.abs(v));
        });
      });
      line += ` samples=${count} peak=${peak.toFixed(3)}` + (chunks[0] ? ` rate=${chunks[0].frequency}` : '');
    }
    if (process.env.PNG && Number(process.env.PNG.split('@')[1]) === frame) {
      const f = out.find((m) => m.type === 'frame');
      if (f) writePng(process.env.PNG.split('@')[0], f.width, f.height, new Uint8Array(f.pixels));
    }
    if (process.env.DEBUG) {
      const d = out.find((m) => m.type === 'debug');
      line += d ? ` debug pc=${d.pc.toString(16)} a=${d.a} x=${d.x} y=${d.y} s=${d.s.toString(16)} p=${d.flags.toString(16)} lines=${d.scanlines}` +
        ` cpu=${d.cpuCycles} busy=${d.busyCycles} dma=${d.dmaCycles} frame=${d.frame} vars=${JSON.stringify(d.variables)}` : ' debug=none';
    }
    const crash = out.find((m) => m.type === 'crash');
    if (crash) line += ` CRASH pc=${crash.pc.toString(16)}`;
    console.log(line);
  }
  if (process.env.AVOX) {
    out.length = 0;
    send({type: 'call', name: 'atariVoxSent', args: ['avox']});
    const sent = out.find((m) => m.type === 'peek');
    console.log('AtariVox sent: ' + (sent ? sent.values.join(' ') : ''));
  }
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
