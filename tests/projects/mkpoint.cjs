// usage: node tests/projects/mkpoint.cjs -> tests/projects/point_<kernel>.vcsgm: the reference points of scenes (utils/scene.js). Scene A has Player 0
// at x 30 y 50, a point "Spawn" at 40,60 that moves Player 1 there when the scene is set, and a point "Exit" at 110,30; scene B has Player 0 at
// 60,50, "Spawn" at 120,70 (moving no sprite) and "Exit" at 110,30 as well. Gameplay start sets scene A; every 200 frames scene B is set. Each
// frame the score is set to Spawn's X of the showing scene (40, then 120: the Set score block is copied for each scene) and Player 0 is moved
// to Exit (the same in both scenes: plain numbers). Made from the tv_ score projects of mkpal.cjs (kernel = std, dpc, pxe).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const bases = {std: 'tv_std_score_ntsc.vcsgm', dpc: 'tv_dpc_score_ntsc.vcsgm', pxe: 'tv_pxe_score_ntsc.vcsgm'};
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const point = (name, axis) => `<block type="scene_point_get"><field name="NAME">${name}</field><field name="AXIS">${axis}</field></block>`;
for (const [kernel, base] of Object.entries(bases)) {
  const doc = yaml.load(fs.readFileSync(path.join(__dirname, base), 'utf8'));
  doc.configuration = {...doc.configuration, projectTitle: `Scene points ${kernel}`, showScore: true};
  const tables = doc['data-tables'].dataTables;
  const a = Math.max(...tables.map((table) => table.id)) + 1;
  const b = a + 1;
  // Header (1 sprite, 0 triggers, 0 offset areas, 2 points), Player 0, then the points: x, y, the sprite moved (255 none).
  const sprite = (x) => [0, x, 50, 0x40, 0, 255, 0, 4];
  const row = (x, y, moved) => [x, y, moved, 0, 0, 0, 0, 0];
  const valuesA = [1, 0, 1, 0, 0, 0, 2, 0, ...sprite(30), ...row(40, 60, 1), ...row(110, 30, 255)];
  const valuesB = [1, 0, 1, 0, 0, 0, 2, 0, ...sprite(60), ...row(120, 70, 255), ...row(110, 30, 255)];
  [[a, 'Scene A', valuesA], [b, 'Scene B', valuesB]].forEach(([id, name, values]) => tables.push({id, name, values, valueFormats: values.map(() => 'dec'),
    valueNotes: [], triggerNames: [], triggerCalls: [], pointNames: ['Spawn', 'Exit'], columns: 8, scene: true}));
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
    '<block type="event_block" id="ev0" x="20" y="20"><field name="EVENT">gameplay_start</field><statement name="DO">' +
    `<block type="score_set"><value name="VALUE">${num(0)}</value><next><block type="scene_set"><field name="SCENE">${a}</field></block></next></block>` +
    '</statement></block>' +
    '<block type="event_block" id="ev1" x="20" y="200"><field name="EVENT">gameplay_update</field><statement name="DO">' +
    `<block type="score_set"><value name="VALUE">${point('Spawn', 'x')}</value><next>` +
    '<block type="scene_point_move"><field name="SPRITE">0</field><field name="NAME">Exit</field><next>' +
    `<block type="event_frame_every_x"><value name="X">${num(200)}</value><statement name="DO"><block type="scene_set"><field name="SCENE">${b}</field></block></statement></block>` +
    '</next></block></next></block></statement></block></xml>';
  const out = path.join(__dirname, `point_${kernel}.vcsgm`);
  fs.writeFileSync(out, yaml.dump(doc, {lineWidth: -1}));
  console.log(path.basename(out));
}
// pointtrig_<kernel>.vcsgm: scene A has Player 0 at x 30 y 50 and a trigger "Door" (x 100 to 119, the whole height, set off by Player 0) that sets up
// scene B and puts Player 0 at B's point "Spawn" (120,70) instead of where B puts it (60,50); Player 0 moves right a pixel a frame. No On trigger
// block: the trigger acts by itself.
for (const [kernel, base] of Object.entries(bases)) {
  const doc = yaml.load(fs.readFileSync(path.join(__dirname, base), 'utf8'));
  doc.configuration = {...doc.configuration, projectTitle: `Scene point trigger ${kernel}`, showScore: true};
  const tables = doc['data-tables'].dataTables;
  const a = Math.max(...tables.map((table) => table.id)) + 1;
  const b = a + 1;
  const valuesA = [1, 0, 1, 1, 0, 0, 0, 0, 0, 30, 50, 0x40, 0, 255, 0, 4, 100, 0, 20, 191, b, 0, 1, 1];
  const valuesB = [1, 0, 1, 0, 0, 0, 1, 0, 0, 60, 50, 0x40, 0, 255, 0, 4, 120, 70, 255, 0, 0, 0, 0, 0];
  tables.push({id: a, name: 'Scene A', values: valuesA, valueFormats: valuesA.map(() => 'dec'), valueNotes: [], triggerNames: ['Door'], triggerCalls: [null],
    triggerEntries: [[{sprite: 0, point: 'Spawn'}]], pointNames: [], columns: 8, scene: true});
  tables.push({id: b, name: 'Scene B', values: valuesB, valueFormats: valuesB.map(() => 'dec'), valueNotes: [], triggerNames: [], triggerCalls: [],
    pointNames: ['Spawn'], columns: 8, scene: true});
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
    '<block type="event_block" id="ev0" x="20" y="20"><field name="EVENT">gameplay_start</field><statement name="DO">' +
    `<block type="scene_set"><field name="SCENE">${a}</field></block></statement></block>` +
    '<block type="event_block" id="ev1" x="20" y="200"><field name="EVENT">gameplay_update</field><statement name="DO">' +
    `<block type="sprite_player_change"><field name="PLAYER">0</field><field name="VAR">player0x</field><value name="DELTA">${num(1)}</value></block>` +
    '</statement></block></xml>';
  const out = path.join(__dirname, `pointtrig_${kernel}.vcsgm`);
  fs.writeFileSync(out, yaml.dump(doc, {lineWidth: -1}));
  console.log(path.basename(out));
}
