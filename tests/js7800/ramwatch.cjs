// The variables of a 7800 game, read by symbol after each frame: runs public/js7800/js7800-worker.js in Node (a fake worker scope, as
// workerinput.cjs does), loads the .a78 and asks the worker for the bytes (its peek call) after every frame.
//
//   node tests/js7800/ramwatch.cjs rom.a78 rom.sym name[,name...] [from] [to] [every]
//
// A name can also be a sound register of the TIA as last written, read from the emulator itself (the worker's tiaSound call; the TIA's
// registers cannot be read): tia.c0 (AUDC0), tia.f0 (AUDF0), tia.v0 (AUDV0), tia.c1, tia.f1, tia.v1; or a POKEY register as last written
// (the worker's pokeySound call): pk1.0 to pk1.15 the POKEY's (pk1.0 AUDF1, pk1.1 AUDC1, ... pk1.8 AUDCTL, pk1.15 SKCTL), pk2.0 to pk2.15
// the second POKEY's (at $440, a dual POKEY cartridge).
// AVOX=1 plugs an AtariVox into the right port (its memory answers; the speech chip does not load in Node, so nothing is heard) and prints
// the bytes its speech chip was sent at the end.
// rom.sym is DASM's symbol file of the build (game.bas.symbol.txt; tests/browser/build7800.cjs writes it next to the .a78). A name can be
// a symbol, a symbol+offset (lst+3) or a hex address ($2200). Prints a line for each frame from `from` to `to` (1 and 60) whose number is a
// multiple of `every` (1): the frame and the values in decimal (HEX=1: hex).
// INPUT presses and lets go of controls at frames: "frame:control:down|up,..." with the controls of the key mapping (up, down, left, right,
// fire, fire2 of the left joystick; r.up ... of the right one) and the console's reset, select and pause, e.g. INPUT=30:fire2:down,32:fire2:up;
// and the keys of a keypad, k0.1 to k0.9, k0.*, k0.0, k0.# for the left port's (k1. for the right one's), e.g. INPUT=10:k0.5:down: they
// play while the build reads the port as a keypad (CONTROLLERS=0:keypad, as the app plugs it in for such a build).
// CONTROLLERS plugs paddles, driving controllers, trak-balls or mice in (the worker's setControllers): "port:kind,...", e.g.
// CONTROLLERS=0:paddle,1:stmouse. POINTER moves the mouse over the picture at frames (the page's pointer message):
// "frame:x:y:dx:dy:buttons,..." with x and y 0 to 1, dx in pixels (160 across), dy in lines, buttons 1 the left held, 2 the right, 3 both.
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
const TIA = /^tia\.([cfv])([01])$/;
const POKEY = /^pk([12])\.(\d|1[0-5])$/;
const addresses = names.map((name) => (TIA.test(name) || POKEY.test(name) ? 0 : addressOf(name)));

const workerPath = path.join(__dirname, '..', '..', 'public', 'js7800', 'js7800-worker.js');
const out = [];
const self = {postMessage: (m) => out.push(m)};
self.self = self;
// (The AtariVox's chip loads with importScripts, which Node has not: it stays unloaded, quietly.)
const quiet = {...console, error: (...args) => (/AtariVox|importScripts/.test(String(args[0])) ? undefined : console.error(...args))};
vm.runInContext(fs.readFileSync(workerPath, 'utf8'), vm.createContext({self, console: quiet, atob: (s) => Buffer.from(s, 'base64').toString('binary')}));
const send = (data) => self.onmessage({data});
const ask = (name, id) => {
  send({type: 'call', name, args: [id]});
  return out.filter((m) => m.type === 'peek' && m.id === id).pop().values;
};

// Every control gets a separate key (the codes are only names here).
const CONTROLS = ['up', 'down', 'left', 'right', 'fire', 'fire2'];
const mapping = [...CONTROLS.map((control) => ({code: 'L_' + control, port: 'left', kind: 'joystick', control})),
  ...CONTROLS.map((control) => ({code: 'R_' + control, port: 'right', kind: 'joystick', control})),
  ...['0', '1'].flatMap((pad) => [...'123456789*0#'].map((control) =>
    ({code: `K${pad}_${control}`, port: pad === '1' ? 'right' : 'left', kind: 'keypad', control})))];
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
  else if (/^k[01]\./.test(control)) send({type: 'key', code: `K${control[1]}_${control.slice(3)}`, down});
  else if (control.startsWith('r.')) send({type: 'key', code: 'R_' + control.slice(2), down});
  else send({type: 'key', code: 'L_' + control, down});
});

if (process.env.AVOX) send({type: 'call', name: 'setAtariVox', args: [true]});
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
const rom = fs.readFileSync(romPath);
send({type: 'call', name: 'loadRom', args: [rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.length)]});
console.log('frame ' + names.join(' '));
let t = 0;
for (let frame = 1; frame <= to; frame++) {
  apply(frame);
  if (pointerAt.has(frame)) send(pointerAt.get(frame));
  // (One tick a frame period runs one frame.)
  t += 1000 / 60;
  send({type: 'tick', timestamp: t});
  if (frame < from || frame % every) continue;
  send({type: 'call', name: 'peek', args: [addresses, frame]});
  const reply = out.filter((m) => m.type === 'peek' && m.id === frame).pop();
  const sound = names.some((name) => TIA.test(name)) ? ask('tiaSound', 'tia' + frame) : null;
  const pokeys = names.some((name) => POKEY.test(name)) ? ask('pokeySound', 'pokey' + frame) : null;
  const values = reply.values.map((v, i) => {
    const pokey = POKEY.exec(names[i]);
    if (pokey) return pokeys[(Number(pokey[1]) - 1) * 16 + Number(pokey[2])];
    const tia = TIA.exec(names[i]);
    if (!tia) return v;
    const [, reg, ch] = tia;
    // (AUDC0 and 1, AUDF0 and 1, then AUDV0 and 1, which the emulator keeps 4 times as large.)
    return reg === 'c' ? sound[ch] : reg === 'f' ? sound[2 + Number(ch)] : sound[4 + Number(ch)] >> 2;
  });
  console.log(frame + ' ' + values.map((v) => (hex ? v.toString(16).padStart(2, '0') : String(v))).join(' '));
  out.length = 0;
}
if (process.env.AVOX) console.log('AtariVox sent: ' + ask('atariVoxSent', 'avox').join(' '));
