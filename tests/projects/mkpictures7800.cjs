// usage: node tests/projects/mkpictures7800.cjs -> tests/projects/pictures_7800.vcsgm (from bg_7800.vcsgm): the Pictures tab and the
// Picture blocks of the second console (asked 2026-12-17). Picture 1: 160A, 160 by 40, checks of 8 by 8 in its three colors (palette 1),
// cut into two pieces across of 20 bytes; picture 2: 160B, 64 by 144, 4 by 4 checks of its twelve colors (palettes 4 to 7), cut into two
// pieces down (8 zones of 32 bytes fill a graphics block, the ninth zone is the second piece). Gameplay update shows picture 1 at x 0, y 32 and picture 2 at x 80, y 8 while
// counter c is under 200, then hides picture 2 (c counts the frames up to 255).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const CHARS = '.X23456789abc';
const text = (width, height, valueAt) => Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => CHARS[valueAt(x, y)]).join('')).join('\n');
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const show = (id, x, y) => `<block type="picture_show"><field name="PICTURE">${id}</field><value name="X">${num(x)}</value><value name="Y">${num(y)}</value></block>`;
const hide = (id) => `<block type="picture_hide"><field name="PICTURE">${id}</field></block>`;
const varGet = (name) => `<block type="variables_get">${field(name)}</block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const ifElse = (condition, yes, no) => `<block type="controls_if"><mutation else="1"></mutation><value name="IF0">${condition}</value>` +
  `<statement name="DO0">${chain(yes)}</statement><statement name="ELSE">${chain(no)}</statement></block>`;
const count = `<block type="controls_if"><value name="IF0">${compare('LT', varGet('c'), num(255))}</value><statement name="DO0">` +
  `<block type="math_change">${field('c')}<value name="DELTA">${num(1)}</value></block></statement></block>`;
const doc = yaml.load(fs.readFileSync(path.join(dir, 'bg_7800.vcsgm'), 'utf8'));
doc.pictures = {pictures: [
  {id: 1, name: 'Checks', format7800: '160A', palette7800: 1, pixels: text(160, 40, (x, y) => (((x >> 3) + (y >> 3)) % 3) + 1)},
  {id: 2, name: 'Tall', format7800: '160B', palette7800: 4, pixels: text(64, 144, (x, y) => (((x >> 2) + (y >> 2)) % 12) + 1)},
]};
const update = [count, show(1, 0, 32), ifElse(compare('LT', varGet('c'), num(200)), [show(2, 80, 8)], [hide(2)])];
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="v_c">c</variable></variables>' +
  `<block type="event_block" id="ev1" x="20" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">${chain(update)}</statement></block></xml>`;
doc.configuration.projectTitle = 'Pictures 7800';
// (Four graphics blocks of 16-line zones fill 32k's graphics area: a bankswitched size.)
doc.configuration.romSize7800 = '128k';
fs.writeFileSync(path.join(dir, 'pictures_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('wrote pictures_7800.vcsgm');
