// usage: node tests/projects/mktitlemirror.cjs -> tests/projects/titlemirror_<dpc|std>[_ctl].vcsgm from titleplayer_single.vcsgm (Bricks, its title page has a Player
// sprites card, both players the Torches animation, which is not the same both ways). dpc: Player 0 Mirrored on the card. std: the same on the standard kernel.
// _ctl: the same project without Mirrored, to compare frames with (frame 120, emulator/framepng.cjs): Player 0 is the mirror image of the control's.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
[['dpc', 'dpcplus'], ['std', 'standard']].forEach(([key, kernel]) => [true, false].forEach((mirror) => {
  const doc = yaml.load(fs.readFileSync(path.join(dir, 'titleplayer_single.vcsgm'), 'utf8'));
  doc.configuration.projectTitle = `Title mirror ${key}${mirror ? '' : ' control'}`;
  doc.configuration.kernel = kernel;
  doc['title-screen'].screens.forEach((screen) => screen.cards.filter((card) => card.type === 'player').forEach((card) => {
    if (mirror) card.player0Mirror = true;
  }));
  fs.writeFileSync(path.join(dir, `titlemirror_${key}${mirror ? '' : '_ctl'}.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
}));
console.log('ok');
