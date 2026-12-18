// usage: node tests/projects/mkpause7800.cjs -> tests/projects/pauseon_7800.vcsgm and pauseoff_7800.vcsgm (from bg_7800.vcsgm): the
// Options tab's "Pause button pauses the game" on the second console (asked 2026-12-17). Gameplay update counts the frames in fc and,
// while the Console switch block's Pause is true, in p. pauseon (the default, 7800basic's built-in pause): a press of Pause stops fc
// until the next press, p counts only the press's first frame (then the pause takes the button). pauseoff (set pauseroutine off): fc goes on, p counts the frames held.
// Read fc and p (p2 in the program: p is a name 7800basic keeps) with js7800/ramwatch.cjs, e.g.
// INPUT=20:pause:down,24:pause:up,60:pause:down,64:pause:up.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['fc', 'p'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const pause = '<block type="input_console_switch_get"><field name="SWITCH">switchpause</field><field name="MODE">HELD</field></block>';
const event = (eventId, name, list, y) => `<block type="event_block" id="${eventId}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
const doc = yaml.load(fs.readFileSync(path.join(dir, 'bg_7800.vcsgm'), 'utf8'));
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev1', 'gameplay_update', [change('fc'), ifThen(pause, [change('p')])], 20) + '</xml>';
[['pauseon', true], ['pauseoff', false]].forEach(([name, on]) => {
  doc.configuration.pausesGame7800 = on;
  doc.configuration.projectTitle = `Pause ${on ? 'on' : 'off'} 7800`;
  fs.writeFileSync(path.join(dir, `${name}_7800.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('wrote pauseon_7800.vcsgm and pauseoff_7800.vcsgm');
