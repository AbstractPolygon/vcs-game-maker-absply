// usage: node tests/projects/mkfar.cjs -> tests/projects/far_<std|dpc>.vcsgm: data tables read far (see registerFarDataTable in generators/bbasic/data.js).
// Table U (3600 values, the digit i % 10) is read by Gameplay update, which makes the main bank not fit: the tables it reads are then kept in other banks
// and read through their subroutines. Table T (1 to 9) is read by Gameplay start and Gameplay update (and a bit of it), so it is read from two banks once
// Gameplay start is moved (it reads T 171 times, so it is big; 61 on DPC+, where the bank planner did not find a layout for 171), and is kept once, with
// Gameplay start. The score shows what was read: digit 1 U[123] (3), digit 2 T[1] (2),
// digit 3 1 when bit 7 (the last) of T[2] (3 = %00000011) is 1, digit 5 T[0] (1), digit 6 T[4] (5), digit 4 0: 321015. Made from the tv_ score projects
// of mkpal.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const num = (n) => `<shadow type="math_number"><field name="NUM">${n}</field></shadow>`;
const element = (table, index) => `<block type="data_get_element"><field name="TABLE">${table}</field><value name="INDEX">${num(index)}</value></block>`;
const bit = (table, index, b) => `<block type="data_get_bit"><field name="TABLE">${table}</field><field name="BIT">${b}</field><value name="INDEX">${num(index)}</value></block>`;
const ifThen = (cond, then) => `<block type="controls_if"><value name="IF0">${cond}</value><statement name="DO0">${then}</statement></block>`;
// (Blocks one after the other: each but the last gets the rest as its next.)
const chain = (blocks) => blocks.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const digit = (d, value, next = '') => `<block type="score_digit_set"><field name="DIGIT">${d}</field><value name="VALUE">${num(0)}${value}</value>${next ? `<next>${next}</next>` : ''}</block>`;
[['std', 'tv_std_score_ntsc.vcsgm'], ['dpc', 'tv_dpc_score_ntsc.vcsgm']].forEach(([kernel, base]) => {
  const doc = yaml.load(fs.readFileSync(path.join(__dirname, base), 'utf8'));
  const title = `far_${kernel}`;
  doc.configuration = {...doc.configuration, projectTitle: title, ...(kernel === 'std' ? {romSize: '16k'} : {})};
  doc['data-tables'] = {dataTables: [
    {id: 1, name: 'T', values: [1, 2, 3, 4, 5, 6, 7, 8, 9], columns: 8},
    {id: 2, name: 'U', values: Array.from({length: 3600}, (_, i) => i % 10), columns: 16},
  ], folders: []};
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
    `<block type="event_block" id="ev0" x="20" y="20"><field name="EVENT">gameplay_start</field><statement name="DO">${chain([digit(6, element(1, 4)), ...Array.from({length: kernel === 'dpc' ? 60 : 170}, () => digit(5, element(1, 0)))])}</statement></block>` +
    `<block type="event_block" id="ev1" x="20" y="200"><field name="EVENT">gameplay_update</field><statement name="DO">${
      chain([digit(1, element(2, 123)), digit(2, element(1, 1)), ifThen(bit(1, 2, 7), digit(3, '<block type="math_number"><field name="NUM">1</field></block>'))])}</statement></block></xml>`;
  fs.writeFileSync(path.join(__dirname, `${title}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
  console.log(title);
});
