'use strict';

// Images imported into a picture of a second console project (asked 2026-12-21: "picture cards should also have import button like sprite
// cards"; views/PictureEditor.vue): the size they are brought to. Their colors: utils/palette-import-7800.js.

/**
 * The size an image is brought to when it gives a picture its size: at most the widest and the tallest picture (both shrunk by the same
 * amount), its width in whole bytes of the format.
 * @param {number} imageWidth the image's width in pixels (a picture pixel each).
 * @param {number} imageHeight its height.
 * @param {number} maxWidth the widest a picture of the format can be.
 * @param {number} maxHeight the tallest a picture can be.
 * @param {number} step the format's pixels in a byte.
 * @return {{columns: number, rows: number}} the picture's width and height.
 */
export const importSize7800 = (imageWidth, imageHeight, maxWidth, maxHeight, step) => {
  const scale = Math.min(1, maxWidth / Math.max(1, imageWidth), maxHeight / Math.max(1, imageHeight));
  const columns = Math.min(maxWidth, Math.max(step, Math.ceil(Math.round(imageWidth * scale) / step) * step));
  const rows = Math.min(maxHeight, Math.max(1, Math.round(imageHeight * scale)));
  return {columns, rows};
};
