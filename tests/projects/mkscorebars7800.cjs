// usage: node tests/projects/mkscorebars7800.cjs [160B] -> tests/projects/scorebars_7800.vcsgm (from score_7800's base, Console 7800, the
// Score tab's layout 3+3; 160B: scorebars160b_7800.vcsgm, tiles 160B, one score and only the bar blocks): the score bars and the two
// scores of generators/b7800/score.js. Gameplay start sets the score to 123456, bar 1 to health 5 and bar 2 to lives 3, and reads
// l (left, 123), r (right, 456: 255, the most it reads) and u1 (bar 1's units, 5); Gameplay update counts the frames in fc and at
//   fc 10 adds 5 to the left and 100 to the right (128556), 20 sets the right to 5 and takes 10 from it (128000: it stops at 0),
//   30 sets the left to 250 and takes 3 from it (247000), 40 reads l2 (247) and r2 (0), 50 takes 2 from bar 1's health (3 units,
//   $07) and adds one (a variable) to bar 2's lives (4 dots, $AA) and reads u2 (4), 60 shows the layout 4+2, sets the right to 42 and
//   adds 100 to it (247099: it stops at 99) and reads r3 (99) and l3 (2470: 255), 70 shows one score and reads l4 (0), 80 sets the
//   bars' color to 72.
// In 160B the bars go health 5 and lives 3, then at fc 50 the same changes.
// Read score0 to score0+2, _scorebar1 and _scorebar2 with js7800/ramwatch.cjs, and the pictures with js7800/framepng.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const narrow = process.argv[2] === '160B';
const names = ['fc', 'l', 'r', 'u1', 'l2', 'r2', 'u2', 'l3', 'r3', 'l4', 'one'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const at = (frame, list) => ifThen(compare('EQ', get('fc'), num(frame)), list);
const scoreSet = (value) => `<block type="score_set"><value name="VALUE">${value}</value></block>`;
const side = (which, kind, value) => `<block type="score_${which}_${kind}"><value name="${kind === 'set' ? 'VALUE' : 'DELTA'}">${value}</value></block>`;
const sideGet = (which) => `<block type="score_${which}_get"></block>`;
const bar = (type, n, input, value) => `<block type="${type}"><field name="VAR">pfscore${n}</field><value name="${input}">${value}</value></block>`;
const units = (n) => `<block type="score_bar_units"><field name="VAR">pfscore${n}</field></block>`;
const layout = (key) => `<block type="score_layout_set"><field name="LAYOUT">${key}</field></block>`;

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc.backgrounds = {...(doc.backgrounds || {}), tileFormat7800: narrow ? '160B' : '160A'};
const start = [scoreSet(num(123456)), bar('score_bar_set_health', 1, 'VALUE', num(5)), bar('score_bar_set_lives', 2, 'VALUE', num(3)),
  set('u1', units(1)), set('one', num(1)), ...(narrow ? [] : [set('l', sideGet('left')), set('r', sideGet('right'))])];
const update = [
  change('fc'),
  ...(narrow ? [] : [
    at(10, [side('left', 'change', num(5)), side('right', 'change', num(100))]),
    at(20, [side('right', 'set', num(5)), side('right', 'change', num(-10))]),
    at(30, [side('left', 'set', num(250)), side('left', 'change', num(-3))]),
    at(40, [set('l2', sideGet('left')), set('r2', sideGet('right'))]),
  ]),
  at(50, [bar('score_bar_change_health', 1, 'DELTA', num(-2)), bar('score_bar_change_lives', 2, 'DELTA', get('one')), set('u2', units(2))]),
  ...(narrow ? [] : [
    at(60, [layout('4+2'), side('right', 'set', num(42)), side('right', 'change', num(100)), set('r3', sideGet('right')), set('l3', sideGet('left'))]),
    at(70, [layout('normal'), set('l4', sideGet('left'))]),
  ]),
  at(80, [`<block type="score_bar_color_set"><value name="VALUE">${num(72)}</value></block>`]),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 400) + '</xml>';
doc.configuration.projectTitle = narrow ? 'Score bars 160B 7800' : 'Score bars 7800';
doc.configuration.console = '7800';
doc.configuration.showScore = true;
doc.configuration.scorePalette7800 = 2;
doc.configuration.scoreLayout = narrow ? 'normal' : '3+3';
fs.writeFileSync(path.join(dir, narrow ? 'scorebars160b_7800.vcsgm' : 'scorebars_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
