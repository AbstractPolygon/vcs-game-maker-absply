// usage: node mktransition.cjs -> transition_<name>.vcsgm in this folder: two backgrounds whose every row is different (see rowPattern in
// mkscroll.cjs; the second has the rows of other numbers), the first showing at the start. Fire starts a Playfield transition to Background 2
// scrolling Up, Left one to Background 1 scrolling Down; Up and Down scroll (Playfield scroll up / down, not stopping at the edge, "2x" in the
// *2 projects). Used by tests/emulator/transition.cjs. The projects (kernel, rows):
//   std_fit, std_tall: standard kernel, 12 rows and 36 (taller than the screen);
//   std_tallc: standard, 36 rows with row colors that scroll with the rows;
//   dpc_fit, dpc_tall, pxe_fit, pxe_tall: DPC+ and PXE, 24 rows of 8 lines and 60 (the tall scroll);
//   dpc_tallc, pxe_tallc: 60 rows with playfield colors that scroll with the rows;
//   dpc_tallb: 60 rows with playfield and background colors that scroll with the rows;
//   dpc_tallbs: dpc_tallb with the score shown;
//   dpc_fit2, dpc_tall2, pxe_tall2: the "2x" scrolls.
const fs = require('fs');
const path = require('path');
const yaml = require('../../node_modules/js-yaml');
const P = require('../lib/paths.cjs');
const base = yaml.load(fs.readFileSync(path.join(__dirname, 'ball2.vcsgm'), 'utf8'));

const rowPattern = (y, flip, width = 32) => {
  const bits = Array.from({length: 8}, (_, b) => ((y >> b) & 1 ? 'XX' : '..')).join('');
  const row = ('X' + bits + '.'.repeat(width - 18) + bits.split('').reverse().join('') + 'X').slice(0, width).split('')
      .map((c, x) => (x === 2 + (y * 3) % (width - 4) ? 'X' : c)).join('');
  return flip ? rowPattern(y + 100, false, width) : row;
};
const PF_COLORS = [0x46, 0x1e, 0xc6, 0x86, 0x0e];
const BK_COLORS = [0x02, 0x92, 0x32, 0x52];
const background = (id, rows, colors, bk, flip) => ({id, name: `Background ${id}`,
  pixels: Array.from({length: rows}, (_, y) => rowPattern(y, flip)).join('\n'), customHeight: true,
  ...(colors ? {rowColors: Array.from({length: rows}, (_, y) => PF_COLORS[(y + (flip ? 2 : 0)) % 5])} : {}),
  ...(bk ? {bkRowColors: Array.from({length: rows}, (_, y) => BK_COLORS[(y + (flip ? 1 : 0)) % 4])} : {})});
const ifBlock = (id, joy, inner) => `<block type="controls_if" id="${id}"><value name="IF0"><block type="input_joystick_get" id="${id}j"><field name="JOYSTICK">0</field><field name="VAR">${joy}</field></block></value><statement name="DO0">${inner}</statement>`;
const scroll = (id, dir, colors, bk) => `<block type="background_scroll" id="${id}"><field name="DIRECTION">${dir}</field><field name="STOPATEDGE">FALSE</field>${colors ? '<field name="COLORS">TRUE</field>' : ''}${bk ? '<field name="BKCOLORS">TRUE</field>' : ''}</block>`;
const transition = (id, background, dir) => `<block type="background_transition" id="${id}"><field name="VAR">${background}</field><field name="DIRECTION">${dir}</field></block>`;
const setMissile = (id, field, value) => `<block type="sprite_missile_set" id="${id}"><field name="MISSILE">0</field><field name="VAR">missile0${field}</field><value name="VALUE">${value}</value>`;
const setPlayer = (id, player, field, value) => `<block type="sprite_player_set" id="${id}"><field name="PLAYER">${player}</field><field name="VAR">player${player}${field}</field><field name="LOOP">FALSE</field><value name="VALUE">${value}</value>`;
const num = (id, n) => `<block type="math_number" id="${id}"><field name="NUM">${n}</field></block>`;
// The sprites off the screen.
const startBlocks = () => [setPlayer('p0y', 0, 'y', num('n3', 240)), setPlayer('p1y', 1, 'y', num('n5', 240)), setMissile('m0y', 'y', num('n4', 240))];
const updateBlocks = (colors, bk, double) => [
  ifBlock('if1', 'joy0down', scroll('sc1', double ? 'downdown' : 'down', colors, bk)),
  ifBlock('if2', 'joy0up', scroll('sc2', double ? 'upup' : 'up', colors, bk)),
  ifBlock('if3', 'joy0fire', transition('tr1', 2, 'up')),
  ifBlock('if4', 'joy0left', transition('tr2', 1, 'down')),
];
const chain = (blocks) => blocks.reduceRight((rest, block) => block + (rest ? `<next>${rest}</next>` : '') + '</block>', '');
const workspace = (colors, bk, double) => '<xml xmlns="https://developers.google.com/blockly/xml">' +
  '<block type="event_block" id="ev0" x="20" y="400"><field name="EVENT">gameplay_start</field><statement name="DO">' + chain(startBlocks()) + '</statement></block>' +
  '<block type="event_block" id="ev1" x="20" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">' + chain(updateBlocks(colors, bk, double)) +
  '</statement></block></xml>';

const DPC = {kernel: 'dpcplus', dpcPlusRowScanlines: 8, dpcPlusPfres: 24, romSize: '32k'};
const PXE = {kernel: 'dpcplus', pxe: true, dpcPlusRowScanlines: 8, dpcPlusPfres: 24, romSize: '64k'};
const projects = {
  std_fit: {rows: 12},
  std_tall: {rows: 36},
  std_tallc: {rows: 36, colors: true, config: {enablePfColors: true}},
  dpc_fit: {rows: 24, config: DPC},
  dpc_tall: {rows: 60, config: DPC},
  dpc_tallc: {rows: 60, colors: true, config: {...DPC, enableDpcPlusPfColors: true}},
  dpc_tallb: {rows: 60, colors: true, bk: true, config: {...DPC, enableDpcPlusPfColors: true, enableDpcPlusBkColors: true}},
  dpc_tallbs: {rows: 60, colors: true, bk: true, score: true, config: {...DPC, enableDpcPlusPfColors: true, enableDpcPlusBkColors: true}},
  dpc_fit2: {rows: 24, double: true, config: DPC},
  dpc_tall2: {rows: 60, double: true, config: DPC},
  pxe_fit: {rows: 24, config: PXE},
  pxe_tall: {rows: 60, config: PXE},
  pxe_tallc: {rows: 60, colors: true, config: {...PXE, enableDpcPlusPfColors: true}},
  pxe_tall2: {rows: 60, double: true, config: PXE},
};
for (const [name, {rows, colors, bk, double, score, config = {}}] of Object.entries(projects)) {
  const doc = JSON.parse(JSON.stringify(base));
  doc.configuration = {...doc.configuration, ...config, projectTitle: `Transition ${name}`, showScore: !!score};
  delete doc.screenshot;
  doc['blockly-workspace'] = workspace(colors, bk, double);
  doc.backgrounds = {backgrounds: [background(1, rows, colors, bk, false), background(2, rows, colors, bk, true)]};
  doc['title-screen'] = {...doc['title-screen'], screens: []};
  const out = path.join(__dirname, `transition_${name}.vcsgm`);
  fs.writeFileSync(out, yaml.dump(doc, {lineWidth: -1}));
  console.log(out.replace(/\\/g, '/').replace(P.REPO, ''), rows, 'rows');
}
