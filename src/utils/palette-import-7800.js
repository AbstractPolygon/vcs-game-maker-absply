'use strict';

// The colors of images imported on the second console (asked 2026-12-28: "add a way to import palettes from aseprite when graphics are
// imported in 7800 mode. when graphics use the same palette, they should share the palette, not unique copies for each graphic."; asked
// which imports: every image import; the colors: those the image's pixels have; a graphic whose colors are in no palette: ask on each
// import). Each graphic of an import (an animation, a title graphic, a picture, a tile) gets the palette that holds all of its colors (the
// one it has when that one does, else the first), each pixel the number of its color; when no palette holds them, ask() decides: the
// palette nearest them (each pixel the nearest of its colors), or a palette overwritten with them. A palette overwritten so holds them for
// the graphics after it in the same import, which share it.
import {NTSC_7800_COLORS} from './palette-7800';
import {FORMATS_7800, palettesUsableOf, screenColor7800Of, shownColor} from './sprite-7800';

const rgbOfByte = (byte) => {
  const hex = NTSC_7800_COLORS[byte & 255] || '000000';
  return [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16));
};
// (Two bytes of the same color in the emulator's palette are the same color here.)
const shade = (byte) => NTSC_7800_COLORS[byte & 255];
// (Weighted by how the eye sees each of red, green and blue.)
const distance = (a, b) => 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2;

// The color byte nearest an RGB color (the first of the same color: the even byte).
export const nearestColor7800 = (rgb) => {
  let best = 0;
  let bestDistance = Infinity;
  for (let byte = 0; byte < 256; byte++) {
    const d = distance(rgbOfByte(byte), rgb);
    if (d < bestDistance) {
      best = byte;
      bestDistance = d;
    }
  }
  return best;
};

/**
 * The pixels of a canvas as RGB colors, null where mostly see-through.
 * @param {HTMLCanvasElement} canvas the image, drawn at the graphic's width and height (one canvas pixel a pixel).
 * @return {Array<Array<?Array<number>>>} rows of [r, g, b] or null.
 */
export const canvasColors7800 = (canvas) => {
  const {width, height} = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  return Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => {
    const at = (y * width + x) * 4;
    return data[at + 3] < 128 ? null : [data[at], data[at + 1], data[at + 2]];
  }));
};

// The palettes a graphic of a format can be drawn in (the first of each group for the formats that take a group of 4).
export const paletteStarts7800 = (format) => {
  const step = (FORMATS_7800[format] || FORMATS_7800['160A']).paletteStep;
  return [...new Set(palettesUsableOf(format).map((palette) => palette - (palette % step)))].sort((a, b) => a - b);
};

// The colors a graphic drawn in `start` can show: [{value, palette, index}] (value: its pixel number; the color P<palette>C<index + 1>),
// one for each palette color (the first number that shows it).
export const paletteSlots7800 = (format, start) => {
  const values = (FORMATS_7800[format] || FORMATS_7800['160A']).values;
  const slots = [];
  for (let value = 1; value <= values; value++) {
    const shown = shownColor(format, start, [value, values], 0);
    if (!shown || !shown.color) continue;
    if (slots.some((slot) => slot.palette === shown.palette && slot.index === shown.color - 1)) continue;
    slots.push({value, palette: shown.palette, index: shown.color - 1});
  }
  return slots;
};

// The color byte nearest a CSS color ("#rrggbb").
export const cssToColor7800 = (css) => {
  const hex = String(css || '').replace('#', '');
  return nearestColor7800(hex.length === 6 ? [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16)) : [0, 0, 0]);
};

// The color that is see-through in an image without see-through pixels: the screen color set on the Playfield tab, else black (the
// screen color of a game with blocks).
export const importSeeThrough7800 = (config) => {
  const set = screenColor7800Of(config);
  return set === null ? 0 : set;
};

const copyPalettes = (palettes) => palettes.map((colors) => colors.slice());

// The colors a graphic's pixels have (color bytes, the most used first), and how many pixels each.
const colorCountsOf = (frames) => {
  const counts = new Map();
  frames.forEach((rows) => rows.forEach((row) => row.forEach((byte) => {
    if (byte !== null) counts.set(byte, (counts.get(byte) || 0) + 1);
  })));
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
};

// How far a graphic's colors are from what a palette shows (each pixel's color from the nearest of them).
const costOf = (counts, slots, palettes) => counts.reduce((sum, [byte, count]) => {
  const rgb = rgbOfByte(byte);
  return sum + count * Math.min(...slots.map((slot) => distance(rgbOfByte(palettes[slot.palette][slot.index]), rgb)));
}, 0);

/**
 * The palettes after a graphic's colors are put in `start`: the colors it already holds stay where they are, the others go in its other
 * colors (the most used first); colors past what it holds are left out (their pixels take the nearest).
 * @param {string} format the graphic's format.
 * @param {number} start the palette (the first of the group for a format of 4).
 * @param {Array<number>} colors the graphic's colors, the most used first.
 * @param {Array<Array<number>>} palettes the 8 palettes of 3 color bytes.
 * @return {Array<Array<number>>} the 8 palettes after (a copy).
 */
export const overwritePalette7800 = (format, start, colors, palettes) => {
  const next = copyPalettes(palettes);
  const slots = paletteSlots7800(format, start);
  const held = new Set();
  const free = slots.filter((slot) => {
    const byte = palettes[slot.palette][slot.index];
    const match = colors.find((color) => shade(color) === shade(byte));
    if (match !== undefined && !held.has(match)) {
      held.add(match);
      return false;
    }
    return true;
  });
  colors.filter((byte) => !held.has(byte)).slice(0, free.length).forEach((byte, i) => {
    next[free[i].palette][free[i].index] = byte;
  });
  return next;
};

// A graphic's pixels as the numbers of `start`'s colors: its color when the palette holds it, else the nearest (320C's pairs of two
// colors take the first's, as the editor makes them).
const pixelsIn = (format, start, frames, palettes) => {
  const slots = paletteSlots7800(format, start).map((slot) => {
    const byte = palettes[slot.palette][slot.index];
    return {...slot, byte, rgb: rgbOfByte(byte)};
  });
  const valueOf = new Map();
  const value = (byte) => {
    if (!valueOf.has(byte)) {
      const exact = slots.find((slot) => shade(slot.byte) === shade(byte));
      const rgb = rgbOfByte(byte);
      valueOf.set(byte, exact ? exact.value : slots.reduce((best, slot) => {
        const d = distance(slot.rgb, rgb);
        return d < best.d ? {d, value: slot.value} : best;
      }, {d: Infinity, value: slots.length ? slots[0].value : 1}).value);
    }
    return valueOf.get(byte);
  };
  return frames.map((rows) => rows.map((row) => {
    const out = row.map((byte) => (byte === null ? 0 : value(byte)));
    if (format === '320C') {
      for (let x = 0; x + 1 < out.length; x += 2) if (out[x] && out[x + 1]) out[x + 1] = out[x];
    }
    return out;
  }));
};

/**
 * Fits the graphics of an import into palettes (see the top of the file).
 * @param {Array<{name: string, format: string, frames: Array<Array<Array<?Array<number>>>>, starts: ?Array<number>, palette: ?number}>}
 *   graphics each graphic: its name (for ask), format, frames (rows of RGB colors or null for see-through, canvasColors7800), the palettes
 *   it can take (default: every one its format can) and the one it has (taken first when it holds its colors).
 * @param {Array<Array<number>>} palettes the 8 palettes of 3 color bytes the graphics are drawn in.
 * @param {function(Object): Promise<{action: string, palette: ?number}>} ask asked for a graphic whose colors no palette holds, with
 *   {name, format, colors (the graphic's color bytes, the most used first), nearest (the palette nearest them), choices: [{palette,
 *   colors: its color bytes now, after: its color bytes if overwritten}], palettes}; answers {action: 'nearest'}, {action: 'nearest-all'}
 *   (the nearest for this one and every one after), or {action: 'overwrite', palette}. Rejecting stops the import.
 * @param {?number} seeThrough a color byte that is see-through (the screen color) when no image of the import has see-through pixels:
 *   an image without them shows the screen color around what is drawn.
 * @return {Promise<{palettes: Array<Array<number>>, changed: boolean, results: Array<{palette: number, frames: Array<Array<Array<number>>>}>}>}
 *   the palettes after, whether they changed, and each graphic's palette and its frames' pixel numbers.
 */
export const fitImportPalettes7800 = async (graphics, palettes, ask, seeThrough = null) => {
  const hasSeeThrough = graphics.some((graphic) => graphic.frames.some((rows) => rows.some((row) => row.some((rgb) => rgb === null))));
  const clear = hasSeeThrough || seeThrough === null ? null : seeThrough;
  let current = copyPalettes(palettes);
  let changed = false;
  let nearestAll = false;
  const nearestOf = new Map();
  const byteOf = (rgb) => {
    const key = rgb.join(',');
    if (!nearestOf.has(key)) nearestOf.set(key, nearestColor7800(rgb));
    return nearestOf.get(key);
  };
  const prepared = graphics.map((graphic) => {
    const format = FORMATS_7800[graphic.format] ? graphic.format : '160A';
    const frames = graphic.frames.map((rows) => rows.map((row) => row.map((rgb) => {
      if (rgb === null) return null;
      const byte = byteOf(rgb);
      return byte === clear ? null : byte;
    })));
    return {graphic, format, frames, counts: colorCountsOf(frames)};
  });
  // (The graphics of the most colors first: one of fewer colors that a palette given to one of them holds then shares it, without a
  // question. Each graphic's pixels are worked out at the end, in the palettes as they are then.)
  const starts = new Array(graphics.length);
  const queue = prepared.map((_, i) => i).sort((a, b) => prepared[b].counts.length - prepared[a].counts.length || a - b);
  for (const i of queue) {
    const {graphic, format, counts} = prepared[i];
    const colors = counts.map(([byte]) => byte);
    const usable = paletteStarts7800(format);
    const allowed = (graphic.starts && graphic.starts.length ? graphic.starts.filter((start) => usable.includes(start)) : usable);
    const order = allowed.length ? allowed : usable;
    const preferred = order.includes(graphic.palette) ? [graphic.palette, ...order.filter((start) => start !== graphic.palette)] : order;
    const holds = (start) => {
      const shades = paletteSlots7800(format, start).map((slot) => shade(current[slot.palette][slot.index]));
      return colors.every((byte) => shades.includes(shade(byte)));
    };
    let start = preferred.find(holds);
    if (start === undefined) {
      const nearest = preferred.reduce((best, each) => {
        const cost = costOf(counts, paletteSlots7800(format, each), current);
        return cost < best.cost ? {cost, start: each} : best;
      }, {cost: Infinity, start: preferred[0]}).start;
      start = nearest;
      if (!nearestAll) {
        const choices = order.map((palette) => {
          const slots = paletteSlots7800(format, palette);
          const after = overwritePalette7800(format, palette, colors, current);
          return {palette, colors: slots.map((slot) => current[slot.palette][slot.index]), after: slots.map((slot) => after[slot.palette][slot.index])};
        });
        const answer = await ask({name: graphic.name, format, colors, nearest, choices, palettes: copyPalettes(current)});
        if (answer && answer.action === 'overwrite' && order.includes(answer.palette)) {
          start = answer.palette;
          current = overwritePalette7800(format, start, colors, current);
          changed = true;
        } else if (answer && answer.action === 'nearest-all') {
          nearestAll = true;
        }
      }
    }
    starts[i] = start;
  }
  const results = prepared.map(({format, frames}, i) => ({palette: starts[i], frames: pixelsIn(format, starts[i], frames, current)}));
  return {palettes: current, changed, results};
};
