'use strict';

// About how many ROM bytes an item of an Atari 7800 project takes, shown beside its ID until a build measures it (see utils/graphic-bytes.js
// and the romBytes the 7800 generator counts, generators/b7800.js): worked out as the generator keeps it, but not knowing which blocks use
// it or which tables the build has.
import {FORMATS_7800, formatOf} from './sprite-7800';
import {playfieldToMatrix} from './pixels';
import {framesToRuns, runBytes, soundEffectFrames} from '../generators/b7800/sound';

const zoneOf = (config) => (Number((config || {}).zoneHeight7800) === 8 ? 8 : 16);
const screenOf = (config) => (['160A', '320A', '320B'].includes((config || {}).displayMode7800) ? config.displayMode7800 : '160A');
const rowsOf = (pixels) => (Array.isArray(pixels) ? pixels : playfieldToMatrix(String(pixels || '.')));

/**
 * An animation of the Sprites tab: its frames in a graphics block (the widest frame's bytes across, on each line of a zone, for each zone the
 * tallest is high) and its bytes in the animation tables (its frames, start and palette, and each frame's duration).
 * @param {!Object} animation
 * @param {!Object} config
 * @return {number}
 */
export const estimateAnimationBytes7800 = (animation, config) => {
  const frames = (animation && animation.frames && animation.frames.length) ? animation.frames : [{pixels: [[1]]}];
  const zone = zoneOf(config);
  const perByte = FORMATS_7800[formatOf(animation, screenOf(config))].perByte;
  const rows = frames.map((frame) => rowsOf(frame.pixels));
  const width = Math.max(1, ...rows.map((frame) => Math.max(0, ...frame.map((row) => (Array.isArray(row) ? row.length : 0)))));
  const height = Math.max(1, ...rows.map((frame) => frame.length));
  return frames.length * Math.ceil(width / perByte) * Math.ceil(height / zone) * zone + 3 + frames.length;
};
export const ANIMATION_BYTES_ESTIMATE_TITLE_7800 = 'About how many ROM bytes this animation takes: its frames in the graphics blocks (the ' +
  'widest frame\'s bytes across, on each line of a zone, for each zone it is high) and its bytes in the animation tables; a build measures it';

/**
 * A background of the Playfield tab: a byte a cell of its map, and its place and size in the tables by id (4 bytes).
 * @param {!Object} background
 * @return {?number}
 */
export const estimateBackgroundBytes7800 = (background) => {
  const map = background && background.map7800;
  if (!map) return null;
  return (map.cells || []).reduce((total, row) => total + (Array.isArray(row) ? row.length : 0), 0) + 4;
};
export const BACKGROUND_BYTES_ESTIMATE_TITLE_7800 = 'About how many ROM bytes this background takes: a byte a cell of its map, and its place and ' +
  'size in the tables (the tiles are counted once, for all the backgrounds); a build measures it';

/**
 * A sound of the Sound tab: its runs of frames with the same registers, 3 bytes a run, and the 0 that ends them.
 * @param {!Object} sound
 * @return {?number} Null for an AtariVox sound.
 */
export const estimateSoundBytes7800 = (sound) => {
  if (!sound || sound.isAtariVox) return null;
  return framesToRuns(soundEffectFrames(sound)).flatMap(runBytes).length + 1;
};
export const SOUND_BYTES_ESTIMATE_TITLE_7800 = 'About how many ROM bytes this sound takes: its runs of frames (3 bytes a run); the code of the ' +
  'blocks that play it is not counted; a build measures it';

/**
 * A message of the Text tab: a line of 12 letters (the first, and the second when it wraps to line 2), a byte a letter, or a byte two
 * letters when the tiles are 8 clocks wide (generators/b7800/text.js draws a pair of letters in a character then: 6 a line).
 * @param {!Object} entry
 * @param {boolean} pairs Whether two letters share a byte.
 * @return {number}
 */
export const estimateTextBytes7800 = (entry, pairs) => (entry && entry.wrapToLine2 && String(entry.text || '').length > 12 ? 2 : 1) * (pairs ? 6 : 12);
export const TEXT_BYTES_ESTIMATE_TITLE_7800 = 'About how many ROM bytes this message takes: a byte a character of each line it shows (12 letters ' +
  'a line, two letters a character when the tiles are 8 clocks wide); a scrolling message keeps its letters again; a build measures it';

export const DATA_BYTES_ESTIMATE_TITLE_7800 = 'About how many ROM bytes this table takes: its values and the jump over them (it is kept once); ' +
  'a build measures it';
