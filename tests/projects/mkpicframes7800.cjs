// usage: node tests/projects/mkpicframes7800.cjs -> tests/projects/picframes_7800.vcsgm (from bg_7800.vcsgm): picture frames on the second
// console (asked 2026-12-20: "pictures should also support multiple animation frames"). Picture 1 "Bars", 160A 32 by 16, palette 1, three
// frames: a bar of color 1, 2, 3 across its top, middle and bottom third (durations 10, 20, 30), played in a loop; picture 2 "Once",
// 160A 16 by 16, two frames (solid color 1 then solid color 3, 5 frames each), played once. Gameplay update shows picture 1 at x 20, y 32
// and picture 2 at x 100, y 32 every frame (a Show each frame must not start them again); at counter c 150 Pause picture 1, at 200 Set
// picture 1 to frame 3 (stays there, paused), at 230 Resume it.
// Read by js7800/ramwatch.cjs: _pic1f 0 for 10 frames, 1 for 20, 2 for 30, 0 again...; _pic2f 0 for 5 frames then 1 for good.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const CHARS = '.X23456789abc';
const text = (width, height, valueAt) => Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => CHARS[valueAt(x, y)]).join('')).join('\n');
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const show = (id, x, y) => `<block type="picture_show"><field name="PICTURE">${id}</field><value name="X">${num(x)}</value><value name="Y">${num(y)}</value></block>`;
const setFrame = (id, n) => `<block type="picture_set_frame"><field name="PICTURE">${id}</field><value name="FRAME">${num(n)}</value></block>`;
const animation = (id, action) => `<block type="picture_animation"><field name="ACTION">${action}</field><field name="PICTURE">${id}</field></block>`;
const varGet = (name) => `<block type="variables_get">${field(name)}</block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const when = (n, blocks) => `<block type="controls_if"><value name="IF0">${compare('EQ', varGet('c'), num(n))}</value><statement name="DO0">${chain(blocks)}</statement></block>`;
const count = `<block type="controls_if"><value name="IF0">${compare('LT', varGet('c'), num(255))}</value><statement name="DO0">` +
  `<block type="math_change">${field('c')}<value name="DELTA">${num(1)}</value></block></statement></block>`;
const doc = yaml.load(fs.readFileSync(path.join(dir, 'bg_7800.vcsgm'), 'utf8'));
const bar = (color) => text(32, 16, (x, y) => (Math.floor(y / 6) === color - 1 ? color : 0));
doc.pictures = {pictures: [
  {id: 1, name: 'Bars', format7800: '160A', palette7800: 1, loop: true, frames: [1, 2, 3].map((color, i) => ({id: i + 1, pixels: bar(color), duration: 10 * (i + 1)}))},
  {id: 2, name: 'Once', format7800: '160A', palette7800: 1, loop: false, frames: [1, 3].map((color, i) => ({id: i + 1, pixels: text(16, 16, () => color), duration: 5}))},
]};
const update = [count, show(1, 20, 32), show(2, 100, 32), when(150, [animation(1, 'PAUSE')]), when(200, [setFrame(1, 3)]), when(230, [animation(1, 'RESUME')])];
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="v_c">c</variable></variables>' +
  `<block type="event_block" id="ev1" x="20" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">${chain(update)}</statement></block></xml>`;
doc.configuration.projectTitle = 'Picture frames 7800';
fs.writeFileSync(path.join(dir, 'picframes_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('wrote picframes_7800.vcsgm');
