'use strict';

// The pictures of a second console project (asked 2026-12-17: "A new pictures tab, separate from title tab and sprite tab"): big
// graphics shown during the game by the Picture blocks (blocks/picture.js), drawn on the Pictures tab (views/PictureEditor.vue) and made
// into graphics by generators/b7800/pictures.js. A picture is kept as a sprite animation's frame is (utils/sprite-7800.js): a format
// (format7800, one of the two the display mode shows), a palette (palette7800) and its pixels (0 see-through, 1 up to the format's
// colors), any width up to the screen's and any height up to the screen's.
import {FORMATS_7800} from './sprite-7800';

// The widest a picture can be: the screen, in the format's pixels (320 in a 320 format); and the tallest (the tallest screen).
export const pictureMaxWidth7800 = (format) => ((FORMATS_7800[format] || FORMATS_7800['160A']).screen.startsWith('320') ? 320 : 160);
export const PICTURE_MAX_HEIGHT_7800 = 240;

// A picture's width and height (its widest row, its rows).
export const pictureWidth7800 = (picture) => Math.max(1, ...((picture && picture.pixels) || []).map((row) => (row || []).length));
export const pictureHeight7800 = (picture) => Math.max(1, ((picture && picture.pixels) || []).length);

// A new picture: 32 by 16 pixels, see-through.
export const newPicture7800 = (id, format) => ({
  id,
  name: `Picture ${id}`,
  format7800: format,
  palette7800: 0,
  pixels: Array.from({length: 16}, () => Array(32).fill(0)),
});

// The stored pictures ({pictures: [...]}), with what an older or empty store lacks.
export const processPicturesStorageDefaults = (storage) => {
  const value = storage && storage.value;
  const pictures = value && Array.isArray(value.pictures) ? value.pictures : [];
  return {...(value || {}), pictures: pictures.filter((picture) => picture && typeof picture === 'object')
      .map((picture) => ({...picture, pixels: Array.isArray(picture.pixels) && picture.pixels.length ? picture.pixels : [[0]]}))};
};
