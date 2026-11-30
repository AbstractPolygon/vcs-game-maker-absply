// usage: node tests/projects/mktextpage.cjs -> tests/projects/textpage_<std|dpc>_<case>.vcsgm and textpage_<std|dpc>_<case>_ctl.vcsgm: the text table in
// pages (more than 256 bytes of messages, see isTextPaged in generators/bbasic/text-minikernel-layout.js; 15 one-line messages a page, each page
// ending with the kernel's fill of row 1 from it). 50 messages of 12 characters (4 pages); message 46 has two lines with "Wrap to line 2" (and a
// scrolling copy after the last message). Each case shows one message at Gameplay start: named3 (page 0), named28 (page 1), named45 (page 2),
// wrap46 (two rows, page 3), id29 (Show text with ID by a variable set to 29: every message is built, page 1); named62 with 64 messages (page 4)
// and named70 with 77 (page 4); over200 has 200 messages (14 pages), its build stops with the message that the text
// is too long; title3 and title28, a Title Screen page with a text card of message 3 (page 0) or 28 (page 1), shown by Title update. The _ctl
// project has only the message shown and message 46 (no pages) and shows it the same way: the picture of the two is the same
// (tests/emulator/framecmp.cjs). Made from the tv_ score projects of mkpal.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const message = (id) => (id === 46 ? {text: 'LINE ONE\nLINE TWO', wrapToLine2: true} : {text: `MSG ${String(id).padStart(2, '0')} TEST`, wrapToLine2: false});
const cases = {
  named3: {id: 3, show: () => '<block type="text_minikernel_show_named"><field name="TEXT_ID">3</field></block>'},
  named28: {id: 28, show: () => '<block type="text_minikernel_show_named"><field name="TEXT_ID">28</field></block>'},
  named45: {id: 45, show: () => '<block type="text_minikernel_show_named"><field name="TEXT_ID">45</field></block>'},
  wrap46: {id: 46, show: () => '<block type="text_minikernel_show_named"><field name="TEXT_ID">46</field></block>'},
  named62: {id: 62, count: 64, show: () => '<block type="text_minikernel_show_named"><field name="TEXT_ID">62</field></block>'},
  named70: {id: 70, count: 77, show: () => '<block type="text_minikernel_show_named"><field name="TEXT_ID">70</field></block>'},
  over200: {id: 85, count: 200, show: () => '<block type="text_minikernel_show_named"><field name="TEXT_ID">85</field></block>'},
  title3: {id: 3, title: true, show: () => ''},
  title28: {id: 28, title: true, show: () => ''},
  id29: {id: 29, show: (ctl) => (ctl ? '<block type="text_minikernel_show_named"><field name="TEXT_ID">29</field></block>' :
    `<block type="variables_set"><field name="VAR" id="vid">which</field><value name="VALUE">${num(29)}</value><next>` +
    '<block type="text_minikernel_show_by_id"><value name="VALUE"><block type="variables_get"><field name="VAR" id="vid">which</field></block></value></block></next></block>')},
};
['std', 'dpc'].forEach((kernel) => Object.entries(cases).forEach(([name, {id, show, count = 50, title = false}]) => [false, true].forEach((ctl) => {
  const doc = yaml.load(fs.readFileSync(path.join(__dirname, `tv_${kernel}_score_ntsc.vcsgm`), 'utf8'));
  const projectName = `textpage_${kernel}_${name}${ctl ? '_ctl' : ''}`;
  // (More than 50 messages are more than the standard kernel's 8K has room for.)
  doc.configuration = {...doc.configuration, projectTitle: projectName, ...(count > 50 && kernel === 'std' ? {romSize: '16k'} : {})};
  // (The control has only the message shown, under the same id; the paged one all of them.)
  // (Message 46 too, which wraps, so the control has the kernel's second row as the paged one does.)
  const ids = ctl ? [...new Set([id, 46])] : Array.from({length: count}, (_, i) => i + 1);
  doc['text-strings'] = {textStrings: ids.map((i) => ({id: i, name: `m${i}`, justify: 'left', ...message(i)})), folders: []};
  if (title) doc['title-screen'] = {screens: [{id: 1, name: 'T', backgroundColor: 0, cards: [{id: 1, type: 'space', lines: 30}, {id: 2, type: 'text', textId: id}]}]};
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="vid">which</variable></variables>' +
    (title ? '<block type="event_block" id="ev2" x="20" y="400"><field name="EVENT">title_update</field><statement name="DO"><block type="titlescreen_draw"><field name="SCREEN">1</field></block></statement></block>' :
      `<block type="event_block" id="ev0" x="20" y="20"><field name="EVENT">gameplay_start</field><statement name="DO">${show(ctl)}</statement></block>`) +
    // (A Show text with ID by a variable that never runs: every message is built, as the paged one needs.)
    '<block type="event_block" id="ev1" x="20" y="200"><field name="EVENT">gameplay_update</field><statement name="DO"><block type="controls_if">' +
    '<value name="IF0"><block type="logic_boolean"><field name="BOOL">FALSE</field></block></value><statement name="DO0"><block type="text_minikernel_show_by_id">' +
    '<value name="VALUE"><block type="variables_get"><field name="VAR" id="vid">which</field></block></value></block></statement></block></statement></block></xml>';
  fs.writeFileSync(path.join(__dirname, `${projectName}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
  console.log(projectName);
})));
