// usage: node tests/projects/mkdebugcolor7800.cjs -> tests/projects/debugcolor_on_7800.vcsgm and debugcolor_off_7800.vcsgm (from sprites32_7800.vcsgm, 32 sprites: the frame's work runs into the screen):
// the Options tab's Show frame time (7800basic's set debug color) on and off. With it on, tests/js7800/framepng.cjs shows red (#a90000, the
// background while a plot waits for the screen to be drawn): frames 120 and 121 nearly all red, 122 a few lines at the bottom; with it off, none.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
[true, false].forEach((on) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, 'sprites32_7800.vcsgm'), 'utf8'));
  doc.configuration.debugColor7800 = on;
  doc.configuration.projectTitle = `Debug color ${on ? 'on' : 'off'}`;
  fs.writeFileSync(path.join(dir, `debugcolor_${on ? 'on' : 'off'}_7800.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
});
console.log('ok');
