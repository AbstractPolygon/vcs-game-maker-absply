// usage: node tests/projects/mkterrfull.cjs [count] -> tests/projects/terrfull_stdsc.vcsgm from terrqueue_stdsc.vcsgm: the same terrain and fill, and
// count (default 40) more variables, each one added to every frame (gameplay_update), so the variables do not fit with the queue's three records. The
// build keeps fewer records (pfDrawRecordCut in generators/bbasic.js) until they fit: one record, as std without Superchip has, so the fill finishes the
// terrain at once. picsame.cjs against terrqueue_std: the same final picture.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const count = Number(process.argv[2] || 40);
const doc = yaml.load(fs.readFileSync(path.join(dir, 'terrqueue_stdsc.vcsgm'), 'utf8'));
doc.configuration.projectTitle = 'Terrain queue with the variables full';
// (PFRES=32: the playfield in the Superchip RAM, as in a project whose queue records are variables of the pool.)
if (process.env.PFRES) doc.configuration.pfres = Number(process.env.PFRES);
const out = process.env.OUTNAME || 'terrfull_stdsc';
const names = Array.from({length: count}, (_, i) => `extra${i}`);
const change = (name) => `<block type="math_change"><field name="VAR" id="v_${name}">${name}</field><value name="DELTA"><shadow type="math_number">` +
  '<field name="NUM">1</field></shadow></value></block>';
const chain = names.map(change).reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const every = `<block type="event_block" x="600" y="20"><field name="EVENT">gameplay_update</field><statement name="DO">${chain}</statement></block>`;
let xml = doc['blockly-workspace'];
const vars = names.map((name) => `<variable id="v_${name}">${name}</variable>`).join('');
xml = /<variables>/.test(xml) ? xml.replace('<variables>', `<variables>${vars}`) : xml.replace(/(<xml[^>]*>)/, `$1<variables>${vars}</variables>`);
doc['blockly-workspace'] = xml.replace(/<\/xml>$/, `${every}</xml>`);
fs.writeFileSync(path.join(dir, `${out}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
console.log('ok');
