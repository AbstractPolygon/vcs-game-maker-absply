// usage: node tests/projects/mkoverflow.cjs -> tests/projects/overflow_<std|dpc|pxe|7800>.vcsgm from tv_<std|dpc>_score_ntsc.vcsgm: at the start of the game
// the add / subtract with an overflow blocks (overflow_add / overflow_subtract, blocks/bit.js), the variables read as -128 to 127, each adding its
// bit to wr (a number) or ws (a worked out number) when its body runs. A number: oa 120 + 10 (130, past 127: 1), ob 100 + 10 (110: 2 not added),
// oc -6 + 10 (4, a carry but no overflow: 4 not added), od 127 + 1 (128: 8), oe -120 - 10 (126, below -128: 16), of 5 - 10 (251 = -5: 32 not
// added), og -128 - 1 (127: 64), oh -127 - 1 (128: 128 not added); wr is 89. Worked out (w is 10): pa 120 + w (130: 1), pb 100 + w (110: 2
// not added), pe -120 - w (126: 16), pf 5 - w (251: 32 not added); then w is 246 (-10): pc -120 + w (126, below -128: 4), pd 10 + w (0: 8 not
// added), pg 120 - w (130, past 127: 64), ph -6 - w (4: 128 not added); ws is 85. (20 variables: the most the standard kernel has.) Read them by symbol with emulator/ramwatch.cjs (standard,
// DPC+) or emulator/pxepeek.cjs (PXE).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['oa', 'ob', 'oc', 'od', 'oe', 'of', 'og', 'oh', 'pa', 'pb', 'pc', 'pd', 'pe', 'pf', 'pg', 'ph', 'w', 'wr', 'ws'];
const num = (value) => `<block type="math_number"><field name="NUM">${value}</field></block>`;
const get = (name) => `<block type="variables_get"><field name="VAR" id="v_${name}">${name}</field></block>`;
const set = (name, value) => `<block type="variables_set"><field name="VAR" id="v_${name}">${name}</field><value name="VALUE">${value}</value></block>`;
const change = (name, by) => `<block type="math_change"><field name="VAR" id="v_${name}">${name}</field><value name="DELTA">${num(by)}</value></block>`;
const overflow = (type, name, value, result, bit) => `<block type="overflow_${type}"><field name="VAR" id="v_${name}">${name}</field>` +
  `<value name="VALUE">${value}</value><statement name="DO">${change(result, bit)}</statement></block>`;
const cases = [
  ['oa', 120, 'add', num(10), 'wr', 1], ['ob', 100, 'add', num(10), 'wr', 2], ['oc', 250, 'add', num(10), 'wr', 4], ['od', 127, 'add', num(1), 'wr', 8],
  ['oe', 136, 'subtract', num(10), 'wr', 16], ['of', 5, 'subtract', num(10), 'wr', 32], ['og', 128, 'subtract', num(1), 'wr', 64],
  ['oh', 129, 'subtract', num(1), 'wr', 128],
  ['w', 10],
  ['pa', 120, 'add', get('w'), 'ws', 1], ['pb', 100, 'add', get('w'), 'ws', 2], ['pe', 136, 'subtract', get('w'), 'ws', 16],
  ['pf', 5, 'subtract', get('w'), 'ws', 32],
  ['w', 246],
  ['pc', 136, 'add', get('w'), 'ws', 4], ['pd', 10, 'add', get('w'), 'ws', 8], ['pg', 120, 'subtract', get('w'), 'ws', 64],
  ['ph', 250, 'subtract', get('w'), 'ws', 128]];
// (A step is a case, or 'w' and the number w is set to.)
const steps = (step) => (step[0] === 'w' ? [set('w', num(step[1]))] :
  [set(step[0], num(step[1])), overflow(step[2], step[0], step[3], step[4], step[5])]);
const list = [set('wr', num(0)), set('ws', num(0)), ...cases.flatMap(steps)];
const chain = list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const variables = `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>`;
['std', 'dpc', 'pxe', '7800'].forEach((kernel) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `tv_${kernel === 'std' ? 'std' : 'dpc'}_score_ntsc.vcsgm`), 'utf8'));
  doc['blockly-workspace'] = `<xml xmlns="https://developers.google.com/blockly/xml">${variables}<block type="event_block" id="ev0" x="20" y="20">` +
    `<field name="EVENT">gameplay_start</field><statement name="DO">${chain}</statement></block></xml>`;
  doc.configuration.projectTitle = `Overflow ${kernel}`;
  if (kernel === 'pxe') doc.configuration.pxe = true;
  // (The Atari 7800: the same blocks in 7800basic, see generators/b7800.js.)
  if (kernel === '7800') doc.configuration.console = '7800';
  fs.writeFileSync(path.join(dir, `overflow_${kernel}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
