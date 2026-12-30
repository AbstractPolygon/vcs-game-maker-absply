// usage: node tests/projects/mkslide.cjs [outdir] -> slide_<kernel>_<speed>.vcsgm in outdir (tests/projects without one): Undo last move for
// Player 0 while Joystick 0 moves it, kernel std, dpc, pxe, 7800; speed 1 or 3 pixels a frame. The room has a border one cell thick (the 7800:
// 8 by 16 tiles) and a block of cells in its middle; Player 0 is the 8 by 8 box, and starts in the upper left part. Read by emulator/slide.cjs:
// with two directions held the player slides along the side it meets, whichever side that is.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const outdir = process.argv[2] || __dirname;
fs.mkdirSync(outdir, {recursive: true});
const bases = {std: 'tv_std_score_ntsc.vcsgm', dpc: 'tv_dpc_score_ntsc.vcsgm', pxe: 'tv_pxe_score_ntsc.vcsgm', 7800: 'tv_dpc_score_ntsc.vcsgm'};
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const pset = (axis, n) => `<block type="sprite_player_set"><field name="PLAYER">0</field><field name="VAR">player0${axis}</field>` +
  `<value name="VALUE">${num(n)}</value><field name="LOOP">TRUE</field></block>`;
const move = (direction, axis, by) => '<block type="controls_if"><value name="IF0"><block type="input_joystick_get"><field name="JOYSTICK">0</field>' +
  `<field name="VAR">joy0${direction}</field></block></value><statement name="DO0"><block type="sprite_player_change"><field name="PLAYER">0</field>` +
  `<field name="VAR">player0${axis}</field><value name="DELTA">${num(by)}</value></block></statement></block>`;
const undo = '<block type="collision_check_position"><field name="PLAYER">0</field><field name="FRAMES">1</field><field name="BOXMODE">whole</field></block>';
const event = (id, name, list, y) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
// The room: a border and a block of cells from column x1 to x2, row y1 to y2.
const room = (width, height, [x1, x2, y1, y2]) => Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) =>
  y === 0 || x === 0 || y === height - 1 || x === width - 1 || (x >= x1 && x <= x2 && y >= y1 && y <= y2)));
for (const [kernel, base] of Object.entries(bases)) {
  for (const speed of [1, 3]) {
    const doc = yaml.load(fs.readFileSync(path.join(__dirname, base), 'utf8'));
    doc.configuration.projectTitle = `Slide ${kernel} ${speed}`;
    const start = [pset('x', 40), pset('y', 50)];
    if (kernel === '7800') {
      doc.configuration.console = '7800';
      doc['player-animations'] = {animations: [{id: 0, name: 'Box', previewWidthScale: 1,
        frames: [{id: 1, duration: 1, pixels: Array(8).fill('3'.repeat(8)).join('\n')}]}]};
      doc.backgrounds = {tileFormat7800: '160A', tiles7800: [{id: 1, palette7800: 0, solid: true, pixels: Array(16).fill('1'.repeat(8)).join('\n')}],
        backgrounds: [{id: 1, name: 'Room', pixels: '.'.repeat(32), map7800: {width: 20, height: 11,
          cells: room(20, 11, [9, 10, 5, 5]).map((row) => row.map(Number).join(','))}}]};
      start.unshift('<block type="background_set_select"><field name="VAR">1</field></block>');
    } else {
      const map = kernel === 'std' ? room(32, 11, [14, 17, 5, 5]) : room(32, 24, [14, 17, 11, 12]);
      if (kernel === 'std') map.push(Array(32).fill(true));
      doc.backgrounds.backgrounds[0].pixels = map.map((row) => row.map((lit) => (lit ? 'X' : '.')).join('')).join('\n');
    }
    doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' + event('ev0', 'gameplay_start', start, 20) +
      event('ev1', 'gameplay_update', [undo, move('left', 'x', -speed), move('right', 'x', speed), move('up', 'y', -speed), move('down', 'y', speed)], 300) + '</xml>';
    fs.writeFileSync(path.join(outdir, `slide_${kernel}_${speed}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
  }
}
console.log('ok');
