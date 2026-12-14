// usage: node tests/projects/mknegative.cjs -> tests/projects/negative_<std|dpc|pxe|7800>.vcsgm from tv_<std|dpc>_score_ntsc.vcsgm: at the start of the game
// the "is negative" block (variable_negative, blocks/bit.js) in Ifs, each adding its bit to wr when it runs: na 0 (1 not added), nb 127 (2 not
// added), nc 128 (-128: 4), nd 255 (-1: 8), not nb is negative (16), nc and nd are negative (32), na or nb is negative (64 not added). wr is 60.
// Read wr by symbol with emulator/ramwatch.cjs (standard, DPC+) or emulator/pxepeek.cjs (PXE).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['na', 'nb', 'nc', 'nd', 'wr'];
const num = (value) => `<block type="math_number"><field name="NUM">${value}</field></block>`;
const set = (name, value) => `<block type="variables_set"><field name="VAR" id="v_${name}">${name}</field><value name="VALUE">${value}</value></block>`;
const change = (name, by) => `<block type="math_change"><field name="VAR" id="v_${name}">${name}</field><value name="DELTA">${num(by)}</value></block>`;
const negative = (name) => `<block type="variable_negative"><field name="VAR" id="v_${name}">${name}</field></block>`;
const not = (value) => `<block type="logic_negate"><value name="BOOL">${value}</value></block>`;
const both = (op, a, b) => `<block type="logic_operation"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const when = (condition, bit) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${change('wr', bit)}</statement></block>`;
const list = [set('wr', num(0)), set('na', num(0)), set('nb', num(127)), set('nc', num(128)), set('nd', num(255)),
  when(negative('na'), 1), when(negative('nb'), 2), when(negative('nc'), 4), when(negative('nd'), 8), when(not(negative('nb')), 16),
  when(both('AND', negative('nc'), negative('nd')), 32), when(both('OR', negative('na'), negative('nb')), 64)];
const chain = list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const variables = `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>`;
['std', 'dpc', 'pxe', '7800'].forEach((kernel) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `tv_${kernel === 'std' ? 'std' : 'dpc'}_score_ntsc.vcsgm`), 'utf8'));
  doc['blockly-workspace'] = `<xml xmlns="https://developers.google.com/blockly/xml">${variables}<block type="event_block" id="ev0" x="20" y="20">` +
    `<field name="EVENT">gameplay_start</field><statement name="DO">${chain}</statement></block></xml>`;
  doc.configuration.projectTitle = `Negative ${kernel}`;
  if (kernel === 'pxe') doc.configuration.pxe = true;
  // (The Atari 7800: the same blocks in 7800basic, see generators/b7800.js.)
  if (kernel === '7800') doc.configuration.console = '7800';
  fs.writeFileSync(path.join(dir, `negative_${kernel}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
