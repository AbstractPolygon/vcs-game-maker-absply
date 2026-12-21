// The sound a 7800 game makes, frame by frame: runs public/js7800/js7800-worker.js in Node (as ramwatch.cjs does), loads the .a78 and
// collects the worker's audio (the TIA and POKEY mixed), then prints for every `every` frames from `from` to `to` how loud it is (the
// samples' RMS) and its pitch (Hz, from the crossings of the middle level), and 7800basic's pokeydetected (non-zero: the emulator has POKEY).
//
//   node tests/js7800/pokeyaudio.cjs rom.a78 rom.sym [from] [to] [every]
//
// INPUT presses the console's reset, select and pause switches at given frames, e.g. INPUT=60:pause,62:pause:up.
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const [romPath, symPath, fromArg, toArg, everyArg] = process.argv.slice(2);
const from = Number(fromArg || 1);
const to = Number(toArg || 120);
const every = Number(everyArg || 10);
const symbols = new Map();
fs.readFileSync(symPath, 'utf8').split(/\r?\n/).forEach((line) => {
  const m = /^(\S+)\s+([0-9a-fA-F]{4})\b/.exec(line);
  if (m) symbols.set(m[1], parseInt(m[2], 16));
});

const workerPath = path.join(__dirname, '..', '..', 'public', 'js7800', 'js7800-worker.js');
const out = [];
const self = {postMessage: (m) => out.push(m)};
self.self = self;
const quiet = {...console, error: (...args) => (/AtariVox|importScripts/.test(String(args[0])) ? undefined : console.error(...args))};
vm.runInContext(fs.readFileSync(workerPath, 'utf8'), vm.createContext({self, console: quiet, atob: (s) => Buffer.from(s, 'base64').toString('binary')}));
const send = (data) => self.onmessage({data});
const rom = fs.readFileSync(romPath);
send({type: 'call', name: 'loadRom', args: [rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.length)]});

const SWITCHES = {reset: 'Reset', select: 'Select', pause: 'Pause'};
const input = new Map();
(process.env.INPUT || '').split(',').filter(Boolean).forEach((item) => {
  const [frame, control, state] = item.split(':');
  if (!input.has(Number(frame))) input.set(Number(frame), []);
  input.get(Number(frame)).push({control, down: state !== 'up'});
});
const apply = (frame) => (input.get(frame) || []).forEach(({control, down}) => {
  if (SWITCHES[control]) send({type: 'call', name: (down ? 'press' : 'release') + SWITCHES[control], args: []});
});

const detected = symbols.has('pokeydetected') ? symbols.get('pokeydetected') : 0x2108;
let t = 0;
let window = [];
let rate = 0;
const report = (frame) => {
  if (!window.length) {
    console.log(`${frame} no audio`);
    return;
  }
  const mean = window.reduce((a, b) => a + b, 0) / window.length;
  const rms = Math.sqrt(window.reduce((a, b) => a + (b - mean) * (b - mean), 0) / window.length);
  let crossings = 0;
  for (let i = 1; i < window.length; i++) if ((window[i - 1] - mean < 0) !== (window[i] - mean < 0)) crossings++;
  const seconds = window.length / (rate || 1);
  send({type: 'call', name: 'peek', args: [[detected], 'p' + frame]});
  const peek = out.filter((m) => m.type === 'peek' && m.id === 'p' + frame).pop();
  console.log(`${frame} rms ${rms.toFixed(4)} pitch ${rms > 0.002 ? (crossings / 2 / seconds).toFixed(1) : '-'} Hz pokeydetected ${peek ? peek.values[0] : '?'}`);
};
for (let frame = 1; frame <= to; frame++) {
  apply(frame);
  t += 1000 / 60;
  send({type: 'tick', timestamp: t});
  out.filter((m) => m.type === 'audio').forEach((m) => {
    rate = m.frequency;
    if (frame >= from) window.push(...new Float32Array(m.samples));
  });
  for (let i = out.length - 1; i >= 0; i--) if (out[i].type === 'audio') out.splice(i, 1);
  if (frame >= from && (frame - from + 1) % every === 0) {
    report(frame);
    window = [];
  }
}
