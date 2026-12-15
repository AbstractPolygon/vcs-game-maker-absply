// usage: node tests/projects/mkavm7800.cjs -> tests/projects/avm_7800.vcsgm (from gen_7800.vcsgm's configuration, Console 7800, AtariVox
// on): AtariVox instruments in the music of the 7800basic generator (generators/b7800/sound.js and speech.js). Check it with
// js7800/ramwatch.cjs: speech_addr, _avoxQ1 and _avoxQ2, _avoxvp and _avoxvt (2 bytes each: the phrase and the frames left of a voice
// note, by channel) and the variables below.
// The cards: Lead (type 12, volume 10), Zap (an AtariVox sound effect), Sing (an AtariVox voice instrument, the Default voice).
// The song, at 120 beats a minute (a step 15 frames): Tune, pattern P1 of 4 steps: Lead on Ch0, C4 for the first step; Zap on Ch1 at
// step 2, Sing on Ch1 at step 3 saying HELLO on A3 for a step.
// Every frame fc goes up by 1, then: at 5 play Tune (no loop). When a note is played by Zap: zp up by 1.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const at = (frame, list) => `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>` +
  `<value name="A">${get('fc')}</value><value name="B">${num(frame)}</value></block></value><statement name="DO0">${chain(list)}</statement></block>`;
const card = (id, name, settings) => ({id, name, audc: '12', audf: 16, audv: 10, duration: 8, envelope: false, envelopeAttack: 0,
  envelopeDecay: 0, envelopeAttackEnd: 100, envelopeDecayEnd: 100, envelopeReleaseStart: 100, envelopeSustainLength: 32, envelopeRelease: 4,
  arpeggio: false, arpeggioDivision: 8, arpeggioInterval: 3, arpeggioRange: 0, priority: 1, sweep: false, sweepEnd: 31, sweepStep: 1,
  sweepFrames: 1, sweepRepeat: false, sweepWrap: false, dpcSweepEnd: 0, staircase: false, staircaseStep: 2, staircaseFrames: 8,
  pitchEnvelope: false, pitchEnvelopeAmount: 8, pitchEnvelopeAttack: 0, pitchEnvelopeDecay: 8, pitchEnvelopeAttackEnd: 100,
  pitchEnvelopeDecayEnd: 0, pitchEnvelopeSustainLength: 0, pitchEnvelopeReleaseStart: 0, pitchEnvelopeRelease: 0, color: null,
  isInstrument: true, isPercussion: false, isAtariVox: false, avoxEffect: 'M1', avoxBend: 5, avoxVoice: 0, ...settings});
const note = (step, midi, length, text) => ({step, midi, audf: 0, length, ...(text ? {text} : {})});

const doc = yaml.load(fs.readFileSync(path.join(dir, 'gen_7800.vcsgm'), 'utf8'));
doc.configuration.projectTitle = 'AtariVox music 7800';
doc.configuration.enableAtariVox = true;
doc['sound-effects'] = {soundEffects: [
  card(1, 'Lead', {}),
  card(2, 'Zap', {isAtariVox: true, avoxEffect: 'M1'}),
  card(3, 'Sing', {isAtariVox: true, avoxVoice: 1}),
]};
doc.songs = {songs: [
  {id: 1, name: 'Tune', tempo: 120, loop: false, patternPreviewLoop: false, patterns: [{id: 1, name: 'P1', tempo: 120, useOwnTempo: false,
    stepCount: 4, tracks: [{id: 1, soundEffectId: 1, channel: 0, notes: [note(0, 60, 32)]},
      {id: 2, soundEffectId: 2, channel: 1, notes: [note(32, 60, 32)]},
      {id: 3, soundEffectId: 3, channel: 1, notes: [note(64, 57, 32, 'HELLO')]}]}], sequence: [{id: 1, patternId: 1, count: 1}]},
], instrumentColors: {}, subdivision: 8, noteLengthUnitsMigrated: true};
const update = chain([
  change('fc'),
  at(5, ['<block type="music_play_song"><field name="SONG">1</field><field name="LOOP">FALSE</field></block>']),
  `<block type="music_note_played"><field name="PICK_BY">name</field><field name="INSTRUMENT">2</field><statement name="DO">${change('zp')}</statement></block>`,
]);
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="v_fc">fc</variable>' +
  '<variable id="v_zp">zp</variable></variables>' +
  `<block type="event_block" x="20" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">${update}</statement></block></xml>`;
fs.writeFileSync(path.join(dir, 'avm_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('wrote avm_7800.vcsgm');
