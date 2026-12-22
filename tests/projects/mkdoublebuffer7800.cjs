// usage: node tests/projects/mkdoublebuffer7800.cjs -> tests/projects/db_<name>.vcsgm: copies of second console fixtures with the Options tab's Double
// buffering on (doubleBuffer7800, generators/b7800.js frameLines): the background and its fine scroll (bg, vscroll, vscrollbands with the status
// bands, solidfine), the sprites and their effects (sprfx), a title screen before the game (titlecards, vscrolltitle) and the bands (bands).
// Built with and without it, each frame of the copy should be its fixture's frame one frame later (the frame is shown after the one it is drawn in).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
['bg', 'vscroll', 'vscrollbands', 'solidfine', 'sprfx', 'titlecards', 'vscrolltitle', 'bands'].forEach((name) => {
  const doc = yaml.load(fs.readFileSync(path.join(__dirname, `${name}_7800.vcsgm`), 'utf8'));
  doc.configuration = {...doc.configuration, doubleBuffer7800: true, projectTitle: `${doc.configuration.projectTitle} double buffered`};
  fs.writeFileSync(path.join(__dirname, `db_${name}_7800.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
  console.log(`db_${name}_7800.vcsgm`);
});
