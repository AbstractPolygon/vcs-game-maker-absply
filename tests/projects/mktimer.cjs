// usage: node tests/projects/mktimer.cjs [outdir [project.vcsgm ...]] -> timer_<kernel>_<case>.vcsgm in outdir (tests/projects without one): the score layout that is a timer
// (generators/bbasic/score-timer.js, b7800/score-timer.js); kernel std, dpc, pxe, 7800. fc counts the frames of the game (7800: its loops), outs the times the
// timer ran out, tm, ts and tt are the Score timer minutes, seconds and tenths blocks, read every frame.
// - end: the Score tab's layout is the timer; it starts at 0:01.2 counting down; the first time it runs out it is set to 9:58.9 counting up: outs 1 after
//   1.2 seconds, 2 after 2.3 seconds, and it stays at 9:59.9.
// - switch: the layout is one score, 123456. At frame 30 the timer is set from variables to 2:47.5 (the time the picture shows then), at 60 Set score
//   layout to timer, at 90 it counts down, at 120 the score changes by 1, at 150 the timer stops, at 180 the layout is one score again: the score 123457.
// - two: the layout is 3 + 3 digits, 123 and 456, at 60 the timer (0:30.0), at 120 the 3 + 3 digits again; two42 and two51 the
//   same with 4 + 2 and 5 + 1, twobars 3 + 3 with a score bar on each side. (Not on PXE.)
// - all: every layout switched to from every other one, a switch every 10 frames from frame 10 (score 123456, timer 1:23.4); allbars: with a score
//   bar on each side. The order: the ORDER printed by this script. (Not on
//   PXE; nor on DPC+, whose kernel bank has no room for every layout in one game.)
// - parts: 1:01.3 counting down, the three blocks used in conditions and sums, no variables between: one the frames with tenths = 5, other the frames with
//   seconds > 58 and minutes < 1, total minutes * 60 + seconds.
// - pal: the end case, PAL (50 Hz): a tenth of a second is 5 frames, on the 7800 only on a PAL console.
// With projects named after outdir those only, each as timer_with_<name>.vcsgm: the project with one event more, a timer set to 2:47.5 that shows and
// counts down from the start of the game.
// The fonts (the end case, drawn): squish, second (alarmclock with whimsey, switched to at frame 60), custom fonts by hand in the app.
// Built with browser/loadsym.cjs or build7800.cjs; the values by emulator/timerwatch.cjs, the pictures by emulator/framepng.cjs and js7800/framepng.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const outdir = process.argv[2] || __dirname;
fs.mkdirSync(outdir, {recursive: true});
const bases = {std: 'tv_std_score_ntsc.vcsgm', dpc: 'tv_dpc_score_ntsc.vcsgm', pxe: 'tv_pxe_score_ntsc.vcsgm', 7800: 'solid_7800.vcsgm'};
const names = ['fc', 'outs', 'tm', 'ts', 'tt', 'one', 'other', 'total'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const change = (name) => `<block type="math_change">${field(name)}<value name="DELTA">${num(1)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const equal = (a, b) => compare('EQ', a, b);
const both = (a, b) => `<block type="logic_operation"><field name="OP">AND</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const sum = (op, a, b) => `<block type="math_arithmetic"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const timerSet = (m, s, t) => `<block type="score_timer_set"><value name="MIN">${m}</value><value name="SEC">${s}</value><value name="TENTHS">${t}</value></block>`;
const count = (action) => `<block type="score_timer_count"><field name="ACTION">${action}</field></block>`;
const part = (name) => `<block type="score_timer_get"><field name="PART">${name}</field></block>`;
const layout = (name) => `<block type="score_layout_set"><field name="LAYOUT">${name}</field></block>`;
const score = (n) => `<block type="score_set"><value name="VALUE">${num(n)}</value></block>`;
const at = (frame, list) => ifThen(equal(get('fc'), num(frame)), list);
const font = '<block type="score_font_set"><field name="FONT">secondary</field></block>';
const barHealth = (n) => `<block type="score_bar_set_health"><field name="VAR">pfscore1</field><value name="VALUE">${num(n)}</value></block>`;
const barLives = (n) => `<block type="score_bar_set_lives"><field name="VAR">pfscore2</field><value name="VALUE">${num(n)}</value></block>`;
// Every ordered pair of the five layouts once: a walk that starts and ends at 3+3.
const LAYOUTS = ['3+3', '4+2', '5+1', 'normal', 'timer'];
const walk = (() => {
  const left = new Map(LAYOUTS.map((name) => [name, LAYOUTS.filter((other) => other !== name)]));
  const [stack, path] = [[LAYOUTS[0]], []];
  while (stack.length) {
    const next = left.get(stack[stack.length - 1]).shift();
    if (next) stack.push(next);
    else path.unshift(stack.pop());
  }
  return path;
})();
const all = {layout: walk[0], start: [score(123456), timerSet(num(1), num(23), num(4))], update: walk.slice(1).map((name, i) => at(i * 10 + 10, [layout(name)]))};
const read = [set('tm', part('minutes')), set('ts', part('seconds')), set('tt', part('tenths'))];
const end = {layout: 'timer', start: [score(123456), timerSet(num(0), num(1), num(2)), count('down')],
  update: [ifThen('<block type="score_timer_done"></block>', [change('outs'), ifThen(equal(get('outs'), num(1)), [timerSet(num(9), num(58), num(9)), count('up')])])]};
const two = (name, more = []) => ({layout: name, start: [score(123456), timerSet(num(0), num(30), num(0)), ...more], update: [at(60, [layout('timer')]), at(120, [layout(name)])]});
const cases = {
  end,
  switch: {layout: 'normal', start: [score(123456), set('one', num(2)), set('other', num(47)), set('total', num(5))],
    update: [at(30, [timerSet(get('one'), get('other'), get('total'))]), at(60, [layout('timer')]), at(90, [count('down')]),
      at(120, [`<block type="score_change"><value name="DELTA">${num(1)}</value></block>`]), at(150, [count('stop')]), at(180, [layout('normal')])]},
  two: two('3+3'),
  two42: two('4+2'),
  two51: two('5+1'),
  twobars: two('3+3', [barHealth(5), barLives(3)]),
  all,
  allbars: {...all, start: [...all.start, barHealth(5), barLives(3)]},
  parts: {layout: 'timer', start: [timerSet(num(1), num(1), num(3)), count('down')], update: [ifThen(equal(part('tenths'), num(5)), [change('one')]),
    ifThen(both(compare('GT', part('seconds'), num(58)), compare('LT', part('minutes'), num(1))), [change('other')]),
    set('total', sum('ADD', sum('MULTIPLY', part('minutes'), num(60)), part('seconds')))]},
  pal: {...end, config: {tvStandard: 'pal'}},
  squish: {...end, config: {scoreFont: 'SQUISH'}},
  second: {...end, config: {scoreFont: 'alarmclock', secondaryScoreFont: 'whimsey'}, update: [...end.update, at(60, [font])]},
};
const others = process.argv.slice(3);
for (const file of others) {
  const doc = yaml.load(fs.readFileSync(file, 'utf8'));
  doc.configuration = {...doc.configuration, scoreLayout: 'timer', showScore: true};
  doc['blockly-workspace'] = doc['blockly-workspace'].replace(/<\/xml>\s*$/, '<block type="event_block" id="evtimer" x="20" y="3000">' +
    `<field name="EVENT">gameplay_start</field><statement name="DO">${chain([timerSet(num(2), num(47), num(5)), count('down')])}</statement></block></xml>`);
  fs.writeFileSync(path.join(outdir, `timer_with_${path.basename(file)}`), yaml.dump(doc, {lineWidth: -1}));
}
for (const [kernel, base] of others.length ? [] : Object.entries(bases)) {
  for (const [name, test] of Object.entries(cases)) {
    if (kernel === 'dpc' && name.startsWith('all')) continue;
    if (kernel === 'pxe' && (/^(two|all)/.test(name) || name === 'second')) continue;
    const doc = yaml.load(fs.readFileSync(path.join(__dirname, base), 'utf8'));
    doc.configuration = {...doc.configuration, ...(test.config || {}), projectTitle: `Timer ${kernel} ${name}`, scoreLayout: test.layout, showScore: true};
    const event = (id, eventName, list, y) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${eventName}</field>` +
      `<statement name="DO">${chain(list)}</statement></block>`;
    doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
      `<variables>${names.map((variable) => `<variable id="v_${variable}">${variable}</variable>`).join('')}</variables>` +
      event('ev0', 'gameplay_start', test.start, 20) + event('ev1', 'gameplay_update', [change('fc'), ...test.update, ...read], 600) + '</xml>';
    fs.writeFileSync(path.join(outdir, `timer_${kernel}_${name}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
  }
}
console.log(`ok, ORDER ${walk.join(' ')}`);
