// Makes tests/projects/tmx7800/: Tiled maps for the Playfield tab's Import .tmx of a 7800 project (utils/tmx-7800.js), read by
// tests/browser/tmximport7800.cjs. With the project's palettes the defaults (utils/sprite-7800.js DEFAULT_PALETTES_7800: P0 $34 $3A $0F,
// P2 $C4 $CA $0F) and 160A tiles 8 by 16 (Double-wide tiles, zones of 16):
//   tiles.png: an indexed PNG (color 0 black, see-through as incgraphic reads it) of 4 tiles 8x16 in a row: 0 stripes of P2's three colors
//     (rows of $C4, $CA, $0F again and again), 1 a box of P0's $34 with a $3A middle, 2 nothing but color 0 (empty), 3 the same as 0;
//   extra.tsx (a tileset in a separate file) with extra.png: an RGBA PNG of 2 tiles 8x8, 0 $C4 with an alpha-0 left half, property solid
//     true, 1 alpha 0 all over with solid true;
//   map.tmx: 24x3, CSV, two layers (the second ignored): row 0 tiles 1 2 3 4 then 0s, row 1 gid 1 flipped across (0x80000001), gid 5,
//     gid 6, gid 99 (no tileset), gid 5 flipped across (0x80000005), row 2 all 2;
//   mapz.tmx: the same first layer in base64 + zlib, its tilesets the same.
// usage: node mktmx7800.cjs
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const dir = path.join(__dirname, 'tmx7800');
fs.mkdirSync(dir, {recursive: true});

const NTSC = fs.readFileSync(path.join(__dirname, '../../src/utils/palette-7800.js'), 'utf8').match(/'[0-9a-f]{6}'/g).map((s) => s.slice(1, 7));
const rgb = (byte) => [0, 2, 4].map((k) => parseInt(NTSC[byte].slice(k, k + 2), 16));

const crcTable = Array.from({length: 256}, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xFFFFFFFF;
  for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
// rows: arrays of palette indices (indexed) or of [r,g,b,a] (RGBA).
const png = (width, height, rows, palette) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = palette ? 3 : 6;
  const raw = Buffer.concat(rows.map((row) => Buffer.from([0, ...(palette ? row : row.flat())])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr),
    ...(palette ? [chunk('PLTE', Buffer.from(palette.flat()))] : []), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};

// tiles.png: palette 0 black, 1 $C4, 2 $CA, 3 $0F, 4 $34, 5 $3A.
const palette = [[0, 0, 0], rgb(0xC4), rgb(0xCA), rgb(0x0F), rgb(0x34), rgb(0x3A)];
const stripes = (y) => [1, 2, 3][y % 3];
const tilesRows = Array.from({length: 16}, (_, y) => [
  ...Array(8).fill(stripes(y)),
  ...Array.from({length: 8}, (_, x) => (x >= 2 && x <= 5 && y >= 4 && y <= 11 ? 5 : 4)),
  ...Array(8).fill(0),
  ...Array(8).fill(stripes(y)),
]);
fs.writeFileSync(path.join(dir, 'tiles.png'), png(32, 16, tilesRows, palette));

const c4 = [...rgb(0xC4), 255];
const clear = [0, 0, 0, 0];
const extraRows = Array.from({length: 8}, () => [...Array(4).fill(clear), ...Array(4).fill(c4), ...Array(8).fill(clear)]);
fs.writeFileSync(path.join(dir, 'extra.png'), png(16, 8, extraRows, null));
fs.writeFileSync(path.join(dir, 'extra.tsx'), `<?xml version="1.0" encoding="UTF-8"?>
<tileset version="1.10" tiledversion="1.10.2" name="extra" tilewidth="8" tileheight="8" tilecount="2" columns="2">
 <image source="../art/extra.png" width="16" height="8"/>
 <tile id="0">
  <properties>
   <property name="solid" type="bool" value="true"/>
  </properties>
 </tile>
 <tile id="1">
  <properties>
   <property name="solid" type="bool" value="true"/>
  </properties>
 </tile>
</tileset>
`);

const W = 24;
const H = 3;
const layer = [
  [1, 2, 3, 4, ...Array(W - 4).fill(0)],
  [0x80000001, 5, 6, 99, 0x80000005, ...Array(W - 5).fill(0)],
  Array(W).fill(2),
];
const tilesets = ` <tileset firstgid="1" name="tiles" tilewidth="8" tileheight="16" tilecount="4" columns="4">
  <image source="gfx/tiles.png" width="32" height="16"/>
 </tileset>
 <tileset firstgid="5" source="extra.tsx"/>
`;
const csv = layer.map((row) => row.join(',')).join(',\n');
fs.writeFileSync(path.join(dir, 'map.tmx'), `<?xml version="1.0" encoding="UTF-8"?>
<map version="1.10" tiledversion="1.10.2" orientation="orthogonal" renderorder="right-down" width="${W}" height="${H}" tilewidth="8" tileheight="16" infinite="0" nextlayerid="3" nextobjectid="1">
${tilesets} <layer id="1" name="Ground" width="${W}" height="${H}">
  <data encoding="csv">
${csv}
</data>
 </layer>
 <layer id="2" name="Top" width="${W}" height="${H}">
  <data encoding="csv">
${Array(W * H).fill(1).join(',')}
</data>
 </layer>
</map>
`);
const bytes = Buffer.alloc(W * H * 4);
layer.flat().forEach((gid, i) => bytes.writeUInt32LE(gid >>> 0, i * 4));
fs.writeFileSync(path.join(dir, 'mapz.tmx'), `<?xml version="1.0" encoding="UTF-8"?>
<map version="1.10" tiledversion="1.10.2" orientation="orthogonal" renderorder="right-down" width="${W}" height="${H}" tilewidth="8" tileheight="16" infinite="0" nextlayerid="2" nextobjectid="1">
${tilesets} <layer id="1" name="Ground" width="${W}" height="${H}">
  <data encoding="base64" compression="zlib">
   ${zlib.deflateSync(bytes).toString('base64')}
  </data>
 </layer>
</map>
`);
console.log('wrote', fs.readdirSync(dir).join(' '));
