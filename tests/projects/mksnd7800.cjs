// usage: node tests/projects/mksnd7800.cjs -> tests/projects/snd_7800.vcsgm (from gen_7800.vcsgm's configuration, Console 7800): the sound
// effect blocks of the 7800basic generator (generators/b7800/sound.js). Check it with js7800/ramwatch.cjs: the TIA's sound registers
// as written ($15 AUDC0, $16 AUDC1, $17 AUDF0, $18 AUDF1, $19 AUDV0, $1A AUDV1) and fc, the frame counter.
// The cards: Blip (type 4, frequency 16, volume 15, 5 frames), Env (type 12, frequency 9, volume 12, 20 frames, envelope: attack 2, decay
// 4 to 50%, sustain 2 to 50%, release 4: the Sound tab's steps), Sweep (type 4, 14 frames from frequency 5 to 10, a step every 2 frames), Hum (type 8,
// frequency 3, volume 6, 4 frames).
// Every frame fc goes up by 1, then: at 10 Blip on Ch0; 30 Env on Ch1; 60 Sweep on Ch0; 90 Hum on Ch1 looping; 110 stop Ch1; 120 Play
// sound type 12, frequency 20, volume 9, duration 0 (held) on Ch0; 130 max volume 5; 140 Blip on Ch1.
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
const play = (id, channel, loop = false) => `<block type="soundfx_play"><field name="SOUNDFX">${id}</field><field name="CHANNEL">${channel}</field>` +
  `<field name="LOOP">${loop ? 'TRUE' : 'FALSE'}</field></block>`;
const stop = (channel) => `<block type="soundfx_stop"><field name="CHANNEL">${channel}</field></block>`;
const simple = (audc, audf, audv, duration, channel) => `<block type="simple_sound_set"><field name="AUDC">${audc}</field>` +
  `<field name="AUDF">${audf}</field><field name="AUDV">${audv}</field><field name="DURATION">${duration}</field>` +
  `<field name="CHANNEL">${channel}</field><field name="LOOP">FALSE</field></block>`;
const maxVolume = (n) => `<block type="soundfx_max_volume"><value name="VALUE">${num(n)}</value></block>`;

const card = (id, name, settings) => ({id, name, audc: '4', audf: 16, audv: 15, duration: 5, envelope: false, envelopeAttack: 0,
  envelopeDecay: 0, envelopeAttackEnd: 100, envelopeDecayEnd: 100, envelopeReleaseStart: 100, envelopeSustainLength: 32, envelopeRelease: 4,
  arpeggio: false, arpeggioDivision: 8, arpeggioInterval: 3, arpeggioRange: 0, priority: 1, sweep: false, sweepEnd: 31, sweepStep: 1,
  sweepFrames: 1, sweepRepeat: false, sweepWrap: false, dpcSweepEnd: 0, staircase: false, staircaseStep: 2, staircaseFrames: 8,
  pitchEnvelope: false, pitchEnvelopeAmount: 8, pitchEnvelopeAttack: 0, pitchEnvelopeDecay: 8, pitchEnvelopeAttackEnd: 100,
  pitchEnvelopeDecayEnd: 0, pitchEnvelopeSustainLength: 0, pitchEnvelopeReleaseStart: 0, pitchEnvelopeRelease: 0, color: null,
  isInstrument: false, isPercussion: false, isAtariVox: false, avoxEffect: 'M1', avoxBend: 5, avoxVoice: 0, ...settings});

const doc = yaml.load(fs.readFileSync(path.join(dir, 'gen_7800.vcsgm'), 'utf8'));
doc.configuration.projectTitle = 'Sound 7800';
doc['sound-effects'] = {soundEffects: [
  card(1, 'Blip', {}),
  card(2, 'Env', {audc: '12', audf: 9, audv: 12, duration: 20, envelope: true, envelopeAttack: 2, envelopeDecay: 4, envelopeDecayEnd: 50,
    envelopeSustainLength: 2, envelopeReleaseStart: 50, envelopeRelease: 4}),
  card(3, 'Sweep', {audf: 5, duration: 14, sweep: true, sweepEnd: 10, sweepStep: 1, sweepFrames: 2}),
  card(4, 'Hum', {audc: '8', audf: 3, audv: 6, duration: 4}),
]};
const update = chain([
  change('fc'),
  at(10, [play(1, 0)]),
  at(30, [play(2, 1)]),
  at(60, [play(3, 0)]),
  at(90, [play(4, 1, true)]),
  at(110, [stop(1)]),
  at(120, [simple(12, 20, 9, 0, 0)]),
  at(130, [maxVolume(5)]),
  at(140, [play(1, 1)]),
]);
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><variables><variable id="v_fc">fc</variable></variables>' +
  `<block type="event_block" x="20" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">${update}</statement></block></xml>`;
fs.writeFileSync(path.join(dir, 'snd_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('wrote snd_7800.vcsgm');
