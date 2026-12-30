'use strict';

// Builds the ROM of an Atari 7800 project (Options tab: Console): the blocks as a 7800basic program
// (generators/b7800.js, with the project's 7800 options: ROM size, zone height, screen height and
// display mode), compiled by hooks/7800-compiler.js and run by the JS7800 emulator worker.
import {compile7800basic} from './7800-compiler';
import {appendCompileLog, useConfigurationStorage, useErrorStorage} from './project';
import {useGeneratedBasic, markGeneratedFresh} from './generated';
import {markRomUpToDate, setCompiledRomBytes, recordLoadedRomForRecovery} from './rom-status';
import {setRomCapacity} from './rom-capacity';
import {setDebugVariables, setDebugTitleLoop, setDebugIdle7800, symbolsOf7800, collectDebugVariables7800, idleRanges7800} from './debug-symbols';
import {withGopher2600} from './emulator';
import {showError} from '../utils/build-error';
import {getDefaultTextFont} from '../utils/text-font';
import {describeCrash7800} from '../utils/crash-7800';
import {checkCodeBanks7800, placeCodeInBanks7800} from '../utils/code-banks-7800';

import {CONSOLE_7800, DEFAULT_SPRITE_COUNT_7800, is7800} from '../utils/console';
export {CONSOLE_7800, CONSOLE_CHOICE_ENABLED, is7800} from '../utils/console';

// The 7800 options and what each can be (7800basic's set romsize, set zoneheight, set screenheight and displaymode).
export const ROM_SIZES_7800 = ['16k', '32k', '32kRAM', '48k', '128k', '128kRAM', '128kBANKRAM', '144k', '256k', '256kRAM',
  '256kBANKRAM', '272k', '512k', '512kRAM', '512kBANKRAM', '528k'];
// The sizes whose name ends in RAM or BANKRAM have 16K of RAM on the cartridge at $4000 to $7FFF (BANKRAM: two banks of it, bank 0
// unless a program switches; the variables live in bank 0). The build puts the variables that do not fit in the console's RAM there
// (asked 2026-12-17, see B7800.variableDims).
export const CART_RAM_START_7800 = 0x4000;
export const CART_RAM_END_7800 = 0x7FFF;
export const hasCartRam7800 = (romSize) => /RAM$/.test(String(romSize || ''));
// The bank that is always there in a bankswitched size (its last; sizes up to 48k have none): 16K banks, so the size in K over 16.
export const lastBank7800 = (romSize) => {
  const kilobytes = parseInt(romSize, 10);
  return kilobytes > 48 ? kilobytes / 16 : null;
};
// The blocks of graphics the last bank holds: 7800basic puts them at its top, below $F000, where its code is; a block and the DMA hole
// after it take zoneHeight * 512 bytes, and the last one's hole can be that code: 2 with 16-line zones ($C000, $E000), 3 with 8-line ones
// ($C000, $D000, $E000).
export const lastBankBlocks7800 = (zoneHeight) => Math.max(1, Math.ceil(12288 / (zoneHeight * 512)));
export const ZONE_HEIGHTS_7800 = [8, 16];
export const SCREEN_HEIGHTS_7800 = [192, 208, 224];
export const DISPLAY_MODES_7800 = ['160A', '320A', '320B'];
// The ROM Options' Cartridge type (cartType7800, asked 2026-12-24): 'standard' (flat or SuperGame, by the ROM size) or 'mcp', the MCP
// developer cart (7800basic's set mcpdevcart on: the banks are switched by a write to $3000, not $8000; no difference without banks).
export const CART_TYPES_7800 = [{text: 'Standard', value: 'standard'}, {text: 'MCP dev cart', value: 'mcp'}];
// (scorePalette7800 and textPalette7800: the palettes the score's digits and the text are drawn in, see generators/b7800/score.js and
// text.js; scoreColor7800 the color of its palette the score is drawn in: 7 and 3 is white, as the 2600's score starts. doubleWide7800:
// 7800basic's set doublewide, characters (the tiles, the score's digits, the letters) 2 bytes wide, or 1 when it is off. pokeySound: the POKEY sound
// option, POKEY's four channels from a chip on the cartridge, see utils/pokey.js. topBand7800 and bottomBand7800: the zones of the status
// bands, 0 for none, see generators/b7800/bands.js. pausesGame7800: the Pause button pauses the game (7800basic's built-in pause; off:
// set pauseroutine off, the blocks read the button); zoneProtection7800: set zoneprotection on, asked 2026-12-17; debugColor7800: set debug color,
// the background red while a plot waits for the screen to be drawn, asked 2026-12-20; bankset7800: set bankset on, the graphics in a
// second half of the ROM only the graphics chip reads, asked 2026-12-20; doubleBuffer7800: 7800basic's doublebuffer, the frame drawn into a
// second set of display lists while the first is shown (generators/b7800.js frameLines), asked 2026-12-21; evenSpeed7800: in a 160 mode, the
// sprites' moves left and right by 141/256, kept in 256ths of a pixel (a 160 pixel is 1.82 times as wide as a line is high, so a pixel
// across went 1.82 times as far as a line down), asked 2026-12-22: generators/b7800/sprites.js and motion.js; drawByY7800: the sprites drawn in
// the order of their bottom edges on the screen, the lowest in front (within a draw layer), asked 2026-12-23: generators/b7800/sprites.js.
// dualPokey7800: with POKEY sound, a second POKEY at $440 (a dual POKEY cartridge): POKEY 5 to 8, channels 6 to 9; pokeyFixed7800: POKEY
// taken to be at $450 and not looked for (7800basic's set pokeysupport $450; the Concerto's POKEY can not be read, so looking for it fails
// there), asked 2026-12-23: generators/b7800/sound.js.)
export const DEFAULTS_7800 = {romSize7800: '32k', zoneHeight7800: 16, screenHeight7800: 192, displayMode7800: '160A',
  sprites7800: DEFAULT_SPRITE_COUNT_7800, scorePalette7800: 7, scoreColor7800: 3, textPalette7800: 0, doubleWide7800: true,
  titlePalettes7800: 4, pokeySound: false, topBand7800: 0, bottomBand7800: 0, pausesGame7800: true, zoneProtection7800: false,
  debugColor7800: false, bankset7800: false, doubleBuffer7800: false, evenSpeed7800: false, drawByY7800: false,
  dualPokey7800: false, pokeyFixed7800: false, cartType7800: 'standard'};

// The most zones a status band takes (topBand7800, bottomBand7800: see generators/b7800/bands.js): a third of the screen, so the sprites'
// area between them keeps the time 7800basic's work at its top and bottom needs.
export const bandZoneLimit7800 = (zoneHeight, screenHeight) => Math.floor(screenHeight / zoneHeight / 3);

export const options7800Of = (config) => {
  const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  const zoneHeight = pick(Number(config.zoneHeight7800), ZONE_HEIGHTS_7800, DEFAULTS_7800.zoneHeight7800);
  const screenHeight = pick(Number(config.screenHeight7800), SCREEN_HEIGHTS_7800, DEFAULTS_7800.screenHeight7800);
  const band = (value) => Math.max(0, Math.min(bandZoneLimit7800(zoneHeight, screenHeight), Math.floor(Number(value) || 0)));
  return {
    romSize: pick(config.romSize7800, ROM_SIZES_7800, DEFAULTS_7800.romSize7800),
    zoneHeight,
    screenHeight,
    displayMode: pick(config.displayMode7800, DISPLAY_MODES_7800, DEFAULTS_7800.displayMode7800),
    // (The bytes a character is wide: 2 with doublewide on.)
    charBytes: config.doubleWide7800 === false ? 1 : 2,
    // (The zones of the status bands, 0 for none.)
    topBand: band(config.topBand7800),
    bottomBand: band(config.bottomBand7800),
    // (The Pause button pauses the game unless turned off; zone protection off unless turned on.)
    pausesGame: config.pausesGame7800 !== false,
    zoneProtection: config.zoneProtection7800 === true,
    debugColor: config.debugColor7800 === true,
    bankset: config.bankset7800 === true,
    mcpDevCart: config.cartType7800 === 'mcp',
    doubleBuffer: config.doubleBuffer7800 === true,
    // (The name in the .a78 header, see headerName7800Of.)
    headerName: headerName7800Of(config),
  };
};

// The name in the .a78 header (32 characters, which emulators and flash carts list the game by): the project's title, letters, digits,
// spaces and a few marks only, '' for none (7800header then keeps its default, My Game). The compiler gives it to 7800header itself
// (hooks/7800-compiler.js): 7800basic 0.41's set 7800header passes on only the first word and makes the next end statement an error.
export const headerName7800Of = (config) => String((config && config.projectTitle) || '').replace(/[^A-Za-z0-9 .,!?&()+\-/]/g, ' ')
    .replace(/\s+/g, ' ').trim().slice(0, 32).trim();

// The listing and symbols of the ROM last put in the emulator, for its crash report (describeLastCrash7800).
let lastBuild7800 = null;

/**
 * The build log's text for a crash of the second console's ROM in the emulator (the worker's 'crash' message, see
 * tools/js7800/worker-entry.js), in the words of the 7800basic program last built (utils/crash-7800.js); '' with no build.
 * @param {!Object} crash The worker's message: frame, pc, s, memory.
 * @return {string}
 */
export const describeLastCrash7800 = (crash) => (lastBuild7800 ? describeCrash7800(crash, lastBuild7800.list, lastBuild7800.symbols) : '');

// Sends the console choice to the emulator page (public/index.html's setConsole), which runs the matching emulator worker.
export const applyEmulatorConsole = (config) => {
  withGopher2600((gopher2600) => {
    if (typeof gopher2600.setConsole === 'function') gopher2600.setConsole(is7800(config) ? CONSOLE_7800 : '2600');
  });
};

// The lines of a 7800basic build's output that tell how much room is left (the main area of each bank, the graphics
// blocks, the DMA holes, the reserved area, the zone memory and the stack), shown in the ROM space panel under the ROM
// buttons. total: the room left in the whole ROM (romSize's bytes): the main areas and the graphics blocks of every bank, and 16K for
// each bank of a bankswitched size that nothing is in (7800basic says nothing of those: the title screen's pages are the only thing
// put in the banks between bank 1 and the last, see generators/b7800/titlescreen.js titleGraphics). program: the main area the
// program goes in (the one main area, or bank 1's), out of 16K in a bankswitched size, else the whole ROM.
const SPACE_LINE_7800 = /bytes (of ROM space )?left|zone memory|stack allowance/;
export const romSpaceOf7800 = (lines, romSize) => {
  const space = lines.map((line) => line.replace(/^\*+\s*INFO\s*/, '').trim()).filter((line) => SPACE_LINE_7800.test(line));
  const mains = space.map((line) => /^(-?\d+) bytes of ROM space left in the main area(?: of bank (\d+))?/.exec(line)).filter(Boolean);
  if (!mains.length) return null;
  const blocks = space.map((line) => /^(?:bank #(\d+), )?GFX block #\d+ has (\d+) bytes left/.exec(line)).filter(Boolean);
  const lastBank = lastBank7800(romSize);
  const banksWithLines = new Set([...mains.map((m) => m[2]), ...blocks.map((m) => m[1])].filter(Boolean).map(Number));
  const emptyBanks = lastBank ? Array.from({length: lastBank}, (_, i) => i + 1).filter((bank) => !banksWithLines.has(bank)).length : 0;
  const romBytes = (parseInt(romSize, 10) || 0) * 1024;
  const program = mains.filter((m) => !m[2] || m[2] === '1').reduce((sum, m) => sum + Number(m[1]), 0);
  return {console7800: true, banked: !!lastBank, lines7800: space,
    total: {freeBytes: mains.reduce((sum, m) => sum + Number(m[1]), 0) + blocks.reduce((sum, m) => sum + Number(m[2]), 0) +
      emptyBanks * 16384, usableBytes: romBytes},
    program: {freeBytes: program, usableBytes: lastBank ? 16384 : romBytes}};
};

// What to do when a build ran out of room (7800basic's "-N bytes of ROM space left in ..." lines in its output), or null: the most
// program a size takes in one piece is 16K (32k, and bank 1 of the bankswitched sizes; 16k has its graphics only), 32K at 48k.
export const tooBigMessage7800 = (text, romSize) => {
  const over = [...text.matchAll(/(-\d+) bytes of ROM space left in (?:the )?([^.\n]+)/g)];
  if (!over.length) return null;
  const where = over.map((m) => `${-Number(m[1])} bytes too many for the ${m[2]}`).join(', ');
  const advice = romSize === '16k' ? 'Choose 32k or larger in the Atari 7800 Options.' : romSize === '48k' ?
    'This is the size with the most room for the program: make the program or its graphics smaller.' :
    'Choose 48k in the Atari 7800 Options: it has twice the room for the program.';
  return `The project does not fit the ${romSize} ROM size: ${where}. ${advice}`;
};

// The bytes bank 1's program is over by in a build's output (7800basic's "-N bytes of ROM space left in the main area of bank 1"), or 0.
const bank1Over7800 = (text) => {
  const match = /(-\d+) bytes of ROM space left in the main area of bank 1\b/.exec(String(text || ''));
  return match ? -Number(match[1]) : 0;
};

// A bankswitched build whose program is too big for bank 1 (asked 2026-12-28): the program made again with the codeBanks option and
// built (its symbols tell the routines' bytes), then its routines moved to the free banks (utils/code-banks-7800.js) and built again,
// with more moved or more room kept in the code banks while one is still over. {result, source, lines} when it built, {error} when it
// could not, null when the failure was not bank 1's room.
const buildWithCodeBanks7800 = async (failure, generate, graphicFiles, graphicPacks, options) => {
  const over = bank1Over7800(failure && (failure.buildText || failure.message));
  if (!over || !lastBank7800(options.romSize) || options.bankset) return null;
  appendCompileLog(`Bank 1's program is ${over} bytes over its 16K: moving routines to the other banks.`, 'stage');
  const quietBuild = async (text) => {
    const lines = [];
    const result = await compile7800basic(text, graphicFiles(), (line, level) => lines.push([String(line), level || 'info']), graphicPacks(),
        options.headerName);
    return {result, lines};
  };
  let base;
  try {
    base = generate({codeBanks: true});
  } catch (e) {
    return {error: e.message};
  }
  const finish = (built, text) => {
    built.lines.forEach(([line, level]) => appendCompileLog(line, level));
    return {result: built.result, source: text, lines: built.lines.flatMap(([line]) => line.split('\n'))};
  };
  let symbols;
  let need;
  try {
    const baseBuilt = await quietBuild(base);
    return finish(baseBuilt, base);
  } catch (e) {
    need = bank1Over7800(e.buildText);
    if (!need || !e.symbols) return {error: String(e.message).split('\n').slice(-2).join(' ')};
    symbols = e.symbols;
  }
  need += 128;
  let cut = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    const placed = placeCodeInBanks7800(base, symbols, {romSize: options.romSize, need, cut});
    if (placed.error) return {error: placed.error};
    try {
      const built = await quietBuild(placed.source);
      const problem = checkCodeBanks7800(placed, built.result.symbols);
      if (problem) return {error: problem};
      placed.banks.forEach(({bank, routines}) => appendCompileLog(`Bank ${bank}: ${routines.join(', ') || 'routines'}.`, 'info'));
      return finish(built, placed.source);
    } catch (e) {
      const text = String(e.buildText || e.message);
      const still = bank1Over7800(text);
      const banksOver = [...text.matchAll(/(-\d+) bytes of ROM space left in the main area of bank (\d+)/g)].filter((m) => m[2] !== '1');
      if (still) need += still + 256;
      else if (banksOver.length) cut += Math.max(...banksOver.map((m) => -Number(m[1]))) + 256;
      else return {error: text.split('\n').slice(-2).join(' ')};
    }
  }
  return {error: 'the routines did not fit after four tries'};
};

// Runs a built ROM in the emulator (the AtariVox option plugs one in, as on the 2600, and the controllers the program reads are plugged
// into their ports, {port: kind}, driven by the mouse over the picture: see tools/js7800/worker-entry.js and tools/test7800-wasm/controllers.go).
const loadInEmulator = (config, output, atariVox, controllers = {}) => {
  try {
    applyEmulatorConsole(config);
    withGopher2600((gopher2600) => {
      if (typeof gopher2600.setAtariVoxRequired === 'function') gopher2600.setAtariVoxRequired(atariVox);
      if (typeof gopher2600.setControllers7800 === 'function') gopher2600.setControllers7800(controllers);
      gopher2600.loadRom(output, 'NTSC');
    });
    recordLoadedRomForRecovery(output, 'NTSC');
  } catch (previewError) {
    console.error('JS7800: failed to load the compiled ROM into the preview emulator (the ROM itself built):', previewError);
  }
};

/**
 * Builds a preview of one part of a 7800 project (a sprite's animation, a background: see the build...PreviewRom functions of
 * hooks/rom.js) and runs it in the emulator, leaving the project's ROM, its "up to date" mark, the Generated tab and the ROM space
 * panel as they were.
 * @param {string} name What the preview shows, for the compile log.
 * @param {function(): string} generate Makes the preview's 7800basic program.
 * @param {function(): Object<string, Uint8Array>} graphicFiles The PNGs that program reads (incgraphic), by name.
 * @param {function(): !Array<!Object>} graphicPacks The graphics that program keeps packed (see hooks/7800-compiler.js).
 * @return {Promise<boolean>} Whether it built.
 */
export const build7800PreviewRom = async (name, generate, graphicFiles, graphicPacks = () => []) => {
  const config = useConfigurationStorage().value || {};
  const errorStorage = useErrorStorage();
  errorStorage.value = '';
  appendCompileLog(`Building a preview of ${name}...`, 'stage');
  let source;
  try {
    await getDefaultTextFont();
    source = generate();
  } catch (e) {
    appendCompileLog('Failed to generate the preview 7800basic code.', 'error');
    showError(errorStorage, `Error while generating ${name} preview code`, '', e);
    return false;
  }
  let result;
  try {
    result = await compile7800basic(source, graphicFiles(), (text, level) => appendCompileLog(text, level || 'info'), graphicPacks(),
        headerName7800Of(config));
  } catch (e) {
    appendCompileLog('Preview build failed.', 'error');
    showError(errorStorage, `Error while compiling ${name} preview code`, source, e);
    return false;
  }
  lastBuild7800 = {list: result.list, symbols: result.symbols};
  loadInEmulator(config, result.output, false);
  appendCompileLog('Preview build succeeded.', 'stage');
  return true;
};

/**
 * Builds the 7800 project's ROM and runs it in the emulator.
 * @param {function(): string} generate Makes the project's 7800basic program (see generators/b7800.js).
 * @param {function(): Object<string, Uint8Array>} graphicFiles The PNGs the program made last reads (incgraphic), by name.
 * @param {?function(!Object)=} measure Given the build's result (its symbols) when it built: records the bytes of the project's items.
 * @param {function(): ?Object} variableUsage Where the program made last put its variables (B7800.variableUsage), for the ROM space panel.
 * @param {function(): ?Object} controllerKinds What the program made last reads in each port, {port: kind} (B7800.controllerKinds).
 * @param {function(): !Array<!Object>} graphicPacks The graphics the program made last keeps packed (B7800.graphicPacks, see
 *     hooks/7800-compiler.js).
 * @return {Promise<boolean>} Whether it built.
 */
export const build7800Rom = async (generate, graphicFiles = () => ({}), measure = null, variableUsage = () => null,
    controllerKinds = () => ({}), graphicPacks = () => []) => {
  const config = useConfigurationStorage().value || {};
  const errorStorage = useErrorStorage();
  const options = options7800Of(config);
  errorStorage.value = '';
  // (The ROM space panel's figures are the last build's: a 2600 build's would otherwise stay there.)
  setRomCapacity(null);
  let source;
  try {
    // (The text's default font, which the generator reads when the project's font is not changed: see generators/b7800/text.js.)
    await getDefaultTextFont();
    source = generate();
  } catch (e) {
    appendCompileLog('The blocks could not be made into a 7800basic program.', 'error');
    showError(errorStorage, 'Error while generating the 7800 program', '', e);
    return false;
  }
  useGeneratedBasic().value = source;
  markGeneratedFresh();
  appendCompileLog(`Atari 7800 (alpha): building the program (${options.romSize}, display mode ${options.displayMode}).`, 'stage');
  let result;
  let buildLines = [];
  try {
    result = await compile7800basic(source, graphicFiles(), (text, level) => {
      buildLines.push(...String(text).split('\n'));
      appendCompileLog(text, level || 'info');
    }, graphicPacks(), options.headerName);
  } catch (e) {
    const moved = await buildWithCodeBanks7800(e, generate, graphicFiles, graphicPacks, options);
    if (moved && moved.result) {
      ({result, source} = moved);
      buildLines = moved.lines;
      useGeneratedBasic().value = source;
    } else {
      appendCompileLog('The 7800basic build failed.', 'error');
      const tooBig = tooBigMessage7800(String(e && (e.buildText || e.message)), options.romSize);
      if (tooBig) appendCompileLog(tooBig, 'error');
      if (moved && moved.error) appendCompileLog(`The program's routines could not go in the other banks: ${moved.error}.`, 'error');
      showError(errorStorage, 'Error while building the 7800 ROM', source, e);
      return false;
    }
  }
  // (A game that saves gets a memory in the Player 2 port, as a SaveKey would be: the emulator's AtariVox has one.)
  lastBuild7800 = {list: result.list, symbols: result.symbols};
  loadInEmulator(config, result.output, !!config.enableAtariVox || /^\s*(save|load)memory\b/m.test(source), controllerKinds() || {});
  setCompiledRomBytes(result);
  const space = romSpaceOf7800(buildLines, options.romSize);
  setRomCapacity(space && {...space, variableUsage: variableUsage()});
  // Where each variable lives and where the program waits for the screen, for the emulator's debug info.
  const symbols = symbolsOf7800(result.symbols);
  setDebugVariables(collectDebugVariables7800(variableUsage(), symbols));
  setDebugTitleLoop(null);
  setDebugIdle7800(idleRanges7800(symbols));
  if (measure) {
    try {
      measure(result);
    } catch (e) {
      console.error('Failed to measure the bytes of the 7800 build\'s items', e);
    }
  }
  markRomUpToDate();
  return true;
};
