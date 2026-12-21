// usage: node tests/projects/mkbankset7800.cjs -> tests/projects/bankset_<name>_<size>_<on|off>_7800.vcsgm: second console fixtures with the
// ROM Options' Banksets on and off (bankset7800), at a ROM size. Each pair draws the same: tests/js7800/framepng.cjs at frames 60 and 120
// gives the same PNG for on and off. on is twice the ROM (.a78 of 64K + 128 at 32k). The maps, the text's lines, its box frames and fill
// and cursor characters and the score's fill are read by the graphics chip from a copy in the graphics half (utils/bankset-7800.js).
//   textbg at 32k, 48k, 128k and 32kRAM (a map and text); textboxcursor (a text box with its cursor); bgram at 32kRAM (a map the blocks
//   change, kept in the console's RAM with banksets, the cartridge's without); bandstitle (a title screen); savegame (set hssupport: the
//   high score code in the graphics half too).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;
const cases = [['textbg', '32k'], ['textbg', '48k'], ['textbg', '128k'], ['textbg', '32kRAM'], ['textboxcursor', '32k'], ['bgram', '32kRAM'],
  ['bandstitle', '32k'], ['savegame', '32k']];
cases.forEach(([name, size]) => {
  [true, false].forEach((on) => {
    const doc = yaml.load(fs.readFileSync(path.join(dir, `${name}_7800.vcsgm`), 'utf8'));
    doc.configuration.romSize7800 = size;
    doc.configuration.bankset7800 = on;
    doc.configuration.projectTitle = `Bankset ${name} ${size} ${on ? 'on' : 'off'}`;
    fs.writeFileSync(path.join(dir, `bankset_${name}_${size}_${on ? 'on' : 'off'}_7800.vcsgm`), yaml.dump(doc, {lineWidth: -1}));
  });
});
console.log('ok');
