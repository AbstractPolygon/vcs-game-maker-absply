'use strict';

// The backgrounds turned from one console's form into the other's when the Console changes on the Options tab (asked 2026-12-21:
// "on console switch from 7800 to 2600, replace tiles with pixels. on switch from 2600 to 7800, make a tile that is fully 1 color and
// each tile is where a pixel is when in 2600 mode"). A background keeps both forms (utils/tiles-7800.js), and each switch puts the one
// of the console left into the other: a lit 2600 playfield pixel is a map cell with a tile of one color, and back, a cell with any tile
// is a lit pixel. Cell (x, y) is pixel (x, y).
import {MAX_MAP_HEIGHT_7800, MAX_MAP_WIDTH_7800, MAX_TILES_7800, ensureTiles7800, screenTilesAcrossOf, startingTile, tileFormatOf,
  TILE_BYTES_7800} from './tiles-7800';
import {pfWidthOf} from './pxe';

// A tile drawn in one color (every pixel the same and not see-through).
const isOneColor = (tile) => {
  const pixels = (tile.pixels || []).flat();
  return pixels.length > 0 && pixels[0] > 0 && pixels.every((pixel) => pixel === pixels[0]);
};

/**
 * The 2600 playfields as the maps (the second console's): one tile of one color (the first such tile, else a new one, white as the
 * starting tile is) in every cell whose pixel is lit. Changes the object given.
 * @param {!Object} data The backgrounds storage's value.
 * @param {!Object} options The project's second console options (hooks/rom-7800.js options7800Of).
 * @param {boolean} scoreShown Whether the score line takes the screen's last zone.
 * @return {!Object} The same object.
 */
export const playfieldsToMaps7800 = (data, options, scoreShown) => {
  ensureTiles7800(data, options, scoreShown);
  const format = tileFormatOf(data, options.displayMode);
  const bytes = options.charBytes || TILE_BYTES_7800;
  let tile = data.tiles7800.find(isOneColor);
  if (!tile && data.tiles7800.length < MAX_TILES_7800) {
    tile = startingTile(Math.max(0, ...data.tiles7800.map((other) => other.id || 0)) + 1, format, options.zoneHeight, bytes);
    data.tiles7800.push(tile);
  }
  const id = (tile || data.tiles7800[0]).id;
  const across = screenTilesAcrossOf(format, bytes);
  (data.backgrounds || []).forEach((background) => {
    const rows = Array.isArray(background.pixels) ? background.pixels : [];
    const width = Math.max(across, Math.min(MAX_MAP_WIDTH_7800, Math.max(0, ...rows.map((row) => (row || []).length))));
    const height = Math.max(1, Math.min(MAX_MAP_HEIGHT_7800, rows.length));
    background.map7800 = {width, height, cells: Array.from({length: height}, (_, y) =>
      Array.from({length: width}, (__, x) => (Number((rows[y] || [])[x]) ? id : 0)))};
  });
  return ensureTiles7800(data, options, scoreShown);
};

/**
 * The maps as 2600 playfields: a pixel lit for every cell with a tile, the project's playfield width across (cells past it left out)
 * and the map's rows down; each background's row colors made as many as its rows.
 * Changes the object given.
 * @param {!Object} data The backgrounds storage's value.
 * @param {!Object} config The project's configuration (with the 2600 console).
 * @return {!Object} The same object.
 */
export const mapsToPlayfields = (data, config) => {
  const width = pfWidthOf(config);
  (data.backgrounds || []).forEach((background) => {
    const map = background.map7800;
    if (!map || !Array.isArray(map.cells)) return;
    const rows = Math.max(1, map.cells.length);
    background.pixels = Array.from({length: rows}, (_, y) => Array.from({length: width}, (__, x) => (((map.cells[y] || [])[x]) ? 1 : 0)));
    ['rowColors', 'bkRowColors'].forEach((field) => {
      const colors = background[field];
      if (Array.isArray(colors) && colors.length && colors.length !== rows) {
        background[field] = Array.from({length: rows}, (_, y) => colors[Math.min(y, colors.length - 1)]);
      }
    });
  });
  return data;
};
