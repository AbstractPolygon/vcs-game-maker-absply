// usage: node tests/projects/mkpfdraw7800.cjs -> tests/projects/pfdraw_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration, Console 7800,
// two maps 20 tiles wide and 11 high): the playfield Draw blocks of generators/b7800/pf-draw.js and the playfield's colors of
// generators/b7800/sprite-effects.js.
// Tiles: 1 solid (palette 0), 2 not solid (palette 5). Background 1: a border of tile 1 at the left and right; background 2: rows 0 and
// 10 of tile 2, the same border.
// Each frame fc counts. Draw speed 4.
//   fc 2: area on (2,1)-(5,3); line on (7,1)-(12,4); circle on at (15,5) radius 2; line across at (2,8) 5 long; line down at (17,1)
//   4 long; area centered flip at (9,8), 3 by 2 (8..10, 8..9). fc 30: ac = area (2,1)-(5,3) is clear (0), ac2 = (2,5)-(5,6) (1),
//   res = the playfield's height (11). fc 40: flood fill erase at (3,2) (the area goes); fd = fill done each frame. fc 50: terrain
//   at the bottom, 1 to 3 high, rough 2, tile 1; when all terrain is done td = fc. fc 80: gravity, the whole playfield, a row every 2
//   frames; gv = gravity done each frame; when gravity is done gd = fc. fc 150: the background fades to $46 and the playfield to $86
//   over 16 frames (bf, pff = fc when each has finished; fa = the playfield's fade active). fc 180: playfield rainbow colors, no offset,
//   64 to 96; fc 200 stopped. fc 210: transition to background 2 scrolling up, and from fc 211 a scroll up each frame (11 rows: the last in
//   at fc 221, background 2 shown from fc 222). fc 236: transition to background 1 scrolling down, and from fc 237 a scroll down each frame as well (the scrolls up wait;
//   background 1's rows come in at the top from its last, as its map is in the ROM: shown from fc 248). fc 240: flood fill on at (10,5)
//   and fill stop: fs = fill done (1).
// Read _bgram, _palcol and the variables with js7800/ramwatch.cjs, the pictures with js7800/framepng.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['fc', 'ac', 'ac2', 'res', 'fd', 'td', 'gd', 'gv', 'bf', 'pff', 'fa', 'fs'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const at = (frame, list) => ifThen(compare('EQ', get('fc'), num(frame)), list);
const values = (map) => Object.entries(map).map(([name, n]) => `<value name="${name}">${num(n)}</value>`).join('');
const tile = (n) => `<value name="DRAWTILE">${num(n)}</value>`;
const area = (op, x1, y1, x2, y2) => `<block type="background_fill_area"><field name="OPERATION">${op}</field><field name="MODE">CORNERS</field>` +
  `<field name="PADMODE">ALL</field>${values({X1: x1, Y1: y1, X2: x2, Y2: y2})}${tile(1)}</block>`;
const areaCentered = (op, x, y, w, h) => `<block type="background_fill_area"><field name="OPERATION">${op}</field><field name="MODE">CENTER</field>` +
  `<field name="PADMODE">ALL</field>${values({X1: x, Y1: y, WIDTH: w, HEIGHT: h, PADDING: 0})}${tile(1)}</block>`;
const line = (op, x1, y1, x2, y2) => `<block type="background_draw_line"><field name="OPERATION">${op}</field>${values({X1: x1, Y1: y1, X2: x2, Y2: y2})}${tile(1)}</block>`;
const circle = (op, x, y, r) => `<block type="background_fill_circle"><field name="OPERATION">${op}</field><field name="PADMODE">ALL</field>` +
  `<field name="SPREAD">FALSE</field><field name="STRETCH">TRUE</field>${values({X: x, Y: y, RADIUS: r, PADDING: 0})}${tile(1)}</block>`;
const hvLine = (direction, x, y, length) => `<block type="background_change_hv_line"><field name="DIRECTION">${direction}</field>` +
  `<field name="OPERATION">on</field>${values({LENGTH: length, X: x, Y: y})}${tile(1)}</block>`;
const floodFill = (op, x, y) => `<block type="background_flood_fill"><field name="OPERATION">${op}</field>${values({X: x, Y: y})}${tile(1)}</block>`;
const terrain = (side, min, max, rough) => `<block type="background_generate_terrain"><field name="SIDE">${side}</field><field name="TILE">FALSE</field>` +
  `${values({MIN: min, MAX: max, ROUGH: rough, OVER: 0, CAVES: 0})}${tile(1)}</block>`;
const gravity = (delay) => `<block type="background_gravity"><mutation whole="1"></mutation><field name="WHOLE">TRUE</field>${values({DELAY: delay})}</block>`;
const areaClear = (x1, y1, x2, y2) => `<block type="background_area_clear">${values({X1: x1, Y1: y1, X2: x2, Y2: y2})}</block>`;
const speed = (n) => `<block type="background_draw_speed">${values({STEPS: n})}</block>`;
const simple = (type, inner = '') => `<block type="${type}">${inner}</block>`;
const when = (type, list, which) => `<block type="${type}">${which ? `<field name="WHICH">${which}</field>` : ''}<statement name="DO">${chain(list)}</statement></block>`;
const fadeTo = (what, color, frames) => `<block type="background_fade_to"><field name="VAR">${what}</field>${values({VALUE: color, FRAMES: frames})}</block>`;
const fadeFinished = (what, list) => `<block type="background_fade_finished"><field name="VAR">${what}</field><statement name="DO">${chain(list)}</statement></block>`;
const fadeActive = (what) => `<block type="background_fade_active"><field name="VAR">${what}</field></block>`;
const rainbow = (from, to) => `<block type="background_rainbow_colors">${values({COLORFROM: from, COLORTO: to})}</block>`;
const transition = (id, direction) => `<block type="background_transition"><field name="VAR">${id}</field><field name="DIRECTION">${direction}</field></block>`;
const scroll = (direction) => `<block type="background_scroll"><field name="DIRECTION">${direction}</field><field name="STOPATEDGE">FALSE</field>` +
  '<field name="COLORS">FALSE</field><field name="BKCOLORS">FALSE</field></block>';

const fill = (char, width, height) => Array.from({length: height}, () => char.repeat(width)).join('\n');
const tiles7800 = [
  {id: 1, palette7800: 0, solid: true, pixels: fill('1', 8, 16)},
  {id: 2, palette7800: 5, solid: false, pixels: Array.from({length: 16}, (_, y) => (y % 4 < 2 ? '3' : '1').repeat(8)).join('\n')},
];
const width = 20;
const height = 11;
const map = (rowTile) => Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => {
  if (x === 0 || x === width - 1) return 1;
  return rowTile(y);
}).join(','));
const backgrounds = [
  {id: 1, name: 'Draw', pixels: '.'.repeat(32), map7800: {width, height, cells: map(() => 0)}},
  {id: 2, name: 'Next', pixels: '.'.repeat(32), map7800: {width, height, cells: map((y) => (y === 0 || y === height - 1 ? 2 : 0))}},
];

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc.backgrounds = {backgrounds, tiles7800, tileFormat7800: '160A'};
const start = ['<block type="background_set_select"><field name="VAR">1</field></block>', speed(4)];
const update = [
  change('fc'),
  at(2, [area('on', 2, 1, 5, 3), line('on', 7, 1, 12, 4), circle('on', 15, 5, 2), hvLine('pfhline', 2, 8, 5), hvLine('pfvline', 17, 1, 4),
    areaCentered('flip', 9, 8, 3, 2)]),
  at(30, [set('ac', areaClear(2, 1, 5, 3)), set('ac2', areaClear(2, 5, 5, 6)), set('res', simple('background_get_resolution'))]),
  at(40, [floodFill('off', 3, 2)]),
  set('fd', simple('background_flood_fill_done')),
  at(50, [terrain('BOTTOM', 1, 3, 2)]),
  when('background_when_terrain_done', [set('td', get('fc'))], 'ALL'),
  at(80, [gravity(2)]),
  set('gv', simple('background_gravity_done')),
  when('background_when_gravity_done', [set('gd', get('fc'))]),
  at(150, [fadeTo('COLUBK', 0x46, 16), fadeTo('COLUPF', 0x86, 16)]),
  fadeFinished('COLUBK', [set('bf', get('fc'))]),
  fadeFinished('COLUPF', [set('pff', get('fc'))]),
  set('fa', fadeActive('COLUPF')),
  at(180, [rainbow(64, 96)]),
  at(200, [simple('background_rainbow_colors_stop')]),
  at(210, [transition(2, 'up')]),
  ifThen(compare('GT', get('fc'), num(210)), [scroll('up')]),
  at(236, [transition(1, 'down')]),
  ifThen(compare('GT', get('fc'), num(236)), [scroll('down')]),
  at(240, [floodFill('on', 10, 5), simple('background_flood_fill_stop'), set('fs', simple('background_flood_fill_done'))]),
];
const event = (id, name, list, y) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 300) + '</xml>';
doc.configuration.projectTitle = 'Playfield drawing 7800';
doc.configuration.console = '7800';
fs.writeFileSync(path.join(dir, 'pfdraw_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
