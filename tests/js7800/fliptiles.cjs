// The cells of fliptile_7800.vcsgm (tests/projects/mkfliptile7800.cjs) as the game draws them: from a frame written by framepng.cjs with
// RAW=frame.json, each test cell's pixels (lit or not) beside tile 2 or 3 turned as the cell says, and whether they are the same.
//
//   node tests/js7800/fliptiles.cjs frame.json project.vcsgm
//
// The map's top left is found from the border (tile 1, palette 0: the color of the most pixels), a cell is a tile's pixels (2 frame pixels
// across a pixel) by 16 lines.
const fs = require('fs');
const yaml = require('js-yaml');

const [rawPath, projectPath] = process.argv.slice(2);
const frame = JSON.parse(fs.readFileSync(rawPath, 'utf8'));
const doc = yaml.load(fs.readFileSync(projectPath, 'utf8'));
const tiles = new Map(doc.backgrounds.tiles7800.map((tile) => [tile.id, String(tile.pixels).split('\n').map((row) => [...row].map((ch) => ch !== '.'))]));
const cells = doc.backgrounds.backgrounds[0].map7800.cells.map((row) => String(row).split(',').map(Number));
const tileW = tiles.get(1)[0].length;
// (A pixel of 160A and 160B is a color clock, two frame pixels.)
const scale = 2;
const cellW = tileW * scale;
const at = (x, y) => frame.pixels[y * frame.width + x];
// (The border: the first column and row with its color.)
const counts = new Map();
frame.pixels.forEach((color) => color !== 0xff000000 && counts.set(color, (counts.get(color) || 0) + 1));
const border = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
let top = -1;
let left = -1;
for (let y = 0; y < frame.height && top < 0; y++) {
  for (let x = 0; x < frame.width; x++) {
    if (at(x, y) === border) {
      top = y;
      left = x;
      break;
    }
  }
}
const MIRROR = 1 << 16;
const FLIP = 1 << 17;
let wrong = 0;
cells[2].forEach((cell, column) => {
  if (!cell || cell === 1) return;
  const id = cell & 0xffff;
  let want = tiles.get(id).map((row) => row.slice());
  if (cell & FLIP) want = want.reverse();
  if (cell & MIRROR) want = want.map((row) => row.reverse());
  const got = want.map((row, y) => row.map((_, x) => at(left + column * cellW + x * scale, top + 2 * 16 + y) !== 0xff000000));
  const same = got.every((row, y) => row.every((lit, x) => lit === want[y][x]));
  if (!same) wrong += 1;
  console.log(`column ${column}: tile ${id}${cell & MIRROR ? ' mirrored' : ''}${cell & FLIP ? ' flipped' : ''}: ${same ? 'same' : 'DIFFERENT'}`);
  if (!same || process.env.SHOW) {
    got.forEach((row, y) => console.log(`  ${row.map((lit) => (lit ? '#' : '.')).join('')}   ${want[y].map((lit) => (lit ? '#' : '.')).join('')}`));
  }
});
console.log(wrong ? `${wrong} cells wrong` : 'all cells as they should be');
