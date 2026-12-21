// usage: node tests/projects/mksavegame.cjs -> tests/projects/savegame_<variant>.vcsgm from tv_<std|dpc>_score_ntsc.vcsgm: the Save game
// and Load game blocks (blocks/speech.js) at the start of the game, with Saved variables x, y, z and w on the Options tab (w no block uses: it
// is kept all the same). x = 11, y = 22, z = 33, save game, x = 0, y = 0, z = 0, load game, ra = x, rb = y, rc = z.
// Variants: std and dpc (AtariVox on: the AtariVox memory), pxe (its save data), 7800 (7800basic's savememory and loadmemory, game ID 1A2B;
// the app plugs a memory into the emulator for it). With a memory: ra rb rc 11 22 33 (hex b 16 21); without one: 0 0 0.
// Read them with emulator/voxcheck.cjs (standard, DPC+: PEEK=ra,rb,rc addresses from the .sym.txt) or emulator/pxepeek.cjs (PXE) or
// js7800/ramwatch.cjs with AVOX=1 (7800; without AVOX: 0 0 0).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['x', 'y', 'z', 'w', 'ra', 'rb', 'rc'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const get = (name) => `<block type="variables_get"><field name="VAR" id="v_${name}">${name}</field></block>`;
const set = (name, value) => `<block type="variables_set"><field name="VAR" id="v_${name}">${name}</field><value name="VALUE">${value}</value></block>`;
const blocks = [set('x', num(11)), set('y', num(22)), set('z', num(33)), '<block type="game_save"></block>',
  set('x', num(0)), set('y', num(0)), set('z', num(0)), '<block type="game_load"></block>',
  set('ra', get('x')), set('rb', get('y')), set('rc', get('z'))];
const chain = blocks.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const variables = `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>`;
const variants = {std: {enableAtariVox: true}, dpc: {enableAtariVox: true}, pxe: {pxe: true}, 7800: {console: '7800', saveGameId7800: '1A2B'}};
Object.entries(variants).forEach(([variant, extra]) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `tv_${variant === 'std' ? 'std' : 'dpc'}_score_ntsc.vcsgm`), 'utf8'));
  doc['blockly-workspace'] = `<xml xmlns="https://developers.google.com/blockly/xml">${variables}<block type="event_block" id="ev0" x="20" y="20">` +
    `<field name="EVENT">gameplay_start</field><statement name="DO">${chain}</statement></block></xml>`;
  doc.configuration.projectTitle = `Save game ${variant}`;
  doc.configuration.savedVariables = ['x', 'y', 'z', 'w'];
  Object.assign(doc.configuration, extra);
  fs.writeFileSync(path.join(dir, `savegame_${variant}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
