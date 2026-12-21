// usage: node tests/projects/mklistcopy.cjs -> tests/projects/listcopy_<variant>.vcsgm from tv_<std|dpc>_score_ntsc.vcsgm: the Copy list and Fill list
// blocks (blocks/list.js) at the start of the game. Lists nums (8 items) and other (4):
//   fill nums with 7, nums 1 = 20, nums 3 = 30, i = 5, fill other with i (a variable: worked out, not a number), re = other 2 (5);
//   copy nums into other (4 items: 7 20 7 30), ra = other 0 (7), rb = other 1 (20), rc = other 3 (30), rd = nums 7 (7);
//   other 0 = 1, copy other into nums (its first 4 items: 1 20 7 30, the rest stay 7), rf = nums 0 (1), rg = nums 4 (7).
// Variants: std_sc (Superchip), dpc (Display RAM), dpc_vars (DPC+ with 176 playfield rows: variables side by side), pxe (Display RAM), 7800.
// Read ra to rg by symbol with emulator/ramwatch.cjs (standard, DPC+; hex) or emulator/pxepeek.cjs (PXE; decimal) or js7800/ramwatch.cjs (7800):
// 7 20 30 7 5 1 7 on all of them.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['i', 'ra', 'rb', 'rc', 'rd', 're', 'rf', 'rg'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const get = (name) => `<block type="variables_get"><field name="VAR" id="v_${name}">${name}</field></block>`;
const set = (name, value) => `<block type="variables_set"><field name="VAR" id="v_${name}">${name}</field><value name="VALUE">${value}</value></block>`;
const listSet = (list, index, value) => `<block type="list_set"><field name="LIST">${list}</field><value name="INDEX">${index}</value>` +
  `<value name="VALUE">${value}</value></block>`;
const listGet = (list, index) => `<block type="list_get"><field name="LIST">${list}</field><value name="INDEX">${index}</value></block>`;
const listFill = (list, value) => `<block type="list_fill"><field name="LIST">${list}</field><value name="VALUE">${value}</value></block>`;
const listCopy = (from, list) => `<block type="list_copy"><field name="FROM">${from}</field><field name="LIST">${list}</field></block>`;
const define = (name, count, y) => `<block type="list_define" x="400" y="${y}"><field name="NAME">${name}</field><field name="COUNT">${count}</field></block>`;
const blocks = [listFill('nums', num(7)), listSet('nums', num(1), num(20)), listSet('nums', num(3), num(30)), set('i', num(5)),
  listFill('other', get('i')), set('re', listGet('other', num(2))),
  listCopy('nums', 'other'), set('ra', listGet('other', num(0))), set('rb', listGet('other', num(1))), set('rc', listGet('other', num(3))),
  set('rd', listGet('nums', num(7))),
  listSet('other', num(0), num(1)), listCopy('other', 'nums'), set('rf', listGet('nums', num(0))), set('rg', listGet('nums', num(4)))];
const chain = blocks.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const variables = `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>`;
const variants = {std_sc: {enableSuperchip: true, enableSuperchipStandard: true}, dpc: {}, dpc_vars: {dpcPlusPfres: 176}, pxe: {pxe: true},
  7800: {console: '7800'}};
Object.entries(variants).forEach(([variant, extra]) => {
  const kernel = variant.split('_')[0];
  const doc = yaml.load(fs.readFileSync(path.join(dir, `tv_${kernel === 'std' ? 'std' : 'dpc'}_score_ntsc.vcsgm`), 'utf8'));
  doc['blockly-workspace'] = `<xml xmlns="https://developers.google.com/blockly/xml">${variables}<block type="event_block" id="ev0" x="20" y="20">` +
    `<field name="EVENT">gameplay_start</field><statement name="DO">${chain}</statement></block>` +
    `${define('nums', 8, 20)}${define('other', 4, 80)}</xml>`;
  doc.configuration.projectTitle = `List copy ${variant}`;
  Object.assign(doc.configuration, extra);
  fs.writeFileSync(path.join(dir, `listcopy_${variant}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
