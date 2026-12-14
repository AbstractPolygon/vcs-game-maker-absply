// usage: node tests/projects/mkpick.cjs -> tests/projects/pick_<kernel>_<name|id>.vcsgm and pick_text_<kernel>_<name|id>.vcsgm: every block that
// picks a card by name or by ID number (the "name / ID" dropdown, blocks/name-or-id.js). The id projects are saved with the block types of before
// the dropdown (data_get_element_by_id, music_play_song_by_id, ...), so opening one runs hooks/migrate-name-id-blocks.js; the name projects use
// the named blocks. A build of each before and after the dropdown came in gives the same ROM.
// pick_: from music_<kernel>.vcsgm (mkmusic.cjs) with a second song, a scene with one trigger (T1) and the AtariVox on: data table size, element and
// bit (table 1, and in the id projects table i too), play song, song is playing, song stopped, note played by instrument, set scene, on trigger,
// set animation, AtariVox use voice and say text.
// pick_text_: from tv_<kernel>_score_ntsc.vcsgm with three messages: show text, show text row 2 and scroll text.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const num = (n) => `<shadow type="math_number"><field name="NUM">${n}</field></shadow>`;
const get = (name) => `<block type="variables_get"><field name="VAR" id="v_${name}">${name}</field></block>`;
const set = (name, value) => `<block type="variables_set"><field name="VAR" id="v_${name}">${name}</field><value name="VALUE">${value}</value></block>`;
const scoreBy = (n) => `<block type="score_change"><value name="DELTA">${num(n)}</value></block>`;
const ifThen = (condition, body) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${body}</statement></block>`;
const chain = (blocks) => blocks.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const names = ['i', 'ra', 'rb', 'rc', 'rd', 're', 'rf'];
const variables = `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>`;
const event = (id, kind, y, blocks) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${kind}</field>` +
  `<statement name="DO">${chain(blocks)}</statement></block>`;
const xml = (body) => `<xml xmlns="https://developers.google.com/blockly/xml">${variables}${body}</xml>`;

const pick = (sceneId) => ({
  id: xml(event('ev0', 'gameplay_start', 20, [
    set('i', num(1)),
    set('ra', `<block type="data_table_size_by_id"><value name="TABLE_ID">${num(1)}</value></block>`),
    set('rb', `<block type="data_get_element_by_id"><value name="TABLE_ID">${num(1)}</value><value name="INDEX">${num(2)}</value></block>`),
    ifThen(`<block type="data_get_bit_by_id"><field name="BIT">0</field><value name="TABLE_ID">${num(1)}</value><value name="INDEX">${num(1)}</value></block>`,
        set('rc', num(1))),
    set('rd', `<block type="data_table_size_by_id"><value name="TABLE_ID">${num(1)}${get('i')}</value></block>`),
    set('re', `<block type="data_get_element_by_id"><value name="TABLE_ID">${num(1)}${get('i')}</value><value name="INDEX">${num(2)}</value></block>`),
    ifThen(`<block type="data_get_bit_by_id"><field name="BIT">3</field><value name="TABLE_ID">${num(1)}${get('i')}</value><value name="INDEX">${num(1)}</value></block>`,
        set('rf', num(1))),
    `<block type="music_play_song_by_id"><field name="LOOP">TRUE</field><value name="SONG_ID">${num(1)}${get('i')}</value></block>`,
    `<block type="scene_set_by_id"><value name="ID">${num(sceneId)}</value></block>`,
    `<block type="sprite_player_set_animation_id"><field name="PLAYER">0</field><field name="RESTART">TRUE</field><field name="LOOP">TRUE</field><value name="VALUE">${num(0)}</value></block>`,
    `<block type="speech_use_voice_id"><value name="VALUE">${num(1)}</value></block>`,
    `<block type="speech_say_card"><field name="MODE">now</field><value name="VALUE">${num(1)}${get('i')}</value></block>`,
  ]) + event('ev1', 'gameplay_update', 900, [
    ifThen(`<block type="music_song_playing_by_number"><value name="SONG_ID">${num(1)}${get('i')}</value></block>`, scoreBy(1)),
  ]) +
  `<block type="music_song_stopped_by_number" x="500" y="20"><value name="SONG_ID">${num(2)}</value><statement name="DO">${scoreBy(10)}</statement></block>` +
  `<block type="music_note_played_by_id" x="500" y="200"><field name="INSTRUMENT_ID">1</field><statement name="DO">${scoreBy(2)}</statement></block>` +
  `<block type="trigger_on_by_number" x="500" y="400"><value name="TRIGGER">${num(1)}</value><value name="SCENE">${num(0)}</value><statement name="DO">${scoreBy(100)}</statement></block>`),
  name: xml(event('ev0', 'gameplay_start', 20, [
    set('i', num(1)),
    set('ra', '<block type="data_table_size"><field name="TABLE">1</field></block>'),
    set('rb', `<block type="data_get_element"><field name="TABLE">1</field><value name="INDEX">${num(2)}</value></block>`),
    ifThen(`<block type="data_get_bit"><field name="TABLE">1</field><field name="BIT">0</field><value name="INDEX">${num(1)}</value></block>`, set('rc', num(1))),
    '<block type="music_play_song"><field name="SONG">1</field><field name="LOOP">TRUE</field></block>',
    `<block type="scene_set"><field name="SCENE">${sceneId}</field></block>`,
    '<block type="sprite_player_set_animation"><field name="PLAYER">0</field><field name="VAR">0</field><field name="RESTART">TRUE</field>' +
      '<field name="START">1</field><field name="LOOP">TRUE</field></block>',
    '<block type="speech_use_voice"><field name="VOICE">1</field></block>',
    '<block type="speech_say_text"><field name="TEXT_ID">1</field><field name="VOICE">0</field><field name="MODE">now</field></block>',
  ]) + event('ev1', 'gameplay_update', 900, [
    ifThen('<block type="music_song_playing"><field name="SONG">1</field></block>', scoreBy(1)),
  ]) +
  `<block type="music_song_stopped_by_id" x="500" y="20"><field name="SONG">2</field><statement name="DO">${scoreBy(10)}</statement></block>` +
  `<block type="music_note_played" x="500" y="200"><field name="INSTRUMENT">1</field><statement name="DO">${scoreBy(2)}</statement></block>` +
  `<block type="trigger_on" x="500" y="400"><field name="TRIGGER">T1</field><field name="BY">any</field><statement name="DO">${scoreBy(100)}</statement></block>`),
});

const text = {
  id: xml(event('ev0', 'gameplay_start', 20, [
    set('i', num(2)),
    `<block type="text_minikernel_show_by_id"><value name="VALUE">${num(1)}${get('i')}</value></block>`,
  ]) + event('ev1', 'gameplay_update', 300, [
    `<block type="event_frame_every_x"><value name="X">${num(60)}</value><statement name="DO">` +
      `<block type="text_minikernel_show_by_id_row"><field name="ROW">2</field><value name="VALUE">${num(1)}</value></block></statement></block>`,
    `<block type="event_frame_every_x"><value name="X">${num(90)}</value><statement name="DO">` +
      `<block type="text_minikernel_show_by_id_scroll"><field name="START_AT_END">FALSE</field><value name="VALUE">${num(3)}</value>` +
      `<value name="SCROLL_SPEED">${num(20)}</value><value name="SCROLL_PAUSE">${num(30)}</value></block></statement></block>`,
  ])),
  name: xml(event('ev0', 'gameplay_start', 20, [
    '<block type="text_minikernel_show_named"><field name="TEXT_ID">2</field></block>',
  ]) + event('ev1', 'gameplay_update', 300, [
    `<block type="event_frame_every_x"><value name="X">${num(60)}</value><statement name="DO">` +
      '<block type="text_minikernel_show_named_row"><field name="ROW">2</field><field name="TEXT_ID">1</field></block></statement></block>',
    `<block type="event_frame_every_x"><value name="X">${num(90)}</value><statement name="DO">` +
      '<block type="text_minikernel_show_named_scroll"><field name="TEXT_ID">3</field><field name="START_AT_END">FALSE</field>' +
      `<value name="SCROLL_SPEED">${num(20)}</value><value name="SCROLL_PAUSE">${num(30)}</value></block></statement></block>`,
  ])),
};

const write = (name, doc) => {
  fs.writeFileSync(path.join(dir, `${name}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
  console.log(`${name}.vcsgm`);
};

['std', 'dpc', 'pxe'].forEach((kernel) => {
  ['name', 'id'].forEach((mode) => {
    const doc = yaml.load(fs.readFileSync(path.join(dir, `music_${kernel}.vcsgm`), 'utf8'));
    doc.configuration = {...doc.configuration, projectTitle: `pick_${kernel}_${mode}`, enableAtariVox: true};
    if (kernel === 'std') doc.configuration.romSize = '32k';
    const song = doc.songs.songs[0];
    doc.songs.songs.push({...structuredClone(song), id: 2, name: 'Song 2'});
    const tables = doc['data-tables'].dataTables;
    const sceneId = Math.max(...tables.map((table) => table.id)) + 1;
    // Header, Player 0 at x 30 y 50, a trigger 100 to 119 across and the whole height, set off by Player 0 (as mktrigcall.cjs).
    const values = [1, 0, 1, 1, 0, 0, 0, 0, 0, 30, 50, 0x40, 0, 255, 0, 4, 100, 0, 20, 191, 0, 0, 1, 64];
    tables.push({id: sceneId, name: 'Scene T', values, valueFormats: values.map(() => 'dec'), valueNotes: [], triggerNames: ['T1'],
      triggerCalls: [null], columns: 8, scene: true});
    doc['blockly-workspace'] = pick(sceneId)[mode];
    write(`pick_${kernel}_${mode}`, doc);

    const textDoc = yaml.load(fs.readFileSync(path.join(dir, `tv_${kernel}_score_ntsc.vcsgm`), 'utf8'));
    textDoc.configuration = {...textDoc.configuration, projectTitle: `pick_text_${kernel}_${mode}`};
    if (kernel === 'std') textDoc.configuration.romSize = '32k';
    textDoc['text-strings'] = {textStrings: [
      {id: 1, name: 'one', text: 'FIRST', justify: 'left', wrapToLine2: false},
      {id: 2, name: 'two', text: 'SECOND MESSAGE\nLINE 2', justify: 'center', wrapToLine2: true},
      {id: 3, name: 'three', text: 'A MESSAGE THAT IS TOO LONG TO FIT', justify: 'left', wrapToLine2: false},
    ], folders: []};
    textDoc['blockly-workspace'] = text[mode];
    write(`pick_text_${kernel}_${mode}`, textDoc);
  });
});
