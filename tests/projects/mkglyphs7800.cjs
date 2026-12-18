// usage: node tests/projects/mkglyphs7800.cjs [secondary|primary2] -> tests/projects/glyphs_7800.json (glyphs2_7800.json,
// glyphsp_7800.json): the extra score
// glyphs on the second console (reported 2026-12-17: "use extra glyphs doesn't work in 7800 mode"). bandswap_7800.json with the
// Custom score font, Use extra glyphs (10-15) on, glyph 12 a solid block and glyph 15 a hollow box, and at the game's start score digit 1
// set to 12, digit 2 to 15, digit 6 to 3. With "secondary" the secondary font (the default font) is set too, and a Score set font block
// switches to it (digits 1 and 2 blank: the default font has no extra glyphs); with "primary2" the same, the block picking the primary
// font (the block and the box show, past the secondary's glyphs in the graphic). Build with tests/browser/build7800.cjs (STORAGE_JSON) and read the score's zone with js7800/framepng.cjs:
// digit 1 a block, digit 2 a box, digit 6 a 3.
const fs = require('fs');
const path = require('path');
const secondary = process.argv[2] === 'secondary' || process.argv[2] === 'primary2';
const pick = process.argv[2] === 'primary2' ? 'primary' : 'secondary';
const project = JSON.parse(fs.readFileSync(path.join(__dirname, 'bandswap_7800.json'), 'utf8'));
const config = typeof project.configuration === 'string' ? JSON.parse(project.configuration) : project.configuration;
config.scoreFont = 'custom';
config.scoreFontExtraGlyphsEnabled = true;
config.showScore = true;
config.topBand7800 = 0;
config.bottomBand7800 = 0;
if (secondary) config.secondaryScoreFont = 'default';
project.configuration = config;
// (16 glyphs of 8 rows of 8 pixels, row 0 the top: the default digits for 0 to 9.)
const DEFAULT = [
  [0x3C, 0x66, 0x66, 0x66, 0x66, 0x66, 0x66, 0x3C], [0x7E, 0x18, 0x18, 0x18, 0x18, 0x38, 0x18, 0x08].reverse(),
  [0x7E, 0x60, 0x60, 0x3C, 0x06, 0x06, 0x46, 0x3C].reverse(), [0x3C, 0x46, 0x06, 0x0C, 0x0C, 0x06, 0x46, 0x3C].reverse(),
  [0x0C, 0x0C, 0x0C, 0x7E, 0x4C, 0x2C, 0x1C, 0x0C].reverse(), [0x7C, 0x46, 0x06, 0x06, 0x7C, 0x60, 0x60, 0x7E].reverse(),
  [0x3C, 0x66, 0x66, 0x66, 0x7C, 0x60, 0x62, 0x3C].reverse(), [0x30, 0x30, 0x30, 0x18, 0x0C, 0x06, 0x42, 0x7E].reverse(),
  [0x3C, 0x66, 0x66, 0x3C, 0x3C, 0x66, 0x66, 0x3C].reverse(), [0x3C, 0x46, 0x06, 0x3E, 0x66, 0x66, 0x66, 0x3C].reverse(),
];
const rows = (bytes) => bytes.map((b) => Array.from({length: 8}, (_, x) => (b >> (7 - x)) & 1));
const blank = Array(8).fill(0);
const digits = [...DEFAULT, blank, blank, Array(8).fill(0xFF), blank, blank, [0xFF, 0x81, 0x81, 0x81, 0x81, 0x81, 0x81, 0xFF]].map(rows);
project.scoreFont = {digits};
const num = (n) => `<block type="math_number"><field name="NUM">${n}</field></block>`;
const set = (digit, n, next) => `<block type="score_digit_set"><field name="DIGIT">${digit}</field><value name="VALUE">${num(n)}</value>` +
  (next ? `<next>${next}</next>` : '') + '</block>';
project.workspace = '<xml xmlns="https://developers.google.com/blockly/xml"><block type="event_block" id="ev0" x="20" y="20">' +
  `<field name="EVENT">gameplay_start</field><statement name="DO">${secondary ? `<block type="score_font_set"><field name="FONT">${pick}</field>` +
  `<next>${set(1, 12, set(2, 15, set(6, 3)))}</next></block>` : set(1, 12, set(2, 15, set(6, 3)))}</statement></block></xml>`;
const out = path.join(__dirname, !secondary ? 'glyphs_7800.json' : pick === 'primary' ? 'glyphsp_7800.json' : 'glyphs2_7800.json');
fs.writeFileSync(out, JSON.stringify(project));
console.log('wrote', out);
