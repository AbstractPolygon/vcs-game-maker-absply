// usage: node tests/projects/mktiles7800.cjs FORMAT BYTES [outdir] -> outdir/tiles_FORMAT_BYTES_7800.vcsgm (outdir: tests/projects):
// the size of a tile on the screen in every tile format (160A, 160B on the 160A screen; 320A, 320C on 320A; 320B, 320D on 320B) with
// Double-wide tiles on (BYTES 2) or off (1). One tile, every pixel 1 (2 in 320B, where a pair of pixels of 0 or 1 is see-through), in
// palettes of bright colors; a map a screen wide whose top row is
// the tile and empty by turns, and whose third row is the tile across the screen. No score.
// Read the picture with js7800/framepng.cjs and js7800/runs.cjs: a tile is as wide as its clocks (tileClocksOf in utils/tiles-7800.js,
// 2 frame pixels a clock: 8 clocks 16, 4 clocks 8, 2 clocks 4) and 16 lines tall (the zone).
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const dir = __dirname;

const FORMATS = {'160A': ['160A', 4], '160B': ['160A', 2], '320A': ['320A', 8], '320C': ['320A', 4], '320B': ['320B', 4], '320D': ['320B', 8]};
const format = process.argv[2] || '160A';
const bytes = Number(process.argv[3] || 2);
const outDir = process.argv[4] || dir;
if (!FORMATS[format] || ![1, 2].includes(bytes)) {
  console.log('usage: node tests/projects/mktiles7800.cjs 160A|160B|320A|320C|320B|320D 1|2 [outdir]');
  process.exit(1);
}
const [screen, perByte] = FORMATS[format];
const tileW = bytes * perByte;
const clocks = tileW / (screen.startsWith('320') ? 2 : 1);
const across = 160 / clocks;
const fill = (char, width, height) => Array.from({length: height}, () => char.repeat(width)).join('\n');
const height = 11;
const cells = Array.from({length: height}, (_, y) => Array.from({length: across}, (__, x) => {
  if (y === 0) return x % 2 ? 0 : 1;
  if (y === 2) return 1;
  return 0;
}).join(','));

const doc = yaml.load(fs.readFileSync(path.join(dir, 'tv_dpc_score_ntsc.vcsgm'), 'utf8'));
doc['player-animations'] = {animations: [{id: 0, name: 'Box', frames: [{id: 1, duration: 1, pixels: fill('0', 8, 8)}], previewWidthScale: 1}]};
doc.backgrounds = {
  backgrounds: [{id: 1, name: 'Sizes', pixels: '.'.repeat(32), map7800: {width: across, height, cells}}],
  tiles7800: [{id: 1, palette7800: 0, solid: true, pixels: fill(format === '320B' ? '2' : '1', tileW, 16)}],
  tileFormat7800: format,
};
doc['blockly-workspace'] = '<xml xmlns="https://developers.google.com/blockly/xml">' +
  '<block type="event_block" id="ev0" x="20" y="20"><field name="EVENT">gameplay_start</field><statement name="DO">' +
  '<block type="background_set_select"><field name="VAR">1</field></block></statement></block></xml>';
Object.assign(doc.configuration, {
  projectTitle: `Tiles ${format} ${bytes}`, console: '7800', sprites7800: 2, displayMode7800: screen, zoneHeight7800: 16,
  doubleWide7800: bytes === 2, showScore: false,
  // (Every color bright, so no pixel of the tile is drawn in the background's color.)
  palettes7800: Array.from({length: 8}, () => [0x46, 0x86, 0xc8]),
});
const name = `tiles_${format.toLowerCase()}_${bytes}_7800.vcsgm`;
fs.writeFileSync(path.join(outDir, name), yaml.dump(doc, {lineWidth: -1}));
console.log(name, `tile ${tileW} pixels, ${clocks} clocks, ${across} across`);
