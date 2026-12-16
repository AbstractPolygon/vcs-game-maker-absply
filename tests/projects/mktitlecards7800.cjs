// usage: node tests/projects/mktitlecards7800.cjs -> tests/projects/titlecards_7800.vcsgm (from textbg_7800.vcsgm: its Text tab messages,
// font and Text palette 1; Show score on in Score palette 4, inside the title's palettes 4 to 7): the Score, Text and Player cards of
// generators/b7800/titlescreen.js (zones of 16).
// Animations: 0 "Example1" (8 by 8, palette 0); 1 "Tall" (4 by 24, palette 5, 2 frames of 30: solid, then every other row).
// Page 5 (background $00): 5:1 a 48x1 graphic of 6 rows in $1C (lines 0 to 5); 5:2 the score (moved to line 16: zone 1); 5:3 the text
//   "Lines" (ONE, TWO: zones 2 and 3); 5:4 the players, window 40 lines (3 zones: lines 64 to 111), Player 0 Example1 at X 40, Y 4 in 2
//   close copies, Player 1 Tall at X 100, Y 36 (its last 12 lines cut at line 112); 5:5 a 48x1 graphic of 4 rows in $86 (lines 112 to
//   115, under Player 1's cut part). Palettes 4 (the score's) and 5 (Tall's) keep the game's colors: the graphics get palettes 6 and 7.
// Title screen start: Start title screen, set the score to 123456, Draw title screen 5. Title screen update counts the frames in fc and
//   draws page 5; at fc 50 sets Player 1's frame to 0 (Set title screen player sprite frame), 60 moves Player 0 to Y 44 (its rows past
//   the window's 48 lines cut), 90 ends the title screen.
// Read fc and _sprf with js7800/ramwatch.cjs, and the pictures with js7800/framepng.cjs and runs.cjs.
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
const rows = (height, width, on) => Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => (on(x, y) ? 'X' : '.')).join('')).join('\n');

const doc = yaml.load(fs.readFileSync(path.join(dir, 'textbg_7800.vcsgm'), 'utf8'));
doc['player-animations'].animations.push({id: 1, name: 'Tall', palette7800: 5, frames: [
  {id: 1, duration: 30, pixels: rows(24, 4, () => true)},
  {id: 2, duration: 30, pixels: rows(24, 4, (x, y) => y % 2 === 0)},
]});
doc['title-screen'] = {screens: [{id: 5, name: 'Page 5', backgroundColor: 0, cards: [
  {id: 1, type: '48x1', color: 0x1C, frames: [{id: 1, duration: 10, pixels: rows(6, 48, () => true)}]},
  {id: 2, type: 'score'},
  {id: 3, type: 'text', textId: 2},
  {id: 4, type: 'player', windowHeight: 40, kernelLines: 1, player0Animation: '0', player1Animation: '1', player0X: 40, player0Y: 4,
    player1X: 100, player1Y: 36, player0Size: 1, player0Color: 0x0e, player1Color: 0x0e},
  {id: 5, type: '48x1', color: 0x86, frames: [{id: 1, duration: 10, pixels: rows(4, 48, () => true)}]},
]}]};
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
const playerY = '<block type="sprite_player_set"><field name="PLAYER">0</field><field name="VAR">player0y</field>' +
  `<value name="VALUE">${num(44)}</value></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'title_start', ['<block type="titlescreen_start"></block>', `<block type="score_set"><value name="VALUE">${num(123456)}</value></block>`,
    draw(5)], 20) +
  event('ev1', 'title_update', [
    change('fc'), draw(5),
    at(50, [`<block type="titlescreen_player_frame_set"><field name="PLAYER">1</field><value name="VALUE">${num(0)}</value></block>`]),
    at(60, [playerY]),
    at(90, ['<block type="titlescreen_end"></block>']),
  ], 300) + '</xml>';
doc.configuration.projectTitle = 'Title cards 7800';
doc.configuration.showScore = true;
doc.configuration.scorePalette7800 = 4;
doc.configuration.titlePalettes7800 = 4;
doc.configuration.enableTextScrollCursor = false;
fs.writeFileSync(path.join(dir, 'titlecards_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
