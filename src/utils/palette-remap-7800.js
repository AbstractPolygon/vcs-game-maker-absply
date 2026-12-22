'use strict';

// Palettes moved on a second console project keep what is drawn looking the same (asked 2026-12-21: "when rearranging palettes, auto
// remap colors to correct palette colors"): a graphic in a palette that moved is given the palette's new number. order is the row's new
// order (order[i]: the palette whose colors are now number i). Each function takes a copy of stored data (JSON) and returns it changed, or
// null when nothing in it changed.
// Which data a row's move reaches (components/Palettes7800.vue):
//   the project's palettes: the sprites (an animation's palette and each frame's that sets one), the tiles, the text frames, and the score's
//     and the text's palettes (Score and Text tabs);
//   a band's: the tiles' palettes in that band;
//   the title's (the Title and Pictures tabs show them): the title's graphics (their group of four) and the pictures.
// A background's palettes are its colors alone: moving them reaches nothing else.
import {FORMATS_7800, formatOf, hasFramePalette, paletteOf} from './sprite-7800';
import {pictureFrames7800} from './pictures-7800';
import {TILE_BAND_PALETTE_FIELDS_7800, tileFormatOf} from './tiles-7800';

const stepOf = (format) => (FORMATS_7800[format] || FORMATS_7800['160A']).paletteStep;

// A palette number's new number, taking its step (a format of 4 palettes, 160B, 320B and 320C, takes the group of 4 from 0 or 4): a group
// is moved only when its 4 palettes went together, in the same order, to a group's place; else it stays. A value that is not a palette
// number comes back as it is.
export const remapPalette7800 = (value, order, step = 1) => {
  const number = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isInteger(number) || number < 0 || number > 7) return value;
  if (step <= 1) return order.indexOf(number);
  const first = number - (number % step);
  const to = Array.from({length: step}, (_, i) => order.indexOf(first + i));
  const together = to[0] % step === 0 && to.every((place, i) => place === to[0] + i);
  return together ? to[0] + (number - first) : number;
};

// The palette a pixel of value v (above 0) takes in a format of a group of 4 palettes drawn from group `first` (utils/sprite-7800.js
// shownColor): 160B's numbers 1 to 12 are 3 colors of each of the 4, 320C's 1 to 3 the group's palettes 1 to 3, 320B's all the first's.
const pixelPaletteOf = (format, first, v) => {
  if (format === '160B') return first + Math.floor((v - 1) / 3);
  if (format === '320C') return first + Math.min(3, v);
  return first;
};
// A pixel's new value when its palette is now number `to` of group `group`.
const pixelValueOf = (format, v, to, group) => {
  if (format === '160B') return (to - group) * 3 + ((v - 1) % 3) + 1;
  if (format === '320C') return to - group;
  return v;
};

/**
 * A graphic drawn in `palette` (its format's palette, 0 to 7) after palettes moved: in a format of one palette its new number; in one
 * of a group of 4 (160B, 320B, 320C), when the palettes its pixels use all went to one group (320C's to palettes 1 to 3 of it, 320B's
 * to its first), the group and each pixel's new value, so it looks the same, else null (it stays: some of its colors change).
 * @param {string} format its format (FORMATS_7800).
 * @param {number} palette its palette.
 * @param {Array<Array<Array<number>>>} frames its frames' pixels.
 * @param {Array<number>} order the row's new order.
 * @return {?{palette: number, frames: Array<Array<Array<number>>>, colorMap: ?function(number): ?number}} frames the pixels after (the
 *   same arrays when none changed); colorMap the new place of palette color n (0 to 11, n / 3 the palette of the group) for the title's
 *   picture cards (null: none).
 */
export const remapGraphic7800 = (format, palette, frames, order) => {
  const step = stepOf(format);
  if (step <= 1) {
    const to = remapPalette7800(palette, order, 1);
    const group = palette & 4;
    const toGroup = to & 4;
    return {palette: to, frames, colorMap: (n) => {
      const moved = order.indexOf(group + Math.floor(n / 3));
      return (moved & 4) === toGroup ? (moved - toGroup) * 3 + (n % 3) : null;
    }};
  }
  const first = palette - (palette % step);
  const used = new Set();
  frames.forEach((rows) => (rows || []).forEach((row) => (row || []).forEach((value) => {
    const v = Math.round(Number(value) || 0);
    if (v > 0) used.add(pixelPaletteOf(format, first, v));
  })));
  if (!used.size) return {palette: remapPalette7800(first, order, step), frames, colorMap: null};
  const places = [...used].map((p) => order.indexOf(p));
  const group = places[0] - (places[0] % 4);
  if (places.some((place) => place - (place % 4) !== group)) return null;
  if (format === '320C' && places.some((place) => place === group)) return null;
  if (format === '320B' && places[0] !== group) return null;
  let changed = group !== first;
  const next = frames.map((rows) => (rows || []).map((row) => (row || []).map((value) => {
    const v = Math.round(Number(value) || 0);
    if (v <= 0) return value;
    const to = pixelValueOf(format, v, order.indexOf(pixelPaletteOf(format, first, v)), group);
    if (to !== v) changed = true;
    return to;
  })));
  const colorMap = format === '160B' ? (n) => {
    const moved = order.indexOf(first + Math.floor(n / 3));
    return moved - (moved % 4) === group ? (moved - group) * 3 + (n % 3) : null;
  } : null;
  return {palette: group, frames: changed ? next : frames, colorMap};
};

// Sets field of item to its new number; true when it changed.
const remapField = (item, field, order, step) => {
  if (!item || item[field] === undefined || item[field] === null || item[field] === '') return false;
  const next = remapPalette7800(item[field], order, step);
  if (next === item[field] || Number(next) === Number(item[field])) return false;
  item[field] = next;
  return true;
};

// Sets field of item (missing: palette 0) to its new number; true when it changed.
const remapNumber = (item, field, order, step) => {
  const now = item[field] === undefined || item[field] === null || item[field] === '' ? 0 : Number(item[field]);
  const next = remapPalette7800(now, order, step);
  if (next === now) return false;
  item[field] = next;
  return true;
};

// The sprites (playerAnimations: {animations: [{palette7800, format7800, frames: [{palette7800?}]}]}).
export const remapSprites7800 = (data, order, screen) => {
  if (!data || !Array.isArray(data.animations)) return null;
  let changed = false;
  data.animations.forEach((animation) => {
    const format = formatOf(animation, screen);
    const step = stepOf(format);
    const frames = animation.frames || [];
    if (step <= 1) {
      if (remapNumber(animation, 'palette7800', order, step)) changed = true;
      frames.forEach((frame) => {
        if (hasFramePalette(frame) && remapField(frame, 'palette7800', order, step)) changed = true;
      });
      return;
    }
    // (A format of a group of 4: the frames in the animation's palette together, a frame with its palette by itself.)
    const before = JSON.stringify(animation);
    const shared = frames.filter((frame) => !hasFramePalette(frame));
    const together = remapGraphic7800(format, paletteOf(animation, format), shared.map((frame) => frame.pixels), order);
    if (together) {
      animation.palette7800 = together.palette;
      shared.forEach((frame, i) => {
        frame.pixels = together.frames[i];
      });
    }
    frames.filter(hasFramePalette).forEach((frame) => {
      const alone = remapGraphic7800(format, paletteOf(frame, format), [frame.pixels], order);
      if (!alone) return;
      frame.palette7800 = alone.palette;
      frame.pixels = alone.frames[0];
    });
    if (JSON.stringify(animation) !== before) changed = true;
  });
  return changed ? data : null;
};

// The tiles (backgrounds: {tiles7800: [{palette7800, palette7800Top?, palette7800Bottom?, pixels}], tileFormat7800}), for the project's
// palettes (band null) or a band's. A tile with no band palette set takes its main palette in the bands; moving the project's palettes
// leaves the bands' as they were, so such a tile is given its band palette (the number it had) before its palette changes. In a format of
// a group of 4 a tile's pixels are given their new values (remapGraphic7800) only for the project's palettes with no band shown
// (bandsShown false): the bands draw the same pixels in palettes that did not move.
export const remapTiles7800 = (data, order, screen, band = null, bandsShown = true) => {
  if (!data || !Array.isArray(data.tiles7800)) return null;
  const format = tileFormatOf(data, screen);
  const step = stepOf(format);
  const unset = (value) => value === undefined || value === null || value === '';
  let changed = false;
  data.tiles7800.forEach((tile) => {
    if (step > 1 && !band && !bandsShown) {
      const result = remapGraphic7800(format, paletteOf(tile, format), [tile.pixels || []], order);
      if (result && (Number(result.palette) !== Number(unset(tile.palette7800) ? 0 : tile.palette7800) || result.frames[0] !== (tile.pixels || []))) {
        tile.palette7800 = result.palette;
        if (result.frames[0] !== (tile.pixels || [])) tile.pixels = result.frames[0];
        changed = true;
      }
      return;
    }
    if (band) {
      const field = TILE_BAND_PALETTE_FIELDS_7800[band];
      const now = unset(tile[field]) ? (unset(tile.palette7800) ? 0 : tile.palette7800) : tile[field];
      const next = remapPalette7800(now, order, step);
      if (Number(next) !== Number(now)) {
        tile[field] = next;
        changed = true;
      }
      return;
    }
    const now = unset(tile.palette7800) ? 0 : tile.palette7800;
    const next = remapPalette7800(now, order, step);
    if (Number(next) === Number(now)) return;
    Object.values(TILE_BAND_PALETTE_FIELDS_7800).forEach((field) => {
      if (unset(tile[field])) tile[field] = now;
    });
    tile.palette7800 = next;
    changed = true;
  });
  return changed ? data : null;
};

// The text frames (textFrames7800: {frames: [{palette7800}]}), in the tiles' format.
export const remapTextFrames7800 = (data, order, tileFormat) => {
  if (!data || !Array.isArray(data.frames)) return null;
  const step = stepOf(tileFormat);
  let changed = false;
  data.frames.forEach((frame) => {
    if (remapNumber(frame, 'palette7800', order, step)) changed = true;
  });
  return changed ? data : null;
};

// The score's and the text's palettes (configuration: scorePalette7800, textPalette7800; one palette each; missing, the defaults').
export const remapConfigPalettes7800 = (config, order, defaults = {}) => {
  if (!config) return null;
  let changed = false;
  ['scorePalette7800', 'textPalette7800'].forEach((field) => {
    const now = config[field] === undefined || config[field] === null || config[field] === '' ? defaults[field] : config[field];
    const next = remapPalette7800(now, order, 1);
    if (next === undefined || Number(next) === Number(now)) return;
    config[field] = next;
    changed = true;
  });
  return changed ? config : null;
};

// The title's graphics (titleScreen: {screens: [{cards: [{paletteGroup7800?}]}]}; a card without a group takes the Title palettes setting,
// configuration's titlePalettes7800, 0 or 4). A Picture card's colors (colors7800, fixedColors7800: palette color n, 0 to 11, of its
// picture's group) go to their colors' new places, colorMaps (remapPictures7800) giving them by picture id.
export const remapTitle7800 = (title, order, colorMaps = new Map()) => {
  if (!title || !Array.isArray(title.screens)) return null;
  let changed = false;
  title.screens.forEach((screen) => (screen.cards || []).forEach((card) => {
    if ((card.paletteGroup7800 === 0 || card.paletteGroup7800 === 4) && remapField(card, 'paletteGroup7800', order, 4)) changed = true;
    const colorMap = card.pictureId !== undefined && colorMaps.get(String(card.pictureId));
    if (!colorMap) return;
    if (Array.isArray(card.colors7800)) {
      const next = Array(12).fill(null);
      card.colors7800.forEach((color, n) => {
        if (color === null || color === undefined || color === '') return;
        const to = colorMap(n);
        if (to !== null && to >= 0 && to < 12) next[to] = color;
      });
      if (JSON.stringify(next) !== JSON.stringify(card.colors7800)) {
        card.colors7800 = next;
        changed = true;
      }
    }
    if (Array.isArray(card.fixedColors7800)) {
      const next = card.fixedColors7800.map((n) => colorMap(Number(n))).filter((n) => n !== null && n >= 0 && n < 12);
      if (JSON.stringify(next) !== JSON.stringify(card.fixedColors7800)) {
        card.fixedColors7800 = next;
        changed = true;
      }
    }
  }));
  return changed ? title : null;
};
export const remapTitleSetting7800 = (config, order) => {
  if (!config) return null;
  const now = Number(config.titlePalettes7800) === 4 ? 4 : 0;
  const next = remapPalette7800(now, order, 4);
  if (next === now) return null;
  config.titlePalettes7800 = next;
  return config;
};

// The pictures (pictures7800: {pictures: [{palette7800, format7800, frames: [{pixels}]}]}; a picture kept before frames: its pixels).
// colorMaps is given each changed picture's colorMap (remapGraphic7800) by its id, for the title's Picture cards.
export const remapPictures7800 = (data, order, screen, colorMaps = new Map()) => {
  if (!data || !Array.isArray(data.pictures)) return null;
  let changed = false;
  data.pictures.forEach((picture) => {
    const format = formatOf(picture, screen);
    const frames = pictureFrames7800(picture);
    const now = paletteOf(picture, format);
    const result = remapGraphic7800(format, now, frames.map((frame) => frame.pixels), order);
    if (!result) return;
    const pixelsChanged = result.frames.some((pixels, i) => pixels !== frames[i].pixels);
    if (result.palette === now && !pixelsChanged) return;
    picture.palette7800 = result.palette;
    if (pixelsChanged) {
      if (Array.isArray(picture.frames) && picture.frames.length) {
        picture.frames.forEach((frame, i) => {
          frame.pixels = result.frames[i];
        });
      } else {
        picture.pixels = result.frames[0];
      }
    }
    if (result.colorMap) colorMaps.set(String(picture.id), result.colorMap);
    changed = true;
  });
  return changed ? data : null;
};
