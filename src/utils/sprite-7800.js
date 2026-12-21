'use strict';

// The graphics formats of Atari 7800 sprites (MARIA's modes), shared by the Sprites tab's 7800 mode (components/PlayerEditor.vue) and the
// 7800basic generator (generators/b7800/sprites.js). A screen (the project's display mode) shows the format of its name and one other: 160A and
// 160B, 320A and 320C, 320B and 320D. A sprite's picture keeps a value for each pixel, 0 for see-through and 1 up to the format's colors;
// what a value shows depends on the format and the palette the sprite is drawn in (see shownColor), checked with 7800basic's incgraphic
// and the js7800 emulator.
import {NTSC_7800_COLORS} from './palette-7800';

// perByte: pixels in a byte of graphics (the width of a sprite is a whole number of bytes); values: the colors a pixel can have;
// paletteStep: the palettes a sprite can be drawn in go up in steps of this (4: palette 0 or 4, the format taking its colors from
// several palettes, or ignoring the low palette bits).
export const FORMATS_7800 = {
  '160A': {screen: '160A', perByte: 4, values: 3, paletteStep: 1},
  '160B': {screen: '160A', perByte: 2, values: 12, paletteStep: 4},
  '320A': {screen: '320A', perByte: 8, values: 1, paletteStep: 1},
  '320C': {screen: '320A', perByte: 4, values: 3, paletteStep: 4},
  '320B': {screen: '320B', perByte: 4, values: 3, paletteStep: 4},
  '320D': {screen: '320B', perByte: 8, values: 1, paletteStep: 1},
};

// What each format is for, in the Sprites tab.
export const FORMAT_DESCRIPTIONS_7800 = {
  '160A': '3 colors of the palette, pixels 2 wide',
  '160B': '12 colors (palettes 0 to 3, or 4 to 7), pixels 2 wide',
  '320A': '1 color, pixels 1 wide',
  '320C': '3 colors (color 2 of the 3 palettes after the one picked), pixels 1 wide; both pixels of a pair have the same color',
  '320B': '3 colors, pixels 1 wide; a pair of pixels shows only when one is color 2 or 3, and color 1 only in such a pair',
  '320D': '1 color, pixels 1 wide; the palette and the column choose the colors of the pixels on and off',
};

// The formats a screen shows: the one of its name first.
export const formatsOfScreen = (screen) => Object.keys(FORMATS_7800).filter((format) => FORMATS_7800[format].screen === screen)
    .sort((a, b) => (a === screen ? -1 : b === screen ? 1 : 0));

// An animation's format on a screen: the one it picked, when the screen shows it, else the screen's.
export const formatOf = (animation, screen) => {
  const wanted = animation && animation.format7800;
  return FORMATS_7800[wanted] && FORMATS_7800[wanted].screen === screen ? wanted : (FORMATS_7800[screen] ? screen : '160A');
};

// An animation's palette (0 to 7) in its format: 0 to 7 rounded down to the format's step.
export const paletteOf = (animation, format) => {
  const step = (FORMATS_7800[format] || FORMATS_7800['160A']).paletteStep;
  const palette = Math.max(0, Math.min(7, Math.round(Number(animation && animation.palette7800)) || 0));
  return palette - (palette % step);
};

// A frame's palette: the one picked for it (a palette card of the Sprites tab) or else its animation's, in the format's steps.
export const hasFramePalette = (frame) => !!frame && frame.palette7800 !== undefined && frame.palette7800 !== null;
export const framePaletteOf = (animation, frame, format) => paletteOf(hasFramePalette(frame) ? frame : animation, format);

// An animation's width in pixels: a whole number of the format's bytes, at least one.
export const widthStepOf = (format) => (FORMATS_7800[format] || FORMATS_7800['160A']).perByte;

/**
 * What a pixel shows.
 * @param {string} format The sprite's format.
 * @param {number} palette The palette it is drawn in (0 to 7).
 * @param {Array<number>} row The values of the pixel's row.
 * @param {number} x The pixel's column.
 * @return {?{palette: number, color: number}} The palette color it shows (color 0 for the background color, BACKGRND), or null when it is
 *   see-through.
 */
export const shownColor = (format, palette, row, x) => {
  const value = Math.max(0, Math.round(Number(row[x]) || 0));
  const high = palette & 4;
  switch (format) {
    case '160B':
      return value ? {palette: high + Math.floor((value - 1) / 3), color: ((value - 1) % 3) + 1} : null;
    case '320A':
      return value ? {palette, color: 2} : null;
    case '320C': {
      // (A pixel that is off shows the background color beside one that is on.)
      const pair = x - (x % 2);
      if (!value) return (Number(row[pair]) || 0) || (Number(row[pair + 1]) || 0) ? {palette: high, color: 0} : null;
      return {palette: high + Math.min(3, value), color: 2};
    }
    case '320B': {
      // (A pair of pixels shows only when one of them is color 2 or 3; a pixel of value 0 in it shows the background color.)
      const pair = x - (x % 2);
      if ((Number(row[pair]) || 0) < 2 && (Number(row[pair + 1]) || 0) < 2) return null;
      return {palette: high, color: Math.min(3, value)};
    }
    case '320D': {
      // (Each pixel's color is its bit and one of the palette's two low bits, the higher one in an even column; a pair of pixels shows
      // only when one of them is color 2 or 3, as in 320B.)
      const colorAt = (column) => ((Number(row[column]) || 0) ? 2 : 0) + ((column % 2 ? palette : palette >> 1) & 1);
      const pair = x - (x % 2);
      if (colorAt(pair) < 2 && colorAt(pair + 1) < 2) return null;
      return {palette: high, color: colorAt(x)};
    }
    default:
      return value ? {palette, color: Math.min(3, value)} : null;
  }
};

// The palettes a sprite drawn in `palette` takes its colors from: 160B's group of four, 320B's first of the group only (the chip ignores
// the two low palette bits), 320C's last three of the group (its numbers 1 to 3), the picked one in the other formats. (320D's colors are
// all of the group's first palette too, but the picked palette chooses which of them, so the picked one is shown.)
export const palettesShownOf = (format, palette) => {
  if (format === '320D') return [palette];
  const count = (FORMATS_7800[format] || FORMATS_7800['160A']).values;
  const used = new Set();
  for (let value = 1; value <= count; value++) {
    const shown = shownColor(format, palette, [value, count], 0);
    if (shown && shown.color) used.add(shown.palette);
  }
  return [...used];
};

// The palettes a format can take its colors from at all (320B: 0 and 4; 320C: all but 0 and 4).
export const palettesUsableOf = (format) => {
  const step = (FORMATS_7800[format] || FORMATS_7800['160A']).paletteStep;
  return [...new Set([0, 4].flatMap((group) => (step > 1 ? palettesShownOf(format, group) : [0, 1, 2, 3].map((i) => group + i))))];
};

// The value a format keeps in a picture's pixel: 0 up to its colors (320D's pixel is on or off).
export const clampValue = (format, value) => Math.max(0, Math.min((FORMATS_7800[format] || FORMATS_7800['160A']).values, Math.round(Number(value)) || 0));

// The index a pixel has in the PNG incgraphic reads (320D: 0 or 2 in an even column, 1 or 3 in an odd one, as 7800basic wants it).
export const pngIndexOf = (format, value, x) => (format === '320D' ? (value ? 2 : 0) + (x % 2) : value);
// incgraphic's color list for the format: each PNG index as itself (160B's 1 to 12 are its 12 colors in order: incgraphic skips the
// see-through values between them).
export const incgraphicColors = (format) => Array.from({length: format === '160B' ? 13 : format === '320A' ? 2 : 4}, (_, i) => i);

// The screen's background color set on the Playfield tab (a color byte, register BACKGRND), or null when none is (the build then starts
// the screen green without blocks, the starting game's, and black with them: generators/b7800.js).
export const screenColor7800Of = (config) => {
  const value = config ? config.screenColor7800 : undefined;
  return Number.isInteger(value) && value >= 0 && value <= 255 ? value : null;
};
// The screen's background color a build starts with (as above, for the editors): the one set, else the starting game's green when the
// workspace (its XML) has no enabled block and black when it has one.
export const SCREEN_COLOR_EMPTY_PROJECT_7800 = 0xC4;
export const startScreenColor7800Of = (config, workspaceXml) => {
  const set = screenColor7800Of(config);
  if (set !== null) return set;
  return /<block(?![^>]*\bdisabled="true")[\s>]/.test(workspaceXml || '') ? 0 : SCREEN_COLOR_EMPTY_PROJECT_7800;
};
// How characters are drawn in a palette (0 to 7) in a format: {palette, pixel: the pixel number they are drawn with, register: the
// color register it shows, color: its color byte in the project's palettes}. The pixel number whose color is the palette's color
// colorSetting (1 to 3), else its color 1, else the first that shows one of its colors, else the first that shows at all (320B's and
// 320C's palettes go by groups). The score's digits are drawn so (generators/b7800/score.js), and the Score tab's Score color is that
// register's color.
export const characterPaint7800 = (config, format, paletteSetting, colorSetting = 1) => {
  const values = (FORMATS_7800[format] || FORMATS_7800['160A']).values;
  const palette = Math.max(0, Math.min(7, Math.round(Number(paletteSetting)) || 0));
  const candidates = Array.from({length: values}, (_, i) => i + 1).map((v) => ({v, shown: shownColor(format, palette, [v, v], 0)}))
      .filter(({shown}) => shown && shown.color);
  const wanted = Math.max(1, Math.min(3, Math.round(Number(colorSetting)) || 1));
  const pick = candidates.find(({shown}) => shown.palette === palette && shown.color === wanted) ||
    candidates.find(({shown}) => shown.palette === palette && shown.color === 1) ||
    candidates.find(({shown}) => shown.palette === palette) || candidates[0] || {v: 1, shown: {palette, color: 1}};
  return {palette, pixel: pick.v, register: `P${pick.shown.palette}C${pick.shown.color}`, paletteIndex: pick.shown.palette,
    colorIndex: pick.shown.color - 1, color: palettes7800Of(config)[pick.shown.palette][pick.shown.color - 1]};
};

// A background's palette colors (asked 2026-12-17), set on the Playfield tab with its card selected (background.palettes7800: 8 palettes
// of 3 colors, null for the project's): a color it sets, or null; and its palettes as they show, its colors over the project's. The build
// puts them in when a Playfield block chooses it (generators/b7800/background.js).
export const backgroundPaletteColor7800 = (background, p, c) => {
  const value = background && Array.isArray(background.palettes7800) && background.palettes7800[p] ? background.palettes7800[p][c] : null;
  return value !== null && value !== undefined && Number.isInteger(Number(value)) && value >= 0 && value <= 255 ? Number(value) : null;
};
export const backgroundPalettes7800Of = (config, background) => palettes7800Of(config).map((colors, p) => colors.map((color, c) => {
  const set = backgroundPaletteColor7800(background, p, c);
  return set === null ? color : set;
}));
// The palettes of the title screen and of each background (asked 2026-12-17: apart from the project's, and a playfield's not changed by
// the Sprites tab): each keeps all 24 colors (palettes7800), copied from the project's when it has none or a color is taken away, so a
// later change of the project's does not reach it. The colors to store, or null when it has them all (App.vue fills them in on the
// second console).
export const palettes7800ToFill = (config, owner) => {
  if (!owner || typeof owner !== 'object') return null;
  const complete = DEFAULT_PALETTES_7800.every((colors, p) => colors.every((_, c) => backgroundPaletteColor7800(owner, p, c) !== null));
  return complete ? null : backgroundPalettes7800Of(config, owner);
};
// A background's palettes (asked 2026-12-20: "if a playfield palette has not been edited, it should match the overall palette colors
// set when a card isn't selected"): it keeps only the colors its card sets, null for the project's, so a change of the project's colors
// reaches the ones it does not set (the title screen keeps all 24, above). A color the same as the project's is the project's (that
// also takes out the copies of the project's colors of the full copy it kept from 2026-12-17). The colors to store, or null when they
// are already so (App.vue keeps them so on the second console).
export const palettes7800FollowingProject = (config, owner) => {
  if (!owner || !Array.isArray(owner.palettes7800)) return null;
  const project = palettes7800Of(config);
  const next = DEFAULT_PALETTES_7800.map((colors, p) => colors.map((_, c) => {
    const set = backgroundPaletteColor7800(owner, p, c);
    return set === null || set === project[p][c] ? null : set;
  }));
  const same = next.every((colors, p) => colors.every((color, c) => {
    const stored = Array.isArray(owner.palettes7800[p]) ? owner.palettes7800[p][c] : undefined;
    return color === null ? stored === null || stored === undefined : stored === color;
  }));
  if (same) return null;
  return next.every((colors) => colors.every((color) => color === null)) ? [] : next;
};
// How many of the colors a title or background shows are not the project's (the Palettes label).
export const paletteColorsApart7800 = (config, owner) => {
  const project = palettes7800Of(config);
  return backgroundPalettes7800Of(config, owner).reduce((sum, colors, p) => sum + colors.filter((color, c) => color !== project[p][c]).length, 0);
};

// A background's screen color, set on the Playfield tab with its card selected (background.screenColor7800), or null when it shows the
// project's (above). The build puts it in when a Playfield block chooses the background (generators/b7800/background.js).
export const backgroundScreenColor7800Of = (background) => screenColor7800Of(background);
// The screen color a background shows (null: none chosen): its card's, else the project's.
export const shownScreenColor7800Of = (config, background, workspaceXml) => {
  const set = backgroundScreenColor7800Of(background);
  return set !== null ? set : startScreenColor7800Of(config, workspaceXml);
};

// The project's palettes: 8, each 3 color bytes (P0C1 to P7C3). A project without them gets these: a light and a dark shade of 8 hues
// and white.
export const DEFAULT_PALETTES_7800 = [0x30, 0x80, 0xC0, 0x10, 0x50, 0x20, 0xA0, 0x00].map((hue) => [hue + 4, hue + 10, 0x0F]);
export const palettes7800Of = (config) => DEFAULT_PALETTES_7800.map((colors, p) => colors.map((color, c) => {
  const value = Number(config && config.palettes7800 && config.palettes7800[p] && config.palettes7800[p][c]);
  return Number.isInteger(value) && value >= 0 && value <= 255 ? value : color;
}));

// The status bands (Options tab, Atari 7800 Options: topBand7800 and bottomBand7800, the zones at the top and the bottom of the screen
// drawn in palettes of their choosing, see generators/b7800/bands.js): the field of each band's palettes, and its 8 palettes, each
// color the band's when one is set, else the project's.
export const BAND_PALETTE_FIELDS_7800 = {top: 'topBandPalettes7800', bottom: 'bottomBandPalettes7800'};
export const bandPalettes7800Of = (config, band) => {
  const stored = config && config[BAND_PALETTE_FIELDS_7800[band]];
  return palettes7800Of(config).map((colors, p) => colors.map((color, c) => {
    const value = Number(stored && stored[p] && stored[p][c]);
    return stored && stored[p] && stored[p][c] !== undefined && stored[p][c] !== null && Number.isInteger(value) && value >= 0 &&
      value <= 255 ? value : color;
  }));
};

// A 7800 color byte as "#rrggbb".
export const color7800ToCss = (byte) => `#${NTSC_7800_COLORS[byte & 255]}`;

// The CSS color of what a pixel shows (null: see-through; the background color, BACKGRND, shows as black).
export const shownCss = (shown, palettes) => (!shown ? null : shown.color ? color7800ToCss(palettes[shown.palette][shown.color - 1]) : color7800ToCss(0));

// The colors of a picture's numbers in the pixel editor, all different (the editor reads a number back from its color): a number's color
// is the one it shows beside a pixel of the format's last color (320B's color 1 shows only so), in an even column.
export const indexColors7800Of = (format, palette, palettes) => {
  const count = FORMATS_7800[format].values;
  const used = new Set(['black', '#000000']);
  return Array.from({length: count}, (_, i) => {
    let css = shownCss(shownColor(format, palette, [i + 1, count], 0), palettes) || '#010101';
    // (The same color twice, or black: a color a shade off, which looks the same.)
    let shade = 1;
    while (used.has(css)) {
      const rgb = [1, 3, 5].map((k) => parseInt(css.slice(k, k + 2), 16));
      css = '#' + rgb.map((v, k) => Math.max(0, Math.min(255, v + (k === 2 ? (v > 128 ? -shade : shade) : 0))).toString(16).padStart(2, '0')).join('');
      shade++;
    }
    used.add(css);
    return css;
  });
};

// The pixels of a picture that do not show their number's color (320B's and 320D's pairs, 320C's background beside a pixel that is on):
// the color they show over them (black where they are see-through); null for a format without such pixels.
export const cellColors7800Of = (format, palette, palettes, pixels) => {
  if (!['320B', '320C', '320D'].includes(format)) return null;
  const colors = indexColors7800Of(format, palette, palettes);
  return (pixels || []).map((row) => (row || []).map((value, x) => {
    const shown = shownCss(shownColor(format, palette, row, x), palettes) || 'black';
    const drawn = value ? colors[Math.min(colors.length, value) - 1] : 'black';
    return shown.toLowerCase() === String(drawn).toLowerCase() || (shown === 'black' && !value) ? null : shown;
  }));
};
