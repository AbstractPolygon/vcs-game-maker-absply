// usage: node tests/projects/mktextbg7800.cjs -> tests/projects/textbg_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration and Text tab
// font, Console 7800, tiles 160A, Text palette 1, no score; the Text tab's scroll cursor on, blinking every 8 frames): the text's background
// row, scroll cursor and end icon of generators/b7800/text.js, and the 2600's Show text block.
// Messages: 1 "TOP", 2 "ONE TWO THREE FOUR" on four lines, wrapped to line 2.
// Gameplay start shows message 1 with the 2600's Show text (row 0), then message 2 at row 4 (the area: rows 4 and 5, 2 lines past), sets
//   the background color to $04 (dark gray: the letters are blue), the cursor's color to $1E and the end icon's to $C8.
// Gameplay update counts the frames in fc and
//   at fc 30 scrolls the lines down 2 (at the end: the end icon), 60 hides the cursor, 80 shows it, 100 sets the background color to $44,
//   120 blinks the text 2 times (the background rows stay).
// Read _txto, _txtam, _txtss, _txtcc, _txtec and fc with js7800/ramwatch.cjs, and the pictures with js7800/framepng.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['fc'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const at = (frame, list) => ifThen(compare('EQ', get('fc'), num(frame)), list);
const named = (type, id, extra = '') => `<block type="${type}"><mutation pick="name"></mutation><field name="PICK_BY">name</field>` +
  `<field name="TEXT_ID">${id}</field>${extra}</block>`;
const row = (n) => `<value name="ROW">${num(n)}</value>`;
const valueBlock = (type, value) => `<block type="${type}"><value name="VALUE">${value}</value></block>`;
const cursor = (action) => `<block type="text_minikernel_scroll_cursor_visible"><field name="ACTION">${action}</field></block>`;

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc.backgrounds = {...(doc.backgrounds || {}), tileFormat7800: '160A'};
doc['text-strings'] = {textStrings: [
  {id: 1, name: 'Top', text: 'TOP', justify: 'left', wrapToLine2: false},
  {id: 2, name: 'Lines', text: 'ONE\nTWO\nTHREE\nFOUR', justify: 'left', wrapToLine2: true},
]};
const start = [
  named('text_minikernel_show_named', 1),
  named('text_7800_show', 2, row(4)),
  valueBlock('text_minikernel_set_background', num(0x04)),
  valueBlock('text_minikernel_set_cursor_color', num(0x1E)),
  valueBlock('text_minikernel_set_end_icon_color', num(0xC8)),
];
const update = [
  change('fc'),
  at(30, ['<block type="text_minikernel_line_scroll_down"><field name="LINES">2</field></block>']),
  at(60, [cursor('hide')]),
  at(80, [cursor('show')]),
  at(100, [valueBlock('text_minikernel_set_background', num(0x44))]),
  at(120, [`<block type="text_minikernel_blink"><field name="FOREVER">FALSE</field><field name="CLEAR">FALSE</field><value name="TIMES">${num(2)}</value></block>`]),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 400) + '</xml>';
doc.configuration.projectTitle = 'Text background 7800';
doc.configuration.console = '7800';
doc.configuration.showScore = false;
doc.configuration.textPalette7800 = 1;
doc.configuration.enableTextScrollCursor = true;
doc.configuration.textScrollCursorBlinkSpeed = 8;
fs.writeFileSync(path.join(dir, 'textbg_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
