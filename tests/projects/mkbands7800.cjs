// usage: node tests/projects/mkbands7800.cjs -> tests/projects/bands_7800.vcsgm: bg_7800.vcsgm (mkbg7800.cjs: tile 1 a solid block in
// palette 0 round the map, the score in the last zone) with a top status band and a bottom status band of a zone each (Options tab,
// generators/b7800/bands.js). The top band's palette 0 is red ($44, $48, $4F: the map's top row of tile 1 shows red there, the rest of the
// border stays the project's palette 0), the bottom band's palette 7 is blue ($84, $8A, $8F: the score's digits, palette 7 color 3,
// show $8F). Read the picture with js7800/framepng.cjs: which rows have which colors.
// node tests/projects/mkbands7800.cjs title_7800 -> bandstitle_7800.vcsgm: the same bands on title_7800.vcsgm (a title screen first: the bands
// off while it shows, its colors left as they are).
// node tests/projects/mkbands7800.cjs perbg -> bandsbg_7800.vcsgm: bands_7800 with a background 2 (background 1's map) whose card sets
// its bands: no top band, a bottom band of 2 zones whose palette 0 is green ($C4, $C8, $CF: the border's bottom 2 rows show green) and
// palette 7 the project band's. fc counts each frame; fc 60: background 2; fc 120: background 1 again. Read _bandk, _bandvt and
// _bandvb with js7800/ramwatch.cjs (config 0: the project's bands; background 2's is another).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const perBackground = process.argv[2] === 'perbg';
const base = perBackground ? 'bg_7800' : process.argv[2] || 'bg_7800';
const out = perBackground ? 'bandsbg_7800' : base === 'bg_7800' ? 'bands_7800' : `bands${base}`;
const project = yaml.load(fs.readFileSync(path.join(dir, `${base}.vcsgm`), 'utf8'));
project.configuration.projectTitle = `Status bands 7800 (${base})`;
project.configuration.topBand7800 = 1;
project.configuration.bottomBand7800 = 1;
project.configuration.topBandPalettes7800 = [[0x44, 0x48, 0x4F]];
project.configuration.bottomBandPalettes7800 = [null, null, null, null, null, null, null, [0x84, 0x8A, 0x8F]];
if (perBackground) {
  const first = project.backgrounds.backgrounds[0];
  project.backgrounds.backgrounds.push({...JSON.parse(JSON.stringify(first)), id: 2, name: 'Bands set on its card',
    bands7800: {top: 0, bottom: 2}, bottomBandPalettes7800: [[0xC4, 0xC8, 0xCF]]});
  const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
  const fc = '<field name="VAR" id="v_fc">fc</field>';
  const select = (id) => `<block type="background_set_select"><field name="VAR">${id}</field></block>`;
  const at = (frame, block) => `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>` +
    `<value name="A"><block type="variables_get">${fc}</block></value><value name="B">${num(frame)}</value></block></value>` +
    `<statement name="DO0">${block}</statement></block>`;
  const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
  const event = (id, name, list, y) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
    `<statement name="DO">${chain(list)}</statement></block>`;
  project['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="v_fc">fc</variable></variables>' +
    event('ev0', 'gameplay_start', [select(1)], 20) +
    event('ev1', 'gameplay_update', [`<block type="math_change">${fc}<value name="DELTA">${num(1)}</value></block>`, at(60, select(2)),
      at(120, select(1))], 200) + '</xml>';
}
fs.writeFileSync(path.join(dir, `${out}.vcsgm`), yaml.dump(project, {lineWidth: -1}));
console.log(`wrote ${out}.vcsgm`);
