// usage: node tests/projects/mkbgpal7800.cjs -> tests/projects/bgpal_7800.vcsgm: palette colors for each playfield on the second console
// (asked 2026-12-17: "can palette colors be changed per-playfield?"). bandsbg_7800.vcsgm (background 1, then background 2 at fc 60,
// background 1 again at fc 120; status bands on) with background 2's card setting palette 0's colors 1 and 2 to $86 and $C6 (its tiles are
// drawn in palette 0). Read the frames with js7800/framepng.cjs: the project's colors of palette 0 before frame 60 and after 120, $86 and
// $C6 in their place between, in the sprite area under the top band too (the bands' restore reads the color kept in RAM).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const project = yaml.load(fs.readFileSync(path.join(__dirname, 'bandsbg_7800.vcsgm'), 'utf8'));
project.configuration.projectTitle = 'Palette colors by background 7800';
const byId = new Map(project.backgrounds.backgrounds.map((background) => [background.id, background]));
byId.get(2).palettes7800 = [[0x86, 0xC6, null], ...Array.from({length: 7}, () => [null, null, null])];
fs.writeFileSync(path.join(__dirname, 'bgpal_7800.vcsgm'), yaml.dump(project));
console.log('wrote bgpal_7800.vcsgm');
