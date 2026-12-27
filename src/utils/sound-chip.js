'use strict';

import {is7800} from './console';

// The sound chip a project's sounds can play on besides the TIA: 'dpcplus' (the DPC+ kernel's chip on the first console, not on PXE,
// whose build has none) or 'pokey' (a POKEY on the cartridge of the second console, the POKEY sound option), or null for the TIA alone.
// A sound card has one set of chip settings (utils/chip-settings.js) and one note of the chip (dpcFrequency), whichever chip plays them.
export const soundChipOf = (config) => {
  if (!config) return null;
  if (is7800(config)) return config.pokeySound ? 'pokey' : null;
  return config.kernel === 'dpcplus' && !config.pxe && config.enableDpcPlusAudio !== false ? 'dpcplus' : null;
};

// Whether the POKEY sound option has a second POKEY (the dual POKEY option of the second console): POKEY 5 to 8, channels 6 to 9.
export const dualPokeyOf = (config) => soundChipOf(config) === 'pokey' && !!config.dualPokey7800;

// Whether a channel is played by the TIA: with the DPC+ chip channel 1 (the chip has 0, 2 and 3), with POKEY channels 0 and 1 (POKEY's
// four are 2 to 5, a second POKEY's 6 to 9), and every channel without a chip.
export const channelIsTia = (config, channel) => {
  const chip = soundChipOf(config);
  if (chip === 'pokey') return Number(channel) <= 1;
  if (chip === 'dpcplus') return Number(channel) === 1;
  return true;
};

// The chip's name on the Sound tab's card buttons.
export const SOUND_CHIP_LABELS = {dpcplus: 'ARM', pokey: 'POKEY'};
