'use strict';

// The pictures of a second console project (asked 2026-12-17: "A new pictures tab, separate from title tab and sprite tab"): big
// graphics shown during the game by the Picture blocks (blocks/picture.js), drawn on the Pictures tab (views/PictureEditor.vue) and made
// into graphics by generators/b7800/pictures.js. A picture is kept as a sprite animation's frame is (utils/sprite-7800.js): a format
// (format7800, one of the two the display mode shows), a palette (palette7800) and its pixels (0 see-through, 1 up to the format's
// colors), any width up to the screen's and any height up to the screen's.
// A picture has frames (asked 2026-12-20: "pictures should also support multiple animation frames"), played as a sprite animation's are:
// frames [{id, pixels, duration (frames of the game, 1 to 255)}], all of the picture's size, and loop (false: played once, staying on the
// last frame). A picture kept before then has its pixels alone: it is read as one frame.
import {FORMATS_7800} from './sprite-7800';
import {clampFrameDuration} from './duration';

// The widest a picture can be: the screen, in the format's pixels (320 in a 320 format); and the tallest (the tallest screen).
export const pictureMaxWidth7800 = (format) => ((FORMATS_7800[format] || FORMATS_7800['160A']).screen.startsWith('320') ? 320 : 160);
export const PICTURE_MAX_HEIGHT_7800 = 240;

export const PICTURE_DEFAULT_DURATION_7800 = 8;

// A picture's frames: its frames, else its pixels as one frame (a picture kept before frames came in).
export const pictureFrames7800 = (picture) => {
  if (picture && Array.isArray(picture.frames) && picture.frames.length) return picture.frames;
  return [{id: 1, pixels: (picture && Array.isArray(picture.pixels) && picture.pixels.length) ? picture.pixels : [[0]],
    duration: PICTURE_DEFAULT_DURATION_7800}];
};
// A frame's duration in frames of the game (1 to 255).
export const pictureFrameDuration7800 = (frame) => Math.min(255, clampFrameDuration(frame && frame.duration));
// Whether a picture plays its frames again after the last (else it stays on the last).
export const pictureLoops7800 = (picture) => !picture || picture.loop !== false;

// A picture's width and height (its first frame's widest row and its rows: the frames are all one size).
export const pictureWidth7800 = (picture) => Math.max(1, ...(pictureFrames7800(picture)[0].pixels || []).map((row) => (row || []).length));
export const pictureHeight7800 = (picture) => Math.max(1, (pictureFrames7800(picture)[0].pixels || []).length);

// A new picture: one frame of 32 by 16 pixels, see-through, played in a loop.
export const newPicture7800 = (id, format) => ({
  id,
  name: `Picture ${id}`,
  format7800: format,
  palette7800: 0,
  loop: true,
  frames: [{id: 1, pixels: Array.from({length: 16}, () => Array(32).fill(0)), duration: PICTURE_DEFAULT_DURATION_7800}],
});

// The stored pictures ({pictures: [...]}), with what an older or empty store lacks: each with its frames (pixels alone made into one).
export const processPicturesStorageDefaults = (storage) => {
  const value = storage && storage.value;
  const pictures = value && Array.isArray(value.pictures) ? value.pictures : [];
  return {...(value || {}), pictures: pictures.filter((picture) => picture && typeof picture === 'object').map((picture) => {
    const rest = {...picture};
    delete rest.pixels;
    const frames = pictureFrames7800(picture).map((frame, i) => ({...frame, id: frame.id || i + 1,
      pixels: Array.isArray(frame.pixels) && frame.pixels.length ? frame.pixels : [[0]], duration: pictureFrameDuration7800(frame)}));
    return {...rest, frames};
  })};
};
