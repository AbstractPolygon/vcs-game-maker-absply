'use strict';

// Images imported into a picture of a second console project (asked 2026-12-21: "picture cards should also have import button like sprite
// cards"; views/PictureEditor.vue): each image a frame, each pixel the number of the picture's color nearest it; a pixel mostly see-through
// in the image, or nearest the screen color, is see-through (0), as the screen color is what shows there.

const rgbOf = (css) => {
  const hex = String(css || '').replace('#', '');
  return hex.length === 6 ? [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) : [0, 0, 0];
};

// (Weighted by how the eye sees each of red, green and blue.)
const distance = (a, b) => 2 * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + 3 * (a[2] - b[2]) ** 2;

/**
 * The pixels of a picture's frame from a canvas of its size.
 * @param {HTMLCanvasElement} canvas the image, drawn at the frame's width and height (one canvas pixel a picture pixel).
 * @param {string[]} colors the CSS colors of the picture's numbers (value 1 first: PictureEditor's indexColors).
 * @param {string} screenColor the CSS color of the screen (see-through pixels show it).
 * @return {Array<Array<number>>} rows of numbers, 0 see-through.
 */
export const canvasToPicturePixels7800 = (canvas, colors, screenColor) => {
  const {width, height} = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const candidates = [{value: 0, rgb: rgbOf(screenColor)}, ...(colors || []).map((css, i) => ({value: i + 1, rgb: rgbOf(css)}))];
  return Array.from({length: height}, (_, y) => Array.from({length: width}, (__, x) => {
    const at = (y * width + x) * 4;
    if (data[at + 3] < 128) return 0;
    const rgb = [data[at], data[at + 1], data[at + 2]];
    return candidates.reduce((best, each) => {
      const d = distance(each.rgb, rgb);
      return d < best.d ? {value: each.value, d} : best;
    }, {value: 0, d: Infinity}).value;
  }));
};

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
