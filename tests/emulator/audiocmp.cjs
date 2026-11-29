// usage: KIND=std|dpc node audiocmp.cjs before.txt after.txt -> whether two traces of audiotrace.cjs sound the same: frame by frame, with a channel's
// AUDC and AUDF left out while its AUDV is 0 (silent: what the registers hold then is not heard), and on DPC+ a voice's frequency left out while
// its waveform bytes are all 0. Prints the number of frames that differ and the first ones.
const fs = require('fs');
const kind = process.env.KIND || 'std';
const [, , a, b] = process.argv;
const norm = (line) => {
  const [frame, regs, ...rest] = line.split(' ');
  const r = regs.split(',');
  // std: AUDC0 AUDC1 AUDF0 AUDF1 AUDV0 AUDV1; dpc: AUDC0 AUDC1 AUDF0 AUDF1 AUDV1 (channel 0 is the chip's).
  if (kind === 'dpc') {
    if (r[4] === '0') { r[1] = '-'; r[3] = '-'; }
    r[0] = '-'; r[2] = '-';
  } else {
    [0, 1].forEach((ch) => { if (r[4 + ch] === '0') { r[ch] = '-'; r[2 + ch] = '-'; } });
  }
  const voices = rest.filter((part) => part !== '|').map((v) => {
    const [freq, wave, bytes] = v.split(':');
    return /^0+$/.test(bytes) ? 'off' : `${freq}:${wave}:${bytes}`;
  });
  return `${frame} ${r.join(',')} ${voices.join(' ')}`;
};
const A = fs.readFileSync(a, 'utf8').trim().split('\n').map(norm);
const B = fs.readFileSync(b, 'utf8').trim().split('\n').map(norm);
const diff = [];
for (let i = 0; i < Math.max(A.length, B.length); i++) if (A[i] !== B[i]) diff.push(i);
console.log(`${diff.length} of ${A.length} frames differ`);
diff.slice(0, 5).forEach((i) => console.log(`  ${A[i]}\n  ${B[i]}`));
process.exitCode = diff.length ? 1 : 0;
