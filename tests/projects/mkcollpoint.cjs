// usage: node tests/projects/mkcollpoint.cjs [outdir] -> collpoint_<kernel>_<walker>_<tag>.vcsgm in outdir (tests/projects without one): a
// trigger's "Put sprite at point" with the Colliding sprite (asked 2026-12-29; collidingLoadBlocks in utils/scene.js). kernel std, dpc, pxe,
// 7800; walker 0 or 1, the player that walks into the trigger; tag both, nox (X unchecked) or noy (Y unchecked).
// Scene A: Player 0 at 30, 50, Player 1 at 30, 80; a trigger "Door" (x 100 to 119, the picture's height) that Player 0, Player 1 or Missile 0
// can set off, which sets up scene B: Player 0 at 60, 20, Player 1 at 140, 30, a point "Spawn" at 120, 70. The walker goes right a pixel a
// frame while its x is under 110 and its y is the one it began with, so it stops in scene B. Then the walker is at 120, 70 (both), at the x
// it had at the door, 70 (nox), or at 120, its first y (noy), and the other player where scene B puts it. (DPC+ and PXE: a player's y is
// 2y - 16 in the game's variables, so 70 is 124, 50 is 84, 80 is 144, 20 is 24, 30 is 44.)
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const outdir = process.argv[2] || __dirname;
fs.mkdirSync(outdir, {recursive: true});
const bases = {std: 'tv_std_score_ntsc.vcsgm', dpc: 'tv_dpc_score_ntsc.vcsgm', pxe: 'tv_pxe_score_ntsc.vcsgm', 7800: 'bg_7800.vcsgm'};
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
for (const [kernel, base] of Object.entries(bases)) {
  for (const walker of [0, 1]) {
    for (const [tag, xy] of [['both', {}], ['nox', {x: false}], ['noy', {y: false}]]) {
      const doc = yaml.load(fs.readFileSync(path.join(__dirname, base), 'utf8'));
      doc.configuration = {...doc.configuration, projectTitle: `Colliding sprite to a point ${kernel}`};
      if (!doc['data-tables']) doc['data-tables'] = {dataTables: []};
      const tables = doc['data-tables'].dataTables;
      const a = Math.max(0, ...tables.map((table) => table.id)) + 1;
      const b = a + 1;
      const sprite = (object, x, y) => [object, x, y, 0x40, 0, 255, 0, 4];
      const valuesA = [1, 0, 2, 1, 0, 0, 0, 0, ...sprite(0, 30, 50), ...sprite(1, 30, 80), 100, 0, 20, 191, b, 0, 3, 1 | 8];
      const valuesB = [1, 0, 2, 0, 0, 0, 1, 0, ...sprite(0, 60, 20), ...sprite(1, 140, 30), 120, 70, 255, 0, 0, 0, 0, 0];
      const table = (id, name, values, extra) => ({id, name, values, valueFormats: values.map(() => 'dec'), valueNotes: [], triggerNames: [], triggerCalls: [],
        pointNames: [], columns: 8, scene: true, ...extra});
      tables.push(table(a, 'Scene A', valuesA, {triggerNames: ['Door'], triggerCalls: [null], triggerEntries: [[{sprite: 254, point: 'Spawn', ...xy}]]}),
          table(b, 'Scene B', valuesB, {pointNames: ['Spawn']}));
      // (DPC+ and PXE games count a scene's heights as 2y - 16.)
      const sceneY = walker ? 80 : 50;
      const startY = kernel === 'dpc' || kernel === 'pxe' ? sceneY * 2 - 16 : sceneY;
      const get = (axis) => `<block type="sprite_player_get"><field name="PLAYER">${walker}</field><field name="VAR">player${walker}${axis}</field></block>`;
      const compare = (op, left, right) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${left}</value><value name="B">${right}</value></block>`;
      const walking = `<block type="logic_operation"><field name="OP">AND</field><value name="A">${compare('LT', get('x'), num(110))}</value>` +
        `<value name="B">${compare('EQ', get('y'), num(startY))}</value></block>`;
      doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
        '<block type="event_block" id="ev0" x="20" y="20"><field name="EVENT">gameplay_start</field><statement name="DO">' +
        `<block type="scene_set"><field name="SCENE">${a}</field></block></statement></block>` +
        '<block type="event_block" id="ev1" x="20" y="200"><field name="EVENT">gameplay_update</field><statement name="DO">' +
        `<block type="controls_if"><value name="IF0">${walking}</value><statement name="DO0"><block type="sprite_player_change"><field name="PLAYER">${walker}</field>` +
        `<field name="VAR">player${walker}x</field><value name="DELTA">${num(1)}</value></block></statement></block></statement></block></xml>`;
      fs.writeFileSync(path.join(outdir, `collpoint_${kernel}_${walker}_${tag}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
    }
  }
}
