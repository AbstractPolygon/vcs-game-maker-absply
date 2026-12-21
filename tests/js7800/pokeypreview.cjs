// A POKEY sound in the emulator against the Sound tab's preview of it: runs public/js7800/js7800-worker.js in Node (as ramwatch.cjs does)
// on a ROM whose game plays one POKEY card from frame 5 (pokeyrough_7800 and pokeybuzzy_7800 of tests/projects/mkpokey7800.cjs), and
// renders the same card with the app's preview (src/utils/pokey.js renderPokeySamples, bundled with esbuild), then checks that the ROM
// plays the pitch the app works out for it (its lowest strong partial, to an FFT bin) and that the two spectra match.
//
//   node tests/js7800/pokeypreview.cjs rom.a78 wave hz [frames]     (wave: AUDC's high bits, 32 for Rough, 192 for Buzzy)
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const root = path.join(__dirname, '..', '..');
const bundled = require('esbuild').buildSync({entryPoints: [path.join(root, 'src', 'utils', 'pokey.js')], bundle: true, format: 'cjs',
  platform: 'node', write: false});
const appModule = {exports: {}};
new Function('module', 'exports', 'require', bundled.outputFiles[0].text)(appModule, appModule.exports, require);
const app = appModule.exports;
const [romPath, waveArg, hzArg, framesArg] = process.argv.slice(2);
const wave = Number(waveArg);
const hz = Number(hzArg);
const frames = Number(framesArg || 60);
const out = [];
const self = {postMessage: (m) => out.push(m)};
self.self = self;
const quiet = {...console, error: () => {}};
vm.runInContext(fs.readFileSync(path.join(root, 'public', 'js7800', 'js7800-worker.js'), 'utf8'),
    vm.createContext({self, console: quiet, atob: (s) => Buffer.from(s, 'base64').toString('binary')}));
const send = (data) => self.onmessage({data});
const rom = fs.readFileSync(romPath);
send({type: 'call', name: 'loadRom', args: [rom.buffer.slice(rom.byteOffset, rom.byteOffset + rom.length)]});
let t = 0;
const chunks = [];
for (let f = 1; f <= 10 + frames; f++) {
  t += 1000 / 60;
  send({type: 'tick', timestamp: t});
  out.filter((m) => m.type === 'audio').forEach((m) => {
    if (f > 10) chunks.push(...new Float32Array(m.samples));
  });
  out.length = 0;
}
// (Samples made in an emulated second: 2 a line.)
const made = 2 * 263 * 60;
const N = 1 << 14;
const emu = chunks.slice(0, N);
const prev = Array.from(app.renderPokeySamples({wave, frequencyForFrame: () => hz, volumeForFrame: () => 15, seconds: N / made + 0.01,
  sampleRate: made})).slice(0, N);
const spectrum = (x) => {
  const n = x.length;
  const mean = x.reduce((a, b) => a + b, 0) / n;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (x[i] - mean) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
        const vr = re[b] * wr - im[b] * wi;
        const vi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - vr;
        im[b] = im[a] - vi;
        re[a] += vr;
        im[a] += vi;
      }
    }
  }
  return Array.from({length: n / 2}, (_, i) => Math.hypot(re[i], im[i]));
};
const lowest = (m) => {
  const max = Math.max(...m.slice(2));
  for (let i = 2; i < m.length - 1; i++) if (m[i] > max * 0.2 && m[i] >= m[i - 1] && m[i] >= m[i + 1]) return i * made / (m.length * 2);
  return 0;
};
const bands = (m) => {
  const o = [];
  for (let i = 0; i < m.length; i += 16) o.push(Math.sqrt(m.slice(i, i + 16).reduce((a, v) => a + v * v, 0)));
  const s = Math.hypot(...o) || 1;
  return o.map((v) => v / s);
};
const se = spectrum(emu);
const sp = spectrum(prev);
const be = bands(se);
const bp = bands(sp);
const audf = app.pokeyAudfFor(hz, wave);
const pitch = app.pokeyHzFor(audf, wave);
const bin = made / N;
const emuLow = lowest(se);
const prevLow = lowest(sp);
const same = be.reduce((s, v, i) => s + v * bp[i], 0);
console.log(`AUDF ${audf}, ${pitch.toFixed(1)} Hz: emulator ${emuLow.toFixed(1)} Hz, preview ${prevLow.toFixed(1)} Hz, spectra ${same.toFixed(3)}`);
let failures = 0;
const check = (ok, text) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + text);
  if (!ok) failures++;
};
check(app.pokeyAudfPlays(audf, wave), 'the AUDF plays the waveform as it should');
check(Math.abs(emuLow - pitch) <= 1.5 * bin, 'the ROM plays the pitch worked out');
check(Math.abs(prevLow - pitch) <= 1.5 * bin, 'the preview plays the pitch worked out');
check(same >= 0.9, 'the preview sounds as the ROM');
console.log(failures ? `${failures} FAILED` : 'ALL PASS');
process.exit(failures ? 1 : 0);
