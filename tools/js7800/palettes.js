'use strict';

// Makes the Aseprite extension with the JS7800 emulator's palettes (asked 2026-12-17): its 7 NTSC palettes (ProSystem's, the one the app's
// editors show, src/utils/palette-7800.js, then Cool, Warm and Hot, dark and light, as the Emulator settings' Palette names them) and the
// 7 PAL ones, 256 colors each, named by their color byte. Writes js7800-palettes/ (a .gpl file a palette and the extension's
// package.json) and js7800-palettes/js7800-palettes.aseprite-extension (those in a zip: a double click on it, or Edit > Preferences >
// Extensions > Add Extension in Aseprite, installs it; the palettes are then in the palette menu's list).
// The palettes are read from the bundled emulator (public/js7800/js7800-worker.js, made by build.js), so no js7800 checkout is needed:
// Region.js's getNtscPalette and getPalPalette return a table of the 7 by index, each an array of 768 bytes or a base64 data URL
// decoded at load. Run with `npm run build:palettes7800` after rebuilding the emulator.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const root = path.join(__dirname, '..', '..');
const bundle = fs.readFileSync(path.join(root, 'public', 'js7800', 'js7800-worker.js'), 'utf8');

const NAMES = ['ProSystem default', 'Cool (dark)', 'Warm (dark)', 'Hot (dark)', 'Cool (light)', 'Warm (light)', 'Hot (light)'];
const escape = (name) => name.replace(/\$/g, '\\$');
const must = (match, what) => {
  if (!match) throw new Error(`${what} not found in public/js7800/js7800-worker.js`);
  return match;
};
// An array literal of the bundle from its opening bracket.
const arrayAt = (start) => {
  let depth = 0;
  for (let i = start; i < bundle.length; i++) {
    if (bundle[i] === '[') depth++;
    else if (bundle[i] === ']' && --depth === 0) return JSON.parse(bundle.slice(start, i + 1));
  }
  throw new Error('An array that does not end');
};
// A palette by the name the bundle gives it: an array of bytes, or a base64 data URL string decoded into one.
const paletteNamed = (name) => {
  const array = new RegExp(`[^\\w$]${escape(name)}=\\[`).exec(bundle);
  if (array) return arrayAt(array.index + array[0].length - 1);
  const decoded = must(new RegExp(`[^\\w$]${escape(name)}=\\w+\\(([\\w$]+)\\)`).exec(bundle), `palette ${name}`);
  const url = must(new RegExp(`[^\\w$]${escape(decoded[1])}="([^"]*)"`).exec(bundle), `data of ${name}`)[1];
  return [...Buffer.from(url.split(',')[1], 'base64')];
};
// The 7 palettes a getter returns: getNtscPalette:()=>F, function F(){return T[index]}, T={0:a,1:b,...}.
const palettesOf = (getter) => {
  const fn = must(new RegExp(`${getter}:\\(\\)=>([\\w$]+)`).exec(bundle), getter)[1];
  const table = must(new RegExp(`function ${escape(fn)}\\(\\)\\{return ([\\w$]+)\\[`).exec(bundle), `${getter}'s table`)[1];
  const entries = must(new RegExp(`[^\\w$]${escape(table)}=\\{([^}]*)\\}`).exec(bundle), `${getter}'s palettes`)[1];
  const palettes = entries.split(',').map((entry) => paletteNamed(entry.split(':')[1]));
  palettes.forEach((palette) => {
    if (palette.length !== 768) throw new Error(`A palette of ${palette.length} bytes, not 768`);
  });
  return palettes;
};

const gpl = (title, bytes) => {
  const lines = ['GIMP Palette', `Name: ${title}`, 'Columns: 16', '#', `# ${title}`,
    '# Colors are named by their Atari 7800 color byte (hue in the high nibble, luminance in the low)', '#'];
  for (let i = 0; i < 256; i++) {
    const rgb = bytes.slice(i * 3, i * 3 + 3).map((value) => String(value).padStart(3, ' '));
    lines.push(`${rgb.join(' ')}\t$${i.toString(16).toUpperCase().padStart(2, '0')}`);
  }
  return lines.join('\n') + '\n';
};

// A zip of the files given ({name: Buffer}), deflated (what Aseprite's extensions are).
const zip = (files) => {
  const locals = [];
  const centrals = [];
  let offset = 0;
  Object.entries(files).forEach(([name, data]) => {
    const nameBytes = Buffer.from(name, 'utf8');
    const packed = zlib.deflateRawSync(data);
    const crc = zlib.crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6);
    header.writeUInt16LE(8, 8);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(packed.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(nameBytes.length, 26);
    locals.push(header, nameBytes, packed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);
    offset += header.length + nameBytes.length + packed.length;
  });
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
};

const kinds = [['NTSC', palettesOf('getNtscPalette')], ['PAL', palettesOf('getPalPalette')]];
const files = {};
const contributed = [];
kinds.forEach(([kind, palettes]) => palettes.forEach((bytes, index) => {
  const title = `Atari 7800 ${kind} ${NAMES[index]} (JS7800)`;
  const file = `js7800-${kind.toLowerCase()}-${index}-${NAMES[index].toLowerCase().replace(/[^a-z]+/g, '-').replace(/-$/, '')}.gpl`;
  files[file] = Buffer.from(gpl(title, bytes), 'utf8');
  contributed.push({id: title, path: `./${file}`});
}));
files['package.json'] = Buffer.from(JSON.stringify({
  name: 'js7800-palettes',
  displayName: 'Atari 7800 (JS7800) Palettes',
  description: 'The NTSC and PAL palettes the JS7800 emulator in VCS Game Maker draws (ProSystem\'s, the one its editors show, and the ' +
    'Cool, Warm and Hot ones of its Emulator settings), with each color named by its Atari 7800 color byte.',
  version: '1.0',
  author: {name: 'VCS Game Maker'},
  publisher: 'vcs-game-maker',
  categories: ['Palettes'],
  contributes: {palettes: contributed},
}, null, 2) + '\n', 'utf8');

const folder = path.join(root, 'js7800-palettes');
fs.mkdirSync(folder, {recursive: true});
Object.entries(files).forEach(([name, data]) => fs.writeFileSync(path.join(folder, name), data));
fs.writeFileSync(path.join(folder, 'js7800-palettes.aseprite-extension'), zip(files));
console.log(`${contributed.length} palettes; NTSC ProSystem $34: ${kinds[0][1][0].slice(0x34 * 3, 0x34 * 3 + 3).join(',')}`);

// The app's colors of the second console follow the 7800 emulator's palette (asked 2026-12-27): src/utils/palettes-7800-data.js has
// JS7800's 7 NTSC palettes (by the Emulator settings' Palette index) and test7800's NTSC one (tools/test7800-wasm, its
// hardware/spec/palettes/trebor/NTSC_A78_CRTTV_BRT.pal), each 256 "rrggbb" strings by color byte; utils/palette-7800.js picks one.
const hexOf = (bytes) => Array.from({length: 256}, (_, i) =>
  bytes.slice(i * 3, i * 3 + 3).map((value) => value.toString(16).padStart(2, '0')).join(''));
const test7800Pal = [...fs.readFileSync(path.join(root, 'tools', 'test7800-wasm', 'vendor', 'github.com', 'jetsetilly', 'test7800',
    'hardware', 'spec', 'palettes', 'trebor', 'NTSC_A78_CRTTV_BRT.pal'))];
if (test7800Pal.length !== 768) throw new Error(`test7800's palette has ${test7800Pal.length} bytes, not 768`);
const rows = (colors, indent) => Array.from({length: 16}, (_, row) =>
  indent + colors.slice(row * 16, row * 16 + 16).map((hex) => `'${hex}'`).join(', ') + ',').join('\n');
const dataModule = [
  '\'use strict\';',
  '',
  '// Made by tools/js7800/palettes.js (npm run build:palettes7800): do not edit. The NTSC palettes of the second console\'s emulators,',
  '// 256 "rrggbb" strings each, by color byte: JS7800\'s 7 (the Emulator settings\' Palette: 0 ProSystem\'s; 1 to 3 Cool, Warm and Hot,',
  '// dark; 4 to 6 the same, light), read from public/js7800/js7800-worker.js, and test7800\'s (trebor\'s NTSC CRT TV palette).',
  'export const JS7800_PALETTES = [',
  ...kinds[0][1].map((bytes, index) => `  // ${NAMES[index]}\n  [\n${rows(hexOf(bytes), '    ')}\n  ],`),
  '];',
  '',
  'export const TEST7800_PALETTE = [',
  rows(hexOf(test7800Pal), '  '),
  '];',
  '',
].join('\n');
fs.writeFileSync(path.join(root, 'src', 'utils', 'palettes-7800-data.js'), dataModule);
console.log('src/utils/palettes-7800-data.js written');
