'use strict';

import {computed} from '@vue/composition-api';
import {useLocalStorage} from './storage';
import {safeWithGopher2600} from './emulator';
import {useRemountKey} from './delete-history';
import {markRomOutdated} from './rom-status';
import {palette7800Of, setPalette7800Colors} from '../utils/palette-7800';
import {configurationValue} from './configuration-value';
import {is7800} from '../utils/console';

// The preview emulator's settings: which emulator runs, and the 6502.ts emulator's CPU accuracy
// and screen effects. A standing app preference (not part of a project), kept in one localStorage
// key that public/index.html also reads at page load, so the very first frame already uses them.
// Keep the defaults in step with EMULATOR_SETTINGS_DEFAULTS in public/index.html.
export const EMULATOR_SETTINGS_KEY = 'vcs-game-maker.emulatorSettings';

export const EMULATOR_SETTINGS_DEFAULTS = {
  // 'stellerator' (the 6502.ts emulator) or 'gopher2600'.
  backend: 'stellerator',
  // 'cycle' (every bus access modelled) or 'instruction' (about 15% faster).
  cpuAccuracy: 'cycle',
  // 'none', 'composite' or 'svideo': how a TV turns the signal into a picture.
  tvEmulation: 'none',
  // 0 to 1: how long a bright pixel lingers, like CRT phosphor.
  phosphor: 0,
  // 0 to 1: how dark the gaps between scanlines are.
  scanlines: 0,
  gamma: 1,
  // Whether the debug numbers (registers, scanlines, cycles) show over the picture (6502.ts only).
  debugOverlay: false,
  // The names of the variables whose values the debug info shows.
  debugVariables: [],
  // 'none' (sharp pixels), 'bilinear' (smooth) or 'qis' (quasi-integer scaling).
  scalingMode: 'none',
  // The tallest picture, in pixels, that full screen renders when effects are on: 'native' (the
  // display's own resolution) or a height such as '1080'. A lower one is scaled up by the browser.
  fullscreenResolution: 'native',
  // How full screen scales the picture: 'same' as the window, or 'none', 'bilinear' or 'qis'.
  fullscreenScaling: 'qis',
  // The 7800 emulator's palette, one of JS7800's (0 ProSystem's; 1 to 3 Cool, Warm and Hot, dark; 4 to 6 the same, light). The app's
  // colors of the second console follow it (test7800's palette while test7800 is the 7800 emulator; see utils/palette-7800.js).
  palette7800: 0,
  // Which emulator runs a 7800 project: 'js7800' (JS7800) or 'test7800' (jetsetilly's, tools/test7800-wasm). test7800's cartridge type
  // ('AUTO' from the .a78 header, 'A78', 'ELF', 'SN' or 'EAGLE') and whether it runs the console's BIOS before the game.
  backend7800: 'js7800',
  mapper7800: 'AUTO',
  bios7800: false,
  // Whether an AtariVox (speech) is plugged into the Player 2 port. Only gopher2600 has one, so
  // turning it on runs gopher2600.
};

export const useEmulatorSettings = () => {
  const raw = useLocalStorage(EMULATOR_SETTINGS_KEY);
  return computed({
    get() {
      try {
        return {...EMULATOR_SETTINGS_DEFAULTS, ...JSON.parse(raw.value)};
      } catch (error) {
        return {...EMULATOR_SETTINGS_DEFAULTS};
      }
    },
    set(settings) {
      raw.value = JSON.stringify(settings);
    },
  });
};

// The second console's colors in the app are the 7800 emulator's palette (utils/palette-7800.js). On a change the tab on screen is made
// again with them, and a second console project's ROM is out of date (the title screen's pictures take the nearest of its colors).
const applyPalette7800 = (settings, startup) => {
  if (!setPalette7800Colors(palette7800Of(settings)) || startup) return;
  useRemountKey().value++;
  if (is7800(configurationValue())) markRomOutdated();
};
try {
  applyPalette7800({...EMULATOR_SETTINGS_DEFAULTS, ...JSON.parse(window.localStorage.getItem(EMULATOR_SETTINGS_KEY) || '{}')}, true);
} catch (error) {
  // Settings that do not read keep ProSystem's colors.
}

// Saves the settings and tells the running emulator.
export const saveEmulatorSettings = (settings) => {
  const merged = {...EMULATOR_SETTINGS_DEFAULTS, ...settings};
  useEmulatorSettings().value = merged;
  applyPalette7800(merged, false);
  safeWithGopher2600((gopher2600) => {
    if (typeof gopher2600.setEmulatorSettings === 'function') gopher2600.setEmulatorSettings(merged);
  });
};
