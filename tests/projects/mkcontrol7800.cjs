// usage: node tests/projects/mkcontrol7800.cjs -> tests/projects/control_7800.vcsgm and control2_7800.vcsgm (from bg_7800.vcsgm): the
// Controller block of the second console (asked 2026-12-17). control_7800: Gameplay update sets pa and pb to the left port's paddles A
// and B and mx to the right port's ST mouse X (the generated code: changecontrol 0 paddle, changecontrol 1 stmouse, set paddlepair on,
// set mousexonly on). control2_7800 also reads the left port as a driving controller, which the generator stops with an error (a port
// has one controller). control3_7800 reads a trak-ball in the left port (tx, ty) and an Amiga mouse in the right one (ax, ay), and
// counts the frames Joystick 0's and 1's Fire are held in f0 and f1 (a trak-ball's and a mouse's button); control4_7800 reads a driving
// controller in the left port (dr) and paddle A in the right one (pp), counting Fire the same way (the driving controller's button, the
// paddle's). Run with tests/js7800/ramwatch.cjs and its CONTROLLERS and POINTER.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const control = (port, read) => `<block type="input_controller_get"><field name="PORT">${port}</field><field name="READ">${read}</field></block>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
const joy = (n) => `<block type="input_joystick_get"><field name="JOYSTICK">${n}</field><field name="VAR">joy${n}fire</field></block>`;
const countIf = (condition, name) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">` +
  `<block type="math_change">${field(name)}<value name="DELTA"><block type="math_number"><field name="NUM">1</field></block></value></block></statement></block>`;
const write = (file, title, update, names) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, 'bg_7800.vcsgm'), 'utf8'));
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
    `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
    event('ev1', 'gameplay_update', update, 20) + '</xml>';
  doc.configuration.projectTitle = title;
  fs.writeFileSync(path.join(dir, file), yaml.dump(doc, {lineWidth: -1}));
  console.log(`wrote ${file}`);
};
const update = [set('pa', control('0', 'paddleA')), set('pb', control('0', 'paddleB')), set('mx', control('1', 'stmouseX'))];
write('control_7800.vcsgm', 'Controllers 7800', update, ['pa', 'pb', 'mx']);
write('control2_7800.vcsgm', 'Controllers 7800 two kinds', [...update, set('dr', control('0', 'driving'))], ['pa', 'pb', 'mx', 'dr']);
write('control3_7800.vcsgm', 'Controllers 7800 trak-ball and Amiga mouse', [set('tx', control('0', 'trakballX')), set('ty', control('0', 'trakballY')),
  set('ax', control('1', 'amigamouseX')), set('ay', control('1', 'amigamouseY')), countIf(joy(0), 'f0'), countIf(joy(1), 'f1')],
['tx', 'ty', 'ax', 'ay', 'f0', 'f1']);
write('control4_7800.vcsgm', 'Controllers 7800 driving and paddle', [set('dr', control('0', 'driving')), set('pp', control('1', 'paddleA')),
  countIf(joy(0), 'f0'), countIf(joy(1), 'f1')], ['dr', 'pp', 'f0', 'f1']);
