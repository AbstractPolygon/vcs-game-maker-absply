// usage: node tests/projects/mkballshare.cjs -> tests/projects/ballshare.vcsgm from ballrows_colors.vcsgm: its ball logo (card 6) cut to its top 20 rows and
// put on the page twice (card 9 the copy, the page's small graphic, card 3, taken off so both fit in the frame). The copy reads the same tables, so its kernel
// copy has only its setup and it draws with the first one's ball loop (bmp_<key>_ballshared, since 2026-12-06). emulator/ballrows.cjs: both logos
// (tops 53 and 101 at frame 100, standard and DPC+) have every ball pixel where titleFrameBallLines puts it; the Title tab shows 536 and 55 bytes.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const NL = String.fromCharCode(10);
const doc = yaml.load(fs.readFileSync(path.join(dir, 'ballrows_colors.vcsgm'), 'utf8'));
doc.configuration.projectTitle = 'Ball share';
const screen = doc['title-screen'].screens[0];
const logo = screen.cards.find((card) => card.id === 6);
logo.frames.forEach((frame) => {
  frame.pixels = frame.pixels.split(NL).slice(0, 20).join(NL);
  frame.ballPixels = frame.ballPixels.split(NL).slice(0, 20).join(NL);
  frame.ballColors = frame.ballColors.slice(0, 20);
});
logo.scrollWindow = 0;
const copy = JSON.parse(JSON.stringify(logo));
copy.id = 9;
screen.cards = screen.cards.filter((card) => card.id !== 3);
screen.cards.splice(screen.cards.indexOf(logo) + 1, 0, copy);
fs.writeFileSync(path.join(dir, 'ballshare.vcsgm'), yaml.dump(doc, {lineWidth: -1}));
console.log(screen.cards.map((card) => `${card.id}:${card.type}`).join(' '));
