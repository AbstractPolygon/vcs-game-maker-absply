// The status bands of an Atari 7800 project: zones at the top and the bottom of the screen with 8 palettes of their colors, set in the
// Options tab (Atari 7800 Options: Top status band, Bottom status band) and on each background card of the Playfield tab, a background
// setting a band having its zones and colors (utils/bands-7800.js). They are put in by 7800basic's three interrupts of a frame (its
// splitmode samples):
//   adjustvisible moves the interrupts at the top and the bottom of the sprites' area to the bands' edges (7800basic then leaves the bands
//   out of the sprites' work: a sprite moving into a band glitches);
//   topscreenroutine, where the sprites' area starts, puts the project's colors back in the palettes a band changes;
//   bottomscreenroutine, where it ends, puts in the bottom band's colors;
//   userinterrupt, off the screen, puts in the top band's colors for the next frame.
// Each different set of bands is a configuration (0 the project's, the one shown without a background); _bandk is the one shown, set when
// a background is chosen (_bgselect, see b7800/background.js: the table _bgband gives a background's), and _bandzones moves the interrupts
// when its zones differ from those in (_bandvt, _bandvb: the first zone and the last above the bottom band, times 3 as adjustvisible
// takes them). Only the colors a band changes are written, so the change at a band's edge takes as few lines as it can. The project's
// colors come from where the title screen's restore takes them (b7800/titlescreen.js titleGameColorWrites): _palcol with the sprite and
// playfield color blocks, the score's and the text's colors when blocks keep them, else the colors set on the cards. While the title
// screen's palettes are in (its _ttdraw to _ttrest) nothing is written, and the bands are off (the interrupts back at the whole screen's
// edges), as its sprites go anywhere.
import {palettes7800Of} from '../../utils/sprite-7800';
import {backgroundBands7800} from '../../utils/bands-7800';

const hex = (value) => `$${(value & 255).toString(16).toUpperCase().padStart(2, '0')}`;
const bitParts = (flag) => {
  const [, byte, bit] = /^(.*)\{(\d+)\}$/.exec(flag);
  return {byte, mask: 1 << Number(bit)};
};

export default (Blockly, B) => {
  // The configurations, made once a program: {configs: [{top, bottom (zones), topChanges, bottomChanges ([register, color] of the colors
  // a band changes)}], byId (a background id's configuration, 0 the project's), any (whether a configuration has a band)}.
  B.bandConfigs = function() {
    if (this.bandConfigsMade) return this.bandConfigsMade;
    const main = palettes7800Of(this.config);
    const changes = (band) => (!band.zones ? [] : band.palettes.flatMap((colors, p) => colors.map((color, c) => [p, c, color]))
        .filter(([p, c, color]) => main[p][c] !== color).map(([p, c, color]) => [`P${p}C${c + 1}`, color]));
    const configs = [];
    const keys = new Map();
    const add = (bands) => {
      const config = {top: bands.top.zones, bottom: bands.bottom.zones, topChanges: changes(bands.top), bottomChanges: changes(bands.bottom)};
      const key = JSON.stringify(config);
      if (!keys.has(key)) {
        keys.set(key, configs.length);
        configs.push(config);
      }
      return keys.get(key);
    };
    add(backgroundBands7800(this.config, null));
    const byId = new Map();
    if (this.bg.used) {
      this.backgroundData().backgrounds.forEach((background) => byId.set(background.id, add(backgroundBands7800(this.config, background))));
    }
    this.bandConfigsMade = {configs, byId, any: configs.some((config) => config.top || config.bottom)};
    return this.bandConfigsMade;
  };

  // The bands' lines, or null without bands: {setup (the project's bands in at the start), subroutines (the three routines and
  // _bandzones), tables}.
  B.bandsProgram = function() {
    const {configs, byId, any} = this.bandConfigs();
    if (!any) return null;
    const last = this.options.screenHeight / this.options.zoneHeight - 1;
    const v = (name) => this.devVar(name);
    // (The title's palettes in: nothing written.)
    const titlePal = this.title ? bitParts(this.flagBit('tt', 'pal')) : null;
    // A routine: for each configuration with writes, its writes (taken by _bandk; one list when they are all the same); left out when no
    // configuration has any (7800basic calls only the ones there are).
    const routine = (name, writesOf) => {
      const all = configs.map((config) => writesOf(config));
      if (!all.some((writes) => writes.length)) return [];
      const lists = all.every((writes) => JSON.stringify(writes) === JSON.stringify(all[0])) ? [all[0]] : all;
      const lines = [`@${name}`, 'asm', ...(titlePal ? [`lda ${titlePal.byte}`, `and #${titlePal.mask}`, `bne ${name}_done`] : [])];
      if (lists.length > 1) lines.push(`ldx ${v('_bandk')}`);
      lists.forEach((writes, k) => {
        if (!writes.length) return;
        const next = `${name}_${k}`;
        if (lists.length > 1) lines.push(`cpx #${k}`, `bne ${next}`);
        lines.push('sta WSYNC', ...writes.flatMap(([register, source]) => [`lda ${source}`, `sta ${register}`]), 'rts');
        if (lists.length > 1) lines.push(`@${next}`);
      });
      lines.push(`@${name}_done`, 'rts', 'end');
      return lines;
    };
    // (The palettes any configuration changes: a band of the one shown before _bandk changed may have changed one the new one does not.)
    const changed = new Set(configs.flatMap((config) => [...config.topChanges, ...config.bottomChanges]).map(([register]) => Number(register[1])));
    const restore = () => this.titleGameColorWrites([...changed].sort((a, b) => a - b));
    const constants = (list) => list.map(([register, color]) => [register, `#${hex(color)}`]);
    const off = bitParts(this.flagBit('band', 'off'));
    // (_bandzones: the zones of _bandk, or the whole screen while the bands are off; adjustvisible when they differ from those in.)
    const zones = ['@_bandzones', 'asm', `lda ${off.byte}`, `and #${off.mask}`, 'beq _bandzones1', 'lda #0', `ldy #${last * 3}`,
      'jmp _bandzones2', '@_bandzones1', `ldx ${v('_bandk')}`, 'lda _bandtz,x', 'ldy _bandbz,x',
      '@_bandzones2', `cmp ${v('_bandvt')}`, 'bne _bandzones3', `cpy ${v('_bandvb')}`, 'beq _bandzones4',
      '@_bandzones3', `sta ${v('_bandvt')}`, `sty ${v('_bandvb')}`, 'sta temp1', 'sty temp2', 'jsr adjustvisible',
      '@_bandzones4', 'rts', '@USED_ADJUSTVISIBLE = 1', 'end'];
    const maxId = Math.max(0, ...byId.keys());
    const tables = [
      ['data _bandtz', configs.map((config) => config.top * 3).join(', '), 'end'].join('\n'),
      ['data _bandbz', configs.map((config) => (last - config.bottom) * 3).join(', '), 'end'].join('\n'),
      ...(configs.length > 1 && byId.size ? [['data _bgband', Array.from({length: maxId + 1}, (_, id) => byId.get(id) || 0).join(', '), 'end']
          .join('\n')] : []),
    ];
    return {
      // (7800basic's interrupts start at the whole screen's edges: 0 and the last zone.)
      setup: [`${v('_bandk')} = 0`, `${v('_bandvt')} = 0`, `${v('_bandvb')} = ${last * 3}`, 'gosub _bandzones'],
      subroutines: [
        ...routine('topscreenroutine', restore),
        ...routine('bottomscreenroutine', (config) => constants(config.bottomChanges)),
        ...routine('userinterrupt', (config) => constants(config.topChanges)),
        ...zones,
      ].join('\n'),
      tables: tables.join('\n'),
    };
  };

  // At the end of _bgselect (b7800/background.js): the chosen background's bands (_bgcur its id).
  B.bandSelectLines = function() {
    const {configs, any} = this.bandConfigs();
    if (!any || configs.length < 2) return [];
    return ['asm', `ldx ${this.devVar('_bgcur')}`, 'lda _bgband,x', `sta ${this.devVar('_bandk')}`, 'jsr ._bandzones', 'end'];
  };

  // The bands off while the title screen is drawn (on: false, in its _ttdraw, see b7800/titlescreen.js: the sprites of its Player cards
  // go anywhere) and on again when the game's colors are back (on: true, in its _ttrest). (adjustvisible waits for the next vertical
  // blank: once at each change.)
  B.bandSwitchLines = function(on) {
    if (!this.bandConfigs().any) return [];
    const off = this.flagBit('band', 'off');
    const done = this.newLabel('bands');
    if (!on) return [`if ${off} then goto ${done}`, `${off} = 1`, 'gosub _bandzones', `@${done}`];
    const change = this.newLabel('bands');
    return [`if ${off} then goto ${change}`, `goto ${done}`, `@${change}`, `${off} = 0`, 'gosub _bandzones', `@${done}`];
  };
};
