// Whether two builds of a 7800 game show the same pictures: runs both in public/js7800/js7800-worker.js (as framepng.cjs does), presses the
// same controls in both, and compares every frame's picture. A build may be some frames later or earlier than the other (its start takes
// longer), so it takes the shift, of up to 6 frames, that leaves the fewest frames different.
//
//   node tests/js7800/cmpframes.cjs before.a78 after.a78 [frames]
//
// Prints the shift, how many frames differ and the first ones. A picture that differs for a frame or two each time something moves is a game
// that runs at another speed. LOOPS=1 compares by game loop instead of by frame: the picture drawn by each loop (the one shown when drawscreen
// returns), the controls pressed at a loop of the game, so a build that drops frames and one that does not are the same when they do the same.
// It needs the symbols (.sym) next to each ROM.
//
// SHOW=n,n,... prints where the pictures of those frames (or loops) of the second build differ from the first's: lines and columns.
//
// INPUT presses and lets go of controls as in ramwatch.cjs ("frame:control:down|up,..."); without it, a play of fire and the four ways.
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const [beforePath, afterPath, framesArg] = process.argv.slice(2);
if (!afterPath) {
  console.log('usage: node tests/js7800/cmpframes.cjs before.a78 after.a78 [frames]');
  process.exit(1);
}
const frames = Number(framesArg) || 420;
const PLAY = '40:fire:down,46:fire:up,60:right:down,95:right:up,96:down:down,130:down:up,131:left:down,165:left:up,166:up:down,200:up:up,' +
  '205:fire:down,209:fire:up,220:right:down,225:down:down,270:down:up,271:up:down,300:up:up,301:right:up,302:left:down,360:left:up,' +
  '365:fire2:down,370:fire2:up';
const inputs = (process.env.INPUT || PLAY).split(',').filter(Boolean).map((item) => {
  const [frame, control, state] = item.split(':');
  return {frame: Number(frame), control, down: state !== 'up'};
});
const CONTROLS = ['up', 'down', 'left', 'right', 'fire', 'fire2'];
const SWITCHES = {reset: ['pressReset', 'releaseReset'], select: ['pressSelect', 'releaseSelect'], pause: ['pressPause', 'releasePause']};
const byLoop = !!process.env.LOOPS;
let code = fs.readFileSync(path.join(__dirname, '..', '..', 'public', 'js7800', 'js7800-worker.js'), 'utf8');
if (byLoop) {
  // (The worker's hook of each instruction, for its place.)
  const length = code.length;
  code = code.replace(/=\((\w+),(\w+)\)=>\{let (\w+)=(\w+)\.debugIdle;/, '=($1,$2)=>{self.__at($1);let $3=$4.debugIdle;');
  if (code.length === length) throw new Error('the hook of the worker was not found');
}
const source = new vm.Script(code);

const shown = (process.env.SHOW || '').split(',').filter(Boolean).map(Number);

// The hash of each frame's picture (FNV-1a of its pixels).
const run = (romPath) => {
  let picture = null;
  let loop = 0;
  let drawn = false;
  const self = {postMessage: (m) => {
    if (m.type === 'frame') picture = m;
  }};
  self.self = self;
  const returned = byLoop ? parseInt((/^visiblescreenstartedwaitdone\s+([0-9a-f]{4})/m.exec(fs.readFileSync(romPath.replace(/\.a78$/, '.sym'), 'utf8')) || [])[1], 16) : 0;
  source.runInContext(vm.createContext({self, console, atob: (s) => Buffer.from(s, 'base64').toString('binary')}));
  const send = (data) => self.onmessage({data});
  const mapping = [];
  ['left', 'right'].forEach((port) => CONTROLS.forEach((control) => mapping.push({code: `${port}-${control}`, port, kind: 'joystick', control})));
  send({type: 'call', name: 'setKeyMapping', args: [mapping]});
  const rom = fs.readFileSync(romPath);
  send({type: 'call', name: 'loadRom', args: [rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.length)]});
  const hashes = [];
  const kept = new Map();
  let time = 0;
  const press = (at) => inputs.filter((input) => input.frame === at).forEach(({control, down}) => {
    if (SWITCHES[control]) send({type: 'call', name: SWITCHES[control][down ? 0 : 1], args: []});
    else {
      const [port, name] = control.startsWith('r.') ? ['right', control.slice(2)] : ['left', control];
      send({type: 'key', code: `${port}-${name}`, down});
    }
  });
  self.__at = (pc) => {
    if (pc !== returned) return;
    press(++loop);
    drawn = true;
  };
  if (byLoop) ['debugOverlay', 'debug'].forEach((setting) => send({type: 'setting', name: setting, value: true}));
  for (let frame = 1; byLoop ? hashes.length < frames && frame < 8 * frames : frame <= frames; frame++) {
    if (!byLoop) press(frame);
    time += 1000 / 60;
    send({type: 'tick', timestamp: time});
    if (byLoop && !drawn) continue;
    drawn = false;
    let hash = 0x811c9dc5;
    if (picture) new Uint32Array(picture.pixels).forEach((pixel) => (hash = Math.imul(hash ^ pixel, 0x01000193) >>> 0));
    hashes.push(hash);
    if (shown.some((n) => Math.abs(n - hashes.length) <= 6)) kept.set(hashes.length, {width: picture.width || 320, pixels: Uint32Array.from(new Uint32Array(picture.pixels))});
  }
  return {hashes, kept};
};

const [{hashes: before, kept: beforePictures}, {hashes: after, kept: afterPictures}] = [run(beforePath), run(afterPath)];
let best = null;
for (let shift = -6; shift <= 6; shift++) {
  const different = [];
  for (let i = 10; i < frames - 6; i++) {
    if (after[i] !== before[i - shift]) different.push(i + 1);
  }
  if (!best || different.length < best.different.length || (different.length === best.different.length && Math.abs(shift) < Math.abs(best.shift))) best = {shift, different};
}
const {shift, different} = best;
const unit = byLoop ? 'loops' : 'frames';
const name = path.basename(afterPath, '.a78');
const seen = new Set(before).size;
console.log(`${name}: ${different.length ? `${different.length} of ${frames - 16} ${unit} differ, first ${different.slice(0, 8).join(' ')}` : 'the same'}` +
  `${shift ? `, shifted ${shift}` : ''} (${seen} different pictures)`);
shown.forEach((n) => {
  const [a, b] = [beforePictures.get(n - shift), afterPictures.get(n)];
  if (!a || !b) return;
  const rows = new Map();
  b.pixels.forEach((pixel, i) => {
    if (pixel === a.pixels[i]) return;
    const [x, y] = [i % b.width, Math.floor(i / b.width)];
    const row = rows.get(y) || {x0: x, x1: x, count: 0};
    rows.set(y, {x0: Math.min(row.x0, x), x1: Math.max(row.x1, x), count: row.count + 1});
  });
  console.log(`  ${unit} ${n}: ${[...rows].map(([y, {x0, x1, count}]) => `line ${y} x ${x0} to ${x1} (${count})`).join(', ') || 'the same'}`);
});
process.exit(different.length ? 1 : 0);
