// usage: node tests/projects/mkmove7800.cjs -> tests/projects/move_7800.vcsgm and move2_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration, Console 7800,
// 8 sprites): the behavior blocks of the 7800basic generator (generators/b7800/motion.js). Check it with js7800/ramwatch.cjs, the places
// read as _sprx+N and _spry+N (Players 0 to 6 are 0 to 6, then Missile 0 7, Missile 1 8, the ball 9).
// At the start of the game (every sprite on Box, 8x8):
//   Player 0 at 10, 20 moves to 60, 50 at speed 2 (both axes at once); ar = arrived (1 from the frame it gets there, about 25 frames on);
//   Player 1 is locked to Player 0, 10 right and 4 up (252);
//   Player 2 at 100, 20 moves to 104, 24 at speed 1 one axis at a time (x to 104 first, then y);
//   Missile 0 fired from 20, 100 at angle 2 (right), speed 3: x 23, 26 ...; off screen past 159: stopped at 0, 0 and of = 1;
//   Missile 1 fired from 80, 150 at angle 1 of 16 directions (up leaning right), speed 2: x up 1 and y down 2 a frame;
//   Player 3 fired from 10, 60 at angle 64 of any direction, speed 1: x up 1 a frame; fa = its fire angle, 64;
//   Player 4 at 10, 80 accelerates right (direction 2), rate 1, max speed 3: x up 1, 2, 3, 3 ...;
//   Player 5 fired from 10, 120 right at speed 4, decelerating by 1 (from the frame of the shot): x up 3, 2, 1, then stays;
//   the ball at 50, 0 (4 rows) falls by gravity (pull 8: 1 a frame more each frame, max 4), and bounces off the bottom edge
//   (188 = 192 less its 4 rows) keeping half its speed (-2, -1 after that frame's gravity: it rests on the edge, 188 to 190);
//   Player 6 fired from 10, 170 right at speed 2 bounces when its x is 100 or more: back to the left.
// move2_7800.vcsgm, c counting the frames of the game from 1 (named c2 in the program: 7800basic has a c):
//   Player 0 fired from 10, 10 down-right (3) at speed 2, same speed at every angle: x and y up 1.4 a frame (45 * 2 * 4 / 256);
//   Player 1 fired from 30, 10 at angle 255 (none) with the default 4 (down), speed 1: y up 1 a frame;
//   Player 2 fired from 10, 30 right at speed 2, throttled in an "every 4 frames" block that fires it once (c under 5): 2 every 4 frames;
//   Player 3 fired from 10, 50 right at speed 1; at c = 10 its speed set to 3; at c = 20 stopped (Stop fired);
//   Player 4 at 100, 10 falls by gravity (pull 8, max 2) from the start; at c = 10 the gravity stops (Gravity control), at c = 20 on again;
//   Player 5 fired from 10, 90 right at speed 1 bounces when its x is 40 or more, at the angle given (6, left): back left at speed 1;
//   Player 6 fired from 10, 110 right at speed 2 bounces when its x is 60 or more, spread up to 2 steps and kept in the left half: a6,
//   its fire angle, ends 5, 6 or 7 (or 4 or 0, on the line);
//   Player 7 at 10, 130 accelerates at any direction 64 (right), rate 128 (half a pixel a frame more each frame), max 2; at c = 30 the
//   acceleration stops and it decelerates by 32 (Fine: an eighth of a pixel a frame less each frame) to a stop.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['ar', 'of', 'fa', 'x6'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const pset = (player, what, value) => `<block type="sprite_player_set"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field>` +
  `<value name="VALUE">${value}</value><field name="LOOP">TRUE</field></block>`;
const pget = (player, what) => `<block type="sprite_player_get"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field></block>`;
const mset = (which, what, value) => `<block type="sprite_missile_set"><field name="MISSILE">${which}</field><field name="VAR">missile${which}${what}</field><value name="VALUE">${value}</value></block>`;
const bset = (what, value) => `<block type="sprite_ball_set"><field name="VAR">ball${what}</field><value name="VALUE">${value}</value></block>`;
const seek = (object, x, y, speed, axis) => `<block type="object_seek_to"><field name="OBJECT">${object}</field><value name="X">${num(x)}</value>` +
  `<value name="Y">${num(y)}</value><value name="SPEED">${num(speed)}</value><field name="THROTTLE">FALSE</field><field name="AXIS">${axis ? 'TRUE' : 'FALSE'}</field></block>`;
const lock = (child, parent, x, y) => `<block type="sprite_lock"><field name="CHILD">${child}</field><field name="PARENT">${parent}</field>` +
  `<value name="X">${num(x)}</value><value name="Y">${num(y)}</value></block>`;
const fire = (object, x, y, angle, speed, directions = 'FALSE') => `<block type="sprite_missile_fire"><field name="MISSILE">${object}</field>` +
  `<value name="X">${num(x)}</value><value name="Y">${num(y)}</value><value name="ANGLE">${num(angle)}</value><field name="DEFAULT_ANGLE">0</field>` +
  `<value name="SPEED">${num(speed)}</value><field name="THROTTLE">FALSE</field><field name="DIRECTIONS16">${directions}</field>` +
  '<field name="EVENSPEED">FALSE</field><field name="PFCHECK">FALSE</field></block>';
const accel = (object, direction, rate, max) => `<block type="sprite_inertia_accelerate"><field name="ACTION">start</field><field name="OBJECT">${object}</field>` +
  `<value name="DIRECTION">${num(direction)}</value><value name="RATE">${num(rate)}</value><value name="MAXSPEED">${num(max)}</value>` +
  '<field name="DIRECTIONS16">FALSE</field><field name="FINE">FALSE</field></block>';
const decel = (object, rate) => `<block type="sprite_inertia_decelerate"><field name="ACTION">start</field><field name="OBJECT">${object}</field>` +
  `<value name="RATE">${num(rate)}</value><field name="FINE">FALSE</field></block>`;
const gravity = (object, pull, max, keep) => `<block type="object_gravity"><field name="ACTION">start</field><field name="OBJECT">${object}</field>` +
  `<value name="PULL">${num(pull)}</value><value name="MAXFALL">${num(max)}</value><field name="BOUNCE">${keep}</field>` +
  `<value name="ANGLE">${num(128)}</value><field name="LAND">FALSE</field><field name="SPRITEWIDTH">FALSE</field></block>`;
const bounce = (object, edges) => `<block type="object_bounce"><field name="OBJECT">${object}</field><field name="EDGES">${edges ? 'TRUE' : 'FALSE'}</field>` +
  `<field name="MANUAL">FALSE</field><field name="SPREAD">FALSE</field><value name="SPREAD_STEPS">${num(1)}</value><field name="HEMISPHERE">ANY</field>` +
  `<value name="ANGLE">${num(0)}</value></block>`;
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;

const fill = (char, width, height) => Array.from({length: height}, () => char.repeat(width)).join('\n');
const animations = [{id: 0, name: 'Box', frames: [{id: 1, duration: 1, pixels: fill('1', 8, 8)}], previewWidthScale: 1}];

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc['player-animations'] = {animations};
const start = [
  pset(0, 'x', num(10)), pset(0, 'y', num(20)), seek('player0', 60, 50, 2, false), lock('player1', 'player0', 10, -4),
  pset(2, 'x', num(100)), pset(2, 'y', num(20)), seek('player2', 104, 24, 1, true),
  mset(0, 'height', num(2)), fire('0', 20, 100, 2, 3), mset(1, 'height', num(2)), fire('1', 80, 150, 1, 2, 'TRUE'),
  fire('player3', 10, 60, 64, 1, 'ANY'),
  pset(4, 'x', num(10)), pset(4, 'y', num(80)), accel('player4', 2, 1, 3),
  fire('player5', 10, 120, 2, 4), decel('player5', 1),
  bset('x', num(50)), bset('y', num(0)), bset('height', num(4)), gravity('ball', 8, 4, '2'),
  fire('player6', 10, 170, 2, 2),
];
const update = [
  set('ar', `<block type="object_seek_arrived"><field name="OBJECT">player0</field></block>`),
  set('of', `<block type="object_fire_offscreen"><field name="OBJECT">missile0</field></block>`),
  set('fa', `<block type="sprite_fire_angle_get"><field name="MISSILE">player3</field></block>`),
  bounce('ball', true),
  set('x6', pget(6, 'x')),
  ifThen(compare('GTE', get('x6'), num(100)), [bounce('player6', false)]),
];
const event = (id, name, list, y) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 1200) + '</xml>';
doc.configuration.projectTitle = 'Behaviors 7800';
doc.configuration.console = '7800';
doc.configuration.sprites7800 = 8;
fs.writeFileSync(path.join(dir, 'move_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));

const fireWith = (object, x, y, angle, speed, extra) => Object.entries(extra).reduce((block, [name, value]) =>
  block.replace(new RegExp(`<field name="${name}">[^<]*</field>`), `<field name="${name}">${value}</field>`), fire(object, x, y, angle, speed));
const every4 = (list) => `<block type="event_frame_every_n"><field name="MASK">3</field><field name="DELTA">1</field><statement name="DO">${chain(list)}</statement></block>`;
const atFrame = (n, list) => ifThen(compare('EQ', get('c'), num(n)), list);
const bounceWith = (object, extra) => Object.entries(extra).reduce((block, [name, value]) =>
  block.replace(new RegExp(`<field name="${name}">[^<]*</field>`), `<field name="${name}">${value}</field>`), bounce(object, false));
const start2 = [
  fireWith('player0', 10, 10, 3, 2, {EVENSPEED: 'TRUE'}), fireWith('player1', 30, 10, 255, 1, {DEFAULT_ANGLE: '4'}),
  fire('player3', 10, 50, 2, 1), pset(4, 'x', num(100)), pset(4, 'y', num(10)), gravity('player4', 8, 2, '4'),
  fire('player5', 10, 90, 2, 1), fire('player6', 10, 110, 2, 2),
  pset(7, 'x', num(10)), pset(7, 'y', num(130)),
  accel('player7', 64, 128, 2).replace('<field name="DIRECTIONS16">FALSE</field>', '<field name="DIRECTIONS16">ANY</field>'),
];
const update2 = [
  `<block type="math_change">${field('c')}<value name="DELTA">${num(1)}</value></block>`,
  every4([ifThen(compare('LT', get('c'), num(5)), [fireWith('player2', 10, 30, 2, 2, {THROTTLE: 'TRUE'})])]),
  atFrame(10, [`<block type="sprite_fire_speed_set"><field name="MISSILE">player3</field><value name="SPEED">${num(3)}</value></block>`,
    '<block type="object_gravity_control"><field name="ACTION">stop</field><field name="OBJECT">player4</field></block>']),
  atFrame(20, ['<block type="object_fire_stop"><field name="OBJECT">player3</field></block>',
    '<block type="object_gravity_control"><field name="ACTION">start</field><field name="OBJECT">player4</field></block>']),
  set('x6', pget(5, 'x')), ifThen(compare('GTE', get('x6'), num(40)), [bounceWith('player5', {MANUAL: 'TRUE'}).replace(`<value name="ANGLE">${num(0)}</value>`, `<value name="ANGLE">${num(6)}</value>`)]),
  set('x6', pget(6, 'x')), ifThen(compare('GTE', get('x6'), num(60)), [bounceWith('player6', {SPREAD: 'TRUE', HEMISPHERE: 'LEFT'}).replace(`<value name="SPREAD_STEPS">${num(1)}</value>`, `<value name="SPREAD_STEPS">${num(2)}</value>`)]),
  set('a6', `<block type="sprite_fire_angle_get"><field name="MISSILE">player6</field></block>`),
  atFrame(30, ['<block type="sprite_inertia_accelerate"><field name="ACTION">stop</field><field name="OBJECT">player7</field></block>',
    decel('player7', 32).replace('<field name="FINE">FALSE</field>', '<field name="FINE">TRUE</field>')]),
];
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${['c', 'x6', 'a6'].map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start2, 20) + event('ev1', 'gameplay_update', update2, 1200) + '</xml>';
doc.configuration.projectTitle = 'Behaviors 7800 2';
fs.writeFileSync(path.join(dir, 'move2_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
