// The picture of a 7800 game at a frame: runs public/js7800/js7800-worker.js in Node (as ramwatch.cjs does), writes the frame as a PNG
// and prints, for each color that is not black, how many pixels have it and the box round them (in the 320x240 frame; a 160A pixel is two
// frame pixels across).
//
//   node tests/js7800/framepng.cjs rom.a78 frame out.png
//
// RAW=out.json writes the frame's pixels too ({width, height, pixels: the ABGR words row after row}), for js7800/fliptiles.cjs.
//
// INPUT presses and lets go of controls as in ramwatch.cjs ("frame:control:down|up,...").
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const zlib = require('zlib');

const [romPath, frameArg, outPath] = process.argv.slice(2);
if (!romPath || !frameArg) {
  console.log('usage: node tests/js7800/framepng.cjs rom.a78 frame [out.png]');
  process.exit(1);
}
const lastFrame = Number(frameArg);

const workerPath = path.join(__dirname, '..', '..', 'public', 'js7800', 'js7800-worker.js');
const out = [];
const self = {postMessage: (m) => out.push(m)};
self.self = self;
vm.runInContext(fs.readFileSync(workerPath, 'utf8'), vm.createContext({self, console, atob: (s) => Buffer.from(s, 'base64').toString('binary')}));
const send = (data) => self.onmessage({data});

const CONTROLS = ['up', 'down', 'left', 'right', 'fire', 'fire2'];
const mapping = [];
['left', 'right'].forEach((port) => CONTROLS.forEach((control) => mapping.push({code: `${port}-${control}`, port, kind: 'joystick', control})));
send({type: 'call', name: 'setKeyMapping', args: [mapping]});
const SWITCHES = {reset: ['pressReset', 'releaseReset'], select: ['pressSelect', 'releaseSelect'], pause: ['pressPause', 'releasePause']};
const inputs = (process.env.INPUT || '').split(',').filter(Boolean).map((item) => {
  const [frame, control, state] = item.split(':');
  return {frame: Number(frame), control, down: state !== 'up'};
});

const rom = fs.readFileSync(romPath);
send({type: 'call', name: 'loadRom', args: [rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.length)]});
let time = 0;
for (let frame = 1; frame <= lastFrame; frame++) {
  inputs.filter((input) => input.frame === frame).forEach(({control, down}) => {
    if (SWITCHES[control]) send({type: 'call', name: SWITCHES[control][down ? 0 : 1], args: []});
    else {
      const [port, name] = control.startsWith('r.') ? ['right', control.slice(2)] : ['left', control];
      send({type: 'key', code: `${port}-${name}`, down});
    }
  });
  time += 1000 / 60;
  send({type: 'tick', timestamp: time});
}
const picture = out.filter((m) => m.type === 'frame').pop();
const width = picture.width || 320;
const height = picture.height || 240;
const pixels = new Uint32Array(picture.pixels);

const colors = new Map();
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const color = pixels[y * width + x];
    if (color === 0xff000000) continue;
    const entry = colors.get(color) || {count: 0, x0: x, y0: y, x1: x, y1: y};
    entry.count++;
    entry.x0 = Math.min(entry.x0, x);
    entry.y0 = Math.min(entry.y0, y);
    entry.x1 = Math.max(entry.x1, x);
    entry.y1 = Math.max(entry.y1, y);
    colors.set(color, entry);
  }
}
// (The frame's words are ABGR: red is the low byte.)
const hex = (color) => '#' + [color & 0xff, (color >>> 8) & 0xff, (color >>> 16) & 0xff].map((v) => v.toString(16).padStart(2, '0')).join('');
[...colors.entries()].sort((a, b) => b[1].count - a[1].count).forEach(([color, e]) =>
  console.log(`${hex(color)} ${e.count} pixels, box ${e.x0},${e.y0} to ${e.x1},${e.y1}`));
if (!colors.size) console.log('all black');
if (process.env.RAW) fs.writeFileSync(process.env.RAW, JSON.stringify({width, height, pixels: Array.from(pixels)}));

if (outPath) {
  const crcTable = Array.from({length: 256}, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buffer) => {
    let c = 0xffffffff;
    for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = pixels[y * width + x];
      const at = y * (width * 3 + 1) + 1 + x * 3;
      raw[at] = color & 0xff;
      raw[at + 1] = (color >>> 8) & 0xff;
      raw[at + 2] = (color >>> 16) & 0xff;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  fs.writeFileSync(outPath, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
