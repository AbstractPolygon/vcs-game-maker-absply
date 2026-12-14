// usage: node tests/projects/mkbitpair.cjs -> tests/projects/bitpair_<std|dpc|pxe|7800>.vcsgm from tv_<std|dpc>_score_ntsc.vcsgm: at the start of the game the
// two bit blocks (bitpair_set / bitpair_get, blocks/bit.js) on the variable bits: bits 2-3 set to 2, bits 6-7 to 3, bits 0-1 to w (5, held to 3),
// bits 4-5 to 1 (bits 203 then 219); pa to pd read bits 2-3, 6-7, 4-5 and 0-1 (2, 3, 1, 3); pe is 7 when bits 2-3 read 2 in an if; bits 2-3
// set to 0 (bits 211), then w set to pe (so pe is kept). Read them by symbol with emulator/ramwatch.cjs after a few frames.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['bits', 'w', 'pa', 'pb', 'pc', 'pd', 'pe'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const get = (name) => `<block type="variables_get"><field name="VAR" id="v_${name}">${name}</field></block>`;
const set = (name, value) => `<block type="variables_set"><field name="VAR" id="v_${name}">${name}</field><value name="VALUE">${value}</value></block>`;
const pairSet = (low, value) => `<block type="bitpair_set"><field name="PAIR">${low}</field><field name="VAR">v_bits</field><value name="VALUE">${value}</value></block>`;
const pairGet = (low) => `<block type="bitpair_get"><field name="PAIR">${low}</field><field name="VAR">v_bits</field></block>`;
const ifBlock = `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A">${pairGet(2)}</value>` +
  `<value name="B">${num(2)}</value></block></value><statement name="DO0">${set('pe', num(7))}</statement></block>`;
const list = [set('bits', num(0)), set('w', num(5)), pairSet(2, num(2)), pairSet(6, num(3)), pairSet(0, get('w')), pairSet(4, num(1)),
  set('pa', pairGet(2)), set('pb', pairGet(6)), set('pc', pairGet(4)), set('pd', pairGet(0)), ifBlock, pairSet(2, num(0)), set('w', get('pe'))];
const chain = list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const variables = `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>`;
['std', 'dpc', 'pxe', '7800'].forEach((kernel) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `tv_${kernel === 'std' ? 'std' : 'dpc'}_score_ntsc.vcsgm`), 'utf8'));
  doc['blockly-workspace'] = `<xml xmlns="https://developers.google.com/blockly/xml">${variables}<block type="event_block" id="ev0" x="20" y="20">` +
    `<field name="EVENT">gameplay_start</field><statement name="DO">${chain}</statement></block></xml>`;
  doc.configuration.projectTitle = `Bit pairs ${kernel}`;
  if (kernel === 'pxe') doc.configuration.pxe = true;
  // (The Atari 7800: the same blocks in 7800basic, see generators/b7800.js.)
  if (kernel === '7800') doc.configuration.console = '7800';
  fs.writeFileSync(path.join(dir, `bitpair_${kernel}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
