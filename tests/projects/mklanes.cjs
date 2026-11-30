// usage: node tests/projects/mklanes.cjs -> tests/projects/lanes_<std|dpc>.vcsgm from music_<kernel>.vcsgm (mkmusic.cjs): a song with clips placed on
// the playlist's lanes (song.clips, see MUSIC-SEQUENCER-PLAN.md), its rows set to "Any (lane)": pattern A (a melody, 16 steps) on lane 0 at step 0
// twice, pattern B (a bass line, 8 steps) on lane 1 at step 8 (it plays with A), pattern B on lane 0 at step 40 (after a gap of 8 steps), and on
// DPC+ pattern C on lane 2 at step 4 and lane 3 at step 20. tests/emulator/audiotrace.cjs shows when each channel starts and stops.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const U = 32;
const note = (step, midi, length, extra = {}) => ({step: step * U, midi, audf: 0, length: length * U, ...extra});
['std', 'dpc'].forEach((kernel) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `music_${kernel}.vcsgm`), 'utf8'));
  doc.configuration.projectTitle = `Lanes ${kernel}`;
  const song = doc.songs.songs[0];
  song.loop = true;
  song.patterns = [
    {id: 1, name: 'A', tempo: 120, useOwnTempo: false, stepCount: 16, tracks: [
      {id: 1, soundEffectId: 1, channel: 'lane', notes: [note(0, 60, 2), note(4, 64, 2), note(8, 67, 2), note(12, 72, 4)]},
    ]},
    {id: 2, name: 'B', tempo: 120, useOwnTempo: false, stepCount: 8, tracks: [
      {id: 2, soundEffectId: 2, channel: 'lane', notes: [note(0, 36, 4), note(4, 43, 4)]},
    ]},
    {id: 3, name: 'C', tempo: 120, useOwnTempo: false, stepCount: 8, tracks: [
      {id: 3, soundEffectId: 1, channel: 'lane', notes: [note(0, 55, 2), note(4, 57, 2)]},
    ]},
  ];
  song.sequence = [{id: 1, patternId: 1, count: 1}];
  song.clips = [
    {id: 1, lane: 0, patternId: 1, start: 0, count: 2},
    {id: 2, lane: 1, patternId: 2, start: 8, count: 1},
    {id: 3, lane: 0, patternId: 2, start: 40, count: 1},
    ...(kernel === 'dpc' ? [{id: 4, lane: 2, patternId: 3, start: 4, count: 1}, {id: 5, lane: 3, patternId: 3, start: 20, count: 1}] : []),
  ];
  fs.writeFileSync(path.join(dir, `lanes_${kernel}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
// lanes2_dpc: two songs (song 1 the DPC+ lanes song with pattern C on lane 2 repeated 3 times, so channel 2's repeat counts differ from channel
// 0's; song 2 made before the playlist), both in the ROM (Play song by number in Game over start, which the test never reaches), and "When sequence chip 4 of song 1 has
// finished playing" (C, on lane 2: told by channel 2) adding 1 to the score.
{
  const doc = yaml.load(fs.readFileSync(path.join(dir, 'lanes_dpc.vcsgm'), 'utf8'));
  doc.configuration.projectTitle = 'Lanes two songs dpc';
  const song1 = doc.songs.songs[0];
  song1.clips.find((clip) => clip.id === 4).count = 3;
  const song2 = yaml.load(fs.readFileSync(path.join(dir, 'music_dpc.vcsgm'), 'utf8')).songs.songs[0];
  doc.songs.songs.push({...song2, id: 2, name: 'Old song'});
  const value = (name, block) => `<value name="${name}">${block}</value>`;
  const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
    '<block type="event_block" id="ev0" x="20" y="20"><field name="EVENT">gameplay_start</field><statement name="DO">' +
    '<block type="music_play_song"><field name="SONG">1</field><field name="LOOP">TRUE</field></block></statement></block>' +
    '<block type="event_block" id="ev2" x="20" y="400"><field name="EVENT">gameover_start</field><statement name="DO">' +
    `<block type="music_play_song_by_id">${value('SONG_ID', num(2))}<field name="LOOP">TRUE</field></block></statement></block>` +
    '<block type="event_block" id="ev1" x="20" y="200"><field name="EVENT">gameplay_update</field><statement name="DO">' +
    '<block type="music_sequence_chip_finished_by_id"><field name="SONG">1</field><field name="CHIP_ID">4</field>' +
    `<statement name="DO"><block type="score_change">${value('DELTA', num(1))}</block></statement></block></statement></block>` +
    '</xml>';
  fs.writeFileSync(path.join(dir, 'lanes2_dpc.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
}
// lanes2_std: the two songs on standard (the lanes song and the song of music_std.vcsgm), song 1 played. lanes3_<std|dpc>: the same two songs
// with song 2 played at the start, for the rows of a song after the first in the music player's tables.
['std', 'dpc'].forEach((kernel) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `lanes_${kernel}.vcsgm`), 'utf8'));
  const song2 = yaml.load(fs.readFileSync(path.join(dir, `music_${kernel}.vcsgm`), 'utf8')).songs.songs[0];
  doc.songs.songs.push({...song2, id: 2, name: 'Old song'});
  const play = (first) => '<xml xmlns="https://developers.google.com/blockly/xml">' +
    '<block type="event_block" id="ev0" x="20" y="20"><field name="EVENT">gameplay_start</field><statement name="DO">' +
    `<block type="music_play_song_by_id"><value name="SONG_ID"><block type="math_number"><field name="NUM">${first}</field></block></value>` +
    '<field name="LOOP">TRUE</field></block></statement></block>' +
    '<block type="event_block" id="ev2" x="20" y="400"><field name="EVENT">gameover_start</field><statement name="DO">' +
    `<block type="music_play_song_by_id"><value name="SONG_ID"><block type="math_number"><field name="NUM">${3 - first}</field></block></value>` +
    '<field name="LOOP">TRUE</field></block></statement></block></xml>';
  [[`lanes2_${kernel}`, 1], [`lanes3_${kernel}`, 2]].forEach(([name, first]) => {
    if (name === 'lanes2_dpc') return;
    doc.configuration.projectTitle = name;
    doc['blockly-workspace'] = play(first);
    fs.writeFileSync(path.join(dir, `${name}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
  });
});
// lanes4_std: lanes_std with clips cut short (see clipParts in blocks/music.js): pattern A's two plays cut to 24 steps (one and a half), and
// pattern B (8 steps) on lane 1 cut to 5 steps, shorter than the pattern.
{
  const doc = yaml.load(fs.readFileSync(path.join(dir, 'lanes_std.vcsgm'), 'utf8'));
  doc.configuration.projectTitle = 'lanes4_std';
  const clips = doc.songs.songs[0].clips;
  clips.find((clip) => clip.id === 1).length = 24;
  clips.find((clip) => clip.id === 2).length = 5;
  fs.writeFileSync(path.join(dir, 'lanes4_std.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
}
