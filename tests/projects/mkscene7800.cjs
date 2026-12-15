// usage: node tests/projects/mkscene7800.cjs -> tests/projects/scene_7800.vcsgm (from bg_7800.vcsgm: Console 7800, the map "Wide" 40 by 11
// tiles, the animation Box 8x8): the scenes of utils/scene.js on the 7800 (generators/b7800/triggers.js, the offset of b7800/background.js).
// Scene 10 "Start": the map; Player 0 at 20, 40 in palette 3; Player 1 at 120, 40 on Box; Missile 0 at 60, 100, 4 clocks wide and 6 tall; a
//   trigger "Door" (x 80 to 95, y 30 to 59, Player 0) that sets up scene 11; an offset area, row 3 from column 1 to 10 (tile 2 at column 3), all left every 4
//   frames; a reference point "Spot" at 30, 80.
// Scene 11 "Next": the map; Player 0 at 10, 10.
// Gameplay start sets up scene 10. Gameplay update counts the frames in fc, moves Player 0 right a clock a frame, at fc 10 moves Player 1
//   to the point Spot; On trigger Door (any sprite) adds 1 to hits; Trigger Door fired by Player 0 sets hp to fc.
// Player 0's box (8 wide) is over the trigger from x 73: at fc 53 the trigger fires once (hits 1, hp 53) and scene 11 puts Player 0 at 10, 10.
// Read _sprx, _spry, _sprp, hits, hp and the map's row 3 (_bgram+121 to +130) with js7800/ramwatch.cjs.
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
const start = [1, 1, 3, 1, 1, 0, 1, 0,
  0, 20, 40, 3, 0, 255, 2, 0,
  1, 120, 40, 0, 0, 0, 8, 0,
  10, 60, 100, 0, 2, 255, 4 | 32, 6,
  80, 30, 16, 30, 11, 0, 1, 1,
  1, 3, 10, 3, 2, 0, 3, 0,
  30, 80, 255, 0, 0, 0, 0, 0];
const next = [1, 1, 1, 0, 0, 0, 0, 0,
  0, 10, 10, 0, 0, 255, 0, 0];
const scene = (id, name, values, extra = {}) => ({id, name, values, columns: 8, scene: true, triggerNames: [], triggerCalls: [], pointNames: [],
  triggerEntries: [], spriteConditions: [], ...extra});
doc['data-tables'].dataTables.push(
    scene(10, 'Start', start, {triggerNames: ['Door'], triggerCalls: [null], pointNames: ['Spot'], triggerEntries: [[]], spriteConditions: [null, null, null]}),
    scene(11, 'Next', next, {spriteConditions: [null]}));
const startBlocks = ['<block type="scene_set"><mutation pick="name"></mutation><field name="PICK_BY">name</field><field name="SCENE">10</field></block>'];
const update = [
  change('fc'),
  `<block type="sprite_player_change"><field name="PLAYER">0</field><field name="VAR">player0x</field><value name="DELTA">${num(1)}</value></block>`,
  at(10, ['<block type="scene_point_move"><field name="SPRITE">1</field><field name="NAME">Spot</field></block>']),
  '<block type="trigger_on"><mutation pick="name"></mutation><field name="PICK_BY">name</field><field name="TRIGGER">Door</field>' +
    `<field name="BY">any</field><statement name="DO">${change('hits')}</statement></block>`,
  ifThen('<block type="trigger_fired"><field name="TRIGGER">Door</field><field name="BY">player0</field></block>', [set('hp', get('fc'))]),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', startBlocks, 20) + event('ev1', 'gameplay_update', update, 400) + '</xml>';
doc.configuration.projectTitle = 'Scene 7800';
fs.writeFileSync(path.join(dir, 'scene_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
