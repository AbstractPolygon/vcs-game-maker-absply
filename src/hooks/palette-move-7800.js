'use strict';

// A row of palettes moved on a second console project (components/Palettes7800.vue), with what is drawn in them given their new numbers
// (utils/palette-remap-7800.js), as one Undo step. The tabs hold their cards in memory, so after a change to them (and after its undo or
// redo) the tab on screen is made again from what is stored, as after a card delete (hooks/delete-history.js).
import {useRemountKey} from './delete-history';
import {useBackgroundsStorage, useConfigurationStorage, usePicturesStorage, usePlayerAnimationsStorage, useTextFramesStorage,
  useTitleScreenStorage} from './project';
import {recordReorder} from './reorder-history';
import {DEFAULTS_7800, options7800Of} from './rom-7800';
import {markRomOutdated} from './rom-status';
import {restoreStorageKeys, snapshotStorageKeys, storageKeysMatch} from './storage';
import {remapConfigPalettes7800, remapPictures7800, remapSprites7800, remapTextFrames7800, remapTiles7800, remapTitle7800,
  remapTitleSetting7800} from '../utils/palette-remap-7800';
import {BANDS_7800, backgroundSetsBand7800} from '../utils/bands-7800';
import {tileFormatOf} from '../utils/tiles-7800';

const CONFIG_KEY = 'vcs-game-maker.configuration';
const KEYS = [CONFIG_KEY, ...['playerAnimations', 'backgrounds', 'textFrames7800', 'titleScreen', 'pictures7800'].map((type) => `vcs-game-maker.${type}`)];

// Whether a band of the screen shows in the project or in a background (the tiles are drawn there in the bands' palettes too).
const bandsShown = (config, backgrounds) => {
  const options = options7800Of(config);
  if ((Number(options.topBand) || 0) > 0 || (Number(options.bottomBand) || 0) > 0) return true;
  return ((backgrounds && backgrounds.backgrounds) || []).some((background) => BANDS_7800.some((band) =>
    backgroundSetsBand7800(background, band) && (Number(background.bands7800[band]) || 0) > 0));
};

const copy = (value) => (value === null || value === undefined ? value : JSON.parse(JSON.stringify(value)));

/**
 * Moves a row of palettes and gives what is drawn in them their new numbers, one Undo step.
 * @param {string} kind 'project' (the project's palettes), 'top' or 'bottom' (a band's), or 'title' (the title screen's).
 * @param {number[]} order the row's new order (order[i]: the palette whose colors are now number i).
 * @param {function()} move puts the row's palettes in their new order (not recorded for Undo: this records the whole).
 */
export const movePalettes7800 = (kind, order, move) => {
  const configRef = useConfigurationStorage();
  const before = snapshotStorageKeys(KEYS);
  move();
  const config = copy(configRef.value) || {};
  const screen = options7800Of(config).displayMode;
  const put = (storage, change) => {
    const data = change(copy(storage.value));
    if (data) storage.value = data;
  };
  let configChanged = false;
  if (kind === 'project') {
    put(usePlayerAnimationsStorage(), (data) => remapSprites7800(data, order, screen));
    const backgroundsRef = useBackgroundsStorage();
    const tileFormat = tileFormatOf(backgroundsRef.value || {}, screen);
    const shown = bandsShown(config, backgroundsRef.value);
    put(backgroundsRef, (data) => remapTiles7800(data, order, screen, null, shown));
    put(useTextFramesStorage(), (data) => remapTextFrames7800(data, order, tileFormat));
    configChanged = !!remapConfigPalettes7800(config, order, DEFAULTS_7800);
  } else if (kind === 'top' || kind === 'bottom') {
    put(useBackgroundsStorage(), (data) => remapTiles7800(data, order, screen, kind));
  } else if (kind === 'title') {
    const colorMaps = new Map();
    put(usePicturesStorage(), (data) => remapPictures7800(data, order, screen, colorMaps));
    put(useTitleScreenStorage(), (data) => remapTitle7800(data, order, colorMaps));
    configChanged = !!remapTitleSetting7800(config, order);
  }
  if (configChanged) configRef.value = config;
  const after = snapshotStorageKeys(KEYS);
  const remountKey = useRemountKey();
  // (Only the configuration changed, which every tab reads as it changes: no need to make the tab again.)
  const remounts = (from, to) => KEYS.some((key) => key !== CONFIG_KEY && from[key] !== to[key]);
  const restore = (snapshot, from) => {
    const again = remounts(from, snapshot);
    restoreStorageKeys(snapshot);
    markRomOutdated();
    if (again) remountKey.value++;
  };
  if (remounts(before, after)) remountKey.value++;
  recordReorder({
    undo: () => restore(before, after),
    redo: () => restore(after, before),
    isCurrent: () => storageKeysMatch(after),
  });
};
