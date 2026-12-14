// usage: node tests/projects/mklist.cjs -> tests/projects/list_<variant>.vcsgm from tv_<std|dpc>_score_ntsc.vcsgm: the List blocks (blocks/list.js) at the
// start of the game. Lists nums (8 items) and other (4); i is 3.
//   nums 0 = 10, nums i = 33, change nums i by 5 (38), change nums 3 by 1 (39), change nums 7 by 2 (2);
//   other 0 = 7, other 1 = nums i + 1 (40), other 2 = nums 0 + nums 3 (49), change other (i - 1) by i (52);
//   ra = nums 3 (39), rb = other 1 (40), rc = nums (other 0) (nums 7: 2), rd = length of nums (8), re = other 0 (7), rf = nums i (39), rg = other 2 (52).
// Variants: std_sc (Superchip: variables side by side), dpc (Display RAM), dpc_vars (DPC+ with 176 playfield rows: variables side by side), pxe
// (Display RAM), 7800 (the Atari 7800: the lists in its extra RAM, see generators/b7800.js). Read ra to rg by symbol with emulator/ramwatch.cjs (standard, DPC+; hex) or emulator/pxepeek.cjs (PXE; decimal) or js7800/ramwatch.cjs (7800):
// 39 40 2 8 7 39 52 on all of them. std_full (no Superchip) fails with "There is no room for a list: the List block "other" takes 4 variables side
// by side (...)": nums takes a to h, and the free letters left are i to k and u to w.
// std (no Superchip, a smaller program): list nums of 5, nums 0 = 10, nums i = 33, change nums i by 5, change nums 3 by 1 (39), change nums 4 by 2;
// ra = nums 3 (39), rb = nums (nums 4) (nums 2: 0), rc = length of nums (5), rd = nums 0 + nums i (49): 39 0 5 49.
// Gameplay update (every frame): nums 1 goes up by 1, read into rh (re on std) a frame, and ri = other 2 stays 52: the lists keep their values from
// frame to frame.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['i', 'ra', 'rb', 'rc', 'rd', 're', 'rf', 'rg', 'rh', 'ri'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const get = (name) => `<block type="variables_get"><field name="VAR" id="v_${name}">${name}</field></block>`;
const set = (name, value) => `<block type="variables_set"><field name="VAR" id="v_${name}">${name}</field><value name="VALUE">${value}</value></block>`;
const arith = (op, a, b) => `<block type="math_arithmetic"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const listSet = (list, index, value) => `<block type="list_set"><field name="LIST">${list}</field><value name="INDEX">${index}</value>` +
  `<value name="VALUE">${value}</value></block>`;
const listChange = (list, index, value) => `<block type="list_change"><field name="LIST">${list}</field><value name="INDEX">${index}</value>` +
  `<value name="VALUE">${value}</value></block>`;
const listGet = (list, index) => `<block type="list_get"><field name="LIST">${list}</field><value name="INDEX">${index}</value></block>`;
const listLength = (list) => `<block type="list_length"><field name="LIST">${list}</field></block>`;
const define = (name, count, y) => `<block type="list_define" x="400" y="${y}"><field name="NAME">${name}</field><field name="COUNT">${count}</field></block>`;
const list = [set('i', num(3)),
  listSet('nums', num(0), num(10)), listSet('nums', get('i'), num(33)), listChange('nums', get('i'), num(5)), listChange('nums', num(3), num(1)),
  listChange('nums', num(7), num(2)),
  listSet('other', num(0), num(7)), listSet('other', num(1), arith('ADD', listGet('nums', get('i')), num(1))),
  listSet('other', num(2), arith('ADD', listGet('nums', num(0)), listGet('nums', num(3)))),
  listChange('other', arith('MINUS', get('i'), num(1)), get('i')),
  set('ra', listGet('nums', num(3))), set('rb', listGet('other', num(1))), set('rc', listGet('nums', listGet('other', num(0)))),
  set('rd', listLength('nums')), set('re', listGet('other', num(0))), set('rf', listGet('nums', get('i'))), set('rg', listGet('other', num(2)))];
const chain = list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const variables = `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>`;
const small = [set('i', num(3)),
  listSet('nums', num(0), num(10)), listSet('nums', get('i'), num(33)), listChange('nums', get('i'), num(5)), listChange('nums', num(3), num(1)),
  listChange('nums', num(4), num(2)),
  set('ra', listGet('nums', num(3))), set('rb', listGet('nums', listGet('nums', num(4)))), set('rc', listLength('nums')),
  set('rd', arith('ADD', listGet('nums', num(0)), listGet('nums', get('i'))))];
const smallChain = small.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
// Gameplay update, every frame: change nums 1 by 1, then rh = nums 1 (goes up by 1 a frame), ri = other 2 (stays 52); std: re = nums 1.
const update = [listChange('nums', num(1), num(1)), set('rh', listGet('nums', num(1))), set('ri', listGet('other', num(2)))];
const smallUpdate = [listChange('nums', num(1), num(1)), set('re', listGet('nums', num(1)))];
const chainOf = (blocks) => blocks.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const variants = {std: {}, std_full: {}, std_sc: {enableSuperchip: true, enableSuperchipStandard: true}, dpc: {}, dpc_vars: {dpcPlusPfres: 176}, pxe: {pxe: true},
  7800: {console: '7800'}};
Object.entries(variants).forEach(([variant, extra]) => {
  const kernel = variant.split('_')[0];
  const isSmall = variant === 'std';
  const doc = yaml.load(fs.readFileSync(path.join(dir, `tv_${kernel === 'std' ? 'std' : 'dpc'}_score_ntsc.vcsgm`), 'utf8'));
  doc['blockly-workspace'] = `<xml xmlns="https://developers.google.com/blockly/xml">${variables}<block type="event_block" id="ev0" x="20" y="20">` +
    `<field name="EVENT">gameplay_start</field><statement name="DO">${isSmall ? smallChain : chain}</statement></block>` +
    `<block type="event_block" id="ev1" x="20" y="600"><field name="EVENT">gameplay_update</field><statement name="DO">${chainOf(isSmall ? smallUpdate : update)}` +
    `</statement></block>` + (isSmall ? define('nums', 5, 20) : `${define('nums', 8, 20)}${define('other', 4, 80)}`) + '</xml>';
  doc.configuration.projectTitle = `List ${variant}`;
  Object.assign(doc.configuration, extra);
  fs.writeFileSync(path.join(dir, `list_${variant}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
