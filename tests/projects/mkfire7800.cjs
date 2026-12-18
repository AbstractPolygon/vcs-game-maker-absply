// usage: node tests/projects/mkfire7800.cjs -> tests/projects/fire_7800.vcsgm (from bg_7800.vcsgm): the two buttons of a second console
// joystick (asked 2026-12-17). Gameplay update adds 1 to f1 while Joystick 0 "Fire" is true, to f2 while "Fire 2" is, to fb while
// "Fire" is tapped (the fire pattern block, the first frame held), to t2 while "Fire 2" is tapped, and counts the frames in fc.
// Read them with js7800/ramwatch.cjs, pressing the buttons with INPUT (fire: the main button, the one a one-button joystick has; fire2:
// the other), e.g. INPUT=10:fire:down,20:fire:up,30:fire2:down,40:fire2:up.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['fc', 'f1', 'f2', 'fb', 't2'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const joy = (what) => `<block type="input_joystick_get"><field name="JOYSTICK">0</field><field name="VAR">joy0${what}</field></block>`;
const tapped = (button) => `<block type="input_joystick_fire_pattern"><field name="JOYSTICK">0</field>${button ? `<field name="BUTTON">${button}</field>` : ''}` +
  '<field name="MODE">TAP</field><field name="FRAMES">20</field></block>';
const doc = yaml.load(fs.readFileSync(path.join(dir, 'bg_7800.vcsgm'), 'utf8'));
const update = [change('fc'), ifThen(joy('fire'), [change('f1')]), ifThen(joy('fire2'), [change('f2')]), ifThen(tapped(null), [change('fb')]),
  ifThen(tapped('2'), [change('t2')])];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev1', 'gameplay_update', update, 20) + '</xml>';
doc.configuration.projectTitle = 'Fire buttons 7800';
fs.writeFileSync(path.join(dir, 'fire_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('wrote fire_7800.vcsgm');
