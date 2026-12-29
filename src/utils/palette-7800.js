'use strict';

import {JS7800_PALETTES, TEST7800_PALETTE} from './palettes-7800-data';

// The colors of the Atari 7800 (NTSC) by color byte, as "rrggbb", in the palette the 7800 emulator shows (asked 2026-12-27): JS7800's
// Palette setting (ProSystem's at first), or test7800's palette while test7800 runs the 7800 projects. hooks/emulator-settings.js sets it
// (setPalette7800Colors) at start and after each settings change. The arrays are refilled in place, so what took them has the colors
// of now; what draws with them is drawn again on a change (the tab is made again, see hooks/emulator-settings.js).
export const NTSC_7800_COLORS = [...JS7800_PALETTES[0]];

// The same as "#rrggbb", as the color grids (components/ColorGrid.vue) take them.
export const NTSC_7800_CSS_COLORS = NTSC_7800_COLORS.map((hex) => `#${hex}`);

// The palette the emulator settings give: test7800's while it is the 7800 emulator, else JS7800's Palette (0 to 6).
export const palette7800Of = (settings) => {
  if (settings && settings.backend7800 === 'test7800') return TEST7800_PALETTE;
  return JS7800_PALETTES[Number(settings && settings.palette7800)] || JS7800_PALETTES[0];
};

// Counts the changes of the colors, for what keeps something made from them (the Color block's grid, blocks/color.js).
let revision = 0;
export const palette7800Revision = () => revision;

// Puts a palette's colors in the arrays above; whether they changed.
export const setPalette7800Colors = (colors) => {
  if (colors.every((hex, i) => hex === NTSC_7800_COLORS[i])) return false;
  colors.forEach((hex, i) => {
    NTSC_7800_COLORS[i] = hex;
    NTSC_7800_CSS_COLORS[i] = `#${hex}`;
  });
  revision++;
  return true;
};
