// usage: node tests/projects/mkdecimal.cjs -> tests/projects/decimal_<std|dpc|pxe|7800>.vcsgm from tv_<std|dpc>_score_ntsc.vcsgm: at the start of the game the
// decimal counter blocks (decimal_set / decimal_add / decimal_subtract / decimal_get, blocks/bit.js; score_digits_decimal_set, blocks/score.js), the blocks
// inside the add and subtract adding a bit to wr: da 95 + 10 ($05, wraps: 1), db 40 + 2 ($42: 2 not added), dc 03 - 5 ($98, wraps: 4), dd 50 - 50
// ($00: 8 not added), de 99 + 1 ($00, wraps: 16); then 32 when dc is 152 ($98) and 64 when da is 5, read as plain bytes: wr is 117. g1 to g4 are dg as a number after it is set to 42, 99, 9 and 10. Score digits 1 and 2
// show da, 3 and 4 db, 5 and 6 dc: the score bytes are $05 $42 $98 (054298). Read them by symbol with emulator/ramwatch.cjs (standard, DPC+) or
// emulator/pxepeek.cjs (PXE).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['da', 'db', 'dc', 'dd', 'de', 'dg', 'g1', 'g2', 'g3', 'g4', 'wr'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const change = (name, by) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const dset = (name, n) => `<block type="decimal_set">${field(name)}<field name="NUM">${n}</field></block>`;
const dstep = (type, name, n, bit) => `<block type="decimal_${type}"><field name="NUM">${n}</field>${field(name)}<statement name="DO">${change('wr', bit)}</statement></block>`;
const dget = (name) => `<block type="decimal_get">${field(name)}</block>`;
const show = (pair, name) => `<block type="score_digits_decimal_set"><field name="PAIR">${pair}</field>${field(name)}</block>`;
// (An if on the byte itself after the add and subtract: the counter is a plain byte for the rest of the game.)
const ifEq = (name, value, bit) => `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>` +
  `<value name="A"><block type="variables_get">${field(name)}</block></value><value name="B">${num(value)}</value></block></value>` +
  `<statement name="DO0">${change('wr', bit)}</statement></block>`;
const list = [set('wr', num(0)),
  dset('da', 95), dstep('add', 'da', 10, 1),
  dset('db', 40), dstep('add', 'db', 2, 2),
  dset('dc', 3), dstep('subtract', 'dc', 5, 4),
  dset('dd', 50), dstep('subtract', 'dd', 50, 8),
  dset('de', 99), dstep('add', 'de', 1, 16),
  dset('dg', 42), set('g1', dget('dg')), dset('dg', 99), set('g2', dget('dg')), dset('dg', 9), set('g3', dget('dg')), dset('dg', 10), set('g4', dget('dg')),
  show(0, 'da'), show(1, 'db'), show(2, 'dc'), ifEq('dc', 152, 32), ifEq('da', 5, 64)];
const chainOf = (blocks) => blocks.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const variables = `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>`;
['std', 'dpc', 'pxe', '7800'].forEach((kernel) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `tv_${kernel === 'std' ? 'std' : 'dpc'}_score_ntsc.vcsgm`), 'utf8'));
  doc['blockly-workspace'] = `<xml xmlns="https://developers.google.com/blockly/xml">${variables}<block type="event_block" id="ev0" x="20" y="20">` +
    `<field name="EVENT">gameplay_start</field><statement name="DO">${chainOf(kernel === '7800' ? list.filter((block) => !block.includes('score_digits')) : list)}</statement></block></xml>`;
  doc.configuration.projectTitle = `Decimal ${kernel}`;
  if (kernel === 'pxe') doc.configuration.pxe = true;
  // (The Atari 7800: the same blocks in 7800basic, see generators/b7800.js, without the score digits blocks: no score there yet.)
  if (kernel === '7800') doc.configuration.console = '7800';
  fs.writeFileSync(path.join(dir, `decimal_${kernel}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
