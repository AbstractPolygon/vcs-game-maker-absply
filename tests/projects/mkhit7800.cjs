// usage: node tests/projects/mkhit7800.cjs -> tests/projects/hit_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration, Console 7800,
// 8 sprites): the collision blocks of the 7800basic generator (generators/b7800/sprites.js: boxes, no hardware). Check it with
// js7800/ramwatch.cjs (the variables).
// The animations: Box (8x8), Grow (frame 0 2x2, frame 1 8x8, 30 frames each).
// At the start of the game: Player 0 at 20, 30 (Box); Player 2 at 20, 30 hidden (Box); Player 3 at 60, 80 on Grow; Player 4 at 64, 80
// (Box); Missile 0 at 22, 32, 2 rows (1 wide); the ball at 100, 100, 4 rows.
// Every frame: Player 1 (Box) at x = mv, y 34; then
//   c01 = Collided Player 0 and Player 1 (1 while mv is 13 to 27), n01 counts the frames it is: 15 a pass of mv;
//   nx counts the frames Player 0 and Player 1 collide and Missile 0 and Player 0 collide (two tests in one condition): 15 a pass;
//   cm = Missile 0 and Player 0: 1; cb = Ball and Player 0: 0; c02 = Player 0 and Player 2 (hidden): 0;
//   ca = Any sprite and Player 0: 1 (Missile 0); cp = Player sprites and Player 0: as c01 (Player 2 is hidden);
//   g34 = Player 3 and Player 4: 1 only while Grow is on frame 1 (8 wide reaches x 64);
//   wh counts When Player 0 and Player 1 collide: 1 a pass; st and sp count Sprite Player 0 and Player 1 overlap starts and stops: 1 a pass;
//   then mv up by 1.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['mv', 'c01', 'n01', 'nx', 'cm', 'cb', 'c02', 'ca', 'cp', 'g34', 'wh', 'st', 'sp'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const pset = (player, what, value) => `<block type="sprite_player_set"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field>` +
  `<value name="VALUE">${value}</value><field name="LOOP">TRUE</field></block>`;
const setAnimation = (player, index) => `<block type="sprite_player_set_animation"><field name="PLAYER">${player}</field>` +
  `<field name="PICK_BY">name</field><field name="VAR">${index}</field><field name="RESTART">TRUE</field><field name="START">1</field>` +
  `<field name="LOOP">TRUE</field></block>`;
const mset = (which, what, value) => `<block type="sprite_missile_set"><field name="MISSILE">${which}</field><field name="VAR">missile${which}${what}</field><value name="VALUE">${value}</value></block>`;
const bset = (what, value) => `<block type="sprite_ball_set"><field name="VAR">ball${what}</field><value name="VALUE">${value}</value></block>`;
const collided = (a, b) => `<block type="collision_get"><field name="VAR0">${a}</field><field name="VAR1">${b}</field><field name="BOX">FALSE</field>` +
  '<field name="BOXMODE">whole</field></block>';
const when = (a, b, list) => `<block type="collision_when"><field name="VAR0">${a}</field><field name="VAR1">${b}</field><field name="BOX">FALSE</field>` +
  `<field name="BOXMODE">whole</field><statement name="DO">${chain(list)}</statement></block>`;
const overlap = (a, b, mode) => `<block type="sprite_overlap_event"><field name="VAR0">${a}</field><field name="VAR1">${b}</field><field name="MODE">${mode}</field></block>`;
const and = (a, b) => `<block type="logic_operation"><field name="OP">AND</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;

const rows = (list) => list.join('\n');
const fill = (char, width, height) => rows(Array.from({length: height}, () => char.repeat(width)));
const animations = [
  {id: 0, name: 'Box', frames: [{id: 1, duration: 1, pixels: fill('1', 8, 8)}]},
  {id: 1, name: 'Grow', palette7800: 1, frames: [{id: 2, duration: 30, pixels: fill('1', 2, 2)}, {id: 3, duration: 30, pixels: fill('2', 8, 8)}]},
].map((animation) => ({...animation, previewWidthScale: 1}));

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc['player-animations'] = {animations};
const start = [
  pset(0, 'x', num(20)), pset(0, 'y', num(30)),
  pset(2, 'x', num(20)), pset(2, 'y', num(30)), pset(2, 'visibility', num(0)),
  setAnimation(3, 1), pset(3, 'x', num(60)), pset(3, 'y', num(80)),
  pset(4, 'x', num(64)), pset(4, 'y', num(80)),
  mset(0, 'x', num(22)), mset(0, 'y', num(32)), mset(0, 'height', num(2)),
  bset('x', num(100)), bset('y', num(100)), bset('height', num(4)),
];
const update = [
  pset(1, 'x', get('mv')), pset(1, 'y', num(34)),
  set('c01', collided('player0', 'player1')),
  ifThen(get('c01'), [change('n01')]),
  ifThen(and(collided('player0', 'player1'), collided('missile0', 'player0')), [change('nx')]),
  set('cm', collided('missile0', 'player0')), set('cb', collided('ball', 'player0')), set('c02', collided('player0', 'player2')),
  set('ca', collided('any', 'player0')), set('cp', collided('anyplayer', 'player0')), set('g34', collided('player3', 'player4')),
  when('player0', 'player1', [change('wh')]),
  ifThen(overlap('player0', 'player1', 'starts'), [change('st')]),
  ifThen(overlap('player0', 'player1', 'stops'), [change('sp')]),
  change('mv'),
];
const event = (id, name, list, y) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 900) + '</xml>';
doc.configuration.projectTitle = 'Collisions 7800';
doc.configuration.console = '7800';
doc.configuration.sprites7800 = 8;
fs.writeFileSync(path.join(dir, 'hit_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
