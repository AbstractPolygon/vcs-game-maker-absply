// usage: node tests/projects/mkoffarea.cjs -> tests/projects/offarea_std_<direction>[_box].vcsgm: the area form of the Playfield offset block on the standard
// kernel (columns 5 to 20 and rows 1 to 8: not whole bytes, so the routine that works the edges out when the game runs), every frame, from
// offset_std_left.vcsgm (mkoffset.cjs: a 4 by 4 block of pixels at columns 0 to 3, rows 2 to 5), with Superchip RAM. _box adds a playfield box test of Player 0 (its bytes
// then hold some of the routine's, see offsetAreaVarPlan in generators/bbasic/background.js). Compare the playfield bytes of two builds with ramwatch.cjs.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const num = (n) => `<value name="NAME"><block type="math_number"><field name="NUM">${n}</field></block></value>`;
const area = (direction) => `<block type="background_offset"><mutation whole="0"></mutation><field name="DIRECTION">${direction}</field>` +
  `<field name="WHOLE">FALSE</field>${num(5).replace('NAME', 'X1')}${num(1).replace('NAME', 'Y1')}${num(20).replace('NAME', 'X2')}${num(8).replace('NAME', 'Y2')}</block>`;
const box = '<block type="collision_check_position"><field name="PLAYER">0</field><field name="FRAMES">1</field><field name="BOXMODE">whole</field><next>';
const directions = ['left', 'right', 'alternate', 'alternate_rl', 'wrap_left', 'wrap_right', 'up', 'down', 'alternate_ud', 'alternate_du'];
const whole = '<block type="background_offset"><mutation whole="1"></mutation><field name="DIRECTION">left</field><field name="WHOLE">TRUE</field></block>';
directions.forEach((direction) => [false, true].forEach((withBox) => {
  if (withBox && !['left', 'down'].includes(direction)) return;
  const doc = yaml.load(fs.readFileSync(path.join(dir, 'offset_std_left.vcsgm'), 'utf8'));
  const name = `offarea_std_${direction}${withBox ? '_box' : ''}`;
  doc.configuration.projectTitle = name;
  // (Superchip RAM: the Draw engine of the pattern and the routine's bytes are more than the 20 variables of the standard kernel with a sideways area.)
  doc.configuration.enableSuperchip = true;
  const xml = doc['blockly-workspace'];
  if (!xml.includes(whole)) throw new Error('no whole offset block');
  doc['blockly-workspace'] = xml.replace(whole, withBox ? `${box}${area(direction)}</next></block>` : area(direction));
  fs.writeFileSync(path.join(dir, `${name}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
  console.log(name);
}));
