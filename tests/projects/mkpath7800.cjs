// usage: node tests/projects/mkpath7800.cjs [cart|tall|tallcart|bigcart|zig] -> tests/projects/path_7800.vcsgm (path_cart_7800.vcsgm with "cart": a ROM
// size with RAM on the cartridge, the whole map searched; path_tall_7800.vcsgm and path_tallcart_7800.vcsgm: the tall map below), from fliptile_7800.vcsgm's configuration: path finding (asked 2026-12-28; generators/
// b7800/pathfind.js). A 20 x 11 map of 8 x 16 tiles: a solid border (tile 1) and a wall down column 10 from row 1 to row 8 (row 9 open
// under it). Player 0 (8 x 8) starts at 16, 16 (cell 2, 1) and is moved "around walls" to 140, 16 (cell 17, 1) at speed 2: it goes down
// the left of the wall, through the gap and up the right. Player 1 (8 x 8) at 16, 144 (cell 2, 9) has a Find path to 140, 144 at frame 200
// (after Player 0's): the path blocks read it. Gameplay update: fc counts the frames; ar Player 0 arrived; st, pd and pl Player 0's path
// found (1), direction, steps left, corners and the first corner's x and y (pc, px, py) until frame 200, then Player 1's. Check with js7800/ramwatch.cjs (_sprx, _spry, the variables).
// The tall map: 20 x 16 (the screen shows the rows 0 to 11), the wall down column 10 to row 12: the way round is rows 13 and 14, under the
// screen (y 208 to 239): found with the cartridge's RAM (tallcart), none on the screen's part (tall), for both players. bigcart: the first
// map in a 40 x 40 one (the rest open), its cells more than the console's RAM holds (64 x 40 bytes): they go in the cartridge's RAM.
// zig: a 32 x 11 map (the window holds it all), walls down the odd columns 3 to 29, open at the bottom row (9) and the top (1) by turns:
// more corners than the 16 a path keeps, so Player 0 (to 240, 16, and Player 1's Find to 240, 144) stops at its 16th corner (_pfpt 1),
// searches again from there and goes on.
// open: no wall down column 10 (a room), Player 0 moved to 140, 112 (cell 17, 7) and Player 1's Find to 140, 16: the corners show how
// the diagonal cost bends the paths.
// DIAG=SAME|HALF|DOUBLE: a Set path diagonal cost block first in the gameplay start (written as path_<mode>_<diag>...); BEND=LOW|HIGH|NONE
// a Set path bend cost block (with OUT only); OUT=<file> writes
// there instead.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const mode = process.argv[2] || '';
const cart = /cart/.test(mode);
const tall = /tall/.test(mode);
const big = /big/.test(mode);
const zig = /zig/.test(mode);
const open = /open/.test(mode);
// WALK=1: Player 1's Find path to endX, 16, then at frame 250 a Move to around walls there (it walks the path found, no search again);
// WALK=moved: Player 1 put at 16, 16 at frame 240 first (off the cell its path was found from: searched again from there).
const walk = process.env.WALK || '';
const diag = process.env.DIAG || '';
const diagBlock = [...(diag ? [`<block type="path_diagonal_cost"><field name="COST">${diag}</field></block>`] : []),
  ...(process.env.BEND ? [`<block type="path_bend_cost"><field name="COST">${process.env.BEND}</field></block>`] : [])];
const names = ['fc', 'ar', 'st', 'pd', 'pl', 'pc', 'px', 'py'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifElse = (condition, then, otherwise) => `<block type="controls_if"><mutation else="1"></mutation><value name="IF0">${condition}</value>` +
  `<statement name="DO0">${chain(then)}</statement><statement name="ELSE">${chain(otherwise)}</statement></block>`;
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const pset = (player, what, value) => `<block type="sprite_player_set"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field>` +
  `<value name="VALUE">${value}</value><field name="LOOP">TRUE</field></block>`;
const seek = (object, x, y, speed) => `<block type="object_seek_to"><field name="OBJECT">${object}</field><value name="X">${num(x)}</value>` +
  `<value name="Y">${num(y)}</value><value name="SPEED">${num(speed)}</value><field name="THROTTLE">FALSE</field><field name="AXIS">FALSE</field>` +
  '<field name="AROUND">TRUE</field></block>';
const find = (object, x, y) => `<block type="path_find"><field name="OBJECT">${object}</field><value name="X">${num(x)}</value><value name="Y">${num(y)}</value></block>`;
const status = (object) => `<block type="path_status"><field name="OBJECT">${object}</field><field name="STATUS">FOUND</field></block>`;
const reads = (object) => [ifElse(status(object), [set('st', num(1))], [set('st', num(0))]),
set('pd', `<block type="path_direction"><field name="OBJECT">${object}</field></block>`),
set('pl', `<block type="path_length"><field name="OBJECT">${object}</field></block>`),
set('pc', `<block type="path_corners"><field name="OBJECT">${object}</field></block>`),
...['X', 'Y'].map((axis) => set(`p${axis.toLowerCase()}`, `<block type="path_corner"><field name="OBJECT">${object}</field><value name="N">${num(1)}</value>` +
  `<field name="AXIS">${axis}</field></block>`))];

const fill = (char, width, height) => Array.from({length: height}, () => char.repeat(width)).join('\n');
const tiles7800 = [{id: 1, palette7800: 0, solid: true, pixels: fill('1', 8, 16)}];
const width = big ? 40 : zig ? 32 : 20;
const endX = zig ? 240 : 140;
const height = big ? 40 : tall ? 16 : 11;
const cells = Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => {
  if (y === 0 || x === 0 || x === width - 1 || y === height - 1) return 1;
  if (zig) return x % 2 === 1 && x >= 3 && x <= 29 && y !== (x % 4 === 3 ? 9 : 1) ? 1 : 0;
  if (!open && x === 10 && y <= (tall ? 12 : 8)) return 1;
  if (big && ((x === 19 && y <= 10) || (y === 10 && x <= 19))) return 1;
  return 0;
}).join(','));

const doc = yaml.load(fs.readFileSync(path.join(dir, 'fliptile_7800.vcsgm'), 'utf8'));
doc.backgrounds = {backgrounds: [{id: 1, name: 'Maze', pixels: '.'.repeat(32), map7800: {width, height, cells}}], tiles7800, tileFormat7800: '160A'};
doc['player-animations'] = {animations: [{id: 0, name: 'Box', frames: [{id: 1, duration: 1, pixels: fill('1', 8, 8)}], previewWidthScale: 1}]};
if (cart) doc.configuration.romSize7800 = '32kRAM';
const start = [...diagBlock, '<block type="background_set_select"><field name="VAR">1</field></block>',
  pset(0, 'x', num(16)), pset(0, 'y', num(16)), pset(1, 'x', num(16)), pset(1, 'y', num(144)), seek('player0', endX, open ? 112 : 16, 2)];
const update = [
  change('fc'),
  ifElse('<block type="object_seek_arrived"><field name="OBJECT">player0</field></block>', [set('ar', num(1))], [set('ar', num(0))]),
  ifThen(compare('EQ', get('fc'), num(200)), [find('player1', endX, walk ? 16 : open ? 16 : 144)]),
  ...(walk === 'moved' ? [ifThen(compare('EQ', get('fc'), num(240)), [pset(1, 'x', num(16)), pset(1, 'y', num(16))])] : []),
  ...(walk ? [ifThen(compare('EQ', get('fc'), num(250)), [seek('player1', endX, 16, 2)])] : []),
  ifElse(compare('LT', get('fc'), num(200)), reads('player0'), reads('player1')),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 600) + '</xml>';
doc.configuration.projectTitle = `Path ${mode} 7800`.replace('  ', ' ');
fs.writeFileSync(process.env.OUT || path.join(dir, `path_${mode ? mode + '_' : ''}${diag ? diag.toLowerCase() + '_' : ''}7800.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
