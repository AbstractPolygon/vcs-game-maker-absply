'use strict';

// The backgrounds of an Atari 7800 project (Options tab: Console): a tile set and maps painted with its tiles. They are kept in the
// backgrounds storage beside the 2600 playfields, which a 7800 project does not use:
//   tiles7800: [{id, pixels (rows of numbers, 0 see-through, as a sprite frame's), palette7800, solid, and palette7800Top and
//     palette7800Bottom: its palette in the zones of the top and bottom status bands, when it differs (asked 2026-12-17)}], id 1 and up;
//   tileFormat7800: the graphics format of every tile (one of the two the display mode shows, see utils/sprite-7800.js);
//   each background's map7800: {width, height, cells: rows of tile ids (with a turn: TILE_MIRROR_7800 below), 0 for no tile}.
// A tile is two bytes wide (7800basic's doublewide characters, the Options tab's Double-wide tiles): 8 color clocks (20 across the
// screen) in 160A, 320A and 320D, 4 (40 across) in 160B, 320B and 320C, whose bytes hold fewer pixels; one byte wide, half as wide, with
// Double-wide tiles off (options.charBytes 1, see hooks/rom-7800.js). It is a zone tall. The blocks test the solid tiles where the 2600
// tests the lit playfield pixels.
import {FORMATS_7800, formatsOfScreen} from './sprite-7800';

export const TILE_BYTES_7800 = 2;

// A tile's palette field in each status band (missing or null: the tile's palette there too).
export const TILE_BAND_PALETTE_FIELDS_7800 = {top: 'palette7800Top', bottom: 'palette7800Bottom'};
// A tile's palette in a band ('top', 'bottom', or null for the screen between the bands), the first of its group of step palettes (160B's
// tiles take 4 palettes, so a group starts at 0 or 4).
export const tileBandPalette7800 = (tile, band, step = 1) => {
  const set = band ? tile && tile[TILE_BAND_PALETTE_FIELDS_7800[band]] : null;
  const value = set === null || set === undefined || set === '' ? tile && tile.palette7800 : set;
  const palette = Math.max(0, Math.min(7, Math.round(Number(value)) || 0));
  return palette - (palette % step);
};
export const MAX_MAP_WIDTH_7800 = 128;
export const MAX_MAP_HEIGHT_7800 = 64;
// The tiles a set can have: a graphics block line is 256 bytes, the first two the empty tile's (and room is kept for the score digits
// and a font, which have to be in the same block).
export const MAX_TILES_7800 = 100;

// The format of the tiles on a screen (display mode): the one picked, when the screen shows it, else the screen's.
export const tileFormatOf = (backgrounds, screen) => {
  const wanted = backgrounds && backgrounds.tileFormat7800;
  return formatsOfScreen(screen).includes(wanted) ? wanted : (FORMATS_7800[screen] ? screen : '160A');
};

// A tile's width in its format's pixels, and in color clocks (the screen is 160 across, a sprite's x counts them); the tiles across
// the screen. (bytes: a character's, 2 with doublewide on.)
export const tileWidthOf = (format, bytes = TILE_BYTES_7800) => bytes * (FORMATS_7800[format] || FORMATS_7800['160A']).perByte;
export const tileClocksOf = (format, bytes = TILE_BYTES_7800) =>
  tileWidthOf(format, bytes) / (/^320/.test((FORMATS_7800[format] || FORMATS_7800['160A']).screen) ? 2 : 1);
export const screenTilesAcrossOf = (format, bytes = TILE_BYTES_7800) => 160 / tileClocksOf(format, bytes);

// A map cell's tile can be mirrored (left to right) and flipped (upside down): the cell is the tile's id with these bits (asked 2026-12-22).
// MARIA draws a character only as it is, so the build makes a character of each mirrored or flipped tile a map uses (generators/b7800/
// background.js backgroundData): the tile's pixels turned round, after the tiles.
export const TILE_MIRROR_7800 = 1 << 16;
export const TILE_FLIP_7800 = 1 << 17;
const TILE_ID_MASK_7800 = TILE_MIRROR_7800 - 1;
// The turns a cell can have besides none, as their bits.
export const TILE_TURNS_7800 = [TILE_MIRROR_7800, TILE_FLIP_7800, TILE_MIRROR_7800 | TILE_FLIP_7800];
// A cell's tile id (0 for none), and its turn bits.
export const cellTileId7800 = (cell) => (Number(cell) || 0) & TILE_ID_MASK_7800;
export const cellTurn7800 = (cell) => (Number(cell) || 0) & (TILE_MIRROR_7800 | TILE_FLIP_7800);
// A cell of a tile with a turn (none for no tile).
export const turnedCell7800 = (id, turn) => (id ? id | turn : 0);
// A tile's pixels as a cell with this turn shows them.
export const turnedPixels7800 = (pixels, turn) => {
  let rows = (pixels || []).map((row) => (Array.isArray(row) ? row.slice() : []));
  if (turn & TILE_FLIP_7800) rows = rows.reverse();
  if (turn & TILE_MIRROR_7800) rows = rows.map((row) => row.reverse());
  return rows;
};
// A tile's pixels as every cell of it can show them: [cell, pixels] with no turn and with each turn (for the pictures of the maps: a turned
// tile's colors are made from its turned pixels, as some formats' colors depend on the column).
export const tileTurns7800 = (tile) => [[tile.id, tile.pixels || []],
  ...TILE_TURNS_7800.map((turn) => [tile.id | turn, turnedPixels7800(tile.pixels, turn)])];

// The tile rows a screen shows (the zones), and those a map has at first: one fewer with the score line at the bottom.
export const screenTileRows = (options) => Math.floor(options.screenHeight / options.zoneHeight);
export const mapRowsOf = (options, scoreShown) => screenTileRows(options) - (scoreShown ? 1 : 0);
// A new map's size: 20 tiles across and 12 down (asked 2026-12-16), at least as wide as the screen (a narrower map is made as wide: see
// normalizeMap).
export const NEW_MAP_SIZE_7800 = {width: 20, height: 12};
export const newMapSize7800 = (screenAcross) => ({width: Math.max(NEW_MAP_SIZE_7800.width, screenAcross), height: NEW_MAP_SIZE_7800.height});

// A tile's pixels of the right size: rows of the tile's width, as many as a zone has (cut or filled with see-through pixels).
export const fitTilePixels = (pixels, width, height) => Array.from({length: height}, (_, y) =>
  Array.from({length: width}, (__, x) => Math.max(0, Math.round(Number(((pixels || [])[y] || [])[x])) || 0)));

// A tile's pixels when its tiles are made narrower or wider (Double-wide tiles turned off or on): the right part a narrower tile loses
// is kept (pixelsWide), and comes back when the tile is wide again, beside the pixels drawn while it was narrow. Changes the tile.
const keptWidePixels = (tile, width) => {
  const pixels = Array.isArray(tile.pixels) ? tile.pixels : [];
  const across = Math.max(0, ...pixels.map((row) => (Array.isArray(row) ? row.length : 0)));
  if (across > width) {
    tile.pixelsWide = pixels.map((row) => row.slice());
    return pixels;
  }
  if (across < width && Array.isArray(tile.pixelsWide)) {
    const wide = tile.pixelsWide;
    delete tile.pixelsWide;
    return wide.map((row, y) => row.map((pixel, x) => (x < across ? ((pixels[y] || [])[x] ?? pixel) : pixel)));
  }
  return pixels;
};

// The starting tile: a solid block of color 1 (320B's color 2: its color 1 alone does not show).
export const solidBlockTile = (id, format, zoneHeight, bytes = TILE_BYTES_7800) => ({
  id,
  pixels: fitTilePixels([], tileWidthOf(format, bytes), zoneHeight).map((row) => row.map(() => (format === '320B' ? 2 : 1))),
  palette7800: 0,
  solid: true,
});

// The tile a project starts with: in 160A white (palette 7's color 3), as the 2600's starting playfield is; in the other formats the
// solid block above.
export const startingTile = (id, format, zoneHeight, bytes) => (format === '160A' ? {
  ...solidBlockTile(id, format, zoneHeight, bytes),
  pixels: fitTilePixels([], tileWidthOf(format, bytes), zoneHeight).map((row) => row.map(() => 3)),
  palette7800: 7,
} : solidBlockTile(id, format, zoneHeight, bytes));

// An empty map, or one with a border of the tile (the starting map: like the 2600's starting playfield, walls on the left, right and top
// and a floor one row deep).
export const emptyMap = (width, height, borderTile = 0) => ({
  width,
  height,
  cells: Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) =>
    (borderTile && (y === 0 || y === height - 1 || x === 0 || x === width - 1) ? borderTile : 0))),
});

// A map of another size: the cells kept from the top left, new ones empty.
export const resizeMap = (map, width, height) => ({
  width,
  height,
  cells: Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => ((map.cells || [])[y] || [])[x] || 0)),
});

const clampInt = (value, min, max, fallback) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

// A map read from storage made whole (its size within the limits, every cell a tile id that is there, else 0).
// (width: the screen's tiles across, the least a map has.)
export const normalizeMap = (map, tileIds, width, height) => {
  const w = clampInt(map && map.width, width, MAX_MAP_WIDTH_7800, width);
  const h = clampInt(map && map.height, 1, MAX_MAP_HEIGHT_7800, height);
  const ids = new Set(tileIds);
  const sized = resizeMap(map || {cells: []}, w, h);
  sized.cells = sized.cells.map((row) => row.map((cell) => (ids.has(cellTileId7800(cell)) ? turnedCell7800(cellTileId7800(cell), cellTurn7800(cell)) : 0)));
  return sized;
};

/**
 * The 7800 parts of the backgrounds storage, made whole: the tile set (a solid block to start with), its format, and a map for every
 * background (the starting map has a border of the first tile). Changes the object given.
 * @param {!Object} data The backgrounds storage's value ({backgrounds: [...]}).
 * @param {{zoneHeight: number, screenHeight: number, displayMode: string}} options The project's 7800 options (hooks/rom-7800.js).
 * @param {boolean} scoreShown Whether the score line takes the screen's last zone.
 * @return {!Object} The same object.
 */
export const ensureTiles7800 = (data, options, scoreShown) => {
  const format = tileFormatOf(data, options.displayMode);
  const bytes = options.charBytes || TILE_BYTES_7800;
  const width = tileWidthOf(format, bytes);
  if (!Array.isArray(data.tiles7800) || !data.tiles7800.length) {
    data.tiles7800 = [startingTile(1, format, options.zoneHeight, bytes)];
  }
  data.tiles7800.forEach((tile, i) => {
    if (!(tile.id > 0)) tile.id = Math.max(0, ...data.tiles7800.map((other) => other.id || 0)) + 1;
    tile.pixels = keptWidePixels(tile, width);
    tile.pixels = fitTilePixels(tile.pixels, width, options.zoneHeight);
    tile.palette7800 = clampInt(tile.palette7800, 0, 7, 0);
    Object.values(TILE_BAND_PALETTE_FIELDS_7800).forEach((field) => {
      if (tile[field] === null || tile[field] === undefined || tile[field] === '') delete tile[field];
      else tile[field] = clampInt(tile[field], 0, 7, tile.palette7800);
    });
    tile.solid = tile.solid !== false;
  });
  const ids = data.tiles7800.map((tile) => tile.id);
  const rows = mapRowsOf(options, scoreShown);
  const across = screenTilesAcrossOf(format, bytes);
  const size = newMapSize7800(across);
  (data.backgrounds || []).forEach((background) => {
    background.map7800 = background.map7800 ?
      normalizeMap(background.map7800, ids, across, rows) :
      emptyMap(size.width, size.height, ids[0]);
  });
  return data;
};

// Whether the score line is shown (the Options tab's Show score, on unless turned off): it takes the screen's last zone.
export const scoreShown7800 = (config) => ((config && config.showScore) ?? true) !== false;

// Tile sets (asked 2026-12-20: "add ability to have multiple tile sets - tile sets used by a scene can be unpacked into ram when
// available", "a scene playfield/background can use multiple tile sets"): data.tileSets7800 [{id, name}] (missing: one set, id 1), a
// tile's set its set7800 (missing or not a set's id: the first set), and a background's sets its card's tileSets7800 (ids) together with
// the sets of the tiles on its map, in the order of the sets (none chosen and no tiles: the first set). The build puts the tiles of a
// background's sets in one graphics block (generators/b7800/background.js), so a tile's number in the blocks is its place among them.
export const defaultTileSetName7800 = (id) => `Tile set ${id}`;
export const tileSets7800Of = (data) => {
  const stored = data && Array.isArray(data.tileSets7800) ? data.tileSets7800.filter((set) => set && set.id > 0) : [];
  return stored.length ? stored : [{id: 1, name: defaultTileSetName7800(1)}];
};
export const tileSetOf7800 = (data, tile, sets = tileSets7800Of(data)) =>
  (tile && sets.some((set) => set.id === tile.set7800) ? tile.set7800 : sets[0].id);
export const tilesOfSet7800 = (data, setId) => {
  const sets = tileSets7800Of(data);
  return ((data && data.tiles7800) || []).filter((tile) => tileSetOf7800(data, tile, sets) === setId);
};
// The sets a background uses: those its card chooses and those of the tiles on its map (always), in the order of the sets.
export const backgroundTileSets7800 = (data, background) => {
  const sets = tileSets7800Of(data);
  const chosen = new Set(background && Array.isArray(background.tileSets7800) ? background.tileSets7800 : []);
  const setOfTile = new Map(((data && data.tiles7800) || []).map((tile) => [tile.id, tileSetOf7800(data, tile, sets)]));
  const cells = (background && background.map7800 && background.map7800.cells) || [];
  const onMap = new Set(cells.flatMap((row) => row.map(cellTileId7800).filter((id) => id && setOfTile.has(id)).map((id) => setOfTile.get(id))));
  const used = sets.filter((set) => chosen.has(set.id) || onMap.has(set.id)).map((set) => set.id);
  return used.length ? used : [sets[0].id];
};
// The sets used by tiles on a background's map (they cannot be taken off its card).
export const backgroundMapTileSets7800 = (data, background) => {
  const sets = tileSets7800Of(data);
  const setOfTile = new Map(((data && data.tiles7800) || []).map((tile) => [tile.id, tileSetOf7800(data, tile, sets)]));
  const cells = (background && background.map7800 && background.map7800.cells) || [];
  return [...new Set(cells.flatMap((row) => row.map(cellTileId7800).filter((id) => id && setOfTile.has(id)).map((id) => setOfTile.get(id))))];
};
// The tiles of a background's sets, in the order of the sets.
export const backgroundTiles7800 = (data, background) => {
  const sets = tileSets7800Of(data);
  const used = backgroundTileSets7800(data, background);
  return used.flatMap((id) => ((data && data.tiles7800) || []).filter((tile) => tileSetOf7800(data, tile, sets) === id));
};
