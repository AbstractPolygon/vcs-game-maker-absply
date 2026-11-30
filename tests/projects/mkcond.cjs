// usage: node tests/projects/mkcond.cjs -> tests/projects/cond_<kernel>.vcsgm: scene sprites shown by a variable (spriteConditions, utils/scene.js).
// Scene A has Player 1 at 70,60, shown only while hasKey = 0, and Missile 0 at 90,40 (height 4), shown only while hasKey >= 1. Gameplay start sets
// scene A; at frame 100 of gameplay (an Every 100 frames block, after its first run) hasKey is set to 1 and scene A is set again: Player 1 is then hidden
// and moved off the picture (y 0 on the standard kernel and PXE, 200 on DPC+), and Missile 0 shows. Made from the tv_ score projects of mkpal.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const bases = {std: 'tv_std_score_ntsc.vcsgm', dpc: 'tv_dpc_score_ntsc.vcsgm', pxe: 'tv_pxe_score_ntsc.vcsgm'};
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
for (const [kernel, base] of Object.entries(bases)) {
  const doc = yaml.load(fs.readFileSync(path.join(__dirname, base), 'utf8'));
  doc.configuration = {...doc.configuration, projectTitle: `Scene sprite tests ${kernel}`, showScore: true};
  const tables = doc['data-tables'].dataTables;
  const a = Math.max(...tables.map((table) => table.id)) + 1;
  const values = [1, 0, 2, 0, 0, 0, 0, 0, 1, 70, 60, 0x80, 0, 255, 0, 4, 10, 90, 40, 0x0e, 0, 255, 32, 4];
  tables.push({id: a, name: 'Scene A', values, valueFormats: values.map(() => 'dec'), valueNotes: [], triggerNames: [], triggerCalls: [], pointNames: [],
    spriteConditions: [{variable: 'hasKey', op: 'EQ', value: 0}, {variable: 'hasKey', op: 'GTE', value: 1}], columns: 8, scene: true});
  const setKey = `<block type="variables_set"><field name="VAR" id="vkey">hasKey</field><value name="VALUE">${num(1)}</value>` +
    `<next><block type="scene_set"><field name="SCENE">${a}</field></block></next></block>`;
  // (The first run of Every 100 frames is the first frame: a second block counts the runs, the key is set on the second.)
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="vkey">hasKey</variable>' +
    '<variable id="vruns">runs</variable></variables>' +
    '<block type="event_block" id="ev0" x="20" y="20"><field name="EVENT">gameplay_start</field><statement name="DO">' +
    `<block type="scene_set"><field name="SCENE">${a}</field></block></statement></block>` +
    '<block type="event_block" id="ev1" x="20" y="200"><field name="EVENT">gameplay_update</field><statement name="DO">' +
    `<block type="event_frame_every_x"><value name="X">${num(100)}</value><statement name="DO">` +
    '<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>' +
    `<value name="A"><block type="variables_get"><field name="VAR" id="vruns">runs</field></block></value><value name="B">${num(1)}</value></block></value>` +
    `<statement name="DO0">${setKey}</statement><next><block type="variables_set"><field name="VAR" id="vruns">runs</field><value name="VALUE">${num(1)}</value></block></next></block>` +
    '</statement></block></statement></block></xml>';
  const out = path.join(__dirname, `cond_${kernel}.vcsgm`);
  fs.writeFileSync(out, yaml.dump(doc, {lineWidth: -1}));
  console.log(path.basename(out));
}
// cond_bit_<kernel>.vcsgm: the same with one bit: Player 1 shown while bit 2 of flags is 1, Missile 0 while it is 0; at frame 100 flags is set to 4.
for (const [kernel, base] of Object.entries(bases)) {
  const doc = yaml.load(fs.readFileSync(path.join(__dirname, `cond_${kernel}.vcsgm`), 'utf8'));
  doc.configuration = {...doc.configuration, projectTitle: `Scene sprite bit tests ${kernel}`};
  const scene = doc['data-tables'].dataTables.find((table) => table.name === 'Scene A');
  scene.spriteConditions = [{variable: 'flags', op: 'EQ', value: 1, bit: 2}, {variable: 'flags', op: 'EQ', value: 0, bit: 2}];
  doc['blockly-workspace'] = doc['blockly-workspace'].replace(/>hasKey</g, '>flags<').replace(/<field name="VAR" id="vkey">flags<\/field><value name="VALUE"><block type="math_number"><field name="NUM">1</,
      '<field name="VAR" id="vkey">flags</field><value name="VALUE"><block type="math_number"><field name="NUM">4<');
  if (!doc['blockly-workspace'].includes('<field name="NUM">4<')) throw new Error('flags = 4 not set');
  const out = path.join(__dirname, `cond_bit_${kernel}.vcsgm`);
  fs.writeFileSync(out, yaml.dump(doc, {lineWidth: -1}));
  console.log(path.basename(out));
}
