// usage: node tests/projects/mktextfx7800.cjs [ID] -> tests/projects/textfx_7800.vcsgm (ID: textfxid_7800.vcsgm, see below) (from tv_dpc_score_ntsc.vcsgm's configuration and Text
// tab font, Console 7800, tiles 160A): the text blocks of generators/b7800/text.js past Show text, in the Text palette 1, no score.
// Messages: 1 "THIS MESSAGE SCROLLS ALONG" (26 letters: scrolls 14), 2 "ONE TWO THREE FOUR" on four lines, wrapped to line 2, 3 "BLINK".
// Gameplay start shows the typed "TYPED" at row 8, then message 2 at row 4 (the area: rows 4 and 5, 2 lines past), and fades the text to
//   $4F over 40 frames (When it has finished fading: f = fc).
// Gameplay update counts the frames in fc and
//   at fc 20 scrolls the lines down 2 (THREE and FOUR), 25 down 1 (no change: the last), 30 up 1 (TWO and THREE);
//   40 scrolls message 1 by name at row 1 (every 2 frames, waits 10 at the ends); while it is at the right end r = 1;
//   120 pauses it, 140 unpauses it; 150 Clear text after 20 frames (every row clear at 170);
//   175 shows message 3 at row 2 and blinks it 2 times, then clears it (When blinking is done: b = fc);
//   250 shows the typed "ROWTWO" on row 2 of the area (row 3, row 2 blank).
// ID: at 40 message 1 scrolls by number and starts at the end (_txto 14, r = 1 at once); at 250 Show text row by number shows the first
//   line of message 2 (ONE) on row 1 of the area (row 2, row 3 blank).
// Read _txto, _txtss, _txthi+1 to +8, _txtcol, fc, r, b and f with js7800/ramwatch.cjs, and the pictures with js7800/framepng.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const byId = process.argv[2] === 'ID';
const names = ['fc', 'r', 'b', 'f'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const at = (frame, list) => ifThen(compare('EQ', get('fc'), num(frame)), list);
const named = (type, id, extra = '') => `<block type="${type}"><mutation pick="name"></mutation><field name="PICK_BY">name</field>` +
  `<field name="TEXT_ID">${id}</field>${extra}</block>`;
const row = (n) => `<value name="ROW">${num(n)}</value>`;

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc.backgrounds = {...(doc.backgrounds || {}), tileFormat7800: '160A'};
doc['text-strings'] = {textStrings: [
  {id: 1, name: 'Long', text: 'THIS MESSAGE SCROLLS ALONG', justify: 'left', wrapToLine2: false},
  {id: 2, name: 'Lines', text: 'ONE\nTWO\nTHREE\nFOUR', justify: 'left', wrapToLine2: true},
  {id: 3, name: 'Blink', text: 'BLINK', justify: 'center', wrapToLine2: false},
]};
const start = [
  `<block type="text_minikernel_show"><field name="TEXT">TYPED</field>${row(8)}</block>`,
  named('text_7800_show', 2, row(4)),
  `<block type="text_minikernel_fade_to"><value name="VALUE">${num(79)}</value><value name="FRAMES">${num(40)}</value></block>`,
];
const lines = (dir2, n) => `<block type="text_minikernel_line_scroll_${dir2}"><field name="LINES">${n}</field></block>`;
const control = (action) => `<block type="text_minikernel_scroll_control"><field name="ACTION">${action}</field></block>`;
const update = [
  change('fc'),
  at(20, [lines('down', 2)]),
  at(25, [lines('down', 1)]),
  at(30, [lines('up', 1)]),
  at(40, [byId ? '<block type="text_minikernel_show_named_scroll"><mutation pick="id"></mutation><field name="PICK_BY">id</field>' +
    `<field name="START_AT_END">TRUE</field><value name="VALUE">${num(1)}</value><value name="SCROLL_SPEED">${num(2)}</value>` +
    `<value name="SCROLL_PAUSE">${num(10)}</value>${row(1)}</block>` :
    named('text_minikernel_show_named_scroll', 1, '<field name="START_AT_END">FALSE</field>' +
      `<value name="SCROLL_SPEED">${num(2)}</value><value name="SCROLL_PAUSE">${num(10)}</value>${row(1)}`)]),
  ifThen('<block type="text_minikernel_scroll_at"><field name="SIDE">right</field></block>', [set('r', num(1))]),
  at(120, [control('pause')]),
  at(140, [control('unpause')]),
  at(150, [`<block type="text_minikernel_clear_after"><value name="FRAMES">${num(20)}</value></block>`]),
  at(175, [named('text_7800_show', 3, row(2)), '<block type="text_minikernel_blink"><field name="FOREVER">FALSE</field>' +
    `<field name="CLEAR">TRUE</field><value name="TIMES">${num(2)}</value></block>`]),
  at(250, [byId ? '<block type="text_minikernel_show_named_row"><mutation pick="id"></mutation><field name="PICK_BY">id</field>' +
    `<field name="ROW">1</field><value name="VALUE">${num(2)}</value></block>` :
    '<block type="text_minikernel_show_row"><field name="ROW">2</field><field name="TEXT">ROWTWO</field></block>']),
  `<block type="text_minikernel_blink_done"><statement name="DO">${set('b', get('fc'))}</statement></block>`,
  `<block type="text_minikernel_fade_finished"><statement name="DO">${set('f', get('fc'))}</statement></block>`,
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 400) + '</xml>';
doc.configuration.projectTitle = byId ? 'Text effects by number 7800' : 'Text effects 7800';
doc.configuration.console = '7800';
doc.configuration.showScore = false;
doc.configuration.textPalette7800 = 1;
doc.configuration.textMaxDisplayWidth = 12;
fs.writeFileSync(path.join(dir, byId ? 'textfxid_7800.vcsgm' : 'textfx_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
