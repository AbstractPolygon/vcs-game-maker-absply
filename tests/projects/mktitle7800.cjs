// usage: node tests/projects/mktitle7800.cjs -> tests/projects/title_7800.vcsgm, title_show_7800.vcsgm and title_scroll_7800.vcsgm (below) (from tv_dpc_score_ntsc.vcsgm's configuration, Console 7800, no
// score; the Title tab's page 3 from gametitle_std.vcsgm and a page 9 made here): the title screen of generators/b7800/titlescreen.js.
// Page 3 (from gametitle_std): a 48x2 single-color graphic of 5 frames played once with the ball and a picture background, and a 48x2
//   multicolor graphic with the ball.
// Page 9 (background $10): 9:1 a 48x1 graphic, color $46, 16 rows; 4 lines of space; 9:3 a 48x2 two-tone graphic of 12 rows (left
//   colors $34 $36 $38 $3A again and again, right $84 $86 $88 $8A), its picture background behind the picture in $90; 4 lines of space;
//   9:5 a 96x2 graphic of 10 rows in $C6 and $CA, 2 frames of 10 frames each (the second the first upside down). 12 colors in all with the
//   two that blocks change (9:1's and 9:3's picture background).
// Title screen start: Start title screen, Draw title screen 3. Title screen update counts the frames in fc, draws page 3 while fc < 60
//   and page 9 from then on, and at fc 100 sets 9:1's color to $1A, 120 fades it to $C4 over 40 frames, 170 sets 9:3's picture
//   background to Full, 190 its color to $84, 210 sets the title screen's background color to $02, 230 puts it back, 250 ends the
//   title screen (the game's frame from then on).
// Read fc and _ttcol with js7800/ramwatch.cjs, and the pictures with js7800/framepng.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['fc'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const at = (frame, list) => ifThen(compare('EQ', get('fc'), num(frame)), list);
const draw = (screen) => `<block type="titlescreen_draw"><field name="SCREEN">${screen}</field></block>`;
const card = (type, ref, inner = '') => `<block type="${type}"><field name="CARD">${ref}</field>${inner}</block>`;
const valueOf = (n) => `<value name="VALUE">${num(n)}</value>`;

// A picture as the Title tab keeps it: a row a line, "X" a pixel on.
const rows = (height, width, on) => Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => (on(x, y) ? 'X' : '.')).join('')).join('\n');
const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
const source = yaml.load(fs.readFileSync(path.join(dir, 'gametitle_std.vcsgm'), 'utf8'));
const page3 = source['title-screen'].screens.find((screen) => String(screen.id) === '3');
const wave = (x, y) => ((x >> 2) + (y >> 1)) % 3 === 0;
const page9 = {id: 9, name: 'Page 9', backgroundColor: 0x10, cards: [
  {id: 1, type: '48x1', color: 0x46, frames: [{id: 1, duration: 10, pixels: rows(16, 48, (x, y) => x === y * 3 || x === 47 - y * 3 || y === 0 || y === 15)}]},
  {id: 2, type: 'space', lines: 4},
  {id: 3, type: '48x2', twoTone: true, pf1: 0, pf2: 252, background: 0x90,
    rightRowColors: Array.from({length: 12}, (_, y) => 0x84 + 2 * (y % 4)),
    frames: [{id: 1, duration: 10, pixels: rows(12, 48, (x, y) => (x + y) % 4 < 2), rowColors: Array.from({length: 12}, (_, y) => 0x34 + 2 * (y % 4))}]},
  {id: 4, type: 'space', lines: 4},
  {id: 5, type: '96x2', frames: [
    {id: 1, duration: 10, pixels: rows(10, 96, wave), rowColors: Array.from({length: 10}, (_, y) => 0xC6 + 4 * (y % 2))},
    {id: 2, duration: 10, pixels: rows(10, 96, (x, y) => wave(x, 9 - y)), rowColors: Array.from({length: 10}, (_, y) => 0xC6 + 4 * (y % 2))}]},
]};
doc['title-screen'] = {screens: [page3, page9]};
const start = ['<block type="titlescreen_start"></block>', draw(3)];
const update = [
  change('fc'),
  ifThen(compare('LT', get('fc'), num(60)), [draw(3)]),
  ifThen(compare('GTE', get('fc'), num(60)), [draw(9)]),
  at(100, [card('titlescreen_card_color_set', '9:1', valueOf(0x1A))]),
  at(120, [card('titlescreen_card_color_fade', '9:1', `${valueOf(0xC4)}<value name="FRAMES">${num(40)}</value>`)]),
  at(170, [card('titlescreen_box_set', '9:3', '<field name="MODE">full</field>')]),
  at(190, [card('titlescreen_box_color_set', '9:3', valueOf(0x84))]),
  at(210, [`<block type="titlescreen_bg_set">${valueOf(0x02)}</block>`]),
  at(230, ['<block type="titlescreen_bg_reset"></block>']),
  at(250, ['<block type="titlescreen_end"></block>']),
];
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'title_start', start, 20) + event('ev1', 'title_update', update, 300) + '</xml>';
doc.configuration.projectTitle = 'Title 7800';
doc.configuration.console = '7800';
doc.configuration.showScore = false;
fs.writeFileSync(path.join(dir, 'title_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));

// title_show_7800.vcsgm: the same pages, display mode 320A, Title palettes 0 to 3. Title screen start: Start title screen, Draw title
// screen 3, then While title screen is showing (Title screen update has no blocks: its loop draws page 3, as on the 2600): count the
// frames in fc; at fc 20 set 3:3 to frame 2 held, 60 animate it forward once, 30 frames after the animation finishes (gs counts the
// times) animate it in reverse once; 100 fade 3:6's row colors to $0E over 40 frames. gs, fc and _ttfc0 by ramwatch.
names.push('gs');
const showing = [
  change('fc'),
  at(20, [card('titlescreen_card_frame_set', '3:3', `<field name="HOLD">TRUE</field><field name="PLAYBACK">loop</field>${valueOf(2)}`)]),
  at(60, [card('titlescreen_card_animate', '3:3', '<field name="DIRECTION">forward</field><field name="PLAYBACK">once</field>')]),
  card('titlescreen_animation_finished', '3:3', `<statement name="DO">${chain([change('gs')])}</statement>`),
  at(100, [card('titlescreen_card_color_fade', '3:6', `${valueOf(0x0E)}<value name="FRAMES">${num(40)}</value>`)]),
  at(240, [card('titlescreen_card_animate', '3:3', '<field name="DIRECTION">reverse</field><field name="PLAYBACK">once</field>')]),
];
const show = doc;
show['title-screen'] = {screens: [page3, page9]};
show['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'title_start', [...start, `<block type="titlescreen_while_showing"><statement name="DO">${chain(showing)}</statement></block>`], 20) +
  event('ev1', 'title_update', [], 600) + '</xml>';
show.configuration.projectTitle = 'Title show 7800';
show.configuration.displayMode7800 = '320A';
show.configuration.titlePalettes7800 = 0;
fs.writeFileSync(path.join(dir, 'title_show_7800.vcsgm'), yaml.dump(show, {lineWidth: -1}));

// title_scroll_7800.vcsgm: page 7 (background $00), each picture's row y a bar from x 0 that long (y + 1 pixels, 2(y + 1) for the
// 96x2), so the rows a frame shows can be read from the bars' lengths: 7:1 a 48x1 of 24 rows in $1C, window 8 rows from row 4, no block
// (rows 4 to 11 on lines 0 to 7); 3 lines of space; 7:3 a 48x2 of 40 rows in $46, window 10 from row 0 (moved to line 16 and shown
// 32 lines, 2 zones of 16); 7:5 a 96x2 of 30 rows in $C8, window 6 (a zone: 8 rows); 7:4 a 48x1 of 6 rows in $86, each row 48 wide.
// Title screen start: Start title screen, Draw title screen 7. Title screen update counts the frames in fc, draws page 7, from fc 10
// scrolls 7:3 down by 1 a frame with stop at edge (the bottom at row 30, fc 40; gs goes up each frame it stops there, as on the 2600);
// draws before the blocks, so a frame shows the position of the frame before; at fc 60 sets 7:5's
// window to 20 rows (3 zones: 7:4 moves down 32 lines), 80 sets 7:5's scroll position to 5, 100 scrolls 7:3 up by 7 (to row 23), 120
// sets 7:5's window to 3 (a zone; its scroll stays 5), 140 scrolls 7:5 up by 9 with stop at edge (at the top: the top edge's bit, hs
// counts it). Read the variables with js7800/ramwatch.cjs (_ttsc0 7:5's position, _ttsc1 7:3's, _ttwn0 7:5's window, _ttnx the line under
// 7:5's window) and the bars with js7800/framepng.cjs and runs.cjs.
names.push('hs');
const bars = (height, width, scale = 1) => rows(height, width, (x, y) => x < (y + 1) * scale);
const page7 = {id: 7, name: 'Page 7', backgroundColor: 0, cards: [
  {id: 1, type: '48x1', color: 0x1C, scrollWindow: 8, scrollStart: 4, frames: [{id: 1, duration: 10, pixels: bars(24, 48)}]},
  {id: 2, type: 'space', lines: 3},
  {id: 3, type: '48x2', scrollWindow: 10, scrollStart: 0, frames: [{id: 1, duration: 10, pixels: bars(40, 48), rowColors: Array(40).fill(0x46)}]},
  {id: 5, type: '96x2', scrollWindow: 6, scrollStart: 0, frames: [{id: 1, duration: 10, pixels: bars(30, 96, 2), rowColors: Array(30).fill(0xC8)}]},
  {id: 4, type: '48x1', color: 0x86, frames: [{id: 1, duration: 10, pixels: rows(6, 48, () => true)}]},
]};
const scrollBy = (ref, direction, n, stop = 'TRUE') => card('titlescreen_scroll_by', ref,
    `<field name="DIRECTION">${direction}</field><field name="STOP">${stop}</field>${valueOf(n)}`);
const scrollDoc = yaml.load(yaml.dump(doc));
scrollDoc['title-screen'] = {screens: [page7]};
scrollDoc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'title_start', ['<block type="titlescreen_start"></block>', draw(7)], 20) +
  event('ev1', 'title_update', [
    change('fc'), draw(7),
    ifThen(compare('GTE', get('fc'), num(10)), [scrollBy('7:3', 'down', 1)]),
    card('titlescreen_scroll_edge_reached', '7:3', `<field name="EDGE">bottom</field><statement name="DO">${chain([change('gs')])}</statement>`),
    card('titlescreen_scroll_edge_reached', '7:5', `<field name="EDGE">top</field><statement name="DO">${chain([change('hs')])}</statement>`),
    at(60, [card('titlescreen_window_set', '7:5', valueOf(20))]),
    at(80, [card('titlescreen_scroll_set', '7:5', valueOf(5))]),
    at(100, [scrollBy('7:3', 'up', 7, 'FALSE')]),
    at(120, [card('titlescreen_window_set', '7:5', valueOf(3))]),
    at(140, [scrollBy('7:5', 'up', 9)]),
  ], 300) + '</xml>';
scrollDoc.configuration.projectTitle = 'Title scroll 7800';
scrollDoc.configuration.displayMode7800 = '160A';
scrollDoc.configuration.titlePalettes7800 = 4;
fs.writeFileSync(path.join(dir, 'title_scroll_7800.vcsgm'), yaml.dump(scrollDoc, {lineWidth: -1}));
console.log('ok');
