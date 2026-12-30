// The status bands of an Atari 7800 project: zones at the top and the bottom of the screen with 8 palettes of their colors, set in the
// Options tab (Atari 7800 Options: Top status band, Bottom status band) and on each background card of the Playfield tab, a background
// setting a band having its zones and colors (utils/bands-7800.js). They are put in by 7800basic's three interrupts of a frame:
//   topscreenroutine, on zone 0 (where 7800basic has it), counts lines down to the top band's edge and puts the project's colors back in
//   the ones the top band changes;
//   bottomscreenroutine, its interrupt moved by adjustvisible to a zone or more above the bottom band, waits for the band's edge and puts
//   in the bottom band's colors;
//   userinterrupt, off the screen, puts in the top band's colors for the next frame and the project's in the others a band changes.
// (See bandsProgram for the timing.) Both on-screen routines hold the CPU from their interrupt to their edge, so the game's code goes on
// after the edges, as it did with the interrupts at the edges (a sprite moving into a band glitches, as 7800basic's splitmode samples).
// Each different set of bands is a configuration (0 the project's, the one shown without a background); _bandk is the one shown, set when
// a background is chosen (_bgselect, see b7800/background.js: the table _bgband gives a background's), and _bandzones moves the bottom
// interrupt when its zone differs from the one in (_bandvb, times 3 as adjustvisible takes it; the entry after the last zone, where
// 7800basic starts it, for a configuration with no bottom band or while the bands are off). Only the colors a band changes are written.
// The project's colors come from where the title screen's restore takes them (b7800/titlescreen.js titleGameColorWrites): _palcol with
// the sprite and playfield color blocks, the score's and the text's colors when blocks keep them, else the colors set on the cards.
// While the title screen's palettes are in (its _ttdraw to _ttrest) nothing is written, and the bands are off, as its sprites go
// anywhere.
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
  //
  // The timing (lines counted from the one topscreenroutine's interrupt comes on, 2 lines above zone 0: MARIA raises a zone's interrupt
  // as its DMA for the zone above's last line ends, and DMA builds the line under the one it is on). A color written in the first 7 CPU
  // cycles of a line (after sta WSYNC, before that line's DMA) is in for the whole of that line; 3 stores fit (sta/stx/sty of
  // colors loaded before the WSYNC), so a band's edge changes its first 3 colors exactly and the rest after that line's DMA.
  //   top: the interrupt is on zone 0, which comes in the lines above the screen (no DMA to speak of), so the routine always starts on
  //   the same line; it counts lines with WSYNC down to the line above the top band's edge (writing the line marker below on the way).
  //   bottom: the routine can start several lines after its interrupt (the DMA of busy lines leaves the CPU little time), so it cannot
  //   count lines. The top routine starts the RIOT timer (TIM64T or T1024T) at a known cycle of a known line so that it runs out partway
  //   through a known line; the bottom routine's interrupt is a zone or more above the band, and it waits with WSYNC until TIMINT says the
  //   timer ran out, then counts the lines left. (Only 7800basic's paddle, mouse, trak-ball and driving reads use the timer, while the
  //   screen is drawn; the app does not use those controllers.)
  // A slow access (TIA, RIOT) takes 1.5 cycles of a line's time but counts 1 on the timer: the marker allows 30 to 95 cycles of them
  // between the two routines.
  B.bandsProgram = function() {
    const {configs, byId, any} = this.bandConfigs();
    if (!any) return null;
    const zh = this.options.zoneHeight;
    const zoneCount = this.options.screenHeight / zh;
    const v = (name) => this.devVar(name);
    const end = zoneCount * 3;
    // (The title's palettes in: nothing written.)
    const titlePal = this.title ? bitParts(this.flagBit('tt', 'pal')) : null;
    const off = bitParts(this.flagBit('band', 'off'));
    const titleSkip = (label) => (titlePal ? [`lda ${titlePal.byte}`, `and #${titlePal.mask}`, `bne ${label}`] : []);
    // (The colors any configuration changes, and where the project's are: one source a register, the last write of the title's restore.)
    const changed = new Set(configs.flatMap((config) => [...config.topChanges, ...config.bottomChanges]).map(([register]) => register));
    const restoreOf = new Map();
    this.titleGameColorWrites([...new Set([...changed].map((register) => Number(register[1])))].sort((a, b) => a - b))
        .forEach(([register, source]) => restoreOf.set(register, source));
    const ordered = (registers) => [...registers].sort();
    // Writes at a band's edge, [register, source]: the first 3 loaded into A, X, Y before the WSYNC and stored right after it.
    const edge = (writes) => {
      const loads = ['lda', 'ldx', 'ldy'];
      const stores = ['sta', 'stx', 'sty'];
      const first = writes.slice(0, 3);
      return [...first.map(([, source], i) => `${loads[i]} ${source}`), 'sta WSYNC', ...first.map(([register], i) => `${stores[i]} ${register}`),
        ...writes.slice(3).flatMap(([register, source]) => [`lda ${source}`, `sta ${register}`])];
    };
    // Each configuration's timing (null: none needed): top (lines to the top edge's WSYNC, 0 for no top edge), marker {line, register,
    // value}, bottom {zone (the interrupt's, times 3), poll (lines the timer is waited for at most), after (lines counted after it)}.
    // (Whether score a comes before score b: the first entry that differs is lower.)
    const lower = (a, b) => {
      const i = a.findIndex((entry, j) => entry !== b[j]);
      return i >= 0 && a[i] < b[i];
    };
    const timing = (config) => {
      const topWrites = ordered(config.topChanges.map(([register]) => register));
      const topEdge = topWrites.length ? 2 + config.top * zh : 0;
      const bottomEdge = config.bottomChanges.length ? 2 + (zoneCount - config.bottom) * zh : 0;
      if (!bottomEdge) return {topEdge, marker: null, bottom: null};
      // (The marker's line: one the top routine waits through anyway, else lines added after its first.)
      const markerLines = topEdge ? Array.from({length: topEdge - 2}, (_, i) => 2 + i) : Array.from({length: 18}, (_, i) => 2 + i);
      let best = null;
      for (let early = 1; early <= 3; early++) {
        // (The interrupt comes 2 lines above its zone; the routine can start up to 4 lines after it.)
        const raised = bottomEdge - early * zh - 2;
        if (raised < Math.max(topEdge, 2) + 3) break;
        for (let found = raised + 5; found <= bottomEdge - 1; found++) {
          markerLines.forEach((line) => {
            if (line > raised - 3) return;
            // (Cycles from the timer write, cycle 7 of its line, to TIMINT read, cycle 3: more than value * interval when it ran out.)
            const cycles = (found - line) * 113.5 - 4;
            [[64, 'TIM64T'], [1024, 'T1024T']].forEach(([interval, register]) => {
              const value = Math.ceil((cycles - 95) / interval);
              const margin = cycles - value * interval;
              if (value < 1 || value > 255 || margin < 30) return;
              const cost = early * zh + (topEdge ? 0 : line - 2);
              // (A margin under 60 cycles is worth 2 lines more of waiting; then the larger margin, in steps of 10, then the later line.)
              const score = [cost + (margin < 60 ? 2 : 0), -Math.floor(margin / 10), -found];
              if (!best || lower(score, best.score)) best = {score, line, register, value, early, found, raised};
            });
          });
        }
        if (best) break;
      }
      // (None found, which the band limits leave out: the interrupt on the band's zone and its colors after a WSYNC, a line out at times.)
      if (!best) return {topEdge, marker: null, bottom: {zone: (zoneCount - config.bottom) * 3, poll: 0, after: 0}};
      return {topEdge, marker: {line: best.line, register: best.register, value: best.value},
        bottom: {zone: (zoneCount - config.bottom - best.early) * 3, poll: best.found - best.raised + 4, after: bottomEdge - 1 - best.found}};
    };
    const timings = configs.map(timing);
    // A routine with a part for each configuration (taken by _bandk; one part when they are all the same), left out when none has one.
    // (partOf(config, k, label): label in the part's labels, the same in all when compared.)
    const routine = (name, partOf, prefix) => {
      const alike = configs.map((config, k) => JSON.stringify(partOf(config, k, 's')));
      const parts = configs.map((config, k) => partOf(config, k, String(k)));
      if (!parts.some((part) => part.length)) return [];
      const lines = [`@${name}`, 'asm', ...prefix(`${name}_done`)];
      if (alike.every((part) => part === alike[0])) {
        lines.push(...partOf(configs[0], 0, 's'), 'rts');
      } else {
        lines.push(`ldx ${v('_bandk')}`);
        parts.forEach((part, k) => {
          if (!part.length) return;
          lines.push(`cpx #${k}`, `bne ${name}_${k}`, ...part, 'rts', `@${name}_${k}`);
        });
      }
      lines.push(`@${name}_done`, 'rts', 'end');
      return lines;
    };
    // (Labels in a part: the configuration's number in them.)
    const loop = (label, count) => (count > 0 ? [`ldy #${count}`, `@${label}`, 'sta WSYNC', 'dey', `bne ${label}`] : []);
    const topPart = (config, k, label) => {
      const {topEdge, marker} = timings[k];
      if (!topEdge && !marker) return [];
      const writes = ordered(config.topChanges.map(([register]) => register)).map((register) => [register, restoreOf.get(register)]);
      // (After the routine's first WSYNC it is on line 1: the marker's line comes after (line - 1) more, the edge's WSYNC on topEdge - 1.)
      if (!marker) return [...loop(`_bandt${label}a`, topEdge - 2), ...edge(writes)];
      const lines = [`ldx #${marker.value}`, ...loop(`_bandt${label}a`, marker.line - 1), `stx ${marker.register}`];
      if (topEdge) lines.push(...loop(`_bandt${label}b`, topEdge - 1 - marker.line), ...edge(writes));
      return lines;
    };
    const restoreAll = ordered(changed).flatMap((register) => [`lda ${restoreOf.get(register)}`, `sta ${register}`]);
    // topscreenroutine: its first WSYNC before anything, so the line counting starts on a known line. With the bands off, the project's
    // colors (userinterrupt put the top band's in) right away, above the screen.
    const top = routine('topscreenroutine', topPart, (done) => ['sta WSYNC', ...titleSkip(done), `lda ${off.byte}`, `and #${off.mask}`,
      'beq topscreenroutine_on', ...restoreAll, 'rts', '@topscreenroutine_on']);
    const bottom = routine('bottomscreenroutine', (config, k, label) => {
      const {bottom: b} = timings[k];
      if (!b) return [];
      const writes = ordered(config.bottomChanges.map(([register]) => register))
          .map((register) => [register, `#${hex(config.bottomChanges.find(([r]) => r === register)[1])}`]);
      const poll = b.poll ? [`ldy #${b.poll}`, `@_bandb${label}a`, 'sta WSYNC', 'bit TIMINT', `bmi _bandb${label}b`, 'dey',
        `bne _bandb${label}a`, `@_bandb${label}b`] : [];
      return [...poll, ...loop(`_bandb${label}c`, b.after), ...edge(writes)];
    }, (done) => [...titleSkip(done), `lda ${off.byte}`, `and #${off.mask}`, `bne ${done}`]);
    // userinterrupt, above the screen: the top band's colors, and the project's in the others changed.
    const user = routine('userinterrupt', (config) => ordered(changed).flatMap((register) => {
      const topColor = config.topChanges.find(([r]) => r === register);
      return [`lda ${topColor ? `#${hex(topColor[1])}` : restoreOf.get(register)}`, `sta ${register}`];
    }), (done) => [...this.scoreTimerInterrupt(), ...titleSkip(done)]);
    // (_bandzones: the bottom interrupt's zone of _bandk, or the whole screen's end while the bands are off; adjustvisible when it differs
    // from the one in. The top one stays on zone 0.)
    // (7800basic's DLL on the screen first, the one adjustvisible changes: see the smooth scrolling in b7800/background.js.)
    const zones = ['@_bandzones', 'asm', ...this.fineScrollOffAsm(), `lda ${off.byte}`, `and #${off.mask}`, 'beq _bandzones1', `ldy #${end}`, 'jmp _bandzones2',
      '@_bandzones1', `ldx ${v('_bandk')}`, 'ldy _bandbz,x', '@_bandzones2', `cpy ${v('_bandvb')}`, 'beq _bandzones3', `sty ${v('_bandvb')}`,
      'sty temp2', 'lda #0', 'sta temp1', 'jsr adjustvisible', '@_bandzones3', 'rts', '@USED_ADJUSTVISIBLE = 1', 'end'];
    const maxId = Math.max(0, ...byId.keys());
    const tableRows = [['_bandbz', timings.map((t) => (t.bottom ? t.bottom.zone : end))],
      ...(configs.length > 1 && byId.size ? [['_bgband', Array.from({length: maxId + 1}, (_, id) => byId.get(id) || 0)]] : [])];
    // (With code in the other banks, _bandzones is in the last bank and reads them while any bank is in: see everyBankTables.)
    const shared = this.everyBankTables(tableRows.flatMap(([name, values]) => [`@${name}`, `.byte ${values.join(',')}`]));
    const tables = shared.length ? tableRows.map(([name, values]) => [`data ${name}`, values.join(', '), 'end'].join('\n')) : [];
    return {
      hasUserInterrupt: user.length > 0,
      // (7800basic's interrupts start at the whole screen's edges: on zone 0 and on the entry after the last zone.)
      setup: [`${v('_bandk')} = 0`, `${v('_bandvb')} = ${end}`, 'gosub _bandzones'],
      subroutines: [...top, ...bottom, ...user, ...zones].join('\n'),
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
