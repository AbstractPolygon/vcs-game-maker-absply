// usage: node tests/projects/mkvox7800.cjs -> tests/projects/vox_7800.vcsgm (from gen_7800.vcsgm's configuration, Console 7800, AtariVox
// on): the AtariVox blocks of the 7800basic generator (generators/b7800/speech.js). Check it with js7800/ramwatch.cjs: speech_addr (the
// byte 7800basic's driver sends next, one a frame), _avoxQ1 and _avoxQ2 (the queue), score0 to score0+2 and the variables below; with
// AVOX=1 an AtariVox is plugged in (the memory answers, and the bytes the speech chip got are printed), without it the memory does not
// answer. A job of the memory takes some frames (the bus is driven a bit at a time), so fc can stay the same for a few frames.
// Every frame fc goes up by 1 and bz is 1 while a phrase is being sent or waits, then: at 10 say "HE EH LE OWWW" now; 12 say the number
// 123 after it; 60 say "OW" now (cuts what is being sent); 100 is there a memory (ck, 0); 101 save 42 in slot 3 of file 0; 102 ld = 77,
// then load slot 3 into ld (42 with the memory, 77 without); 105 score 1234; 110 clear the high scores, 111 add the score to them (hp: 1
// with the memory, 0 without); 120 stop the speech; 130 score 0; 131 put place 1 in the score (1234 with the memory).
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
const at = (frame, list) => `<block type="controls_if"><value name="IF0"><block type="logic_compare"><field name="OP">EQ</field>` +
  `<value name="A">${get('fc')}</value><value name="B">${num(frame)}</value></block></value><statement name="DO0">${chain(list)}</statement></block>`;
const say = (text, mode) => `<block type="speech_say"><field name="TEXT">${text}</field><field name="VOICE">0</field>` +
  `<field name="MODE">${mode}</field></block>`;
const sayNumber = (n, mode) => `<block type="speech_say_number"><value name="VALUE">${num(n)}</value><field name="MODE">${mode}</field></block>`;
const scoreSet = (value) => `<block type="score_set"><value name="VALUE">${value}</value></block>`;
const busy = `<block type="controls_if"><mutation else="1"></mutation><value name="IF0"><block type="speech_busy"></block></value>` +
  `<statement name="DO0">${set('bz', num(1))}</statement><statement name="ELSE">${set('bz', num(0))}</statement></block>`;

const doc = yaml.load(fs.readFileSync(path.join(dir, 'gen_7800.vcsgm'), 'utf8'));
doc.configuration.projectTitle = 'AtariVox 7800';
doc.configuration.enableAtariVox = true;
const update = chain([
  change('fc'),
  busy,
  at(10, [say('HE EH LE OWWW', 'now')]),
  at(12, [sayNumber(123, 'after')]),
  at(60, [say('OW', 'now')]),
  at(100, [`<block type="avox_memory_check">${field('ck')}</block>`]),
  at(101, [`<block type="avox_memory_save"><value name="VALUE">${num(42)}</value><value name="SLOT">${num(3)}</value>` +
    `<value name="FILE">${num(0)}</value></block>`]),
  at(102, [set('ld', num(77)), `<block type="avox_memory_load"><value name="SLOT">${num(3)}</value><value name="FILE">${num(0)}</value>` +
    `${field('ld')}</block>`]),
  at(105, [scoreSet(num(1234))]),
  at(110, ['<block type="avox_highscore_clear"></block>']),
  at(111, [`<block type="avox_highscore_add">${field('hp')}</block>`]),
  at(120, ['<block type="speech_stop"></block>']),
  at(130, [scoreSet(num(0))]),
  at(131, [`<block type="avox_highscore_get"><value name="PLACE">${num(1)}</value></block>`]),
]);
const vars = ['fc', 'bz', 'ck', 'ld', 'hp'].map((name) => `<variable id="v_${name}">${name}</variable>`).join('');
doc['blockly-workspace'] = `<xml xmlns="https://developers.google.com/blockly/xml"><variables>${vars}</variables>` +
  `<block type="event_block" x="20" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">${update}</statement></block></xml>`;
fs.writeFileSync(path.join(dir, 'vox_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('wrote vox_7800.vcsgm');
