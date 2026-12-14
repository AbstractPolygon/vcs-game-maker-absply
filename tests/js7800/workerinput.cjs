// Runs public/js7800/js7800-worker.js in Node (a fake worker scope): loads ROM (an .a78), holds player 1's right and down keys, switches the
// console off and on, and prints where the first lit pixel of the picture is after each (a ROM whose joystick moves a sprite: it moves right, then down,
// then is back where it started). Usage: node tests/js7800/workerinput.cjs public/js7800/js7800-worker.js <rom.a78>
const fs = require('fs'); const vm = require('vm');
const [workerPath, romPath] = process.argv.slice(2);
const out = []; const self = {postMessage: (m) => out.push(m)}; self.self = self;
vm.runInContext(fs.readFileSync(workerPath, 'utf8'), vm.createContext({self, console, atob: (s) => Buffer.from(s, 'base64').toString('binary')}));
const send = (data) => self.onmessage({data});
const rom = fs.readFileSync(romPath);
send({type: 'call', name: 'setKeyMapping', args: [[{code: 'ArrowRight', port: 'left', kind: 'joystick', control: 'right'}, {code: 'ArrowDown', port: 'left', kind: 'joystick', control: 'down'}]]});
send({type: 'call', name: 'loadRom', args: [rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.length)]});
let t = 0; const tick = (n) => { for (let i = 0; i < n; i++) { t += 1000 / 60; send({type: 'tick', timestamp: t}); } };
const box = () => { const f = out.filter((m) => m.type === 'frame').pop(); const px = new Uint32Array(f.pixels); let x0 = 999, y0 = 999; for (let y = 0; y < 240; y++) for (let x = 0; x < 320; x++) if (px[y * 320 + x] !== 0xff000000) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); } return [x0, y0]; };
tick(30); console.log('start', box());
send({type: 'key', code: 'ArrowRight', down: true}); tick(40); send({type: 'key', code: 'ArrowRight', down: false}); console.log('after right x40', box());
send({type: 'key', code: 'ArrowDown', down: true}); tick(20); send({type: 'key', code: 'ArrowDown', down: false}); console.log('after down x20', box());
send({type: 'call', name: 'powerOff', args: []}); console.log('last', out[out.length - 1].type);
send({type: 'call', name: 'powerOn', args: []}); tick(10); console.log('after power on', box());
