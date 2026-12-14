// usage: node tests/projects/mkcarry.cjs -> tests/projects/carry_<std|dpc|pxe|7800>.vcsgm from tv_<std|dpc>_score_ntsc.vcsgm: at the start of the game the
// add / subtract with a wrap blocks (carry_add / carry_subtract, blocks/bit.js), each adding its bit to wr when its body runs:
// ca 250 + 10 (4, wraps: 1), cb 100 + 10 (110: 2 not added), cc 3 - 5 (254, wraps: 4), cd 5 - 5 (0: 8 not added), ce 252 + w (w is 7: 3, wraps: 16),
// cf 6 - w (255, wraps: 32), cg 7 - w (0: 64 not added), ch 255 + 1 (0, wraps: 128). wr is 181. Read them by symbol with emulator/ramwatch.cjs
// (standard, DPC+) or emulator/pxepeek.cjs (PXE).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['ca', 'cb', 'cc', 'cd', 'ce', 'cf', 'cg', 'ch', 'w', 'wr'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const get = (name) => `<block type="variables_get"><field name="VAR" id="v_${name}">${name}</field></block>`;
const set = (name, value) => `<block type="variables_set"><field name="VAR" id="v_${name}">${name}</field><value name="VALUE">${value}</value></block>`;
const change = (name, by) => `<block type="math_change"><field name="VAR" id="v_${name}">${name}</field><value name="DELTA">${num(by)}</value></block>`;
const carry = (type, name, value, bit) => `<block type="carry_${type}"><field name="VAR" id="v_${name}">${name}</field><value name="VALUE">${value}</value>` +
  `<statement name="DO">${change('wr', bit)}</statement></block>`;
const list = [set('wr', num(0)), set('w', num(7)),
  set('ca', num(250)), carry('add', 'ca', num(10), 1),
  set('cb', num(100)), carry('add', 'cb', num(10), 2),
  set('cc', num(3)), carry('subtract', 'cc', num(5), 4),
  set('cd', num(5)), carry('subtract', 'cd', num(5), 8),
  set('ce', num(252)), carry('add', 'ce', get('w'), 16),
  set('cf', num(6)), carry('subtract', 'cf', get('w'), 32),
  set('cg', num(7)), carry('subtract', 'cg', get('w'), 64),
  set('ch', num(255)), carry('add', 'ch', num(1), 128)];
const chain = list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const variables = `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>`;
['std', 'dpc', 'pxe', '7800'].forEach((kernel) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `tv_${kernel === 'std' ? 'std' : 'dpc'}_score_ntsc.vcsgm`), 'utf8'));
  doc['blockly-workspace'] = `<xml xmlns="https://developers.google.com/blockly/xml">${variables}<block type="event_block" id="ev0" x="20" y="20">` +
    `<field name="EVENT">gameplay_start</field><statement name="DO">${chain}</statement></block></xml>`;
  doc.configuration.projectTitle = `Carry ${kernel}`;
  if (kernel === 'pxe') doc.configuration.pxe = true;
  // (The Atari 7800: the same blocks in 7800basic, see generators/b7800.js.)
  if (kernel === '7800') doc.configuration.console = '7800';
  fs.writeFileSync(path.join(dir, `carry_${kernel}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
