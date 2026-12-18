// usage: node tests/projects/mkvscroll7800.cjs -> tests/projects/vscroll_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration, Console
// 7800): smooth scrolling up and down of generators/b7800/background.js. Two tiles (1: solid, palette 0; 2: stripes, palette 5) and a map
// 20 tiles wide and 30 high (zone height 16, the score line below, so 11 rows shown): row r has tile 1 in column r % 20 and tile 2 in
// columns 18 and 19 on the even rows, so each row can be told apart in a picture. Player 0 (a box) stays at 40, 60; Player 1 (a box) at
// 100, 100 scrolls with the playfield.
// Gameplay update counts the frames in fc; frames 1 to 40 scroll Up (the view goes down a line a frame), 41 to 60 Down (back up a line
// a frame), 61 and on Up (2x), to the bottom edge (eb 1, ef the frame: the last top row is 30 - 11 = 19, 19 * 16 = 304 lines down).
// Read _bgsy, _bgfy, _bgfys, _spry with js7800/ramwatch.cjs, and the pictures with js7800/framepng.cjs.
// node tests/projects/mkvscroll7800.cjs bands -> vscrollbands_7800.vcsgm: the same with a top status band of 2 zones (palette 0 red there)
// and a bottom band of 2 (the score's zone and the one over it; palette 5 green, palette 7 blue there): the scrolling area is zones 2 to 9,
// the blank strip over the bottom band, and the bands' colors change on the same lines whatever the scroll.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const bands = process.argv[2] === 'bands';
const names = ['fc', 'eb', 'ef'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const pset = (player, what, value) => `<block type="sprite_player_set"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field>` +
  `<value name="VALUE">${value}</value><field name="LOOP">TRUE</field></block>`;
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const scroll = (direction) => `<block type="background_scroll"><field name="DIRECTION">${direction}</field><field name="STOPATEDGE">FALSE</field>` +
  '<field name="COLORS">FALSE</field><field name="BKCOLORS">FALSE</field></block>';
const followSet = (player, on) => `<block type="sprite_scroll_with_playfield_set"><field name="OBJECT">player${player}</field><value name="VALUE">${num(on ? 1 : 0)}</value></block>`;

const fill = (char, width, height) => Array.from({length: height}, () => char.repeat(width)).join('\n');
const animations = [{id: 0, name: 'Box', frames: [{id: 1, duration: 1, pixels: fill('3', 8, 8)}], previewWidthScale: 1}];
const tiles7800 = [
  {id: 1, palette7800: 0, solid: true, pixels: fill('1', 8, 16)},
  {id: 2, palette7800: 5, solid: false, pixels: Array.from({length: 16}, (_, y) => (y % 4 < 2 ? '3' : '1').repeat(8)).join('\n')},
];
const width = 20;
const height = 30;
const cells = Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => {
  if (x === y % width) return 1;
  if (x >= 18 && y % 2 === 0) return 2;
  return 0;
}).join(','));

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc['player-animations'] = {animations};
doc.backgrounds = {
  backgrounds: [{id: 1, name: 'Tall', pixels: '.'.repeat(32), map7800: {width, height, cells}}],
  tiles7800,
  tileFormat7800: '160A',
};
const start = [
  '<block type="background_set_select"><field name="VAR">1</field></block>',
  pset('0', 'x', num(40)), pset('0', 'y', num(60)), pset('1', 'x', num(100)), pset('1', 'y', num(100)), followSet(1, true),
];
const update = [
  change('fc'),
  ifThen(compare('LTE', get('fc'), num(40)), [scroll('up')]),
  ifThen(compare('GT', get('fc'), num(40)), [ifThen(compare('LTE', get('fc'), num(60)), [scroll('down')])]),
  ifThen(compare('GT', get('fc'), num(60)), [scroll('upup')]),
  `<block type="background_scroll_edge_reached"><field name="EDGE">bottom</field><statement name="DO">${chain([set('eb', num(1)), set('ef', get('fc'))])}</statement></block>`,
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 600) + '</xml>';
doc.configuration.projectTitle = bands ? 'Smooth scroll bands 7800' : 'Smooth scroll 7800';
doc.configuration.console = '7800';
doc.configuration.sprites7800 = 8;
if (bands) {
  doc.configuration.topBand7800 = 2;
  doc.configuration.bottomBand7800 = 2;
  doc.configuration.topBandPalettes7800 = [[0x44, 0x48, 0x4F]];
  doc.configuration.bottomBandPalettes7800 = [null, null, null, null, null, [0xC4, 0xC8, 0xCF], null, [0x84, 0x8A, 0x8F]];
}
fs.writeFileSync(path.join(dir, bands ? 'vscrollbands_7800.vcsgm' : 'vscroll_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
