'use strict';

// The JS7800 worker's debug info (see postDebug in tools/js7800/worker-entry.js), run in Node as ramwatch.cjs runs it:
//
//   node tests/js7800/debuginfo.cjs rom.a78 rom.sym name[,name...] [frames]
//
// Turns the debug info on with the names' addresses (symbols, as ramwatch.cjs reads them) and 7800basic's waits for the screen (as
// idleRanges7800 in src/hooks/debug-symbols.js finds them), runs the frames (60), and checks each debug message: its registers, lines and
// cycles, and that the variables it reads are the bytes a peek reads. Then the same frames with no waits given (all the CPU's time busy),
// and with the debug info off (no messages, the same picture). Prints the last message and PASS or FAIL lines.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const [romPath, symPath, namesArg, framesArg] = process.argv.slice(2);
if (!romPath || !symPath || !namesArg) {
  console.log('usage: node tests/js7800/debuginfo.cjs rom.a78 rom.sym name[,name...] [frames]');
  process.exit(1);
}
const frames = Number(framesArg || 60);
const symbols = {};
fs.readFileSync(symPath, 'utf8').split(/\r?\n/).forEach((line) => {
  const m = /^(\S+)\s+([0-9a-fA-F]{4})\b/.exec(line);
  if (m) symbols[m[1]] = parseInt(m[2], 16);
});
const names = namesArg.split(',');
const watch = names.map((name) => {
  if (symbols[name] === undefined) throw new Error('no symbol ' + name);
  return {name, address: symbols[name]};
});
const length = (symbols.visibleover < 0x100 ? 2 : 3) + 2;
const idle = ['drawscreenwait', 'visiblescreenstartedwait', 'drawwait', 'drawoverwait'].filter((name) => symbols[name] !== undefined)
    .map((name) => [symbols[name], symbols[name] + length]);

let failures = 0;
const check = (ok, text) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + text);
  if (!ok) failures++;
};

const run = (settings) => {
  const workerPath = path.join(__dirname, '..', '..', 'public', 'js7800', 'js7800-worker.js');
  const out = [];
  const self = {postMessage: (m) => out.push(m)};
  self.self = self;
  const quiet = {...console, error: (...args) => (/AtariVox|importScripts/.test(String(args[0])) ? undefined : console.error(...args))};
  vm.runInContext(fs.readFileSync(workerPath, 'utf8'), vm.createContext({self, console: quiet, atob: (s) => Buffer.from(s, 'base64').toString('binary')}));
  const send = (data) => self.onmessage({data});
  Object.entries(settings).forEach(([name, value]) => send({type: 'setting', name, value}));
  const rom = fs.readFileSync(romPath);
  send({type: 'call', name: 'loadRom', args: [rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.length)]});
  const messages = [];
  let peeksMatch = true;
  let picture = null;
  let t = 0;
  for (let frame = 1; frame <= frames; frame++) {
    t += 1000 / 60;
    send({type: 'tick', timestamp: t});
    const debug = out.filter((m) => m.type === 'debug').pop();
    const frameMessage = out.filter((m) => m.type === 'frame').pop();
    if (frameMessage) picture = Buffer.from(frameMessage.pixels);
    if (debug) {
      messages.push(debug);
      send({type: 'call', name: 'peek', args: [watch.map(({address}) => address), frame]});
      const peek = out.filter((m) => m.type === 'peek' && m.id === frame).pop();
      if (debug.variables.some(([, value], i) => value !== peek.values[i])) peeksMatch = false;
    }
    out.length = 0;
  }
  return {messages, peeksMatch, picture};
};

const on = run({debugOverlay: true, debugWatch: watch, debugIdle7800: idle});
const last = on.messages[on.messages.length - 1];
console.log('waits ' + JSON.stringify(idle.map(([from, to]) => [from.toString(16), to.toString(16)])));
console.log('last ' + JSON.stringify(last));
check(on.messages.length === frames, `a message a frame (${on.messages.length} of ${frames})`);
check(last && last.frame === frames, `the frame count (${last && last.frame})`);
check(last && last.scanlines === 263, `263 lines, an NTSC 7800's frame (${last && last.scanlines})`);
check(last && last.cpuCycles === Math.round(263 * 454 / 4), `the cycles of a frame (${last && last.cpuCycles})`);
check(last && last.busyCycles > 0 && last.busyCycles + last.dmaCycles <= last.cpuCycles,
    `busy + DMA within the frame (${last && last.busyCycles} + ${last && last.dmaCycles})`);
check(last && last.dmaCycles > 0, `Maria's DMA counted (${last && last.dmaCycles})`);
check(last && [last.pc, last.a, last.x, last.y, last.s, last.flags].every(Number.isInteger) && last.pc >= 0x4000,
    `registers (PC $${last && last.pc.toString(16)})`);
check(last && last.variables.length === names.length && last.variables.every(([name], i) => name === names[i]), 'the variables named');
check(on.peeksMatch, 'the variables\' values are the bytes in RAM');

const noWaits = run({debugOverlay: true, debugWatch: watch, debugIdle7800: []});
const all = noWaits.messages[noWaits.messages.length - 1];
check(all && all.busyCycles > last.busyCycles, `with no waits given, more time busy (${all && all.busyCycles} > ${last && last.busyCycles})`);
check(all && all.variables.every(([, value], i) => value === last.variables[i][1]), 'the same game with the counting on as without');

const off = run({debugOverlay: false, debugWatch: watch});
check(off.messages.length === 0, `no messages with the debug info off (${off.messages.length})`);
check(off.picture && on.picture && off.picture.equals(on.picture), 'the same last picture with the debug info on as off');
console.log(failures ? `${failures} FAILED` : 'ALL PASS');
process.exit(failures ? 1 : 0);
