// usage: node tests/projects/mkgen7800.cjs -> tests/projects/gen_7800.vcsgm (from tv_dpc_score_ntsc.vcsgm's configuration, Console 7800): the
// blocks of the 7800basic generator (generators/b7800.js) that the other generic projects leave out. Read by symbol with js7800/ramwatch.cjs.
// At the start of the game:
//   functions: f1 = addup(10, 20) (arguments 1 + 2 + 3): 33; f2 = twice(addup(1, 2)) (a call in an argument): 12; f3 = outer(5)
//   (addup(argument 1, argument 1) + argument 1: a function calling one, its argument kept): 18 (the calls come before the Functions
//   in the XML: before 2026-12-13 a Call function block loaded that way went to the first Function);
//   a subroutine called twice adding 1 to s1: 2; a Go to label over "bad = 99" to a label setting ok to 1: bad 0, ok 1;
//   a Repeat 5 times adding 2 to rp: 10; math: m1 = 17 mod 5: 2, m2 = 7 * 6: 42, m3 = 200 / 8: 25, m4 = x * 3 (x 9): 27, m5 = x mod 4 (a mask): 1, m6 = x mod 5
//   (7800basic's // and temp1): 4, m7 = (x + 8) mod 7: 3;
//   data tables Tab (5 10 200 160) and Two (7 8 9): d1 = Tab item 2: 200, d2 = size of Tab: 4, d3 and d4 = bits 0 and 1 (the leftmost
//   first) of Tab item 3 (%10100000): 1 0, d5 = item 1 of the table whose id is in tid (Two): 8, d6 = size of that table: 3, d7 = item 0
//   of the table with Tab's id as a number: 5;
//   nibbles: nb's last 4 bits set to 9, then its first 4 to 5: nb 149, n1 (last) 9, n2 (first) 5; bits: bit 3 then bit 0 of bt set: bt 9,
//   bk = bit 3 of bt: 1; If x > 100 else: ie 2; cn1 = 200 constrained to 10 to 50: 50, cn2 = x constrained so: 10; ab = abs(0 - 5): 5.
// Every frame of the game: rb = random between 10 and 12 (bad2 counts the ones out of range: stays 0; c10 and c12 count 10s and 12s);
// tp, hd, rl and dt count the frames Fire is tapped, held 10 frames or more, released and double-tapped (20 frames); f2c the frames Fire 2
// is down; up the frames the joystick is up; rs the presses of Reset (was just switched on); Select (is on) goes to the Game over state,
// whose start sets go to 1; dir = the 8-way direction of the joystick; ev and od count the even and odd frames; en counts Every 16 frames
// (offset 3). With INPUT=30:fire:down,45:fire:up,60:fire:down,62:fire:up,66:fire:down,68:fire:up,80:fire2:down,85:fire2:up,90:up:down,93:up:up,
// 100:reset:down,110:reset:up,140:up:down,140:right:down,145:right:up,145:up:up,200:select:down: tp 3, rl 3, dt 1, hd 6 (frames 10 to 15 of the
// first press), f2c 5, up 8 (the up-right press too), rs 1, dir 1 (up-right) at frames 141 to 145 and 255 (none) around them, ev and od
// a frame apart, en up by 1 every 16 frames, go 0 before frame 200 and 1 after (with no Game over update blocks the game starts again, as
// on the 2600, so the counts go on; with Select held it goes round every frame, s1 up by 2 each time).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const names = ['f1', 'f2', 'f3', 's1', 'bad', 'ok', 'rp', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'x', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'tid',
  'rb', 'bad2', 'c10', 'c12', 'tp', 'hd', 'rl', 'dt', 'f2c', 'up', 'rs', 'go', 'nb', 'n1', 'n2', 'bt', 'bk', 'ie', 'cn1', 'cn2', 'ab', 'dir', 'ev', 'od', 'en'];
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const get = (name) => `<block type="variables_get">${field(name)}</block>`;
const set = (name, value) => `<block type="variables_set">${field(name)}<value name="VALUE">${value}</value></block>`;
const change = (name, by = 1) => `<block type="math_change">${field(name)}<value name="DELTA">${num(by)}</value></block>`;
const arith = (op, a, b) => `<block type="math_arithmetic"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const modulo = (a, b) => `<block type="math_modulo"><value name="DIVIDEND">${a}</value><value name="DIVISOR">${b}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const ifThen = (condition, list) => `<block type="controls_if"><value name="IF0">${condition}</value><statement name="DO0">${chain(list)}</statement></block>`;
const compare = (op, a, b) => `<block type="logic_compare"><field name="OP">${op}</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const or = (a, b) => `<block type="logic_operation"><field name="OP">OR</field><value name="A">${a}</value><value name="B">${b}</value></block>`;
const call = (fn, args) => `<block type="function_call"><field name="NAME">${fn}</field>${args.map((arg, i) => `<value name="ARG${i + 1}">${arg}</value>`).join('')}</block>`;
const param = (index) => `<block type="function_param_get"><field name="INDEX">${index}</field></block>`;
const ret = (value) => `<block type="function_return"><value name="VALUE">${value}</value></block>`;
const defineFunction = (fn, body, y) => `<block type="function_define" x="700" y="${y}"><field name="NAME">${fn}</field><statement name="DO">${chain(body)}</statement></block>`;
const element = (table, index) => `<block type="data_get_element"><field name="TABLE">${table}</field><value name="INDEX">${num(index)}</value></block>`;
const elementById = (id, index) => `<block type="data_get_element"><mutation pick="id"></mutation><field name="PICK_BY">id</field>` +
  `<value name="TABLE_ID">${id}</value><value name="INDEX">${num(index)}</value></block>`;
const size = (table) => `<block type="data_table_size"><field name="TABLE">${table}</field></block>`;
const sizeById = (id) => `<block type="data_table_size"><mutation pick="id"></mutation><field name="PICK_BY">id</field><value name="TABLE_ID">${id}</value></block>`;
const bit = (table, index, which) => `<block type="data_get_bit"><field name="TABLE">${table}</field><field name="BIT">${which}</field>` +
  `<value name="INDEX">${num(index)}</value></block>`;
const fire = (mode) => `<block type="input_joystick_fire_pattern"><field name="JOYSTICK">0</field><field name="MODE">${mode}</field><field name="FRAMES">${mode === 'HOLD' ? 10 : 20}</field></block>`;
const joy = (what) => `<block type="input_joystick_get"><field name="JOYSTICK">0</field><field name="VAR">joy0${what}</field></block>`;
// (The bit blocks' dropdown holds the variable's id.)
const byId = (name) => `<field name="VAR">v_${name}</field>`;
const nibbleSet = (name, half, n) => `<block type="nibble_set">${byId(name)}<field name="HALF">${half}</field><value name="VALUE">${num(n)}</value></block>`;
const nibbleGet = (name, half) => `<block type="nibble_get">${byId(name)}<field name="HALF">${half}</field></block>`;
const bitSet = (name, which) => `<block type="bit_set">${byId(name)}<field name="BIT">${which}</field><value name="VALUE">${num(1)}</value></block>`;
const bitGet = (name, which) => `<block type="bit_get">${byId(name)}<field name="BIT">${which}</field></block>`;
const ifElse = (condition, yes, no) => `<block type="controls_if"><mutation else="1"></mutation><value name="IF0">${condition}</value>` +
  `<statement name="DO0">${chain(yes)}</statement><statement name="ELSE">${chain(no)}</statement></block>`;
const constrain = (v, low, high) => `<block type="math_constrain"><value name="VALUE">${v}</value><value name="LOW">${num(low)}</value>` +
  `<value name="HIGH">${num(high)}</value></block>`;
const consoleSwitch = (which, mode) => `<block type="input_console_switch_get"><field name="SWITCH">${which}</field><field name="MODE">${mode}</field></block>`;

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
const tables = doc['data-tables'].dataTables;
const tab = Math.max(...tables.map((table) => table.id)) + 1;
const two = tab + 1;
const table = (id, name, values) => ({id, name, values, valueFormats: values.map(() => 'dec'), valueNotes: [], triggerNames: [], triggerCalls: [],
  pointNames: [], columns: 8});
tables.push(table(tab, 'Tab', [5, 10, 200, 160]), table(two, 'Two', [7, 8, 9]));

const start = [
  set('f1', call('addup', [num(10), num(20)])),
  set('f2', call('twice', [call('addup', [num(1), num(2)])])),
  set('f3', call('outer', [num(5)])),
  '<block type="subroutine_call"><field name="NAME">bump</field></block>', '<block type="subroutine_call"><field name="NAME">bump</field></block>',
  // (Go to label ends a stack: it goes in an If that is always true.)
  ifThen('<block type="logic_boolean"><field name="BOOL">TRUE</field></block>', ['<block type="label_goto"><field name="NAME">skip</field></block>']),
  set('bad', num(99)),
  `<block type="label_define"><field name="NAME">skip</field><statement name="DO">${set('ok', num(1))}</statement></block>`,
  `<block type="controls_repeat_ext"><value name="TIMES">${num(5)}</value><statement name="DO">${change('rp', 2)}</statement></block>`,
  set('m1', modulo(num(17), num(5))), set('m2', arith('MULTIPLY', num(7), num(6))), set('m3', arith('DIVIDE', num(200), num(8))),
  set('x', num(9)), set('m4', arith('MULTIPLY', get('x'), num(3))),
  set('m5', modulo(get('x'), num(4))), set('m6', modulo(get('x'), num(5))), set('m7', modulo(arith('ADD', get('x'), num(8)), num(7))),
  set('d1', element(tab, 2)), set('d2', size(tab)), set('d3', bit(tab, 3, 0)), set('d4', bit(tab, 3, 1)),
  set('tid', num(two)), set('d5', elementById(get('tid'), 1)), set('d6', sizeById(get('tid'))), set('d7', elementById(num(tab), 0)),
  set('nb', num(0)), nibbleSet('nb', 'LAST', 9), nibbleSet('nb', 'FIRST', 5), set('n1', nibbleGet('nb', 'LAST')), set('n2', nibbleGet('nb', 'FIRST')),
  set('bt', num(0)), bitSet('bt', 3), bitSet('bt', 0), set('bk', bitGet('bt', 3)),
  ifElse(compare('GT', get('x'), num(100)), [set('ie', num(1))], [set('ie', num(2))]),
  set('cn1', constrain(num(200), 10, 50)), set('cn2', constrain(get('x'), 10, 50)),
  `<block type="math_abs_set">${field('ab')}<value name="VALUE">${arith('MINUS', num(0), num(5))}</value></block>`,
];
const update = [
  set('rb', `<block type="random_between_get"><value name="MIN">${num(10)}</value><value name="MAX">${num(12)}</value></block>`),
  ifThen(or(compare('LT', get('rb'), num(10)), compare('GT', get('rb'), num(12))), [change('bad2')]),
  ifThen(compare('EQ', get('rb'), num(10)), [change('c10')]), ifThen(compare('EQ', get('rb'), num(12)), [change('c12')]),
  ifThen(fire('TAP'), [change('tp')]), ifThen(fire('HOLD'), [change('hd')]), ifThen(fire('RELEASED'), [change('rl')]),
  ifThen(fire('DOUBLE_TAP'), [change('dt')]), ifThen(joy('fire2'), [change('f2c')]), ifThen(joy('up'), [change('up')]),
  ifThen(consoleSwitch('switchreset', 'ONCE'), [change('rs')]),
  set('dir', '<block type="input_joystick_direction8"><field name="JOYSTICK">0</field></block>'),
  `<block type="event_frame_even_odd"><statement name="DO_EVEN">${change('ev')}</statement><statement name="DO_ODD">${change('od')}</statement></block>`,
  `<block type="event_frame_every_n"><field name="MASK">15</field><field name="DELTA">3</field><statement name="DO">${change('en')}</statement></block>`,
  ifThen(consoleSwitch('switchselect', 'HELD'), ['<block type="event_change_state"><field name="STATE">gameover</field></block>']),
];
const event = (id, name, list, y) => `<block type="event_block" id="${id}" x="20" y="${y}"><field name="EVENT">${name}</field>` +
  `<statement name="DO">${chain(list)}</statement></block>`;
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
  event('ev0', 'gameplay_start', start, 20) + event('ev1', 'gameplay_update', update, 900) + event('ev2', 'gameover_start', [set('go', num(1))], 1600) +
  defineFunction('addup', [ret(arith('ADD', arith('ADD', param(1), param(2)), num(3)))], 20) +
  defineFunction('twice', [ret(arith('MULTIPLY', param(1), num(2)))], 200) +
  defineFunction('outer', [ret(arith('ADD', call('addup', [param(1), param(1)]), param(1)))], 380) +
  `<block type="subroutine_define" x="700" y="560"><field name="NAME">bump</field><statement name="DO">${change('s1')}</statement></block>` +
  '</xml>';
doc.configuration.projectTitle = 'Generator 7800';
doc.configuration.console = '7800';
fs.writeFileSync(path.join(dir, 'gen_7800.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
