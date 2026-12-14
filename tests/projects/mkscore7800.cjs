// usage: node tests/projects/mkscore7800.cjs [160B] -> tests/projects/score_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration, Console
// 7800; 160B: score160b_7800.vcsgm, the tiles' format 160B, whose digits are two characters each): the score of generators/b7800/score.js,
// shown in palette 2, no background. Gameplay start sets it to 123456 and reads digits 1 and 6 (d1 1, d6 6); Gameplay update counts the
// frames in fc and at
//   fc 10 adds 1000 (124456), 20 adds -456 (124000), 30 sets it to fc + 200 (000230), 40 adds fc (000270), 50 sets digit 1 to 9 and adds 3
//   to digit 6 (900273), 60 shows dc (66, $42: the decimal counter's byte as it is) in digits 3 and 4 (904273), 70 sets the score color
//   to $48 and reads it back (sc 72).
// Read score0, score0+1, score0+2 with js7800/ramwatch.cjs (HEX=1: the digits), and the picture with js7800/framepng.cjs: the six digits
// at the bottom.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const narrow = process.argv[2] === '160B';
const names = ['fc', 'd1', 'd6', 'dc', 'sc'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const at = (frame, list) => ifThen(compare('EQ', get('fc'), num(frame)), list);
const plus = (a, b) => `<block type="math_arithmetic"><field name="OP">ADD</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const scoreSet = (value) => `<block type="score_set"><value name="VALUE">${value}</value></block>`;
const scoreChange = (value) => `<block type="score_change"><value name="DELTA">${value}</value></block>`;
const digitGet = (digit) => `<block type="score_digit_get"><field name="DIGIT">${digit}</field></block>`;

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc.backgrounds = {...(doc.backgrounds || {}), tileFormat7800: narrow ? '160B' : '160A'};
const start = [scoreSet(num(123456)), set('d1', digitGet(1)), set('d6', digitGet(6)), set('dc', num(66))];
const update = [
  change('fc'),
  at(10, [scoreChange(num(1000))]),
  at(20, [scoreChange(num(-456))]),
  at(30, [scoreSet(plus(get('fc'), num(200)))]),
  at(40, [scoreChange(get('fc'))]),
  at(50, [`<block type="score_digit_set"><field name="DIGIT">1</field><value name="VALUE">${num(9)}</value></block>`,
    `<block type="score_digit_change"><field name="DIGIT">6</field><value name="DELTA">${num(3)}</value></block>`]),
  at(60, [`<block type="score_digits_decimal_set"><field name="PAIR">1</field>${field('dc')}</block>`]),
  at(70, [`<block type="score_color_set"><value name="VALUE">${num(72)}</value></block>`, set('sc', '<block type="score_color_get"></block>')]),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 400) + '</xml>';
doc.configuration.projectTitle = narrow ? 'Score 160B 7800' : 'Score 7800';
doc.configuration.console = '7800';
doc.configuration.showScore = true;
doc.configuration.scorePalette7800 = 2;
fs.writeFileSync(path.join(dir, narrow ? 'score160b_7800.vcsgm' : 'score_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
