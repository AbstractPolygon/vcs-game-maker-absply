// usage: node tests/projects/mkscene128_7800.cjs -> tests/projects/scene128_7800.vcsgm (from bg_7800.vcsgm: Console 7800 with the Options tab's
// Sprites at 128, the map "Wide", the animation Box 8x8): a trigger set off by a sprite past Sprite 31 (asked 2026-12-17; utils/scene.js
// objects 13 and up in rows after the offset areas, header value 6 the rows each trigger has).
// Scene 10 "Start": the map; Sprite 100 (object 103) at 20, 40 in palette 3 on Box; Sprite 20 (object 23) at 40, 40 on Box; a trigger "Door"
//   (x 80 to 95, y 30 to 59) set off by Sprite 100 alone (two rows: the second [0, 0, 0, 4, 0, 0, 0, 0]: bit 90 of the rows, object 103)
//   that does nothing itself; a reference point "Spot" at 30, 80.
// Gameplay start sets up scene 10. Gameplay update counts the frames in fc and moves Sprite 100 and Sprite 20 right a clock a frame; On trigger
//   Door (any sprite) adds 1 to hits; Trigger Door fired by Sprite 100 sets hp to fc; at fc 100 Sprite 20 moves to the point Spot.
// Sprite 20 is over the trigger from fc 33 and Sprite 100 from fc 53 (their boxes are 8 wide): hits 1 and hp 54 (Sprite 20 does not set it
//   off); at fc 100 Sprite 20 is at 30, 80.
// Read _sprx, _spry, hits and hp with js7800/ramwatch.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['fc', 'hits', 'hp'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const at = (frame, list) => ifThen(compare('EQ', get('fc'), num(frame)), list);

const doc = yaml.load(fs.readFileSync(path.join(dir, 'bg_7800.vcsgm'), 'utf8'));
// The scene values (see utils/scene.js): header, sprites [object, x, y, color, size, animation, flags, height], triggers, offset areas, points.
const start = [1, 1, 2, 1, 0, 2, 1, 0,
  103, 20, 40, 3, 0, 0, 2 | 8, 0,
  23, 40, 40, 0, 0, 0, 8, 0,
  80, 30, 16, 30, 0, 0, 0, 64,
  0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 0, 4, 0, 0, 0, 0,
  30, 80, 255, 0, 0, 0, 0, 0];
const scene = (id, name, values, extra = {}) => ({id, name, values, columns: 8, scene: true, triggerNames: [], triggerCalls: [], pointNames: [],
  triggerEntries: [], spriteConditions: [], ...extra});
doc['data-tables'].dataTables.push(
    scene(10, 'Start', start, {triggerNames: ['Door'], triggerCalls: [null], pointNames: ['Spot'], triggerEntries: [[]], spriteConditions: [null, null]}));
doc.configuration.sprites7800 = 128;
const startBlocks = ['<block type="scene_set"><mutation pick="name"></mutation><field name="PICK_BY">name</field><field name="SCENE">10</field></block>'];
const right = (player) => `<block type="sprite_player_change"><field name="PLAYER">${player}</field><field name="VAR">player${player}x</field>` +
  `<value name="DELTA">${num(1)}</value></block>`;
const update = [
  change('fc'),
  right(100),
  right(20),
  at(100, ['<block type="scene_point_move"><field name="SPRITE">23</field><field name="NAME">Spot</field></block>']),
  '<block type="trigger_on"><mutation pick="name"></mutation><field name="PICK_BY">name</field><field name="TRIGGER">Door</field>' +
    `<field name="BY">any</field><statement name="DO">${change('hits')}</statement></block>`,
  ifThen('<block type="trigger_fired"><field name="TRIGGER">Door</field><field name="BY">player100</field></block>', [set('hp', get('fc'))]),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', startBlocks, 20) + event('ev1', 'gameplay_update', update, 400) + '</xml>';
doc.configuration.projectTitle = 'Scene 128 7800';
fs.writeFileSync(path.join(dir, 'scene128_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
