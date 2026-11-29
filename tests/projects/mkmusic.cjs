// usage: node tests/projects/mkmusic.cjs -> tests/projects/music_<std|dpc|pxe>.vcsgm from tv_<kernel>_score_ntsc.vcsgm: a song that goes through the paths
// of the music player: tuned notes, notes with a volume set, rests, notes longer than 31 frames, an instrument change on a channel (two
// instruments on one channel), an arpeggio instrument, an envelope instrument, a noise instrument (hit notes), two patterns in a sequence with
// a repeat, a loop, a watched instrument (When a note is played: the score goes up) and a sound effect every 150 frames on channel 1 (the
// music gives the channel up and takes it back). On DPC+ the chip voices 2 and 3 have parts too. tests/emulator/audiotrace.cjs records the sound.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const U = 32; // length units a step
const base = (id, name, audc, extra = {}) => ({
  id, name, audc: String(audc), audf: 16, audv: 12, duration: 8, envelope: false, envelopeAttack: 0, envelopeDecay: 0, envelopeAttackEnd: 100,
  envelopeDecayEnd: 100, envelopeReleaseStart: 100, envelopeSustainLength: 32, envelopeRelease: 4, arpeggio: false, arpeggioDivision: 8,
  arpeggioInterval: 3, arpeggioRange: 0, priority: 1, sweep: false, sweepEnd: 31, sweepStep: 1, sweepFrames: 1, sweepRepeat: false,
  sweepWrap: false, dpcSweepEnd: 0, staircase: false, staircaseStep: 2, staircaseFrames: 8, pitchEnvelope: false, pitchEnvelopeAmount: 8,
  pitchEnvelopeAttack: 0, pitchEnvelopeDecay: 8, pitchEnvelopeAttackEnd: 100, pitchEnvelopeDecayEnd: 0, pitchEnvelopeSustainLength: 0,
  pitchEnvelopeReleaseStart: 0, pitchEnvelopeRelease: 0, color: null, isInstrument: true, isPercussion: false, isAtariVox: false,
  avoxEffect: 'M1', avoxBend: 5, avoxVoice: 0, ...extra,
});
const sounds = [
  base(1, 'Lead', 12, {audv: 10}),
  base(2, 'Bass', 6, {audv: 15}),
  base(3, 'Arp', 12, {arpeggio: true, arpeggioDivision: 4, arpeggioInterval: 4}),
  base(4, 'Swell', 4, {envelope: true, envelopeAttack: 4, envelopeDecay: 6, envelopeAttackEnd: 100, envelopeDecayEnd: 50}),
  base(5, 'Drum', 8, {audf: 6, audv: 14, isPercussion: true}),
  base(6, 'Blip', 4, {isInstrument: false, audf: 10, audv: 15, duration: 12}),
];
const note = (step, midi, length, extra = {}) => ({step: step * U, midi, audf: 0, length: length * U, ...extra});
const track = (id, soundEffectId, channel, notes) => ({id, soundEffectId, channel, notes});
const patterns = (chip) => [
  {id: 1, name: 'A', tempo: 140, useOwnTempo: false, stepCount: 16, tracks: [
    track(1, 1, 0, [note(0, 60, 2), note(2, 64, 1, {audv: 6}), note(3, 67, 1), note(6, 72, 2, {audv: 15})]),
    track(2, 4, 0, [note(10, 62, 4), note(14, 60, 2, {audv: 8})]),
    track(3, 2, 1, [note(0, 36, 12), note(13, 43, 3)]),
    track(4, 5, 1, [note(12, 'hit', 1)]),
    ...(chip ? [track(5, 1, 2, [note(1, 55, 3), note(8, 57, 6)]), track(6, 2, 3, [note(0, 41, 16)])] : []),
  ]},
  {id: 2, name: 'B', tempo: 90, useOwnTempo: true, stepCount: 8, tracks: [
    track(7, 3, 0, [note(0, 60, 3), note(4, 65, 4)]),
    track(8, 2, 1, [note(0, 40, 2), note(5, 38, 3, {audv: 9})]),
    ...(chip ? [track(9, 4, 2, [note(2, 70, 5)])] : []),
  ]},
];
const value = (name, block) => `<value name="${name}">${block}</value>`;
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const workspace = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  '<block type="event_block" id="ev0" x="20" y="20"><field name="EVENT">gameplay_start</field><statement name="DO">' +
  '<block type="music_play_song"><field name="SONG">1</field><field name="LOOP">TRUE</field></block></statement></block>' +
  '<block type="event_block" id="ev1" x="20" y="200"><field name="EVENT">gameplay_update</field><statement name="DO">' +
  `<block type="event_frame_every_x">${value('X', num(150))}<statement name="DO">` +
  '<block type="soundfx_play"><field name="SOUNDFX">6</field><field name="CHANNEL">1</field><field name="LOOP">FALSE</field></block>' +
  '</statement></block></statement></block>' +
  '<block type="music_note_played" x="400" y="20"><field name="INSTRUMENT">1</field><statement name="DO">' +
  `<block type="score_change">${value('DELTA', num(1))}</block></statement></block>` +
  '</xml>';
[['std', 'std'], ['dpc', 'dpc'], ['pxe', 'pxe']].forEach(([kernel, b]) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `tv_${b}_score_ntsc.vcsgm`), 'utf8'));
  doc['blockly-workspace'] = workspace;
  doc.configuration.projectTitle = `Music ${kernel}`;
  if (kernel === 'std') { doc.configuration.enableSuperchip = true; doc.configuration.romSize = '8k'; }
  doc['sound-effects'] = {soundEffects: sounds};
  doc.songs = {songs: [{id: 1, name: 'Test song', tempo: 120, loop: true, patternPreviewLoop: false, patterns: patterns(kernel === 'dpc'),
    sequence: [{id: 1, patternId: 1, count: 2}, {id: 2, patternId: 2, count: 1}, {id: 3, patternId: 1, count: 1}]}],
  instrumentColors: {}, subdivision: 8, noteLengthUnitsMigrated: true};
  fs.writeFileSync(path.join(dir, `music_${kernel}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
