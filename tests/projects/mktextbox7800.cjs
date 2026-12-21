// usage: node tests/projects/mktextbox7800.cjs [160B|narrow] -> tests/projects/textbox_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration and
// Text tab font, Console 7800, as mktext7800.cjs): text anywhere on the screen and the text box (asked 2026-12-20, generators/b7800/text.js).
// 160B: textbox160b_7800.vcsgm (letters 4 clocks wide, one a character); narrow: textboxnarrow_7800.vcsgm (Double-wide tiles off);
// cursor: textboxcursor_7800.vcsgm, with the Text tab's scroll cursor, the text's background color ($40) and, first at the start, "A LONG
// SCROLLING MESSAGE HERE" scrolling at row 10, x 30 (the box then takes the text area: the cursor on its bottom row).
// One frame (Frame 1, palette 2): a line along the outer sides, the fill empty. Messages: 1 "HELLO THERE. THIS IS A TEXT BOX WITH WORDS
// THAT WRAP TO ITS WIDTH." (left), 2 "CENTERED\nSECOND LINE" (centered), 3 "TOP" (left).
// Gameplay start: message 3 at row 0, x 4; the box (x 16, row 2, 12 by 5) with message 1 in it. Gameplay update counts the frames in fc:
//   60 scrolls the box's lines down 1, 90 resizes it to 16 by 4, 120 moves it to x 0, row 7, 150 shows message 2 (by number) in it,
//   180 hides it.
// Read the frames with js7800/framepng.cjs (30, 75, 105, 135, 165, 195).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const kind = process.argv[2] || '';
const names = ['fc'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const at = (frame, list) => ifThen(compare('EQ', get('fc'), num(frame)), list);
const values = (pairs) => Object.entries(pairs).map(([name, n]) => `<value name="${name}">${num(n)}</value>`).join('');
const showAt = (id, row, x) => `<block type="text_7800_show"><mutation pick="name"></mutation><field name="PICK_BY">name</field>` +
  `<field name="TEXT_ID">${id}</field>${values({ROW: row, X: x})}</block>`;
const boxShow = (x, row, width, height) => `<block type="text_7800_box_show"><field name="FRAME">1</field>${values({X: x, ROW: row, WIDTH: width, HEIGHT: height})}</block>`;
const boxText = (id) => `<block type="text_7800_box_text"><mutation pick="name"></mutation><field name="PICK_BY">name</field><field name="TEXT_ID">${id}</field></block>`;
const boxTextId = (n) => `<block type="text_7800_box_text"><mutation pick="id"></mutation><field name="PICK_BY">id</field><value name="VALUE">${num(n)}</value></block>`;

// (A frame piece, a character wide (8 pixels, 4 in 160B or with Double-wide tiles off) and 16 tall: the build fits it to the zone's height.
// The outer side of the box in color 1.)
const across = kind === '160B' || kind === 'narrow' ? 4 : 8;
const piece = (key) => Array.from({length: 16}, (_, y) => Array.from({length: across}, (__, x) =>
  ((key[0] === 't' && y === 0) || (key[0] === 'b' && y === 15) || ((key === 'l' || key[1] === 'l') && x === 0) ||
    ((key === 'r' || key[1] === 'r') && x === across - 1) ? 'X' : '.')).join('')).join('\n');

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc.backgrounds = {...(doc.backgrounds || {}), tileFormat7800: kind === '160B' ? '160B' : '160A'};
doc['text-strings'] = {textStrings: [
  {id: 1, name: 'Long', text: 'HELLO THERE. THIS IS A TEXT BOX WITH WORDS THAT WRAP TO ITS WIDTH.', justify: 'left', wrapToLine2: false},
  {id: 2, name: 'Centered', text: 'CENTERED\nSECOND LINE', justify: 'center', wrapToLine2: false},
  {id: 3, name: 'Top', text: 'TOP', justify: 'left', wrapToLine2: false},
]};
doc['text-frames'] = {frames: [{id: 1, name: 'Frame 1', palette7800: kind === '160B' ? 0 : 2,
  pieces: Object.fromEntries(['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br'].map((key) => [key, piece(key)]))}]};
const scrolling = '<block type="text_minikernel_show_scroll"><field name="TEXT">A LONG SCROLLING MESSAGE HERE</field>' +
  `${values({ROW: 10, X: 30, SCROLL_SPEED: 8, SCROLL_PAUSE: 20})}</block>`;
const background = `<block type="text_minikernel_set_background">${values({VALUE: 0x40})}</block>`;
const start = [...(kind === 'cursor' ? [background, scrolling] : []), showAt(3, 0, 4), boxShow(16, 2, 12, 5), boxText(1)];
const update = [
  change('fc'),
  at(60, ['<block type="text_minikernel_line_scroll_down"><field name="LINES">1</field></block>']),
  at(90, [`<block type="text_7800_box_resize">${values({WIDTH: 16, HEIGHT: 4})}</block>`]),
  at(120, [`<block type="text_7800_box_move">${values({X: 0, ROW: 7})}</block>`]),
  at(150, [boxTextId(2)]),
  at(180, ['<block type="text_7800_box_hide"></block>']),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 400) + '</xml>';
doc.configuration.projectTitle = `Text box 7800 ${kind}`.trim();
doc.configuration.console = '7800';
doc.configuration.showScore = true;
doc.configuration.textPalette7800 = 1;
doc.configuration.textMaxDisplayWidth = 12;
if (kind === 'narrow') doc.configuration.doubleWide7800 = false;
if (kind === 'cursor') doc.configuration.enableTextScrollCursor = true;
const out = {'': 'textbox_7800.vcsgm', '160B': 'textbox160b_7800.vcsgm', narrow: 'textboxnarrow_7800.vcsgm', cursor: 'textboxcursor_7800.vcsgm'}[kind];
fs.writeFileSync(path.join(dir, out), yaml.dump(doc, {lineWidth: -1}));
console.log('ok', out);
