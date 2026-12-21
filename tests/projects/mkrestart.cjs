// usage: node tests/projects/mkrestart.cjs -> tests/projects/restart_<std|dpc|pxe|7800>.vcsgm from tv_<std|dpc>_score_ntsc.vcsgm: the Restart console
// block (event_restart: reboot on both consoles). System start adds 1 to st; every frame of the game fc goes up by 1, at 50 z is set to 77, at 60
// st goes up by z (78), and at 120 the console restarts: the variables are cleared, so fc counts from 0 again, z is 0 until the next 50 and st
// is 1 until the next 60. Read them by symbol
// with emulator/ramwatch.cjs (standard, DPC+), emulator/pxepeek.cjs (PXE) or js7800/ramwatch.cjs.
// The title has quotes and a colon: the .a78 header's name (bytes 17 to 48) is "Restart 7800 it s great" (hooks/rom-7800.js headerName7800Of).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['fc', 'z', 'st'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const get = (name) => `<block type="variables_get"><field name="VAR" id="v_${name}">${name}</field></block>`;
const set = (name, value) => `<block type="variables_set"><field name="VAR" id="v_${name}">${name}</field><value name="VALUE">${value}</value></block>`;
const change = (name, by) => `<block type="math_change"><field name="VAR" id="v_${name}">${name}</field><value name="DELTA">${by}</value></block>`;
const chainOf = (blocks) => blocks.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const at = (frame, blocks) => `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>` +
  `<value name="A">${get('fc')}</value><value name="B">${num(frame)}</value></block></value><statement name="DO0">${chainOf(blocks)}</statement></block>`;
const event = (name, y, blocks) => `<block type="event_block" id="ev_${name}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chainOf(blocks)}</statement></block>`;
const variables = `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>`;
const variants = {std: {}, dpc: {}, pxe: {pxe: true}, 7800: {console: '7800'}};
Object.entries(variants).forEach(([variant, extra]) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `tv_${variant === 'std' ? 'std' : 'dpc'}_score_ntsc.vcsgm`), 'utf8'));
  doc['blockly-workspace'] = `<xml xmlns="https://developers.google.com/blockly/xml">${variables}` +
    event('system_start', 20, [change('st', num(1))]) +
    event('gameplay_update', 120, [change('fc', num(1)), at(50, [set('z', num(77))]), at(60, [change('st', get('z'))]), at(120, ['<block type="event_restart"></block>'])]) + '</xml>';
  doc.configuration.projectTitle = `Restart ${variant}: it's "great"`;
  Object.assign(doc.configuration, extra);
  fs.writeFileSync(path.join(dir, `restart_${variant}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
