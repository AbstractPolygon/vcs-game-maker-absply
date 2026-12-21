// A second console game's crash as the preview reports it: runs public/js7800/js7800-worker.js in Node (as pokeyaudio.cjs does) until the
// worker's 'crash' message (the CPU jammed on a KIL opcode, see tools/js7800/build.js) or the last frame, then prints the message's frame,
// pc and s and the build log's text for it (src/utils/crash-7800.js describeCrash7800, with the build's listing and symbols).
//
//   node tests/js7800/crash.cjs rom.a78 rom.list.txt rom.sym [frames]
const fs = require('fs');
const os = require('os');
const vm = require('vm');
const path = require('path');

const [romPath, listPath, symPath, framesArg] = process.argv.slice(2);
const frames = Number(framesArg || 600);
const workerPath = path.join(__dirname, '..', '..', 'public', 'js7800', 'js7800-worker.js');
const out = [];
const self = {postMessage: (m) => out.push(m)};
self.self = self;
const quiet = {...console, error: (...args) => (/AtariVox|importScripts/.test(String(args[0])) ? undefined : console.error(...args))};
vm.runInContext(fs.readFileSync(workerPath, 'utf8'), vm.createContext({self, console: quiet, atob: (s) => Buffer.from(s, 'base64').toString('binary')}));
const send = (data) => self.onmessage({data});
const rom = fs.readFileSync(romPath);
send({type: 'call', name: 'loadRom', args: [rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.length)]});

(async () => {
  // (The module as it is, copied to a .mjs so Node loads it as one.)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crash7800-'));
  fs.copyFileSync(path.join(__dirname, '..', '..', 'src', 'utils', 'crash-7800.js'), path.join(dir, 'crash-7800.mjs'));
  const {describeCrash7800} = await import('file://' + path.join(dir, 'crash-7800.mjs').replace(/\\/g, '/'));
  let t = 0;
  for (let frame = 1; frame <= frames; frame++) {
    t += 1000 / 60;
    send({type: 'tick', timestamp: t});
    const crash = out.find((m) => m.type === 'crash');
    if (crash) {
      console.log(`crash: frame ${crash.frame} pc $${crash.pc.toString(16)} s $${crash.s.toString(16)}`);
      console.log(describeCrash7800(crash, fs.readFileSync(listPath, 'utf8'), fs.readFileSync(symPath, 'utf8')));
      // (A jammed CPU stays jammed, and the crash is reported once.)
      for (let i = 0; i < 60; i++) {
        t += 1000 / 60;
        send({type: 'tick', timestamp: t});
      }
      console.log(`crash messages after 60 more frames: ${out.filter((m) => m.type === 'crash').length}`);
      return;
    }
    for (let i = out.length - 1; i >= 0; i--) if (out[i].type !== 'crash') out.splice(i, 1);
  }
  console.log(`no crash in ${frames} frames`);
})();
