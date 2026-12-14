// usage: node tests/projects/mkspr7800.cjs -> tests/projects/spr_7800.vcsgm and spr320_7800.vcsgm (display mode 320B) (from tv_dpc_score_ntsc.vcsgm's configuration, Console 7800,
// 8 sprites): the sprite blocks of the 7800basic generator (generators/b7800/sprites.js). Check it with js7800/framepng.cjs (the picture)
// and js7800/ramwatch.cjs (the variables).
// The animations: Box (8x8, rows of colors 1, 2 and 3, palette 0), Blink (3 frames 4x6, 2, 3 and 4 frames long, palette 1: frame 0 all
// color 1, frame 1 color 2 in palette 5 picked for the frame, frame 2 color 3), Tall (8x24, color 1, palette 2: a tall sprite, two zones high), Once (2 frames of 4x4, 5
// frames each, palette 3), Rainbow (160B, palettes 4 to 7: values 1 to 12, a column each, 2 rows), Dots (320D, palette 2: pixels on and
// off, then 8 on).
// At the start of the game: Player 0 at 20, 30 (Box); Player 1 at 60, 40 on Blink (by name); Player 2 at 100, 60 on Tall; Player 3 at 40,
// 120 on Once without loop; Player 4 at 80, 80 hidden; Player 6 at 10, 100 on Rainbow; Player 7 at 120, 100 on Dots; ht = Player 2's height: 24; an = Player 1's animation: 1.
// Every frame: Player 5 (Box) at x = mv, y 150, mv up by 1; f1 = Player 1's frame (0 0 1 1 1 2 2 2 2, again); fin counts the frames
// Player 3's animation has finished on: 1 (frame 10 of its animation), with f3 = Player 3's frame staying 1 after it; vis = Player 4's
// visibility: 0.
// The missiles and the ball: Missile 0 at 30, 60, 8 rows, 4 color clocks wide (in Player 0's palette); Missile 1 at 50, 60, 4 rows, 2 wide
// (Player 1's palette); the ball at 70, 60, 3 rows, 8 wide (width code 3), moving right a pixel a frame (bx its x); mh = Missile 0's height: 8.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['ht', 'an', 'mv', 'f1', 'f3', 'fin', 'vis', 'mh', 'bx'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const pget = (player, what) => `<block type="sprite_player_get"><field name="PLAYER">${player}</field><field name="VAR">${what.startsWith('__') ? what.replace('N', player) : `player${player}${what}`}</field></block>`;
const pset = (player, what, value, loop = true) => `<block type="sprite_player_set"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field>` +
  `<value name="VALUE">${value}</value><field name="LOOP">${loop ? 'TRUE' : 'FALSE'}</field></block>`;
const setAnimation = (player, index, loop = true) => `<block type="sprite_player_set_animation"><field name="PLAYER">${player}</field>` +
  `<field name="PICK_BY">name</field><field name="VAR">${index}</field><field name="RESTART">TRUE</field><field name="START">1</field>` +
  `<field name="LOOP">${loop ? 'TRUE' : 'FALSE'}</field></block>`;
const mset = (which, what, value) => `<block type="sprite_missile_set"><field name="MISSILE">${which}</field><field name="VAR">missile${which}${what}</field><value name="VALUE">${value}</value></block>`;
const mget = (which, what) => `<block type="sprite_missile_get"><field name="MISSILE">${which}</field><field name="VAR">missile${which}${what}</field></block>`;
const msize = (which, code) => `<block type="sprite_missile_size"><field name="MISSILE">${which}</field><field name="SIZE">$${code}0</field></block>`;
const bset = (what, value) => `<block type="sprite_ball_set"><field name="VAR">ball${what}</field><value name="VALUE">${value}</value></block>`;
const bchange = (what, by) => `<block type="sprite_ball_change"><field name="VAR">ball${what}</field><value name="DELTA">${num(by)}</value></block>`;
const bget = (what) => `<block type="sprite_ball_get"><field name="VAR">ball${what}</field></block>`;
const finished = (player, list) => `<block type="sprite_player_animation_finished"><field name="PLAYER">${player}</field><statement name="DO">${chain(list)}</statement></block>`;

const rows = (list) => list.join('\n');
const fill = (char, width, height) => rows(Array.from({length: height}, () => char.repeat(width)));
const animations = [
  {id: 0, name: 'Box', frames: [{id: 1, duration: 1, pixels: rows(['11111111', '11111111', '22222222', '22222222', '33333333', '33333333', '12312312', '12312312'])}]},
  {id: 1, name: 'Blink', palette7800: 1, frames: [{id: 2, duration: 2, pixels: fill('1', 4, 6)}, {id: 3, duration: 3, pixels: fill('2', 4, 6), palette7800: 5},
    {id: 4, duration: 4, pixels: fill('3', 4, 6)}]},
  {id: 2, name: 'Tall', palette7800: 2, frames: [{id: 5, duration: 1, pixels: fill('1', 8, 24)}]},
  {id: 3, name: 'Once', palette7800: 3, frames: [{id: 6, duration: 5, pixels: fill('1', 4, 4)}, {id: 7, duration: 5, pixels: fill('2', 4, 4)}]},
  {id: 4, name: 'Rainbow', format7800: '160B', palette7800: 4, frames: [{id: 8, duration: 1, pixels: rows(['123456789abc', '123456789abc'])}]},
  {id: 5, name: 'Dots', format7800: '320D', palette7800: 2, frames: [{id: 9, duration: 1, pixels: rows(['1010101011111111', '1010101011111111'])}]},
].map((animation) => ({...animation, previewWidthScale: 1}));

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc['player-animations'] = {animations};
const start = [
  pset(0, 'x', num(20)), pset(0, 'y', num(30)),
  setAnimation(1, 1), pset(1, 'x', num(60)), pset(1, 'y', num(40)),
  pset(2, 'animation', `<block type="sprite_player_animation_select"><field name="VAR">2</field></block>`), pset(2, 'x', num(100)), pset(2, 'y', num(60)),
  setAnimation(3, 3, false), pset(3, 'x', num(40)), pset(3, 'y', num(120)),
  pset(4, 'visibility', num(0)), pset(4, 'x', num(80)), pset(4, 'y', num(80)),
  setAnimation(6, 4), pset(6, 'x', num(10)), pset(6, 'y', num(100)), setAnimation(7, 5), pset(7, 'x', num(120)), pset(7, 'y', num(100)),
  set('ht', pget(2, 'height')), set('an', pget(1, 'animation')),
  mset(0, 'x', num(30)), mset(0, 'y', num(60)), mset(0, 'height', num(8)), msize(0, 2),
  mset(1, 'x', num(50)), mset(1, 'y', num(60)), mset(1, 'height', num(4)), mset(1, 'width', num(2)),
  bset('x', num(70)), bset('y', num(60)), bset('height', num(3)), bset('width', num(3)), set('mh', mget(0, 'height')),
];
const update = [
  pset(5, 'x', get('mv')), pset(5, 'y', num(150)), change('mv'),
  set('f1', pget(1, 'frame')), set('f3', pget(3, 'frame')), set('vis', pget(4, '__playerN' + 'visible_')),
  finished(3, [change('fin')]),
  bchange('x', 1), set('bx', bget('x')),
];
const event = (id, name, list, y) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 900) + '</xml>';
doc.configuration.projectTitle = 'Sprites 7800';
doc.configuration.console = '7800';
doc.configuration.sprites7800 = 8;
fs.writeFileSync(path.join(dir, 'spr_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
// The same on a 320B screen: Box, Blink, Tall and Once (and Rainbow, its 160B not shown there) in 320B, Dots in 320D.
doc.configuration.projectTitle = 'Sprites 7800 320B';
doc.configuration.displayMode7800 = '320B';
fs.writeFileSync(path.join(dir, 'spr320_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
