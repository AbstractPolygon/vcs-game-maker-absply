// usage: node tests/projects/mksets7800.cjs -> tile set fixtures of the second console (asked 2026-12-20: tile sets, and packing them,
// generators/b7800/background.js characterGraphics and charPacking), all at 32kRAM:
//   sets_7800.vcsgm: bg_7800.vcsgm (mkbg7800.cjs: tiles 1 to 3, a map 40 wide) with its tiles in tile set 1 ("Outside") and a tile set 2
//     ("Inside") of tiles 4 (a diagonal, palette 3, solid) and 5 (dots, palette 6, not solid); background 2, 20 by 11, of tiles 4 and 5
//     only (set 2 alone: a character set apart); background 3, 20 by 11, of tiles 1 and 4 (sets 1 and 2 together: a third character set).
//     fc counts the frames of the game: fc 60 background 2, fc 120 background 3, fc 180 background 1 again. t2 reads the tile at (5, 5)
//     at fc 90 (on background 2: tile 5 is its 2nd tile, 2) and s2 whether it is solid (0); t3 the tile at (2, 2) at fc 150 (on
//     background 3: tile 4 is its 4th, 4) and s3 (1).
//   setspack_7800.vcsgm: the same with Pack tile sets on.
//   bgram_7800.vcsgm: bg_7800.vcsgm at 32kRAM; bgpack_7800.vcsgm: the same with Pack tile sets on (one character set, packed).
// Read the pictures with js7800/framepng.cjs (packed and not should be the same once a set is unpacked) and the bytes with
// js7800/ramwatch.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const write = (name, project) => {
  fs.writeFileSync(path.join(dir, `${name}.vcsgm`), yaml.dump(project, {lineWidth: -1}));
  console.log(`wrote ${name}.vcsgm`);
};
const base = yaml.load(fs.readFileSync(path.join(dir, 'bg_7800.vcsgm'), 'utf8'));
base.configuration.romSize7800 = '32kRAM';

const bgram = JSON.parse(JSON.stringify(base));
bgram.configuration.projectTitle = 'Backgrounds 7800 at 32kRAM';
write('bgram_7800', bgram);
const bgpack = JSON.parse(JSON.stringify(bgram));
bgpack.configuration.projectTitle = 'Backgrounds 7800 packed';
bgpack.configuration.packTiles7800 = true;
write('bgpack_7800', bgpack);

const project = JSON.parse(JSON.stringify(base));
project.configuration.projectTitle = 'Tile sets 7800';
const fill = (char, width, height) => Array.from({length: height}, () => char.repeat(width)).join('\n');
project.backgrounds.tileSets7800 = [{id: 1, name: 'Outside'}, {id: 2, name: 'Inside'}];
project.backgrounds.tiles7800.forEach((tile) => {
  tile.set7800 = 1;
});
project.backgrounds.tiles7800.push(
    {id: 4, set7800: 2, palette7800: 3, solid: true, pixels: Array.from({length: 16}, (_, y) =>
      Array.from({length: 8}, (__, x) => ((x + y) % 4 < 2 ? '3' : '1')).join('')).join('\n')},
    {id: 5, set7800: 2, palette7800: 6, solid: false, pixels: Array.from({length: 16}, (_, y) => (y % 4 === 1 ? '.2..' : '....').repeat(2)).join('\n')},
);
const map = (border, inside, spots) => ({width: 20, height: 11, cells: Array.from({length: 11}, (_, y) => Array.from({length: 20}, (__, x) => {
  if (y === 0 || x === 0 || x === 19 || y === 10) return border;
  return spots.some(([cx, cy]) => cx === x && cy === y) ? inside : 0;
}).join(','))});
const first = project.backgrounds.backgrounds[0];
project.backgrounds.backgrounds.push(
    {...JSON.parse(JSON.stringify(first)), id: 2, name: 'Inside', map7800: map(4, 5, [[5, 5], [8, 3], [14, 7]])},
    {...JSON.parse(JSON.stringify(first)), id: 3, name: 'Both', map7800: map(1, 4, [[2, 2], [9, 6], [16, 4]])},
);
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const select = (id) => `<block type="background_set_select"><field name="VAR">${id}</field></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const at = (frame, list) => `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>` +
  `<value name="A">${get('fc')}</value><value name="B">${num(frame)}</value></block></value><statement name="DO0">${chain(list)}</statement></block>`;
const tileGet = (column, row) => `<block type="background_tile_get"><value name="COLUMN">${num(column)}</value><value name="ROW">${num(row)}</value></block>`;
const solidGet = (column, row) => `<block type="background_get_pixel"><value name="X">${num(column)}</value><value name="Y">${num(row)}</value></block>`;
const event = (id, name, list, y) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
const names = ['fc', 't2', 's2', 't3', 's3'];
project['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables>' +
  names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('') + '</variables>' +
  event('ev0', 'gameplay_start', [select(1)], 20) +
  event('ev1', 'gameplay_update', [`<block type="math_change">${field('fc')}<value name="DELTA">${num(1)}</value></block>`,
    at(60, [select(2)]), at(90, [set('t2', tileGet(5, 5)), set('s2', solidGet(5, 5))]), at(120, [select(3)]),
    at(150, [set('t3', tileGet(2, 2)), set('s3', solidGet(2, 2))]), at(180, [select(1)])], 200) + '</xml>';
write('sets_7800', project);
const packed = JSON.parse(JSON.stringify(project));
packed.configuration.projectTitle = 'Tile sets 7800 packed';
packed.configuration.packTiles7800 = true;
write('setspack_7800', packed);
