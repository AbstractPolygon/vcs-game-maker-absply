// usage: node tests/projects/mkwaitonce.cjs -> tests/projects/waitonce_<std|dpc|pxe>.vcsgm from fire_<kernel>_8_plain.vcsgm: Run once blocks around and
// before Wait frames blocks (generateRunOnceWaitKeep in src/generators/bbasic.js). Gameplay update: a Run once that adds 1 to the score and starts Gravity on
// missile 0 (down, max fall speed 1); a Run once with a Wait 20 frames in it, then 10 added; a Wait 5 frames; 100 added. The score after a few hundred frames:
// the ones 1 and the tens 1 (each Run once ran once, also after the waits), the hundreds going up by 1 every 6 frames (Wait 5 and the pass); missile0y going
// up by 1 every frame, the waits too (the gravity runs in them).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const change = (n) => `<block type="score_change"><value name="DELTA">${num(n)}</value></block>`;
const wait = (n) => `<block type="wait_frames"><value name="FRAMES">${num(n)}</value></block>`;
const gravity = (object) => `<block type="object_gravity"><field name="ACTION">start</field><field name="OBJECT">${object}</field><field name="BOUNCE">4</field>` +
  `<value name="PULL">${num(1)}</value><value name="MAXFALL">${num(1)}</value><value name="ANGLE">${num(128)}</value></block>`;
const chain = (list) => list.reduceRight((next, block) => (next ? block.replace(/<\/block>$/, `<next>${next}</next></block>`) : block), '');
const runOnce = (list) => `<block type="event_run_once"><statement name="DO">${chain(list)}</statement></block>`;
const body = chain([runOnce([change(1), gravity('missile0')]), runOnce([wait(20), change(10)]), wait(5), change(100)]);
[['std', 'fire_std_8_plain'], ['dpc', 'fire_dpc_8_plain'], ['pxe', 'fire_pxe_8_plain']].forEach(([kernel, base]) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, `${base}.vcsgm`), 'utf8'));
  doc.configuration.projectTitle = `Wait and Run once ${kernel}`;
  doc.configuration.showScore = true;
  doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml"><block type="event_block" id="ev1" x="20" y="20"><field name="EVENT">gameplay_update</field>' +
    `<statement name="DO">${body}</statement></block></xml>`;
  fs.writeFileSync(path.join(dir, `waitonce_${kernel}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
