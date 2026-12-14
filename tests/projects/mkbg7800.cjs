// usage: node tests/projects/mkbg7800.cjs -> tests/projects/bg_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration, Console 7800): the
// backgrounds of generators/b7800/background.js. Three tiles (1: a solid block in palette 0; 2: a checker in palette 2, not solid; 3: stripes
// in palette 5, solid) and a map 40 tiles wide and 11 high (zone height 16, the score line below): a border of tile 1, a floor of tile 3 on
// row 9, tile 2 at (3, 3), (10, 5), (25, 4) and (37, 6). Player 0 (a box) at 50, 60.
// Gameplay start shows the map; Gameplay update scrolls it left a pixel a frame (the view goes right) until the right edge, which the
// "reaches the Right" block catches (er 1, ef the frame it did: 160, the map being 20 tiles wider than the screen), counts the frames in
// fc, puts tile 3 at (5, 5) at frame 30, and reads tg (the tile at 5, 5: 0, then 3), sp (it is solid: 0, then 1), tq and sq (the tile at
// 3, 3: 2, not solid: 0), tb (the tile at 39, 0: 1) and out (40, 0, outside the map: 0). Read them with js7800/ramwatch.cjs, and the
// picture with js7800/framepng.cjs.
// node tests/projects/mkbg7800.cjs 160B -> bg160b_7800.vcsgm: the same in 160B, whose tiles are 4 clocks wide (40 across the screen): the tiles
// 4 pixels wide, the map 60 wide (er at ef 80, tb the tile at 59, 0 and out at 60, 0). Tile 2 is in palette 0 there, tile 3 in 4 (160B's
// palettes go by 4); the floor's run is longer than an object's 32 characters.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['fc', 'er', 'ef', 'tg', 'sp', 'tq', 'sq', 'tb', 'out'];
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
const tileGet = (column, row) => `<block type="background_tile_get"><value name="COLUMN">${num(column)}</value><value name="ROW">${num(row)}</value></block>`;
const pixelGet = (x, y) => `<block type="background_get_pixel"><value name="X">${num(x)}</value><value name="Y">${num(y)}</value></block>`;

const format = process.argv[2] || '160A';
const narrow = format === '160B';
const tileW = narrow ? 4 : 8;
const fill = (char, width, height) => Array.from({length: height}, () => char.repeat(width)).join('\n');
const animations = [{id: 0, name: 'Box', frames: [{id: 1, duration: 1, pixels: fill('3', 8, 8)}], previewWidthScale: 1}];
const tiles7800 = [
  {id: 1, palette7800: 0, solid: true, pixels: fill('1', tileW, 16)},
  {id: 2, palette7800: 2, solid: false, pixels: Array.from({length: 16}, (_, y) => (y % 2 ? '.2' : '2.').repeat(tileW / 2)).join('\n')},
  {id: 3, palette7800: 5, solid: true, pixels: Array.from({length: 16}, (_, y) => (y % 4 < 2 ? '3' : '1').repeat(tileW)).join('\n')},
];
const width = narrow ? 60 : 40;
const height = 11;
const cells = Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => {
  if (y === 0 || x === 0 || x === width - 1 || y === height - 1) return 1;
  if (y === 9) return 3;
  if ([[3, 3], [10, 5], [25, 4], [37, 6]].some(([cx, cy]) => cx === x && cy === y)) return 2;
  return 0;
}).join(','));

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc['player-animations'] = {animations};
doc.backgrounds = {
  backgrounds: [{id: 1, name: 'Wide', pixels: '.'.repeat(32), map7800: {width, height, cells}}],
  tiles7800,
  tileFormat7800: format,
};
const start = [
  '<block type="background_set_select"><field name="VAR">1</field></block>',
  pset('0', 'x', num(50)), pset('0', 'y', num(60)),
];
const update = [
  change('fc'),
  '<block type="background_scroll"><field name="DIRECTION">left</field><field name="STOPATEDGE">FALSE</field><field name="COLORS">FALSE</field>' +
    '<field name="BKCOLORS">FALSE</field></block>',
  `<block type="background_scroll_edge_reached"><field name="EDGE">right</field><statement name="DO">${chain([set('er', num(1)), set('ef', get('fc'))])}</statement></block>`,
  ifThen(compare('EQ', get('fc'), num(30)), [`<block type="background_tile_set"><value name="COLUMN">${num(5)}</value><value name="ROW">${num(5)}</value>` +
    `<value name="TILE">${num(3)}</value></block>`]),
  set('tg', tileGet(5, 5)), set('sp', pixelGet(5, 5)), set('tq', tileGet(3, 3)), set('sq', pixelGet(3, 3)), set('tb', tileGet(width - 1, 0)),
  set('out', tileGet(width, 0)),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 600) + '</xml>';
doc.configuration.projectTitle = narrow ? 'Backgrounds 160B 7800' : 'Backgrounds 7800';
doc.configuration.console = '7800';
doc.configuration.sprites7800 = 8;
fs.writeFileSync(path.join(dir, narrow ? 'bg160b_7800.vcsgm' : 'bg_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
