// usage: node tests/projects/mksolid7800.cjs -> tests/projects/solid_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration, Console 7800):
// the blocks that test the playfield, on the 7800 the solid tiles (generators/b7800/solid.js). One solid tile; a map 20 by 11 (zone height
// 16, so a tile row is 16 lines): a border, a floor on row 9 (y 144 to 159), a wall in column 15 (x 120 to 127) from row 5 to row 8 (y 80
// to 143). Every sprite is the 8 by 8 Box.
// - Player 0 has a Platform block (jump speed 5, gravity 3, max fall 6), run at frame 40: it falls from 20, 20 onto the floor (y 136),
//   jumps, and lands again. lc counts the frames it "landed" (2 at the end), my the least y after the jump (about 100), p0 its y (136).
// - Player 1 has Undo last move and goes right a pixel a frame from 100, 120: the wall stops it at x 112 (p1, read before the move).
// - Player 2 at 40, 140 is in the floor: cp (Collided Player 2 and Playfield) 1, and Find playfield pixel moving down gives the column 5
//   and the row 9 (pc, pr). Player 3 at 40, 100 is clear: cq 0.
// - Missile 0 (4 lines tall) is fired right from 30, 100 at speed 4 with "check playfield while moving": the first frame it collides
//   with the playfield its x goes in mx (120, the wall's left edge, however fast it goes).
// - The ball (2 lines tall) at 60, 20 has gravity with "stop at playfield": it lands on the floor (y 142, by).
// Read them with js7800/ramwatch.cjs.
// node tests/projects/mksolid7800.cjs 160B -> solid160b_7800.vcsgm: the same in 160B, whose tiles are 4 clocks wide: the tile 4 pixels wide,
// the map 40 by 11, the wall in column 30 (x 120 to 123 again). The same values, but pc 10 (player 2's x 40 is column 10 there).
// node tests/projects/mksolid7800.cjs fine -> solidfine_7800.vcsgm: the 160A one with the map 14 high (the border's bottom row 13) and the
// view 5 lines down into its top row (Gameplay start scrolls Up 5 times: smooth scrolling, generators/b7800/background.js), so the
// tiles are 5 lines higher on the screen: the floor y 139 to 154, the wall y 75 to 138. Player 0 lands at y 131 (p0), the ball at 137
// (by), my 5 less (96); p1 112, cp 1, cq 0, pc 5, pr 9 (the map's row), mx 120 as before. ty: row 9 as a sprite's y (139); tr: y 139 as a row (9), tq:
// y 138 as a row (8).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['fc', 'lc', 'my', 'p0', 'p1', 'cp', 'cq', 'pc', 'pr', 'mx', 'by'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const pset = (player, what, value) => `<block type="sprite_player_set"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field>` +
  `<value name="VALUE">${value}</value><field name="LOOP">TRUE</field></block>`;
const pget = (player, what) => `<block type="sprite_player_get"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field></block>`;
const pchange = (player, what, by) => `<block type="sprite_player_change"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field>` +
  `<value name="DELTA">${num(by)}</value></block>`;
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const and = (a, b) => `<block type="logic_operation"><field name="OP">AND</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const collided = (a, b) => `<block type="collision_get"><field name="VAR0">${a}</field><field name="VAR1">${b}</field><field name="BOX">TRUE</field>` +
  '<field name="BOXMODE">whole</field></block>';
const mset = (what, value) => `<block type="sprite_missile_set"><field name="MISSILE">0</field><field name="VAR">missile0${what}</field>` +
  `<value name="VALUE">${value}</value></block>`;
const mget = (what) => `<block type="sprite_missile_get"><field name="MISSILE">0</field><field name="VAR">missile0${what}</field></block>`;
const bset = (what, value) => `<block type="sprite_ball_set"><field name="VAR">ball${what}</field><value name="VALUE">${value}</value></block>`;
const bget = (what) => `<block type="sprite_ball_get"><field name="VAR">ball${what}</field></block>`;
const fire = `<block type="sprite_missile_fire"><field name="MISSILE">0</field><value name="X">${num(30)}</value><value name="Y">${num(100)}</value>` +
  `<value name="ANGLE">${num(2)}</value><field name="DEFAULT_ANGLE">0</field><value name="SPEED">${num(4)}</value><field name="THROTTLE">FALSE</field>` +
  '<field name="DIRECTIONS16">FALSE</field><field name="EVENSPEED">FALSE</field><field name="PFCHECK">TRUE</field></block>';
const gravity = '<block type="object_gravity"><field name="ACTION">start</field><field name="OBJECT">ball</field>' +
  `<value name="PULL">${num(3)}</value><value name="MAXFALL">${num(4)}</value><field name="BOUNCE">0</field>` +
  `<value name="ANGLE">${num(128)}</value><field name="LAND">TRUE</field><field name="SPRITEWIDTH">FALSE</field></block>`;
const platform = '<block type="sprite_platformer"><field name="PLAYER">0</field>' +
  `<value name="SPEED">${num(5)}</value><value name="GRAVITY">${num(3)}</value><value name="MAXFALL">${num(6)}</value>` +
  `<field name="MULTI">FALSE</field><value name="MAXJUMPS">${num(2)}</value><field name="WALLS">FALSE</field></block>`;
const state = (player, what) => `<block type="sprite_platformer_state"><field name="PLAYER">${player}</field><field name="STATE">${what}</field></block>`;
const undo = '<block type="collision_check_position"><field name="PLAYER">1</field><field name="FRAMES">1</field><field name="BOXMODE">whole</field></block>';
const find = `<block type="background_collision_pixel_direction"><field name="SPRITE">player2</field><value name="DIRECTION">${num(4)}</value></block>`;

const fine = process.argv[2] === 'fine';
const format = fine ? '160A' : process.argv[2] || '160A';
if (fine) names.push('ty', 'tr', 'tq');
const toSprite = (row) => `<block type="background_pixel_to_sprite"><field name="AXIS">Y</field><value name="COORD">${num(row)}</value></block>`;
const toRow = (y) => `<block type="background_sprite_to_pixel"><field name="AXIS">Y</field><value name="COORD">${num(y)}</value></block>`;
const scrollUp = '<block type="background_scroll"><field name="DIRECTION">up</field><field name="STOPATEDGE">FALSE</field>' +
  '<field name="COLORS">FALSE</field><field name="BKCOLORS">FALSE</field></block>';
const narrow = format === '160B';
const fill = (char, width, height) => Array.from({length: height}, () => char.repeat(width)).join('\n');
const animations = [{id: 0, name: 'Box', frames: [{id: 1, duration: 1, pixels: fill('3', 8, 8)}], previewWidthScale: 1}];
const tiles7800 = [{id: 1, palette7800: 0, solid: true, pixels: fill('1', narrow ? 4 : 8, 16)}];
const width = narrow ? 40 : 20;
const wallColumn = narrow ? 30 : 15;
const height = fine ? 14 : 11;
const cells = Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => {
  if (y === 0 || x === 0 || x === width - 1 || y === height - 1 || y === 9) return 1;
  if (x === wallColumn && y >= 5 && y <= 8) return 1;
  return 0;
}).join(','));

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc['player-animations'] = {animations};
doc.backgrounds = {
  backgrounds: [{id: 1, name: 'Room', pixels: '.'.repeat(32), map7800: {width, height, cells}}],
  tiles7800,
  tileFormat7800: format,
};
const start = [
  '<block type="background_set_select"><field name="VAR">1</field></block>',
  ...(fine ? Array(5).fill(scrollUp) : []),
  set('my', num(255)),
  pset('0', 'x', num(20)), pset('0', 'y', num(20)),
  pset('1', 'x', num(100)), pset('1', 'y', num(120)),
  pset('2', 'x', num(40)), pset('2', 'y', num(140)),
  pset('3', 'x', num(40)), pset('3', 'y', num(100)),
  mset('height', num(4)), fire,
  bset('height', num(2)), bset('x', num(60)), bset('y', num(20)), gravity,
];
const update = [
  change('fc'),
  ifThen(compare('EQ', get('fc'), num(40)), [platform]),
  ifThen(state('0', 'landed'), [change('lc')]),
  ifThen(and(compare('GT', get('fc'), num(40)), compare('LT', pget('0', 'y'), get('my'))), [set('my', pget('0', 'y'))]),
  set('p0', pget('0', 'y')),
  set('p1', pget('1', 'x')), undo, pchange('1', 'x', 1),
  set('cp', num(0)), ifThen(collided('player2', 'playfield'), [set('cp', num(1))]),
  set('cq', num(0)), ifThen(collided('player3', 'playfield'), [set('cq', num(1))]),
  find, set('pc', '<block type="background_collision_pixel_column"></block>'), set('pr', '<block type="background_collision_pixel_row"></block>'),
  ifThen(and(collided('missile0', 'playfield'), compare('EQ', get('mx'), num(0))), [set('mx', mget('x'))]),
  set('by', bget('y')),
  ...(fine ? [set('ty', toSprite(9)), set('tr', toRow(139)), set('tq', toRow(138))] : []),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 600) + '</xml>';
doc.configuration.projectTitle = fine ? 'Solid tiles smooth scroll 7800' : narrow ? 'Solid tiles 160B 7800' : 'Solid tiles 7800';
doc.configuration.console = '7800';
doc.configuration.sprites7800 = 8;
fs.writeFileSync(path.join(dir, fine ? 'solidfine_7800.vcsgm' : narrow ? 'solid160b_7800.vcsgm' : 'solid_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
