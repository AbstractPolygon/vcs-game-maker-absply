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
