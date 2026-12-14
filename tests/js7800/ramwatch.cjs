// The variables of a 7800 game, read by symbol after each frame: runs public/js7800/js7800-worker.js in Node (a fake worker scope, as
// workerinput.cjs does), loads the .a78 and asks the worker for the bytes (its peek call) after every frame.
//
//   node tests/js7800/ramwatch.cjs rom.a78 rom.sym name[,name...] [from] [to] [every]
//
// rom.sym is DASM's symbol file of the build (game.bas.symbol.txt; tests/browser/build7800.cjs writes it next to the .a78). A name can be
// a symbol, a symbol+offset (lst+3) or a hex address ($2200). Prints a line for each frame from `from` to `to` (1 and 60) whose number is a
// multiple of `every` (1): the frame and the values in decimal (HEX=1: hex).
// INPUT presses and lets go of controls at frames: "frame:control:down|up,..." with the controls of the key mapping (up, down, left, right,
// fire, fire2 of the left joystick; r.up ... of the right one) and the console's reset, select and pause, e.g. INPUT=30:fire2:down,32:fire2:up.
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const [romPath, symPath, namesArg, fromArg, toArg, everyArg] = process.argv.slice(2);
if (!romPath || !symPath || !namesArg) {
  console.log('usage: node tests/js7800/ramwatch.cjs rom.a78 rom.sym name[,name...] [from] [to] [every]');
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
const names = namesArg.split(',');
const addresses = names.map(addressOf);

const workerPath = path.join(__dirname, '..', '..', 'public', 'js7800', 'js7800-worker.js');
const out = [];
const self = {postMessage: (m) => out.push(m)};
self.self = self;
vm.runInContext(fs.readFileSync(workerPath, 'utf8'), vm.createContext({self, console, atob: (s) => Buffer.from(s, 'base64').toString('binary')}));
const send = (data) => self.onmessage({data});

// Every control gets a separate key (the codes are only names here).
const CONTROLS = ['up', 'down', 'left', 'right', 'fire', 'fire2'];
const mapping = [...CONTROLS.map((control) => ({code: 'L_' + control, port: 'left', kind: 'joystick', control})),
  ...CONTROLS.map((control) => ({code: 'R_' + control, port: 'right', kind: 'joystick', control}))];
send({type: 'call', name: 'setKeyMapping', args: [mapping]});
const SWITCHES = {reset: 'Reset', select: 'Select', pause: 'Pause'};
const input = new Map();
(process.env.INPUT || '').split(',').filter(Boolean).forEach((item) => {
  const [frame, control, state] = item.split(':');
  if (!input.has(Number(frame))) input.set(Number(frame), []);
  input.get(Number(frame)).push({control, down: state !== 'up'});
});
const apply = (frame) => (input.get(frame) || []).forEach(({control, down}) => {
  if (SWITCHES[control]) send({type: 'call', name: (down ? 'press' : 'release') + SWITCHES[control], args: []});
  else if (control.startsWith('r.')) send({type: 'key', code: 'R_' + control.slice(2), down});
  else send({type: 'key', code: 'L_' + control, down});
});

const rom = fs.readFileSync(romPath);
send({type: 'call', name: 'loadRom', args: [rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.length)]});
console.log('frame ' + names.join(' '));
let t = 0;
for (let frame = 1; frame <= to; frame++) {
  apply(frame);
  // (One tick a frame period runs one frame.)
  t += 1000 / 60;
  send({type: 'tick', timestamp: t});
  if (frame < from || frame % every) continue;
  send({type: 'call', name: 'peek', args: [addresses, frame]});
  const reply = out.filter((m) => m.type === 'peek' && m.id === frame).pop();
  console.log(frame + ' ' + reply.values.map((v) => (hex ? v.toString(16).padStart(2, '0') : String(v))).join(' '));
  out.length = 0;
}
