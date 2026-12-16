// usage: node tests/projects/mktitlegs.cjs -> tests/projects/titlegs_<std|dpc>_<kernel|score>.vcsgm from gametitle_<std|dpc>.vcsgm, with a game select card (ID 9,
// Number of games 12, color $0E) at the end of page 3. kernel: the Titlescreen Kernel's 5 row font, and "Title screen start" fades the card to $46 over 64 frames.
// score: the Score tab's font (8 rows). "Title screen update" adds 1 to gState: at 60 the game number goes up 1 (2), at 90 up 9 (11), at 120 down 11 (0, so
// 12, the most), and the title screen ends at 150. Frames 40, 75, 105, 135 with emulator/framepng.cjs: GAME 1, GAME 2, GAME 11, GAME 12.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const color = (c) => `<block type="color_get"><field name="COLOR">${c}</field></block>`;
const chain = (blocks) => blocks.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ev = (name, body, x) => `<block type="event_block" id="ev_${name}" x="${x}" y="20"><field name="EVENT">${name}</field><statement name="DO">${body}</statement></block>`;
const gs = '<block type="variables_get"><field name="VAR" id="gs">gState</field></block>';
const add = `<block type="variables_set"><field name="VAR" id="gs">gState</field><value name="VALUE"><block type="math_arithmetic"><field name="OP">ADD</field><value name="A">${gs}</value><value name="B">${num(1)}</value></block></value></block>`;
const at = (n, body) => `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A">${gs}</value><value name="B">${num(n)}</value></block></value>` +
  `<statement name="DO0">${body}</statement></block>`;
const change = (n) => `<block type="gamenumber_change"><value name="DELTA">${num(n)}</value></block>`;
['std', 'dpc'].forEach((kernel) => ['kernel', 'score'].forEach((font) => {
  const doc = yaml.load(fs.readFileSync(path.join(__dirname, `gametitle_${kernel}.vcsgm`), 'utf8'));
  const page3 = doc['title-screen'].screens.find((screen) => String(screen.id) === '3');
  page3.cards.push({id: 9, type: 'gameselect', color: 0x0e, games: 12, ...(font === 'score' ? {font: 'score'} : {})});
  doc.configuration = {...doc.configuration, projectTitle: `Title game select ${kernel} ${font}`};
  const fade = font === 'kernel' ? [`<block type="titlescreen_card_color_fade"><field name="CARD">3:9</field><value name="VALUE">${color(0x46)}</value><value name="FRAMES">${num(64)}</value></block>`] : [];
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="gs">gState</variable></variables>' +
    ev('title_start', chain(['<block type="titlescreen_start"></block>', '<block type="titlescreen_draw"><field name="SCREEN">3</field></block>', ...fade]), 20) +
    ev('title_update', chain([add, at(60, change(1)), at(90, change(9)), at(120, change(-11)), at(150, '<block type="titlescreen_end"></block>')]), 400) + '</xml>';
  const out = path.join(__dirname, `titlegs_${kernel}_${font}.vcsgm`);
  fs.writeFileSync(out, yaml.dump(doc, {lineWidth: -1}));
  console.log(path.basename(out));
}));
