// usage: node tests/projects/mkpicpack7800.cjs -> tests/projects/picpack_7800.vcsgm, picpack_plain_7800.vcsgm, picframespack_7800.vcsgm and
// picframespack_plain_7800.vcsgm: packed pictures on the second console (asked 2026-12-21: "for packed pictures, snap them to zone edges to
// save space"). From pictures_7800.vcsgm and picframes_7800.vcsgm at 128kRAM, with the Options tab's Pack pictures on, and the same without
// it. pictures_7800 shows picture 2 at y 8, which a packed picture snaps down to 0: the plain one shows it at y 0, so the two draw the same
// frames (tests/js7800/framepng.cjs), as the two of picframes_7800 (both pictures at y 32 already) do, but for the frame the game
// waits each time a packed frame is unpacked; picpack8_7800 and picpack8_plain_7800 are pictures_7800 with 8-line zones.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const make = (from, to, packed, edit = (xml) => xml, zone = null) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, from), 'utf8'));
  doc.configuration.romSize7800 = '128kRAM';
  if (zone) doc.configuration.zoneHeight7800 = zone;
  doc.configuration.packPictures7800 = packed;
  doc['blockly-workspace'] = edit(doc['blockly-workspace']);
  fs.writeFileSync(path.join(dir, to), yaml.dump(doc, {lineWidth: -1}));
  console.log('wrote', to);
};
const picture2AtTop = (xml) => {
  const out = xml.replace(/(<field name="PICTURE">2<\/field><value name="X">.*?<\/value><value name="Y"><block type="math_number"><field name="NUM">)8(<)/, '$10$2');
  if (out === xml) throw new Error('picture 2 show not found');
  return out;
};
make('pictures_7800.vcsgm', 'picpack_7800.vcsgm', true);
make('pictures_7800.vcsgm', 'picpack_plain_7800.vcsgm', false, picture2AtTop);
make('picframes_7800.vcsgm', 'picframespack_7800.vcsgm', true);
make('picframes_7800.vcsgm', 'picframespack_plain_7800.vcsgm', false);
// (And with 8-line zones: picture 2 at y 8 is then on a zone's edge already, so the two are the same as they are.)
make('pictures_7800.vcsgm', 'picpack8_7800.vcsgm', true, undefined, 8);
make('pictures_7800.vcsgm', 'picpack8_plain_7800.vcsgm', false, undefined, 8);
