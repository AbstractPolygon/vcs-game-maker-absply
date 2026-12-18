// usage: node tests/projects/mkbandtiles7800.cjs -> tests/projects/bandtiles_7800.vcsgm: a tile's palette in each status band on the second
// console (asked 2026-12-17). bandsbg_7800.vcsgm (background 1 with the project's bands, a top and a bottom band of 1 zone; background 2 at
// fc 60 with a bottom band of 2 zones; background 1 again at fc 120) with tile 1 (palette 0, the border) in palette 7 in the top band and
// palette 5 in the bottom band. Read the frames with js7800/framepng.cjs against bandsbg_7800's: the border's top row (zone 0) in palette
// 7's colors, and at fc 90 the bottom row of the map (zone 10, in background 2's bottom band) in palette 5's; the other rows as before.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const project = yaml.load(fs.readFileSync(path.join(__dirname, 'bandsbg_7800.vcsgm'), 'utf8'));
project.configuration.projectTitle = 'Tile palettes by band 7800';
const tile = project.backgrounds.tiles7800.find((each) => each.id === 1);
tile.palette7800Top = 7;
tile.palette7800Bottom = 5;
fs.writeFileSync(path.join(__dirname, 'bandtiles_7800.vcsgm'), yaml.dump(project));
console.log('wrote bandtiles_7800.vcsgm');
