// The status bands a background of an Atari 7800 project shows (see generators/b7800/bands.js): each band (top, bottom) the background's
// when its card sets one (background.bands7800 = {top, bottom}: zones, 0 for none; null or missing for the project's), else the project's
// (Options tab, Atari 7800 Options). A background's band palettes (background.topBandPalettes7800, bottomBandPalettes7800, as the
// project's) count only when the background sets that band, each color falling back to the project's band palettes and then to its
// palettes.
import {bandZoneLimit7800, options7800Of} from '../hooks/rom-7800';
import {BAND_PALETTE_FIELDS_7800, bandPalettes7800Of} from './sprite-7800';

export const BANDS_7800 = ['top', 'bottom'];

// Whether the background's card sets the band.
export const backgroundSetsBand7800 = (background, band) => {
  const value = background && background.bands7800 && background.bands7800[band];
  return value !== undefined && value !== null && value !== '';
};

/**
 * The bands a background shows.
 * @param {!Object} config The project's configuration.
 * @param {?Object} background The background (null: the project's bands).
 * @return {{top: {zones: number, palettes: !Array<!Array<number>>, set: boolean}, bottom: !Object}} Each band's zones (0: none), its 8
 *     palettes and whether the background sets it.
 */
export const backgroundBands7800 = (config, background) => {
  const options = options7800Of(config);
  const limit = bandZoneLimit7800(options.zoneHeight, options.screenHeight);
  const bands = {};
  BANDS_7800.forEach((band) => {
    const project = bandPalettes7800Of(config, band);
    if (!backgroundSetsBand7800(background, band)) {
      bands[band] = {zones: band === 'top' ? options.topBand : options.bottomBand, palettes: project, set: false};
      return;
    }
    const stored = background[BAND_PALETTE_FIELDS_7800[band]];
    const palettes = project.map((colors, p) => colors.map((color, c) => {
      const value = stored && stored[p] ? stored[p][c] : undefined;
      return value !== undefined && value !== null && Number.isInteger(Number(value)) && value >= 0 && value <= 255 ? Number(value) : color;
    }));
    bands[band] = {zones: Math.max(0, Math.min(limit, Math.floor(Number(background.bands7800[band]) || 0))), palettes, set: true};
  });
  return bands;
};

// The colors a background's band sets apart from the project's band colors (asked 2026-12-20: "top/bottom bands should also mark which
// colors are changed per-background"), as 8 palettes of 3 (null: the project's band color); all null when its card does not set the band.
export const backgroundBandColors7800 = (config, background, band) => {
  const project = bandPalettes7800Of(config, band);
  const stored = backgroundSetsBand7800(background, band) ? background[BAND_PALETTE_FIELDS_7800[band]] : null;
  return project.map((colors, p) => colors.map((color, c) => {
    const value = stored && stored[p] ? stored[p][c] : undefined;
    if (value === undefined || value === null || value === '') return null;
    const byte = Number(value);
    return Number.isInteger(byte) && byte >= 0 && byte <= 255 && byte !== color ? byte : null;
  }));
};
// How many band colors a background sets apart from the project's (the Palettes label's count).
export const bandColorsApart7800 = (config, background) => BANDS_7800.reduce((sum, band) =>
  sum + backgroundBandColors7800(config, background, band).flat().filter((color) => color !== null).length, 0);
// A background's band palettes kept to the colors it sets, the project's band colors as null (as palettes7800FollowingProject keeps
// its palettes): null when they are kept so already or its card does not set the band, [] when it sets none.
export const bandPalettes7800FollowingProject = (config, background, band) => {
  const field = BAND_PALETTE_FIELDS_7800[band];
  if (!backgroundSetsBand7800(background, band) || !Array.isArray(background[field])) return null;
  const next = backgroundBandColors7800(config, background, band);
  const stored = background[field];
  const same = next.every((colors, p) => colors.every((color, c) => {
    const value = Array.isArray(stored[p]) ? stored[p][c] : undefined;
    return color === null ? value === null || value === undefined : value === color;
  }));
  if (same) return null;
  return next.every((colors) => colors.every((color) => color === null)) ? [] : next;
};
