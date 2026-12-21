// usage: node tests/projects/mkpokey7800.cjs -> tests/projects/pokey_7800.vcsgm, pokeyA_7800.vcsgm, pokeyB_7800.vcsgm, pokeyrough_7800.vcsgm,
// pokeybuzzy_7800.vcsgm (from
// gen_7800.vcsgm's configuration, Console 7800, the POKEY sound option on): POKEY's channels (2 to 5) in the second console's generator
// (generators/b7800/sound.js). Check them with js7800/pokeyaudio.cjs (the pitch of the sound) and js7800/ramwatch.cjs (pokeydetected,
// the variables below).
// The cards: Lead (type 12, the TIA's C5; on POKEY a pure tone at A4, 440 Hz, as its chip note), Pad (type 12, volume 12, envelope: attack 2,
// decay 4 to 50%, sustain 2 to 50%, release 4), Hat (percussion, type 8), Blip (a sound effect: on POKEY a pure tone at A5, 880 Hz, volume 15,
// 20 frames, the TIA's type 4, frequency 16).
// pokey_7800: the song Tune at 120 beats a minute (a step 15 frames), pattern P1 of 4 steps looping: Lead on POKEY 1 (C5 for two steps, G4
// for two), Pad on POKEY 2 (C4, all four), Hat on POKEY 3 (a hit at each step), Lead on the TIA's Ch0 (E4 for all four). Every frame fc
// goes up by 1: at 5 play Tune looping; at 100 Blip on POKEY 4; at 200 Stop sound on POKEY 4 and stop music.
// pokeyA_7800: only POKEY 1 plays Lead's A4 (440 Hz) for 4 steps, from frame 5 (one note: 60 frames); pokeyB_7800: only Blip on POKEY 4 at
// frame 5 (880 Hz, 20 frames).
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
const play = (song, loop) => `<block type="music_play_song"><field name="SONG">${song}</field><field name="LOOP">${loop ? 'TRUE' : 'FALSE'}</field></block>`;
const simple = (type) => `<block type="${type}"></block>`;
const sfx = (id, channel) => `<block type="soundfx_play"><field name="SOUNDFX">${id}</field><field name="CHANNEL">${channel}</field>` +
  '<field name="LOOP">FALSE</field></block>';
const stop = (channel) => `<block type="soundfx_stop"><field name="CHANNEL">${channel}</field></block>`;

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
  card(2, 'Pad', {audv: 12, envelope: true, envelopeAttack: 2, envelopeDecay: 4, envelopeDecayEnd: 50, envelopeSustainLength: 2,
    envelopeReleaseStart: 50, envelopeRelease: 4}),
  card(3, 'Hat', {audc: '8', audf: 2, audv: 6, duration: 4, isPercussion: true}),
  card(4, 'Blip', {audc: '4', audf: 16, audv: 15, duration: 20, isInstrument: false, pokeyWave: 0xA0, dpcFrequency: 880, dpcShape: 'square'}),
];
const songOf = (tracks) => ({songs: [{id: 1, name: 'Tune', tempo: 120, loop: false, patternPreviewLoop: false, patterns: [{id: 1, name: 'P1',
  tempo: 120, useOwnTempo: false, stepCount: 4, tracks}], sequence: [{id: 1, patternId: 1, count: 1}]}], instrumentColors: {}, subdivision: 8,
noteLengthUnitsMigrated: true});

const write = (file, title, songs, list, soundEffects = cards) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, 'gen_7800.vcsgm'), 'utf8'));
  doc.configuration.projectTitle = title;
  doc.configuration.pokeySound = true;
  doc['sound-effects'] = {soundEffects};
  doc.songs = songs;
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="v_fc">fc</variable></variables>' +
    `<block type="event_block" x="20" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">${chain([change('fc'), ...list])}` +
    '</statement></block></xml>';
  fs.writeFileSync(path.join(dir, file), yaml.dump(doc, {lineWidth: -1}));
  console.log('wrote', file);
};

write('pokey_7800.vcsgm', 'POKEY 7800', songOf([
  {id: 1, soundEffectId: 1, channel: 2, notes: [note(0, 72, 64), note(64, 67, 64)]},
  {id: 2, soundEffectId: 2, channel: 3, notes: [note(0, 60, 128)]},
  {id: 3, soundEffectId: 3, channel: 4, notes: [note(0, 'hit', 8), note(32, 'hit', 8), note(64, 'hit', 8), note(96, 'hit', 8)]},
  {id: 4, soundEffectId: 1, channel: 0, notes: [note(0, 64, 128)]},
]), [at(5, [play(1, true)]), at(100, [sfx(4, 5)]), at(200, [stop(5), simple('music_stop_song')])]);
write('pokeyA_7800.vcsgm', 'POKEY A 7800', songOf([{id: 1, soundEffectId: 1, channel: 2, notes: [note(0, 69, 128)]}]),
    [at(5, [play(1, false)])]);
write('pokeyB_7800.vcsgm', 'POKEY B 7800', songOf([]), [at(5, [sfx(4, 5)])]);
// The same with Blip as two of the waveforms whose pitch the build works out apart from the tone's, 120 frames, for js7800/pokeypreview.cjs:
// Rough (5-bit) at 220 Hz, and Buzzy (4-bit) at 284.1 Hz, where the nearest AUDF (14) is silent on the chip.
const blipAs = (settings) => cards.map((c) => (c.name === 'Blip' ? {...c, duration: 120, ...settings} : c));
write('pokeyrough_7800.vcsgm', 'POKEY rough 7800', songOf([]), [at(5, [sfx(4, 5)])], blipAs({pokeyWave: 0x20, dpcFrequency: 220}));
write('pokeybuzzy_7800.vcsgm', 'POKEY buzzy 7800', songOf([]), [at(5, [sfx(4, 5)])], blipAs({pokeyWave: 0xC0, dpcFrequency: 284.1}));
