// usage: node tests/projects/mkgravland.cjs -> tests/projects/gravland_<std|dpc>_<a|b|c>.vcsgm from tv_<kernel>_score_ntsc.vcsgm: at the start of the game the playfield is
// cleared and row 9 lit across (a floor), then Gravity starts for Player 0 pulling down (a heading of 128, 2 eighths a frame, max fall speed 2, bounce 0). a: Stop at playfield
// (LAND); b: Stop at playfield and Use pixel width (SPRITEWIDTH); c: neither (the control: the square falls through the floor). Read player0y by symbol with
// emulator/ramwatch.cjs, and the picture: a and b stand on the floor (player0y the same from the landing on), c goes on down.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const chain = (blocks) => blocks.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const floor = '<block type="background_fill_area"><field name="OPERATION">on</field><field name="MODE">CORNERS</field><value name="X1">' + num(0) + '</value><value name="Y1">' + num(9) +
  '</value><value name="X2">' + num(31) + '</value><value name="Y2">' + num(9) + '</value></block>';
const gravity = (land, width) => `<block type="object_gravity"><field name="ACTION">start</field><field name="OBJECT">player0</field><field name="BOUNCE">0</field>` +
  `<field name="LAND">${land ? 'TRUE' : 'FALSE'}</field><field name="SPRITEWIDTH">${width ? 'TRUE' : 'FALSE'}</field>` +
  `<value name="PULL">${num(2)}</value><value name="MAXFALL">${num(2)}</value><value name="ANGLE">${num(128)}</value></block>`;
const event = (name, id, y, body) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${name}</field><statement name="DO">${body}</statement></block>`;
const variants = {a: gravity(true, false), b: gravity(true, true), c: gravity(false, false)};
['std', 'dpc'].forEach((kernel) => {
  Object.entries(variants).forEach(([key, start]) => {
    const doc = yaml.load(fs.readFileSync(path.join(dir, `tv_${kernel}_score_ntsc.vcsgm`), 'utf8'));
    doc.configuration.projectTitle = `Gravity land ${kernel} ${key}`;
    doc['blockly-workspace'] = `<xml xmlns="https://developers.google.com/blockly/xml">${event('gameplay_start', 'ev0', 20, chain(['<block type="background_clear"></block>', floor, start]))}</xml>`;
    fs.writeFileSync(path.join(dir, `gravland_${kernel}_${key}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
  });
});
console.log('ok');
