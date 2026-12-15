// usage: node tests/projects/mkmus7800.cjs -> tests/projects/mus_7800.vcsgm (from gen_7800.vcsgm's configuration, Console 7800): the music
// blocks of the 7800basic generator (generators/b7800/sound.js). Check it with js7800/ramwatch.cjs: the TIA's sound registers as written
// (tia.c0 ... tia.v1) and the variables below.
// The cards: Lead (type 12, volume 10), Pad (type 12, volume 12, envelope: attack 2, decay 4 to 50%, sustain 2 to 50%, release 4), Arp
// (type 12, volume 8, arpeggio: 8 a step, interval 3, base and alt), Blip (a sound effect: type 4, frequency 16, volume 15, 10 frames).
// The songs, at 120 beats a minute (a step 15 frames): Tune, pattern P1 of 4 steps played twice (one clip, count 2: 120 frames): Lead
// on Ch0, C4 for a step and G4 for a step from step 2; Pad on Ch1, C3 for two steps. Arps: pattern P2 of 2 steps, Arp on Ch0 C4 for
// both.
// Every frame fc goes up by 1, then: at 5 play Tune (no loop); at 20 Blip on Ch0 (the music on Ch0 comes back at its next note, frame 35);
// at 150 play Arps looping; 200 pause; 220 unpause; 250 stop music. Watches: When song has stopped: st = fc; When a note is played by
// Lead: np up by 1; When any sequence chip has finished: cf = fc; while Tune is playing pl up by 1 a frame, while its chip 1 is playing
// cp up by 1 a frame.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (cond, list) => `<block type="controls_if"><value name="IF0">${cond}</value><statement name="DO0">${chain(list)}</statement></block>`;
const at = (frame, list) => ifThen(`<block type="logic_compare"><field name="OP">EQ</field><value name="A">${get('fc')}</value>` +
  `<value name="B">${num(frame)}</value></block>`, list);
const play = (song, loop) => `<block type="music_play_song"><field name="SONG">${song}</field><field name="LOOP">${loop ? 'TRUE' : 'FALSE'}</field></block>`;
const simple = (type) => `<block type="${type}"></block>`;
const watch = (type, fields, list) => `<block type="${type}">${fields}<statement name="DO">${chain(list)}</statement></block>`;
const sfx = (id, channel) => `<block type="soundfx_play"><field name="SOUNDFX">${id}</field><field name="CHANNEL">${channel}</field>` +
  '<field name="LOOP">FALSE</field></block>';

const card = (id, name, settings) => ({id, name, audc: '12', audf: 16, audv: 10, duration: 8, envelope: false, envelopeAttack: 0,
  envelopeDecay: 0, envelopeAttackEnd: 100, envelopeDecayEnd: 100, envelopeReleaseStart: 100, envelopeSustainLength: 32, envelopeRelease: 4,
  arpeggio: false, arpeggioDivision: 8, arpeggioInterval: 3, arpeggioRange: 0, priority: 1, sweep: false, sweepEnd: 31, sweepStep: 1,
  sweepFrames: 1, sweepRepeat: false, sweepWrap: false, dpcSweepEnd: 0, staircase: false, staircaseStep: 2, staircaseFrames: 8,
  pitchEnvelope: false, pitchEnvelopeAmount: 8, pitchEnvelopeAttack: 0, pitchEnvelopeDecay: 8, pitchEnvelopeAttackEnd: 100,
  pitchEnvelopeDecayEnd: 0, pitchEnvelopeSustainLength: 0, pitchEnvelopeReleaseStart: 0, pitchEnvelopeRelease: 0, color: null,
  isInstrument: true, isPercussion: false, isAtariVox: false, avoxEffect: 'M1', avoxBend: 5, avoxVoice: 0, ...settings});
const note = (step, midi, length) => ({step, midi, audf: 0, length});

const doc = yaml.load(fs.readFileSync(path.join(dir, 'gen_7800.vcsgm'), 'utf8'));
doc.configuration.projectTitle = 'Music 7800';
doc['sound-effects'] = {soundEffects: [
  card(1, 'Lead', {}),
  card(2, 'Pad', {audv: 12, envelope: true, envelopeAttack: 2, envelopeDecay: 4, envelopeDecayEnd: 50, envelopeSustainLength: 2,
    envelopeReleaseStart: 50, envelopeRelease: 4}),
  card(3, 'Arp', {audv: 8, arpeggio: true}),
  card(4, 'Blip', {audc: '4', audf: 16, audv: 15, duration: 10, isInstrument: false}),
]};
doc.songs = {songs: [
  {id: 1, name: 'Tune', tempo: 120, loop: false, patternPreviewLoop: false, patterns: [{id: 1, name: 'P1', tempo: 120, useOwnTempo: false,
    stepCount: 4, tracks: [{id: 1, soundEffectId: 1, channel: 0, notes: [note(0, 60, 32), note(64, 67, 32)]},
      {id: 2, soundEffectId: 2, channel: 1, notes: [note(0, 48, 64)]}]}], sequence: [{id: 1, patternId: 1, count: 2}]},
  {id: 2, name: 'Arps', tempo: 120, loop: false, patternPreviewLoop: false, patterns: [{id: 2, name: 'P2', tempo: 120, useOwnTempo: false,
    stepCount: 2, tracks: [{id: 3, soundEffectId: 3, channel: 0, notes: [note(0, 60, 64)]}]}], sequence: [{id: 2, patternId: 2, count: 1}]},
], instrumentColors: {}, subdivision: 8, noteLengthUnitsMigrated: true};
const update = chain([
  change('fc'),
  at(5, [play(1, false)]),
  at(20, [sfx(4, 0)]),
  at(150, [play(2, true)]),
  at(200, [simple('music_pause_song')]),
  at(220, [simple('music_unpause_song')]),
  at(250, [simple('music_stop_song')]),
  watch('music_song_stopped', '', [set('st', get('fc'))]),
  watch('music_note_played', '<field name="PICK_BY">name</field><field name="INSTRUMENT">1</field>', [change('np')]),
  watch('music_sequence_chip_finished', '', [set('cf', get('fc'))]),
  ifThen('<block type="music_song_playing"><field name="SONG">1</field></block>', [change('pl')]),
  ifThen('<block type="music_sequence_chip_playing_current_song"><field name="CHIP_ID">1</field></block>', [change('cp')]),
]);
const vars = ['fc', 'st', 'np', 'cf', 'pl', 'cp'];
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables>' +
  vars.map((name) => `<variable id="v_${name}">${name}</variable>`).join('') + '</variables>' +
  `<block type="event_block" x="20" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">${update}</statement></block></xml>`;
fs.writeFileSync(path.join(dir, 'mus_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('wrote mus_7800.vcsgm');
