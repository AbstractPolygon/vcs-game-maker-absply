// usage: node tests/projects/mktextid.cjs -> tests/projects/textid_<std|dpc>.vcsgm: "Show text with ID" with a random number from 10 to 15 (every 30
// frames) among 21 messages of 12 characters (message 14 on two lines): 264 characters in all, more than the 256 the text kernel reaches. The build
// keeps only the messages the block can pick (and the one a named block shows), so it fits; tests/emulator/ramwatch.cjs shows TextIndex at the
// offsets of messages 10 to 15 only. Made from the tv_ score projects of mkpal.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const num = (n) => `<shadow type="math_number"><field name="NUM">${n}</field></shadow>`;
['std', 'dpc'].forEach((kernel) => {
  const doc = yaml.load(fs.readFileSync(path.join(__dirname, `tv_${kernel}_score_ntsc.vcsgm`), 'utf8'));
  doc.configuration = {...doc.configuration, projectTitle: `textid_${kernel}`};
  if (kernel === 'std') doc.configuration.romSize = '32k';
  const textStrings = Array.from({length: 21}, (_, i) => ({id: i + 1, name: `m${i + 1}`, justify: 'left', wrapToLine2: i + 1 === 14,
    text: i + 1 === 14 ? 'MESSAGE 14\nSECOND LINE' : `MESSAGE ${String(i + 1).padStart(2, '0')}`.padEnd(12, '.')}));
  doc['text-strings'] = {textStrings, folders: []};
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
    '<block type="event_block" id="ev0" x="20" y="20"><field name="EVENT">gameplay_start</field><statement name="DO">' +
    '<block type="text_minikernel_show_named"><field name="TEXT_ID">2</field></block></statement></block>' +
    '<block type="event_block" id="ev1" x="20" y="200"><field name="EVENT">gameplay_update</field><statement name="DO">' +
    `<block type="event_frame_every_x"><value name="X">${num(30)}</value><statement name="DO">` +
    `<block type="text_minikernel_show_by_id"><value name="VALUE">${num(1)}<block type="random_between_get"><value name="MIN">${num(10)}</value>` +
    `<value name="MAX">${num(15)}</value></block></value></block></statement></block></statement></block></xml>`;
  const out = path.join(__dirname, `textid_${kernel}.vcsgm`);
  fs.writeFileSync(out, yaml.dump(doc, {lineWidth: -1}));
  console.log(path.basename(out));
});
