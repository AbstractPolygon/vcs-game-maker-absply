// usage: node tests/projects/mktitlecolors7800.cjs -> tests/projects/titlecolors_7800.vcsgm (from title_7800.vcsgm, tests/projects/mktitle7800.cjs):
// title screen pixels in palette colors and a graphic in the other palette group (asked 2026-12-17), generators/b7800/titlescreen.js.
// The title screen sets P4C1 to $1A (its palettes7800); the other colors are the project's.
// Page 3's 48x2 multicolor graphic (card 6, 42 rows, its rows in $00, palettes 4 to 7): its pixels that are on in rows 0 to 13 in color 0
//   of its palettes (P4C1, $1A), in rows 14 to 27 in color 4 (P5C2) in the even columns and 8 (P6C3) in the odd ones; rows 28 on keep the
//   row color.
// Page 9's 96x2 graphic (card 5) takes palettes 0 to 3 (paletteGroup7800 0); the others keep the Title palettes setting (4 to 7), so
//   page 9 is drawn in both groups.
// The frame timing is title_7800's: page 3 while fc < 60, page 9 from then on, the game from fc 250.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const dir = __dirname;
const project = yaml.load(fs.readFileSync(path.join(dir, 'title_7800.vcsgm'), 'utf8'));
const screens = project['title-screen'].screens;

const card6 = screens.find((screen) => screen.id === 3).cards.find((card) => card.id === 6);
const frame = card6.frames[0];
const rows = frame.pixels.split('\n');
// (A character a pixel: . for none, 1 to 9 and a to c for the palette colors 0 to 11.)
frame.palettePixels7800 = rows.map((row, y) => row.split('').map((ch, x) => {
  if (ch !== 'X' || y >= 28) return '.';
  return y < 14 ? '1' : x % 2 ? '9' : '5';
}).join('')).join('\n');
project['title-screen'].palettes7800 = Array.from({length: 8}, (_, p) => [p === 4 ? 0x1A : null, null, null]);

const card5 = screens.find((screen) => screen.id === 9).cards.find((card) => card.id === 5);
card5.paletteGroup7800 = 0;

fs.writeFileSync(path.join(dir, 'titlecolors_7800.vcsgm'), yaml.dump(project, {lineWidth: -1}));
console.log('wrote titlecolors_7800.vcsgm');
