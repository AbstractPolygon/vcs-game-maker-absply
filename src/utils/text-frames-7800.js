'use strict';

// The text box frames of a second console project (asked 2026-12-20: "a text box with a resizable frame that can be created by
// graphics"): frame styles drawn on the Text tab (components/TextFrames7800.vue), each a name, a palette (palette7800) and 9 pieces, the
// corners, the edges and the fill of a box, each a character of the tiles (a tile's width and a zone tall, in the tiles' format: see
// utils/tiles-7800.js). The Show text box block draws one round its text (generators/b7800/text.js): the corners once, the edges and
// the fill repeated to the box's size.
//   {frames: [{id, name, palette7800, pieces: {tl, t, tr, l, c, r, bl, b, br}: each rows of numbers (0 see-through) as a tile's}]}
import {fitTilePixels} from './tiles-7800';

// The pieces in their places, row by row.
export const FRAME_PIECES_7800 = ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br'];
export const FRAME_PIECE_NAMES_7800 = {
  tl: 'Top left corner', t: 'Top edge', tr: 'Top right corner',
  l: 'Left edge', c: 'Fill', r: 'Right edge',
  bl: 'Bottom left corner', b: 'Bottom edge', br: 'Bottom right corner',
};

// A box is at least 2 characters across and 2 rows down (its corners), and at most 32 across: an edge with its corner is a display
// list object, which draws up to 31 characters.
export const BOX_MIN_SIZE_7800 = 2;
export const BOX_MAX_WIDTH_7800 = 32;

// A piece of a new frame: a line along the box's outer side (two sides for a corner), in color 1; the fill empty.
const newPiece = (key, width, height) => Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) =>
  ((key[0] === 't' && y === 0) || (key[0] === 'b' && y === height - 1) || ((key === 'l' || key[1] === 'l') && x === 0) ||
    ((key === 'r' || key[1] === 'r') && x === width - 1) ? 1 : 0)));

// A new frame of the tiles' width and a zone's height.
export const newTextFrame7800 = (id, width, height) => ({
  id,
  name: `Frame ${id}`,
  palette7800: 0,
  pieces: Object.fromEntries(FRAME_PIECES_7800.map((key) => [key, newPiece(key, width, height)])),
});

// A frame's piece of the right size (cut, or filled with see-through pixels), as a tile's is.
export const framePiece7800 = (frame, key, width, height) => fitTilePixels(((frame && frame.pieces) || {})[key], width, height);

// The stored frames ({frames: [...]}), with what an older or empty store lacks.
export const processTextFramesStorageDefaults = (storage) => {
  const value = storage && storage.value;
  const frames = value && Array.isArray(value.frames) ? value.frames : [];
  return {...(value || {}), frames: frames.filter((frame) => frame && typeof frame === 'object')
      .map((frame) => ({...frame, pieces: Object.fromEntries(FRAME_PIECES_7800.map((key) => {
        const piece = frame.pieces && frame.pieces[key];
        return [key, Array.isArray(piece) && piece.length ? piece : [[0]]];
      }))}))};
};
