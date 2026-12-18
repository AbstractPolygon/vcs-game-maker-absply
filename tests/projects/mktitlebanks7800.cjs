// usage: node tests/projects/mktitlebanks7800.cjs -> tests/projects/titlebanks_7800.vcsgm (128k) and titlebanks144_7800.vcsgm (144k):
// title_7800.vcsgm (pages 3 and 9) with a page 5 too big for the graphics that are always there, so generators/b7800/titlescreen.js
// puts the title's pages in separate banks (titleGraphics, titlePlaceInBanks; _ttshow switches a page's bank in).
// Page 5 (background $00): 34 lines of space; 5:2 a 48x2 graphic of 48 rows, 10 frames of 4 frames each, played once, its rows in 13
// colors ($12 up by 2, then again), frame f's pixel (x, y) on when (x + y + 5f) % 7 < 3; 4 lines of space; 5:4 a 48x1 graphic of 24
// rows in $1C, each row y a bar y + 1 long, window 8 rows from row 4, scrolled down by 1 a frame with stop at edge from fc 50 (a
// scrolling graphic: its slices go in a bank's second block).
// Title screen start: Start title screen, Draw title screen 5. Title screen update counts the frames in fc, draws page 5 while fc < 120,
// page 9 while fc < 180, page 3 from then on, and at 250 ends the title screen.
// The pages take the 6 banks 128k has for them: page 5 five (a frame of 7 zones, the graphic lined up with the screen's zones: 2 frames a
// bank), pages 3 and 9 one together. Read the pictures with js7800/framepng.cjs (the logo's frames by their pattern: each matches one
// frame's exactly): the 128k and the 144k builds show the same frames (at 144k bank 1 is at $4000 and stays in), but for the frame the
// title ends on.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const draw = (screen) => `<block type="titlescreen_draw"><field name="SCREEN">${screen}</field></block>`;
const card = (type, ref, inner = '') => `<block type="${type}"><field name="CARD">${ref}</field>${inner}</block>`;
const rows = (height, width, on) => Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => (on(x, y) ? 'X' : '.')).join('')).join('\n');

const doc = yaml.load(fs.readFileSync(path.join(dir, 'title_7800.vcsgm'), 'utf8'));
const page5 = {id: 5, name: 'Page 5', backgroundColor: 0, cards: [
  {id: 1, type: 'space', lines: 34},
  {id: 2, type: '48x2', playOnce: true, frames: Array.from({length: 10}, (_, f) => ({id: f + 1, duration: 4,
    pixels: rows(48, 48, (x, y) => (x + y + 5 * f) % 7 < 3), rowColors: Array.from({length: 48}, (__, y) => 0x12 + 2 * (y % 13))}))},
  {id: 3, type: 'space', lines: 4},
  {id: 4, type: '48x1', color: 0x1C, scrollWindow: 8, scrollStart: 4, frames: [{id: 1, duration: 10, pixels: rows(24, 48, (x, y) => x <= y)}]},
]};
doc['title-screen'].screens.push(page5);
const update = [
  change('fc'),
  ifThen(compare('LT', get('fc'), num(120)), [draw(5)]),
  ifThen(compare('GTE', get('fc'), num(120)), [ifThen(compare('LT', get('fc'), num(180)), [draw(9)])]),
  ifThen(compare('GTE', get('fc'), num(180)), [draw(3)]),
  ifThen(compare('GTE', get('fc'), num(50)), [card('titlescreen_scroll_by', '5:4',
      `<field name="DIRECTION">down</field><field name="STOP">TRUE</field><value name="VALUE">${num(1)}</value>`)]),
  ifThen(compare('EQ', get('fc'), num(250)), ['<block type="titlescreen_end"></block>']),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="v_fc">fc</variable></variables>' +
  event('ev0', 'title_start', ['<block type="titlescreen_start"></block>', draw(5)], 20) + event('ev1', 'title_update', update, 300) + '</xml>';
[['titlebanks_7800', '128k'], ['titlebanks144_7800', '144k']].forEach(([name, size]) => {
  doc.configuration.projectTitle = `Title banks 7800 (${size})`;
  doc.configuration.romSize7800 = size;
  fs.writeFileSync(path.join(dir, `${name}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
