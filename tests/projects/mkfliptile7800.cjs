// usage: node tests/projects/mkfliptile7800.cjs [160A|160B] -> tests/projects/fliptile_7800.vcsgm (fliptile160b_7800.vcsgm for 160B), from
// bg_7800.vcsgm's configuration: mirrored and flipped tiles on a map (asked 2026-12-22). Tile 1 a solid block in palette 0 (the border),
// tile 2 a shape that is the same no way round (palette 2: a bar along the top, down the left side, a short bar on row 3, a mark at the
// bottom right), tile 3 the same both ways round (palette 5: stripes across). Row 2 of the map: tile 2 at columns 2 (as it is), 4 (mirrored),
// 6 (flipped upside down) and 8 (both); tile 3 mirrored at 10 (the build should use tile 3's character for it). Gameplay start shows the
// map; Gameplay update counts the frames in fc, puts tile 2 at (12, 2) at frame 10 and reads the tiles at (2, 2), (4, 2), (6, 2), (8, 2),
// (10, 2) and (12, 2) into t2, t4, t6, t8, t10 and t12 (2, 2, 2, 2, 3 and 2). Check the picture with js7800/fliptiles.cjs, the variables with
// js7800/ramwatch.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const MIRROR = 1 << 16;
const FLIP = 1 << 17;
const names = ['fc', 't2', 't4', 't6', 't8', 't10', 't12'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const tileGet = (column, row) => `<block type="background_tile_get"><value name="COLUMN">${num(column)}</value><value name="ROW">${num(row)}</value></block>`;

const format = process.argv[2] || '160A';
const narrow = format === '160B';
const tileW = narrow ? 4 : 8;
const fill = (char, width, height) => Array.from({length: height}, () => char.repeat(width)).join('\n');
const c = '3';
const shape = Array.from({length: 16}, (_, y) => Array.from({length: tileW}, (__, x) => {
  if (y === 0 && x < tileW - 2) return c;
  if (y < 4 && x === 0) return c;
  if (y === 3 && x < tileW / 2) return c;
  if (y === 15 && x === tileW - 1) return c;
  return '.';
}).join('')).join('\n');
const tiles7800 = [
  {id: 1, palette7800: 0, solid: true, pixels: fill('1', tileW, 16)},
  {id: 2, palette7800: narrow ? 0 : 2, solid: false, pixels: shape},
  {id: 3, palette7800: narrow ? 4 : 5, solid: false, pixels: Array.from({length: 16}, (_, y) => (y % 4 < 2 ? '2' : '.').repeat(tileW)).join('\n')},
];
const width = narrow ? 40 : 20;
const height = 11;
const placed = {2: 2, 4: 2 | MIRROR, 6: 2 | FLIP, 8: 2 | MIRROR | FLIP, 10: 3 | MIRROR};
const cells = Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => {
  if (y === 0 || x === 0 || x === width - 1 || y === height - 1) return 1;
  if (y === 2 && placed[x]) return placed[x];
  return 0;
}).join(','));

const doc = yaml.load(fs.readFileSync(path.join(dir, 'bg_7800.vcsgm'), 'utf8'));
doc.backgrounds = {
  backgrounds: [{id: 1, name: 'Flips', pixels: '.'.repeat(32), map7800: {width, height, cells}}],
  tiles7800,
  tileFormat7800: format,
};
const start = ['<block type="background_set_select"><field name="VAR">1</field></block>'];
const update = [
  change('fc'),
  ifThen(compare('EQ', get('fc'), num(10)), [`<block type="background_tile_set"><value name="COLUMN">${num(12)}</value><value name="ROW">${num(2)}</value>` +
    `<value name="TILE">${num(2)}</value></block>`]),
  ...[2, 4, 6, 8, 10, 12].map((x) => set(`t${x}`, tileGet(x, 2))),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 600) + '</xml>';
doc.configuration.projectTitle = narrow ? 'Flipped tiles 160B 7800' : 'Flipped tiles 7800';
fs.writeFileSync(path.join(dir, narrow ? 'fliptile160b_7800.vcsgm' : 'fliptile_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
