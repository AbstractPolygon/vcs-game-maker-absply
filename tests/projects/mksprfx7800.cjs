// usage: node tests/projects/mksprfx7800.cjs -> tests/projects/sprfx_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration, Console 7800,
// 8 sprites, a map 20 tiles wide and 30 high): the sprite effects of generators/b7800/sprite-effects.js.
// The animations: Box (8x8, color 3, palette 0), Blink (2 frames of 8x8, color 1 then color 2, 4 frames each, palette 1), Tall (8x24, color 1,
// palette 2), Dot (4x4, color 2, palette 3).
// At the start: Player 0 Blink at 20, 30 with 2 close copies ($1, Missile 0 at 20, 120 has them too); Player 1 Box at 60, 60 with 3
// close copies ($3); Player 2 Tall at 100, 40; Player 3 Dot at 130, 100 moving with the playfield (sf 1: Player 3's "scroll with
// playfield", s2 0: Player 2's); Player 2 masked (does nothing).
// Each frame fc counts, f0 = Player 0's frame, fa = Player 0's fade active; the fade's "has finished" sets fd to fc.
//   fc 5: ROM noise on Player 2, no offset (the frame counter), 24 rows (2 zones); fc 10: Player 0 paused (f0 stays); fc 20: Player 0
//   fades to $46 over 32 frames (8 a step: palette 1's colors reach $46 by fc ~52, fd then); fc 30: Player 0 plays again;
//   fc 40: Player 1 rainbow colors, no offset, 64 to 96; fc 50 to 52: the playfield scrolls up a line a frame and at fc 55 down a line
//   (Player 3's y goes up the screen a line for each line the view moved, 100 to 97, then 98; Player 2's stays); fc 60: Player 2's noise stops; fc 70: Player 1's rainbow stops (palette 0
//   back to the project's); fc 80: Player 3 rainbow colors, offset 5, all colors (the ROM's bytes).
// Read _sprs, _sprf, _sprz, _spry, _palcol and _bgsy with js7800/ramwatch.cjs, and the pictures with js7800/framepng.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['fc', 'f0', 'fa', 'fd', 'sf', 's2'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const at = (frame, list) => ifThen(compare('EQ', get('fc'), num(frame)), list);
const pget = (player, what) => `<block type="sprite_player_get"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field></block>`;
const pset = (player, what, value) => `<block type="sprite_player_set"><field name="PLAYER">${player}</field><field name="VAR">player${player}${what}</field>` +
  `<value name="VALUE">${value}</value><field name="LOOP">TRUE</field></block>`;
const setAnimation = (player, index) => `<block type="sprite_player_set_animation"><field name="PLAYER">${player}</field>` +
  `<field name="PICK_BY">name</field><field name="VAR">${index}</field><field name="RESTART">TRUE</field><field name="START">1</field>` +
  '<field name="LOOP">TRUE</field></block>';
const mset = (which, what, value) => `<block type="sprite_missile_set"><field name="MISSILE">${which}</field><field name="VAR">missile${which}${what}</field><value name="VALUE">${value}</value></block>`;
const size = (player, code) => `<block type="sprite_player_size"><field name="PLAYER">${player}</field><field name="SIZE">$${code}</field></block>`;
const mask = (player) => `<block type="sprite_player_mask"><field name="PLAYER">${player}</field><field name="STATE">on</field></block>`;
const playback = (player, state) => `<block type="sprite_player_animation_playback"><field name="PLAYER">${player}</field><field name="STATE">${state}</field></block>`;
const noise = (player, height) => `<block type="sprite_player_rom_noise"><field name="PLAYER">${player}</field><value name="HEIGHT">${num(height)}</value></block>`;
const noiseStop = (player) => `<block type="sprite_player_rom_noise_stop"><field name="PLAYER">${player}</field></block>`;
const fadeTo = (player, color, frames) => `<block type="sprite_player_fade_to"><field name="VAR">player${player}realcolor</field>` +
  `<value name="VALUE">${num(color)}</value><value name="FRAMES">${num(frames)}</value></block>`;
const fadeActive = (player) => `<block type="sprite_player_fade_active"><field name="VAR">player${player}realcolor</field></block>`;
const fadeFinished = (player, list) => `<block type="sprite_player_fade_finished"><field name="VAR">player${player}realcolor</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
const rainbow = (player, offset, from, to) => `<block type="sprite_player_rainbow_colors"><field name="PLAYER">${player}</field>` +
  `${offset === null ? '' : `<value name="OFFSET">${num(offset)}</value>`}<value name="COLORFROM">${num(from)}</value><value name="COLORTO">${num(to)}</value></block>`;
const rainbowStop = (player) => `<block type="sprite_player_rainbow_colors_stop"><field name="PLAYER">${player}</field></block>`;
const followSet = (player, on) => `<block type="sprite_scroll_with_playfield_set"><field name="OBJECT">player${player}</field><value name="VALUE">${num(on ? 1 : 0)}</value></block>`;
const followGet = (player) => `<block type="sprite_scroll_with_playfield_get"><field name="OBJECT">player${player}</field></block>`;
const scroll = (direction) => `<block type="background_scroll"><field name="DIRECTION">${direction}</field><field name="STOPATEDGE">FALSE</field>` +
  '<field name="COLORS">FALSE</field><field name="BKCOLORS">FALSE</field></block>';

const fill = (char, width, height) => Array.from({length: height}, () => char.repeat(width)).join('\n');
const animations = [
  {id: 0, name: 'Box', frames: [{id: 1, duration: 1, pixels: fill('3', 8, 8)}]},
  {id: 1, name: 'Blink', palette7800: 1, frames: [{id: 2, duration: 4, pixels: fill('1', 8, 8)}, {id: 3, duration: 4, pixels: fill('2', 8, 8)}]},
  {id: 2, name: 'Tall', palette7800: 2, frames: [{id: 4, duration: 1, pixels: fill('1', 8, 24)}]},
  {id: 3, name: 'Dot', palette7800: 3, frames: [{id: 5, duration: 1, pixels: fill('2', 4, 4)}]},
].map((animation) => ({...animation, previewWidthScale: 1}));
const tiles7800 = [
  {id: 1, palette7800: 0, solid: true, pixels: fill('1', 8, 16)},
  {id: 2, palette7800: 5, solid: false, pixels: Array.from({length: 16}, (_, y) => (y % 4 < 2 ? '3' : '1').repeat(8)).join('\n')},
];
const width = 20;
const height = 30;
// (A border, and a stripe every fifth row to see the scrolling by.)
const cells = Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => {
  if (x === 0 || x === width - 1) return 1;
  return y % 5 === 0 ? 2 : 0;
}).join(','));

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc['player-animations'] = {animations};
doc.backgrounds = {backgrounds: [{id: 1, name: 'Tall', pixels: '.'.repeat(32), map7800: {width, height, cells}}], tiles7800, tileFormat7800: '160A'};
const start = [
  '<block type="background_set_select"><field name="VAR">1</field></block>',
  setAnimation(0, 1), pset(0, 'x', num(20)), pset(0, 'y', num(30)), size(0, 1), mset(0, 'x', num(20)), mset(0, 'y', num(120)), mset(0, 'height', num(8)),
  pset(1, 'x', num(60)), pset(1, 'y', num(60)), size(1, 3),
  setAnimation(2, 2), pset(2, 'x', num(100)), pset(2, 'y', num(40)), mask(2),
  setAnimation(3, 3), pset(3, 'x', num(130)), pset(3, 'y', num(100)), followSet(3, true), followSet(2, false),
  set('sf', followGet(3)), set('s2', followGet(2)),
];
const update = [
  change('fc'),
  set('f0', pget(0, 'frame')),
  at(5, [noise(2, 24)]),
  at(10, [playback(0, 'pause')]),
  at(20, [fadeTo(0, 0x46, 32)]),
  set('fa', fadeActive(0)),
  fadeFinished(0, [set('fd', get('fc'))]),
  at(30, [playback(0, 'play')]),
  at(40, [rainbow(1, null, 64, 96)]),
  at(50, [scroll('up')]), at(51, [scroll('up')]), at(52, [scroll('up')]), at(55, [scroll('down')]),
  at(60, [noiseStop(2)]),
  at(70, [rainbowStop(1)]),
  at(80, [rainbow(3, 5, 0, 255)]),
];
const event = (id, name, list, y) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 900) + '</xml>';
doc.configuration.projectTitle = 'Sprite effects 7800';
doc.configuration.console = '7800';
doc.configuration.sprites7800 = 8;
fs.writeFileSync(path.join(dir, 'sprfx_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
