// usage: node tests/projects/mkscorefx7800.cjs -> tests/projects/scorefx_7800.vcsgm (from score_7800's base, Console 7800): the score's
// color effects and background row of generators/b7800/score.js. Gameplay start sets the score to 123456 and bar 1 to health 8, and
// the score's background color to $84; Gameplay update counts the frames in fc and
//   at fc 10 fades the score's color to $36 over 40 frames (a step every 10 frames), and When Score color has finished fading sets fd
//   to fc; at 80 flashes the digits and the bars $1E every 4 frames, 3 times; at 120 sets the line hue to $C0 (the score keeps its
//   brightness: $C6); at 130 sets the background color to $44.
// Read _scorecol, _sflnd, _sflnb and fd with js7800/ramwatch.cjs, and the pictures with js7800/framepng.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['fc', 'fd'];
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
const bar = (type, n, input, value) => `<block type="${type}"><field name="VAR">pfscore${n}</field><value name="${input}">${value}</value></block>`;
const valueBlock = (type, value) => `<block type="${type}"><value name="VALUE">${value}</value></block>`;
const fadeTo = (color, frames) => `<block type="score_fade_to"><value name="VALUE">${num(color)}</value><value name="FRAMES">${num(frames)}</value></block>`;
const fadeDone = (list) => `<block type="score_fade_finished"><statement name="DO">${chain(list)}</statement></block>`;
const flash = (target, color, frames, times) => `<block type="score_flash"><field name="TARGET">${target}</field><value name="VALUE">${num(color)}</value>` +
  `<value name="FRAMES">${num(frames)}</value><value name="TIMES">${num(times)}</value></block>`;

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc.backgrounds = {...(doc.backgrounds || {}), tileFormat7800: '160A'};
const start = [scoreSet(num(123456)), bar('score_bar_set_health', 1, 'VALUE', num(8)), valueBlock('score_bk_color_set', num(0x84))];
const update = [
  change('fc'),
  at(10, [fadeTo(0x36, 40)]),
  fadeDone([set('fd', get('fc'))]),
  at(80, [flash('both', 0x1E, 4, 3)]),
  at(120, [valueBlock('score_line_hue_set', num(0xC0))]),
  at(130, [valueBlock('score_bk_color_set', num(0x44))]),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 400) + '</xml>';
doc.configuration.projectTitle = 'Score effects 7800';
doc.configuration.console = '7800';
doc.configuration.showScore = true;
doc.configuration.scorePalette7800 = 2;
doc.configuration.scoreLayout = 'normal';
fs.writeFileSync(path.join(dir, 'scorefx_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
