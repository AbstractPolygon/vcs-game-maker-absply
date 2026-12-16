// usage: node tests/projects/mktitlescore.cjs -> tests/projects/titlescore_<std|dpc>_<fade|set|ctl>.vcsgm from gametitle_<std|dpc>.vcsgm, with a score card (ID 9) at the
// end of page 3. "Title screen start" sets the score color to $1A, starts the title screen and draws page 3; "Title screen update" adds 1 to gState and ends the
// title screen at 150. fade: "Title screen start" also fades the score card to $46 over 64 frames. set: it sets the score card's color to $86. ctl: neither.
// Frames 20 and 120 (title) and 250 (game) with emulator/framepng.cjs: the title's score is $1A (ctl), going to and then $46 (fade), $86 (set); the game's $1A.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const color = (c) => `<block type="color_get"><field name="COLOR">${c}</field></block>`;
const chain = (blocks) => blocks.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ev = (name, body, x) => `<block type="event_block" id="ev_${name}" x="${x}" y="20"><field name="EVENT">${name}</field><statement name="DO">${body}</statement></block>`;
const gs = '<block type="variables_get"><field name="VAR" id="gs">gState</field></block>';
const add = `<block type="variables_set"><field name="VAR" id="gs">gState</field><value name="VALUE"><block type="math_arithmetic"><field name="OP">ADD</field><value name="A">${gs}</value><value name="B">${num(1)}</value></block></value></block>`;
const endAt = `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field><value name="A">${gs}</value><value name="B">${num(150)}</value></block></value>` +
  '<statement name="DO0"><block type="titlescreen_end"></block></statement></block>';
const blocksFor = {
  fade: [`<block type="titlescreen_card_color_fade"><field name="CARD">3:9</field><value name="VALUE">${color(0x46)}</value><value name="FRAMES">${num(64)}</value></block>`],
  set: [`<block type="titlescreen_card_color_set"><field name="CARD">3:9</field><value name="VALUE">${color(0x86)}</value></block>`],
  ctl: [],
};
['std', 'dpc'].forEach((kernel) => Object.keys(blocksFor).forEach((mode) => {
  const doc = yaml.load(fs.readFileSync(path.join(__dirname, `gametitle_${kernel}.vcsgm`), 'utf8'));
  const page3 = doc['title-screen'].screens.find((screen) => String(screen.id) === '3');
  page3.cards.push({id: 9, type: 'score'});
  doc.configuration = {...doc.configuration, projectTitle: `Title score ${kernel} ${mode}`};
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="gs">gState</variable></variables>' +
    ev('title_start', chain([`<block type="score_color_set"><value name="VALUE">${color(0x1a)}</value></block>`, '<block type="titlescreen_start"></block>',
      '<block type="titlescreen_draw"><field name="SCREEN">3</field></block>', ...blocksFor[mode]]), 20) +
    ev('title_update', chain([add, endAt]), 400) + '</xml>';
  const out = path.join(__dirname, `titlescore_${kernel}_${mode}.vcsgm`);
  fs.writeFileSync(out, yaml.dump(doc, {lineWidth: -1}));
  console.log(path.basename(out));
}));
