// usage: node tests/projects/mktitlepic7800.cjs -> tests/projects/titlepic_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration, Console
// 7800, no score): pictures of the Pictures tab on a title page (asked 2026-12-20: "pictures can be selected on the title page to display,
// but they'll be drawn on the pictures tab"). Pictures: 1 "Bars", 160A 32 by 18, palette 1, three frames (a bar of color 1, 2 then 3 across
// its top, middle and bottom third; 10, 20 and 30 frames), in a loop; 2 "Tiles", 160B 24 by 12, palettes 4 to 7, each 2 by 2 block of it
// one of the 12 colors (column / 2 + 3 * (row / 4) ... see below), one frame.
// The title's palettes (title-screen palettes7800) differ from the project's: palette 1 $46 $86 $C6, palettes 4 to 7 $14 $18 $1C, $34 $38 $3C,
// $54 $58 $5C, $74 $78 $7C; the project's are the defaults.
// Page 9 (background $00): 9:1 a 48x1 graphic in $0E, 8 rows (a full bar), from line 0, in palettes 0 to 3 (in 4 to 7 the 12 colors of
// picture 2 leave it no register: it shows in P4C1 with a warning); 9:2 picture 1 at x 40, y 40; 9:3 picture 2 at
// x 100, y 100; 9:4 a picture card naming picture 7 (no such picture: left out with a warning).
// Title screen start: Start title screen, Draw title screen 9. Title screen update counts the frames in fc and draws page 9.
// Read with js7800/framepng.cjs: the bars at x 40 (160 pixels, so at 80 of a 320 wide picture) in $46, $86, $C6 by frame; the tiles at x 100
// in the title's colors.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const CHARS = '.X23456789abc';
const text = (width, height, valueAt) => Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => CHARS[valueAt(x, y)]).join('')).join('\n');
const rows = (height, width, on) => Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => (on(x, y) ? 'X' : '.')).join('')).join('\n');
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const draw = (screen) => `<block type="titlescreen_draw"><field name="SCREEN">${screen}</field></block>`;
const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
const bar = (color) => text(32, 18, (x, y) => (Math.floor(y / 6) === color - 1 ? color : 0));
doc.pictures = {pictures: [
  {id: 1, name: 'Bars', format7800: '160A', palette7800: 1, loop: true, frames: [1, 2, 3].map((color, i) => ({id: i + 1, pixels: bar(color), duration: 10 * (i + 1)}))},
  {id: 2, name: 'Tiles', format7800: '160B', palette7800: 4, loop: true, frames: [{id: 1, duration: 8,
    pixels: text(24, 12, (x, y) => 1 + ((Math.floor(x / 2) + 3 * Math.floor(y / 4)) % 12))}]},
]};
const palettes = [[0x30, 0x34, 0x38], [0x46, 0x86, 0xC6], [0xC2, 0xC6, 0xCA], [0x22, 0x26, 0x2A],
  [0x14, 0x18, 0x1C], [0x34, 0x38, 0x3C], [0x54, 0x58, 0x5C], [0x74, 0x78, 0x7C]];
doc['title-screen'] = {palettes7800: palettes, screens: [{id: 9, name: 'Page 9', backgroundColor: 0, cards: [
  {id: 1, type: '48x1', color: 0x0E, paletteGroup7800: 0, frames: [{id: 1, duration: 10, pixels: rows(8, 48, () => true)}]},
  {id: 2, type: 'picture', pictureId: 1, x: 40, y: 40},
  {id: 3, type: 'picture', pictureId: 2, x: 100, y: 100},
  {id: 4, type: 'picture', pictureId: 7, x: 0, y: 0},
]}]};
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="v_fc">fc</variable></variables>' +
  event('ev0', 'title_start', ['<block type="titlescreen_start"></block>', draw(9)], 20) +
  event('ev1', 'title_update', [`<block type="math_change">${field('fc')}<value name="DELTA">${num(1)}</value></block>`, draw(9)], 300) + '</xml>';
doc.configuration.projectTitle = 'Title pictures 7800';
doc.configuration.console = '7800';
doc.configuration.showScore = false;
fs.writeFileSync(path.join(dir, 'titlepic_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('wrote titlepic_7800.vcsgm');
