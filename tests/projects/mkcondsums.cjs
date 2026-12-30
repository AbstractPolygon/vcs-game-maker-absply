// usage: node tests/projects/mkcondsums.cjs [outdir] -> condsums_<std|dpc|pxe|7800>.vcsgm in outdir (tests/projects without one): conditions joined by
// "and" and "or" with arithmetic in their parts (generators/bbasic/logic.js conditionBranchLines; bB takes no such condition in one if). For fc 1 to 100
// (then the game stops counting) each condition that holds adds 1 to a variable of its name. The values they have to end with are printed; read them
// with emulator/ramwatch.cjs, pxepeek.cjs (PXE) and js7800/ramwatch.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const outdir = process.argv[2] || __dirname;
fs.mkdirSync(outdir, {recursive: true});
const bases = {std: 'tv_std_score_ntsc.vcsgm', dpc: 'tv_dpc_score_ntsc.vcsgm', pxe: 'tv_pxe_score_ntsc.vcsgm', 7800: 'solid_7800.vcsgm'};
const names = ['fc', 'condand', 'condor', 'condmix', 'condnot', 'condelse', 'loops', 'untils', 'turns'];
const field = (name) => `<field name="VAR" id="v_${name}">${name}</field>`;
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const change = (name) => `<block type="math_change">${field(name)}<value name="DELTA">${num(1)}</value></block>`;
const set = (name, n) => `<block type="variables_set">${field(name)}<value name="VALUE">${num(n)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
// An expression: a number, a variable's name, [op, a, b] or ['not', a]. (Its block, and its value for the variables in vars.)
const OPS = {'+': ['math_arithmetic', 'ADD', (a, b) => a + b & 255], '-': ['math_arithmetic', 'MINUS', (a, b) => a - b & 255], '>': ['logic_compare', 'GT', (a, b) => a > b],
  '<': ['logic_compare', 'LT', (a, b) => a < b], 'and': ['logic_operation', 'AND', (a, b) => a && b], 'or': ['logic_operation', 'OR', (a, b) => a || b]};
const blockOf = (e) => {
  if (typeof e === 'number') return num(e);
  if (typeof e === 'string') return `<block type="variables_get">${field(e)}</block>`;
  if (e[0] === 'not') return `<block type="logic_negate"><value name="BOOL">${blockOf(e[1])}</value></block>`;
  return `<block type="${OPS[e[0]][0]}"><field name="OP">${OPS[e[0]][1]}</field><value name="A">${blockOf(e[1])}</value><value name="B">${blockOf(e[2])}</value></block>`;
};
const valueOf = (e, vars) => {
  if (typeof e === 'number') return e;
  if (typeof e === 'string') return vars[e];
  return e[0] === 'not' ? !valueOf(e[1], vars) : OPS[e[0]][2](valueOf(e[1], vars), valueOf(e[2], vars));
};
const conditions = {
  condand: ['and', ['>', ['+', 'fc', 3], 9], ['<', ['-', 'fc', 1], 80]],
  condor: ['or', ['>', ['+', 'fc', 3], 90], ['<', ['-', 'fc', 1], 10]],
  condmix: ['or', ['and', ['>', ['+', 'fc', 3], 50], ['<', 'fc', 60]], ['<', ['-', 'fc', 1], 5]],
  condnot: ['not', ['and', ['>', ['+', 'fc', 3], 50], ['<', ['+', 'fc', 1], 90]]],
};
const ifThen = (condition, list, others) => `<block type="controls_if">${others ? '<mutation else="1"></mutation>' : ''}<value name="IF0">${blockOf(condition)}</value>` +
  `<statement name="DO0">${chain(list)}</statement>${others ? `<statement name="ELSE">${chain(others)}</statement>` : ''}</block>`;
const repeat = (mode, condition, list) => `<block type="controls_whileUntil"><field name="MODE">${mode}</field><value name="BOOL">${blockOf(condition)}</value><statement name="DO">${chain(list)}</statement></block>`;
const whileOn = ['and', ['<', ['+', 'turns', 1], 4], ['<', 'turns', 'fc']];
const untilOn = ['or', ['>', ['+', 'turns', 1], 3], ['>', 'turns', 'fc']];
const body = [change('fc'), ...Object.entries(conditions).map(([name, e]) => ifThen(e, [change(name)])),
  ifThen(conditions.condand, [set('turns', 0)], [change('condelse')]),
  set('turns', 0), repeat('WHILE', whileOn, [change('turns'), change('loops')]), set('turns', 0), repeat('UNTIL', untilOn, [change('turns'), change('untils')])];
const expected = Object.fromEntries(names.map((name) => [name, 0]));
for (let fc = 1; fc <= 100; fc++) {
  expected.fc = fc;
  Object.entries(conditions).forEach(([name, e]) => {
    if (valueOf(e, expected)) expected[name]++;
  });
  if (!valueOf(conditions.condand, expected)) expected.condelse++;
  for (expected.turns = 0; valueOf(whileOn, expected); expected.turns++) expected.loops++;
  for (expected.turns = 0; !valueOf(untilOn, expected); expected.turns++) expected.untils++;
}
for (const [kernel, base] of Object.entries(bases)) {
  const doc = yaml.load(fs.readFileSync(path.join(__dirname, base), 'utf8'));
  doc.configuration = {...doc.configuration, projectTitle: `Condition sums ${kernel}`};
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
    `<variables>${names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('')}</variables>` +
    `<block type="event_block" id="ev1" x="20" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">${ifThen(['<', 'fc', 100], body)}</statement></block></xml>`;
  fs.writeFileSync(path.join(outdir, `condsums_${kernel}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
}
console.log(names.map((name) => `${name} ${expected[name] & 255}`).join(', '));
