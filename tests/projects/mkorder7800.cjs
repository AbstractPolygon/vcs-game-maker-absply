// usage: node tests/projects/mkorder7800.cjs -> tests/projects/order_7800.vcsgm and orderb_7800.vcsgm (from bg_7800.vcsgm: the animation
// Box 8x8): the draw order of the second console's sprites (asked 2026-12-23). At Gameplay start Players 0, 1 and 2 are placed so they
// overlap, each in palette 1, 2 and 3 (colors 1 to 3 of each set to red $34, blue $84 and green $C8); Player 2 is put on draw layer 1 and Player 1 brought to the front of its layer.
//   order_7800: Players 0, 1, 2 at 40, 40 / 43, 43 / 46, 46. The draw list (_sprord, first drawn first) goes from 2, 1, 0 to 0, 1, 2 + layer
//     1 ($42): Player 2 in front of all, Player 1 in front of Player 0.
//   orderb_7800: the Options tab's Draw sprites by height on the screen on, Players 0, 1, 2 at 40, 50 / 43, 44 / 46, 45. The list is 1, 0,
//     $42: on layer 0 Player 0 (bottom edge 58) in front of Player 1 (52) though Player 1 was brought to the front; Player 2 in front of both.
//   orderc_7800: orderb_7800 with Player 1 moved down a line a frame (Gameplay update): its bottom edge passes Player 0's, and the list
//     turns to 0, 1, $42 (Player 1 in front of Player 0 from then on), Player 2 still last.
// Read _sprord+0 to +2 with js7800/ramwatch.cjs, and look at a frame with js7800/framepng.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const set = (p, what, n) => `<block type="sprite_player_set"><field name="PLAYER">${p}</field><field name="VAR">player${p}${what}</field>` +
  `<value name="VALUE">${num(n)}</value></block>`;
const layer = (p, n) => `<block type="sprite_player_draw_layer"><field name="PLAYER">${p}</field><value name="LAYER">${num(n)}</value></block>`;
const order = (p, where) => `<block type="sprite_player_draw_order"><field name="PLAYER">${p}</field><field name="ORDER">${where}</field></block>`;
const palette = (p, i, color) => `<block type="palette_7800_set"><value name="PALETTE">${num(p)}</value><value name="INDEX">${num(i)}</value>` +
  `<value name="COLOR"><block type="color_get"><field name="COLOR">${color}</field></block></value></block>`;
const colors = [0x34, 0x84, 0xC8].flatMap((color, p) => [1, 2, 3].map((i) => palette(p + 1, i, color)));
const write = (file, title, places, byY, update = []) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, 'bg_7800.vcsgm'), 'utf8'));
  const start = [...colors, ...places.flatMap(([x, y], p) => [set(p, 'x', x), set(p, 'y', y), set(p, 'realcolor', p + 1)]), layer(2, 1), order(1, 'front')];
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><block type="event_block" id="ev0" x="20" y="20">' +
    `<field name="EVENT">gameplay_start</field><statement name="DO">${chain(start)}</statement></block>` +
    (update.length ? '<block type="event_block" id="ev1" x="20" y="600"><field name="EVENT">gameplay_update</field>' +
      `<statement name="DO">${chain(update)}</statement></block>` : '') + '</xml>';
  doc.configuration.projectTitle = title;
  doc.configuration.drawByY7800 = byY;
  fs.writeFileSync(path.join(dir, file), yaml.dump(doc, {lineWidth: -1}));
  console.log(`wrote ${file}`);
};
write('order_7800.vcsgm', 'Draw order 7800', [[40, 40], [43, 43], [46, 46]], false);
write('orderb_7800.vcsgm', 'Draw order by height 7800', [[40, 50], [43, 44], [46, 45]], true);
const down = '<block type="sprite_player_change"><field name="PLAYER">1</field><field name="VAR">player1y</field><value name="DELTA">' +
  `${num(1)}</value></block>`;
write('orderc_7800.vcsgm', 'Draw order by height moving 7800', [[40, 50], [43, 44], [46, 45]], true, [down]);
