// usage: node tests/projects/mkbgscreen7800.cjs -> tests/projects/bgscreen_7800.vcsgm: the screen color of each playfield on the second
// console (asked 2026-12-17: "screen color should be per-playfield, not global, if possible"). bandsbg_7800.vcsgm (background 1, then
// background 2 at fc 60, background 1 again at fc 120) with background 1's card setting the screen color $35 and background 2's $86; the
// project's stays unset (black, with blocks). Read the empty middle of the screen with js7800/framepng.cjs: $35 before frame 60, $86
// after, $35 again after 120.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const project = yaml.load(fs.readFileSync(path.join(__dirname, 'bandsbg_7800.vcsgm'), 'utf8'));
project.configuration.projectTitle = 'Screen color by background 7800';
delete project.configuration.screenColor7800;
const byId = new Map(project.backgrounds.backgrounds.map((background) => [background.id, background]));
byId.get(1).screenColor7800 = 0x35;
byId.get(2).screenColor7800 = 0x86;
fs.writeFileSync(path.join(__dirname, 'bgscreen_7800.vcsgm'), yaml.dump(project));
console.log('wrote bgscreen_7800.vcsgm');
