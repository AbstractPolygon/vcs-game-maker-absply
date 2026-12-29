// smooth: false draws each pixel of the image as it is, without blending neighbors (the second console's color imports, which take each
// pixel's color).
export const createResizedCanvas = (img, width, height, smooth = true) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = smooth;
  ctx.drawImage(img, 0, 0, width, height);

  return canvas;
};

// Same as createResizedCanvas above, but draws from a sub-rectangle of img
// (sx/sy/sw/sh) instead of the whole thing - used to pull one frame's
// region out of a sprite-strip image (see PlayerEditor.vue's Aseprite
// import) rather than resizing the entire strip.
export const createCroppedResizedCanvas = (img, sx, sy, sw, sh, width, height, smooth = true) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = smooth;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);

  return canvas;
};

// A region of img (sx, sy, sw, sh) one image pixel a canvas pixel, in a canvas of width by height: cut at its right and bottom, or
// see-through past the region (the second console's color imports, at the graphic's size).
export const createCroppedCanvas = (img, sx, sy, sw, sh, width, height) => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const w = Math.min(sw, width);
  const h = Math.min(sh, height);
  if (w > 0 && h > 0) canvas.getContext('2d').drawImage(img, sx, sy, w, h, 0, 0, w, h);

  return canvas;
};

// A region of img at width by height for the second console's color imports: one image pixel a canvas pixel when it fits (see-through
// past it), else shrunk to the size without blending neighbors.
export const createFittedCanvas = (img, sx, sy, sw, sh, width, height) => (sw <= width && sh <= height ?
  createCroppedCanvas(img, sx, sy, sw, sh, width, height) : createCroppedResizedCanvas(img, sx, sy, sw, sh, width, height, false));
