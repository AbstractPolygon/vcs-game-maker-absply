// usage: node tests/projects/mkkeypad7800.cjs -> tests/projects/keypad_7800.vcsgm (from bg_7800.vcsgm): the keypad blocks of the second
// console (asked 2026-12-22: keypads in the emulator). Gameplay update sets k0 and k1 to the key held on keypads 0 and 1 (1 to 12: * is
// 10, 0 is 11, # is 12; 0 for none), counts the frames keypad 0's 5 is held in c5 and the frames any key of keypad 1 is held in a1. Run
// with tests/js7800/ramwatch.cjs and its INPUT keypad controls (k0.5, k1.#, ...).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const countIf = (condition, name) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">` +
  `<block type="math_change">${field(name)}<value name="DELTA"><block type="math_number"><field name="NUM">1</field></block></value></block></statement></block>`;
const id = (pad) => `<block type="input_keypad_id_get"><field name="KEYPAD">${pad}</field></block>`;
const key = (pad, n) => `<block type="input_keypad_get"><field name="KEYPAD">${pad}</field><field name="KEY">${n}</field></block>`;
const any = (pad) => `<block type="input_keypad_any_pressed"><field name="KEYPAD">${pad}</field></block>`;
const names = ['k0', 'k1', 'c5', 'a1'];
const doc = yaml.load(fs.readFileSync(path.join(dir, 'bg_7800.vcsgm'), 'utf8'));
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  '<block type="event_block" id="ev1" x="20" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">' +
  chain([set('k0', id('0')), set('k1', id('1')), countIf(key('0', '5'), 'c5'), countIf(any('1'), 'a1')]) + '</statement></block></xml>';
doc.configuration.projectTitle = 'Keypads 7800';
fs.writeFileSync(path.join(dir, 'keypad_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('wrote keypad_7800.vcsgm');
