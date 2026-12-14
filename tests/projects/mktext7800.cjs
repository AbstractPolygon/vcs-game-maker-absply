// usage: node tests/projects/mktext7800.cjs [160B] -> tests/projects/text_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration and Text
// tab font, Console 7800; 160B: text160b_7800.vcsgm, the tiles' format 160B, whose letters are 4 clocks wide): the text of
// generators/b7800/text.js in the Text palette 1, no background, the score shown. Messages: 1 "HELLO WORLD!" and "LINE 2" (centered,
// wrapped to line 2), 2 "SCORE", 3 "GAME OVER" (centered).
// Gameplay start shows 1 at row 2 (rows 2 and 3) and 2 at row 6 by name; Gameplay update counts the frames in fc and at
//   fc 30 clears row 6, 40 shows message 3 by number at row 8, 50 sets the text color to $1A, 60 shows number 0 at row 2 (row 2 cleared,
//   row 3 keeps LINE 2), 70 clears every row.
// Read _txthi+2, +3, +6, +8 (not 0: a line shown) with js7800/ramwatch.cjs, and the pictures with js7800/framepng.cjs (frames 20, 45, 65).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const narrow = process.argv[2] === '160B';
const names = ['fc', 'n'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const at = (frame, list) => ifThen(compare('EQ', get('fc'), num(frame)), list);
const showNamed = (id, row) => `<block type="text_7800_show"><mutation pick="name"></mutation><field name="PICK_BY">name</field>` +
  `<field name="TEXT_ID">${id}</field><value name="ROW">${num(row)}</value></block>`;
const showId = (value, row) => `<block type="text_7800_show"><mutation pick="id"></mutation><field name="PICK_BY">id</field>` +
  `<value name="VALUE">${value}</value><value name="ROW">${num(row)}</value></block>`;

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc.backgrounds = {...(doc.backgrounds || {}), tileFormat7800: narrow ? '160B' : '160A'};
doc['text-strings'] = {textStrings: [
  {id: 1, name: 'Hello', text: 'HELLO WORLD!\nLINE 2', justify: 'center', wrapToLine2: true},
  {id: 2, name: 'Score', text: 'SCORE', justify: 'left', wrapToLine2: false},
  {id: 3, name: 'Over', text: 'GAME OVER', justify: 'center', wrapToLine2: false},
]};
const start = [showNamed(1, 2), showNamed(2, 6)];
const update = [
  change('fc'),
  at(30, [`<block type="text_7800_clear_row"><value name="ROW">${num(6)}</value></block>`]),
  at(40, [set('n', num(3)), showId(get('n'), 8)]),
  at(50, [`<block type="text_minikernel_set_color"><field name="ROW">both</field><value name="VALUE">${num(26)}</value></block>`]),
  at(60, [showId(num(0), 2)]),
  at(70, ['<block type="text_minikernel_clear"></block>']),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 400) + '</xml>';
doc.configuration.projectTitle = narrow ? 'Text 160B 7800' : 'Text 7800';
doc.configuration.console = '7800';
doc.configuration.showScore = true;
doc.configuration.textPalette7800 = 1;
doc.configuration.textMaxDisplayWidth = 12;
fs.writeFileSync(path.join(dir, narrow ? 'text160b_7800.vcsgm' : 'text_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
