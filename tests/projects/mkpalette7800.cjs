// usage: node tests/projects/mkpalette7800.cjs -> tests/projects/palette_7800.vcsgm from tv_dpc_score_ntsc.vcsgm (Console 7800): Set palette color
// and Palette color (blocks/palette.js palette_7800_set and palette_7800_get, generators/b7800/blocks.js). Every frame of the game fc goes
// up by 1; at 30 palette 7's color 3 (the score's white) is set to 68 (numbers); at 40, with p = 7 and k = 3, palette p's color k is set to 99
// (variables), then ra = Palette 7 color 3 and rb = Palette p color k (both 99), and rc = Palette 1 color 2 (the project's). Read them, and _palcol, with
// js7800/ramwatch.cjs, and js7800/framepng.cjs for the picture before and after.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['fc', 'p', 'k', 'ra', 'rb', 'rc'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const get = (name) => `<block type="variables_get"><field name="VAR" id="v_${name}">${name}</field></block>`;
const set = (name, value) => `<block type="variables_set"><field name="VAR" id="v_${name}">${name}</field><value name="VALUE">${value}</value></block>`;
const change = (name, by) => `<block type="math_change"><field name="VAR" id="v_${name}">${name}</field><value name="DELTA">${by}</value></block>`;
const chainOf = (blocks) => blocks.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const at = (frame, blocks) => `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>` +
  `<value name="A">${get('fc')}</value><value name="B">${num(frame)}</value></block></value><statement name="DO0">${chainOf(blocks)}</statement></block>`;
const paletteSet = (palette, index, color) => `<block type="palette_7800_set"><value name="PALETTE">${palette}</value><value name="INDEX">${index}</value>` +
  `<value name="COLOR">${color}</value></block>`;
const paletteGet = (palette, index) => `<block type="palette_7800_get"><value name="PALETTE">${palette}</value><value name="INDEX">${index}</value></block>`;
const variables = `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>`;
const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc['blockly-workspace'] = `<xml xmlns="https://developers.google.com/blockly/xml">${variables}` +
  `<block type="event_block" id="ev0" x="20" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">${chainOf([
    change('fc', num(1)),
    at(30, [paletteSet(num(7), num(3), num(68))]),
    at(40, [set('p', num(7)), set('k', num(3)), paletteSet(get('p'), get('k'), num(99)), set('ra', paletteGet(num(7), num(3))),
      set('rb', paletteGet(get('p'), get('k'))), set('rc', paletteGet(num(1), num(2)))]),
  ])}</statement></block></xml>`;
doc.configuration.projectTitle = 'Palette 7800';
doc.configuration.console = '7800';
fs.writeFileSync(path.join(dir, 'palette_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
