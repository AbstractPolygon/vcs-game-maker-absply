// The runs of colors along a row and down a column of a PNG that js7800/framepng.cjs wrote (RGB, no filters): for a row, each run's color,
// first x and length; for a column, the same downward.
//
//   node tests/js7800/runs.cjs frame.png row Y      node tests/js7800/runs.cjs frame.png column X
const fs = require('fs');
const zlib = require('zlib');

const [pngPath, kind, at] = process.argv.slice(2);
if (!pngPath || !['row', 'column'].includes(kind) || at === undefined) {
  console.log('usage: node tests/js7800/runs.cjs frame.png row|column N');
  process.exit(1);
}
const png = fs.readFileSync(pngPath);
let width = 0;
let height = 0;
const idat = [];
for (let p = 8; p < png.length;) {
  const length = png.readUInt32BE(p);
  const type = png.toString('ascii', p + 4, p + 8);
  const data = png.subarray(p + 8, p + 8 + length);
  if (type === 'IHDR') {
    width = data.readUInt32BE(0);
    height = data.readUInt32BE(4);
  } else if (type === 'IDAT') idat.push(data);
  p += 12 + length;
}
const raw = zlib.inflateSync(Buffer.concat(idat));
const color = (x, y) => {
  const i = y * (width * 3 + 1) + 1 + x * 3;
  return '#' + [raw[i], raw[i + 1], raw[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
};
const n = Number(at);
const points = kind === 'row' ? Array.from({length: width}, (_, x) => [x, n]) : Array.from({length: height}, (_, y) => [n, y]);
const runs = [];
points.forEach(([x, y], i) => {
  const c = color(x, y);
  if (runs.length && runs[runs.length - 1].c === c) runs[runs.length - 1].len++;
  else runs.push({c, start: i, len: 1});
});
console.log(runs.map((r) => `${r.c}@${r.start}x${r.len}`).join(' '));
