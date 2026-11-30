// usage: node tests/projects/mkend.cjs -> tests/projects/end_<std|dpc|pxe>.vcsgm from music_<kernel>.vcsgm (mkmusic.cjs): the song played without
// Loop, so its channels reach their ends and the song stops; "When song has stopped playing" adds 1 to the score and plays it again, and every 250
// frames a Stop music block stops it in the middle and plays it again. tests/emulator/audiotrace.cjs shows the channels stop and start.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const play = '<block type="music_play_song"><field name="SONG">1</field><field name="LOOP">FALSE</field>';
['std', 'dpc', 'pxe'].forEach((kernel) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `music_${kernel}.vcsgm`), 'utf8'));
  doc.configuration.projectTitle = `end_${kernel}`;
  let xml = doc['blockly-workspace'];
  const loop = '<field name="LOOP">TRUE</field>';
  if (!xml.includes(loop)) throw new Error(`music_${kernel}: no looping Play song block`);
  xml = xml.replace(loop, '<field name="LOOP">FALSE</field>');
  // (After the Every 150 frames block of gameplay_update: every 250 frames Stop music, then Play song.)
  const every = '<block type="event_frame_every_x">';
  const at = xml.indexOf(every);
  if (at < 0) throw new Error(`music_${kernel}: no Every x frames block`);
  // (The end of that block: its closing tag before the statement's.)
  const close = xml.indexOf('</block></statement></block>', xml.indexOf('<block type="soundfx_play">', at));
  const stopEvery = '<next><block type="event_frame_every_x"><value name="X"><block type="math_number"><field name="NUM">250</field></block></value>' +
    `<statement name="DO"><block type="music_stop_song"><next>${play}</block></next></block></statement></block></next>`;
  const end = close + '</block></statement>'.length;
  xml = `${xml.slice(0, end)}${stopEvery}${xml.slice(end)}`;
  // (A loose "When song has stopped playing" block, as the note played block is.)
  const stopped = '<block type="music_song_stopped" x="400" y="300"><statement name="DO"><block type="score_change"><value name="DELTA">' +
    `<block type="math_number"><field name="NUM">1</field></block></value><next>${play}</block></next></block></statement></block>`;
  xml = xml.replace('</xml>', `${stopped}</xml>`);
  doc['blockly-workspace'] = xml;
  fs.writeFileSync(path.join(dir, `end_${kernel}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
