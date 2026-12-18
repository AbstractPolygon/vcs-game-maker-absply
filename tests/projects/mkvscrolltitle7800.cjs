// usage: node tests/projects/mkvscrolltitle7800.cjs -> tests/projects/vscrolltitle_7800.vcsgm: title_7800.vcsgm's title screen (mktitle7800.cjs:
// its update ends it at fc 250, and a second Title screen update changes to gameplay at fc 252) before vscroll_7800.vcsgm's map
// (mkvscroll7800.cjs). Gameplay start shows the map; Gameplay update counts gc and scrolls Up (a line) each frame up to gc 5, then at gc
// 20 changes to the title screen again: it must show as the first time (no lines of the game's smooth scrolling left in the display list
// list). Compare js7800/framepng.cjs pictures of a frame of each title.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const title = yaml.load(fs.readFileSync(path.join(dir, 'title_7800.vcsgm'), 'utf8'));
const scroll = yaml.load(fs.readFileSync(path.join(dir, 'vscroll_7800.vcsgm'), 'utf8'));
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const gc = '<field name="VAR" id="v_gc">gc</field>';
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const when = (op, n, list) => `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">${op}</field>` +
  `<value name="A"><block type="variables_get">${gc}</block></value><value name="B">${num(n)}</value></block></value>` +
  `<statement name="DO0">${chain(list)}</statement></block>`;
const state = (name) => `<block type="event_change_state"><field name="STATE">${name}</field></block>`;
const event = (id, name, list, y) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
// (The title's events, and the game's.)
const titleEvents = title['blockly-workspace'].replace(/^<xml[^>]*>/, '').replace(/<\/xml>$/, '');
const [, variables, rest] = /^<variables>(.*?)<\/variables>(.*)$/.exec(titleEvents);
const doc = title;
doc['player-animations'] = scroll['player-animations'];
doc.backgrounds = scroll.backgrounds;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${variables}<variable id="v_gc">gc</variable></variables>${rest}` +
  event('ev8', 'gameplay_start', ['<block type="background_set_select"><field name="VAR">1</field></block>'], 900) +
  event('ev9', 'gameplay_update', [`<block type="math_change">${gc}<value name="DELTA">${num(1)}</value></block>`,
    when('LTE', 5, ['<block type="background_scroll"><field name="DIRECTION">up</field><field name="STOPATEDGE">FALSE</field>' +
      '<field name="COLORS">FALSE</field><field name="BKCOLORS">FALSE</field></block>']),
    when('EQ', 20, [state('title')])], 1100) +
  event('ev10', 'title_update', [`<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>` +
    `<value name="A"><block type="variables_get"><field name="VAR" id="v_fc">fc</field></block></value><value name="B">${num(252)}</value>` +
    `</block></value><statement name="DO0">${state('gameplay')}</statement></block>`], 1300) + '</xml>';
doc.configuration.projectTitle = 'Smooth scroll title 7800';
// (The title's graphics and the map do not fit in 32K; at 128k the title is banked, which does not build with a map yet: see PLAN.txt.)
doc.configuration.romSize7800 = '48k';
fs.writeFileSync(path.join(dir, 'vscrolltitle_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
