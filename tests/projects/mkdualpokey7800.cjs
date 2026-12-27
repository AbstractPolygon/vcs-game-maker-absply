// usage: node tests/projects/mkdualpokey7800.cjs -> tests/projects/dualpokey_7800.vcsgm, dualpokeyfix_7800.vcsgm (from gen_7800.vcsgm's
// configuration, Console 7800, the POKEY sound and Dual POKEY options on): the second POKEY's channels (6 to 9, POKEY 5 to 8, at $440) in the
// second console's generator (generators/b7800/sound.js), asked 2026-12-23. Check them with js7800/ramwatch.cjs: pk1.N and pk2.N are the
// first and the second POKEY's registers as last written (the bundled emulator has the second POKEY when the .a78 header has pokey@440).
// The cards: Lead (a pure tone; its chip note A4, 440 Hz), Blip (a sound effect: a pure tone at A5, 880 Hz, volume 15, 20 frames).
// The song Tune (120 beats a minute, a step 15 frames), pattern P1 of 4 steps: Lead on POKEY 1 (channel 2) and Lead on POKEY 5 (channel 6),
// each A4 for all 4 steps (60 frames). Every frame fc goes up by 1: at 5 play Tune; at 100 Blip on POKEY 8 (channel 9).
// dualpokeyfix_7800: the same with POKEY always at $450 (pokeyFixed7800: set pokeysupport $450, no detection).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (cond, list) => `<block type="controls_if"><value name="IF0">${cond}</value><statement name="DO0">${chain(list)}</statement></block>`;
const at = (frame, list) => ifThen(`<block type="logic_compare"><field name="OP">EQ</field><value name="A">${get('fc')}</value>` +
  `<value name="B">${num(frame)}</value></block>`, list);
const play = (song) => `<block type="music_play_song"><field name="SONG">${song}</field><field name="LOOP">FALSE</field></block>`;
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

const cards = [
  card(1, 'Lead', {pokeyWave: 0xA0}),
  card(2, 'Blip', {audc: '4', audf: 16, audv: 15, duration: 20, isInstrument: false, pokeyWave: 0xA0, dpcFrequency: 880, dpcShape: 'square'}),
];
const songs = {songs: [{id: 1, name: 'Tune', tempo: 120, loop: false, patternPreviewLoop: false, patterns: [{id: 1, name: 'P1', tempo: 120,
  useOwnTempo: false, stepCount: 4, tracks: [
    {id: 1, soundEffectId: 1, channel: 2, notes: [note(0, 69, 128)]},
    {id: 2, soundEffectId: 1, channel: 6, notes: [note(0, 69, 128)]},
  ]}], sequence: [{id: 1, patternId: 1, count: 1}]}], instrumentColors: {}, subdivision: 8, noteLengthUnitsMigrated: true};

const write = (file, title, fixed) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, 'gen_7800.vcsgm'), 'utf8'));
  doc.configuration.projectTitle = title;
  doc.configuration.pokeySound = true;
  doc.configuration.dualPokey7800 = true;
  doc.configuration.pokeyFixed7800 = fixed;
  doc['sound-effects'] = {soundEffects: cards};
  doc.songs = songs;
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="v_fc">fc</variable></variables>' +
    `<block type="event_block" x="20" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">${chain([change('fc'),
      at(5, [play(1)]), at(100, [sfx(2, 9)])])}</statement></block></xml>`;
  fs.writeFileSync(path.join(dir, file), yaml.dump(doc, {lineWidth: -1}));
  console.log('wrote', file);
};

write('dualpokey_7800.vcsgm', 'Dual POKEY 7800', false);
write('dualpokeyfix_7800.vcsgm', 'Dual POKEY fixed 7800', true);
