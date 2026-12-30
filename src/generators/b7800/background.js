'use strict';

// The backgrounds of an Atari 7800 project (generators/b7800.js): maps of tiles (utils/tiles-7800.js), drawn as 7800basic characters.
//
// The tiles are one graphic (incgraphic, the first in the program so that it starts a graphics block and a tile's character number is
// its place in it): the empty tile, then the tile set's tiles, each 2 bytes wide (set doublewide on), as tall as a zone. A map is a
// byte a cell, the character of its tile (2 times the tile's number, 0 for none), kept in ROM; when the blocks change tiles, the map
// shown is copied into RAM when it is chosen (_bgram), and the display reads it there, so a tile put in shows straight away.
//
// The program draws the background when it changes (_bgframe, in place of clearscreen at the start of each frame): clearscreen, then a
// character object a run of tiles of one palette in each row of the screen (tiles 21 across, 41 in the formats of 4-clock tiles, the
// first at x 0 minus the pixels the view has scrolled into its first tile: the 7800 shows the part of an object past x 255 on the
// left; an object has 32 characters at most, a longer run is two), then savescreen; the frames after it only restorescreen, which keeps
// those objects. (The runs are found first, while the screen may still be drawn, into a list in RAM, _bgruns, and plotted from it in
// the time between frames by 7800basic's plotcharloop.) A scroll within a tile moves the objects' x in the display lists; a scroll onto another tile, a new map or a tile put
// in draws it again. The score line takes the screen's last zone when it is shown. (A tile is 8 color clocks wide, or 4: utils/
// tiles-7800.js; the x below count clocks.)
//
// Runtime: _bgcur the background shown (its id, 0 none), _bgw and _bgh its size in tiles, _bgbl and _bgbh where its cells are, _bgsxl
// and _bgsxh the view's x in pixels, _bgsy its top row, _bgfy the lines the view is down into that row (smooth scrolling up and down),
// _bgpfine the pixels into its first tile it was drawn with, and the bit "dirty" (draw it again).
//
// Smooth scrolling up and down (asked 2026-12-17, the blank strip way): 7800basic 0.41 has no vertical scroll (its VSCROLL code is
// unfinished), and a row of characters cannot show only its top lines (the character base is one for the whole screen), so the rows
// keep to the zones and the zones move: while the view is _bgfy lines into a row, the display list list (DLL) shown is a copy of
// 7800basic's (_bgdll) in which the scrolling area's first zone shows only its last lines (its offset less _bgfy) and an entry of _bgfy
// blank lines follows the area's last zone, so the zones under the area stay where they were and the bottom of the area is a blank
// strip of _bgfy lines. The scrolling area is the zones between the status bands (b7800/bands.js; the bands stay where they are, their
// rows scroll a row at a time) and above the score. The copy is made in the time between frames and MARIA is pointed at it (DPPH and
// DPPL, read at the start of a frame, as 7800basic's double buffering flips), so 7800basic's DLL is never changed and its
// adjustvisible (the bands' bottom interrupt) works on it as before (_bgfyoff points MARIA back at it first). The sprites in the area
// are plotted _bgfys lines lower (b7800/sprites.js), so they stay where they are on the screen, and the tests of the solid tiles and
// the Playfield pixel blocks count the lines.
import Blockly from 'blockly/core';
import {useBackgroundsStorage, useConfigurationStorage} from '../../hooks/project';
import {hasCartRam7800} from '../../hooks/rom-7800';
import {processBackgroundStorageDefaults} from '../../blocks/background';
import {encodeIndexedPng} from '../../utils/png-indexed';
import {FORMATS_7800, backgroundPaletteColor7800, backgroundScreenColor7800Of, clampValue, incgraphicColors, palettes7800Of,
  pngIndexOf} from '../../utils/sprite-7800';
import {backgroundTileSets7800, backgroundTiles7800, ensureTiles7800, mapRowsOf, scoreShown7800, screenTilesAcrossOf, tileBandPalette7800,
  cellTileId7800, cellTurn7800, tileClocksOf, tileFormatOf, tileWidthOf, turnedPixels7800} from '../../utils/tiles-7800';

// (The PNG's colors only have to differ: incgraphic reads the index.)
const PNG_PALETTE = Array.from({length: 16}, (_, i) => [(i * 53) & 255, (i * 97 + 40) & 255, (i * 151 + 80) & 255]);
// The most characters a character object has (the display list's width bits).
const MAX_OBJECT_CHARS = 32;
// The runs the list holds (5 bytes each: plotcharloop's character pointer, palette and width, x and zone); when it is full, they are
// plotted and it starts again.
const RUN_LIST_RUNS = 40;

export default (BlocklyArg, B) => {
  const {forBlock} = B;
  const value = (block, name, order) => B.valueToCode(block, name, order === undefined ? B.ORDER_NONE : order);
  const v = (name) => B.devVar(name);
  // A bit of the background's flag byte, as "byte{bit}"; and as the byte and its mask, for assembly.
  const bit = (key) => B.flagBit('bg', key);
  const byteOf = (key) => /^(.*)\{\d\}$/.exec(bit(key))[1];
  const maskOf = (key) => 1 << Number(/\{(\d)\}$/.exec(bit(key))[1]);
  const setBit = (key) => [`lda ${byteOf(key)}`, `ora #${maskOf(key)}`, `sta ${byteOf(key)}`];
  // Lines n times over.
  const times = (n, lines) => Array.from({length: n}, () => lines).flat();

  // The project's backgrounds with their 7800 parts (a copy: the generator does not change the storage).
  B.backgroundData = function() {
    if (this.bgDataMade) return this.bgDataMade;
    const config = (useConfigurationStorage() && useConfigurationStorage().value) || {};
    const stored = processBackgroundStorageDefaults(useBackgroundsStorage());
    const copy = ensureTiles7800(structuredClone(stored), this.options, scoreShown7800(config));
    const format = tileFormatOf(copy, this.options.displayMode);
    const step = FORMATS_7800[format].paletteStep;
    // (A character's bytes: 2 with doublewide on, see hooks/rom-7800.js.)
    const bytes = this.options.charBytes;
    // The tile sets the backgrounds use (utils/tiles-7800.js): each different choice of sets is a character set, a graphics block of
    // its tiles (in the order of the sets), by its place; a background's tiles are the ones of its character set (its sets'). One tile set
    // makes one character set of every tile, as before there were sets.
    const setKeys = [];
    const setOfBackground = new Map();
    copy.backgrounds.forEach((background) => {
      const key = backgroundTileSets7800(copy, background).join(',');
      if (!setKeys.includes(key)) setKeys.push(key);
      setOfBackground.set(background.id, setKeys.indexOf(key));
    });
    if (!setKeys.length) setKeys.push(backgroundTileSets7800(copy, null).join(','));
    const charSets = setKeys.map((key, place) => {
      const setTiles = backgroundTiles7800(copy, {tileSets7800: key.split(',').map(Number)});
      // (Each mirrored or flipped tile the set's maps use: a character after the tiles, the tile's pixels turned round, as
      // MARIA has no way to turn one; none when a tile already has those pixels, palettes and Solid (a tile that mirrors itself). Its id
      // is the cell's, so a cell finds its character as the others do; turnOf the tile it is.)
      const tileById = new Map(setTiles.map((tile) => [tile.id, tile]));
      const turned = [...new Set(copy.backgrounds.filter((background) => (setOfBackground.get(background.id) || 0) === place)
          .flatMap((background) => background.map7800.cells.flat())
          .filter((cell) => cellTurn7800(cell) && tileById.has(cellTileId7800(cell))))].sort((a, b) => a - b);
      const keyOf = (tile, pixels) => JSON.stringify([pixels, tile.solid, ...[null, 'top', 'bottom'].map((band) => tileBandPalette7800(tile, band, step))]);
      const tiles = setTiles.slice();
      const indexOfId = new Map(tiles.map((tile, i) => [tile.id, i]));
      const indexOfKey = new Map();
      tiles.forEach((tile, i) => {
        if (!indexOfKey.has(keyOf(tile, tile.pixels))) indexOfKey.set(keyOf(tile, tile.pixels), i);
      });
      turned.forEach((cell) => {
        const tile = tileById.get(cellTileId7800(cell));
        const pixels = turnedPixels7800(tile.pixels, cellTurn7800(cell));
        const key = keyOf(tile, pixels);
        if (!indexOfKey.has(key)) {
          indexOfKey.set(key, tiles.length);
          tiles.push({...tile, id: cell, pixels, turnOf: tile.id});
        }
        indexOfId.set(cell, indexOfKey.get(key));
      });
      return {
        tiles,
        // (The tiles the blocks number: the turned ones after them are the maps'.)
        tileCount: setTiles.length,
        // (A tile's character: its number times a character's bytes, the empty tile being 0.)
        charOf: (id) => (indexOfId.has(id) ? bytes * (indexOfId.get(id) + 1) : 0),
        palettes: tiles.map((tile) => tileBandPalette7800(tile, null, step)),
        // (Each tile's palette in the zones of the top and of the bottom status band: its palette unless it sets one for the band.)
        bandPalettes: {top: tiles.map((tile) => tileBandPalette7800(tile, 'top', step)), bottom: tiles.map((tile) => tileBandPalette7800(tile, 'bottom', step))},
      };
    });
    const tiles = charSets[0].tiles;
    this.bgDataMade = {
      format,
      bytes,
      // (A tile's width in clocks, the shifts that divide by it, and the tiles across the screen.)
      clocks: tileClocksOf(format, bytes),
      shift: Math.log2(tileClocksOf(format, bytes)),
      across: screenTilesAcrossOf(format, bytes),
      // (The first character set's tiles; charSets all of them, setOf a background's by its id, tileCount the most tiles one has.)
      tiles,
      charSets,
      setOf: (id) => setOfBackground.get(id) || 0,
      tileCount: Math.max(...charSets.map((set) => set.tiles.length)),
      // (The most tiles the blocks number in one, the turned tiles after them left out; whether a map has a turned tile.)
      blockTileCount: Math.max(...charSets.map((set) => set.tileCount)),
      turned: charSets.some((set) => set.tiles.length > set.tileCount),
      // (A tile's character in a background's character set.)
      charOf: (id, backgroundId) => charSets[setOfBackground.get(backgroundId) || 0].charOf(id),
      // (The palettes of the tiles of every character set, one after the other, as bandPalettes: what they use.)
      palettes: charSets.flatMap((set) => set.palettes),
      bandPalettes: {top: charSets.flatMap((set) => set.bandPalettes.top), bottom: charSets.flatMap((set) => set.bandPalettes.bottom)},
      backgrounds: copy.backgrounds,
      rows: mapRowsOf(this.options, scoreShown7800(config)),
    };
    return this.bgDataMade;
  };

  // The background parts a block uses: the program has them once one does (see backgroundProgram).
  const use = (what = {}) => {
    B.bg.used = true;
    Object.keys(what).forEach((key) => {
      if (what[key]) B.bg[key] = true;
    });
  };

  // A background's id from a block's value: a number (an id) or the value of a Playfield block.
  forBlock['background_select'] = function(block) {
    use();
    return [String(Number(block.getFieldValue('VAR')) || 0), B.ORDER_ATOMIC];
  };
  const selectCode = (idCode) => [`${v('_bgnew')} = ${idCode}`, 'gosub _bgselect'].join('\n') + '\n';
  forBlock['background_set'] = function(block) {
    use();
    return selectCode(value(block, 'VALUE') || '0');
  };
  forBlock['background_set_select'] = function(block) {
    use();
    return selectCode(String(Number(block.getFieldValue('VAR')) || 0));
  };

  // The cell at a column and row of the map shown (_bgcell leaves its address in temp8 and temp9 and A 1, or A 0 when it is outside
  // the map, or there is none).
  const cellLines = (block) => {
    use({cell: true});
    const column = value(block, 'X') || value(block, 'COLUMN') || '0';
    const row = value(block, 'Y') || value(block, 'ROW') || '0';
    return [`${v('_bgcc')} = ${column}`, `${v('_bgcr')} = ${row}`];
  };
  // Reads the cell into a byte: its tile's number (0 none, and outside the map), or whether its tile is solid. (A mirrored or flipped
  // tile's character is past the tiles: _tilebase gives the number of the tile it is, see backgroundProgram.)
  const readCell = (block, how) => {
    const result = B.preambleResult();
    const skip = B.newLabel('bgget');
    const base = how === 'tile' && B.backgroundData().turned;
    if (base) use({tilebase: true});
    return [...cellLines(block), 'asm', 'jsr _bgcell', `beq ${skip}`, 'ldy #0', 'lda (temp8),y', ...charToTile(),
      ...(how === 'solid' ? ['tax', 'lda _tilesolid,x'] : []), ...(base ? ['tax', 'lda _tilebase,x'] : []), `@${skip}`, `sta ${result}`,
      'end', result].join('\n');
  };
  // A cell's character in A made its tile's number (the character divided by a character's bytes).
  const charToTile = () => (B.backgroundData().bytes === 2 ? ['lsr'] : []);
  const writeCell = (block, charCode) => {
    use({cell: true, ram: true});
    const skip = B.newLabel('bgset');
    return [...cellLines(block), `${v('_bgcv')} = ${charCode}`, 'asm', 'jsr _bgcell', `beq ${skip}`, 'ldy #0', `lda ${v('_bgcv')}`,
      'sta (temp8),y', ...setBit('dirty'), `@${skip}`, 'end'].join('\n') + '\n';
  };

  forBlock['background_tile_set'] = function(block) {
    // (Tile n is the Playfield tab's Tile n: character 2n, n with Double-wide tiles off; numbers past the last tile are the empty tile.)
    const tile = value(block, 'TILE') || '0';
    const count = B.backgroundData().blockTileCount;
    const charVar = v('_bgch');
    return [`${charVar} = ${tile}`, `if ${charVar} > ${count} then ${charVar} = 0`].join('\n') + '\n' + writeCell(block, B.backgroundData().bytes === 2 ? `${charVar} * 2` : charVar);
  };
  forBlock['background_tile_get'] = function(block) {
    return [readCell(block, 'tile'), B.ORDER_ATOMIC];
  };
  forBlock['background_get_pixel'] = function(block) {
    return [readCell(block, 'solid'), B.ORDER_ATOMIC];
  };
  // On: the first solid tile; off: no tile; flip: the one it is not.
  forBlock['background_change_pixel'] = function(block) {
    const data = B.backgroundData();
    // (With more than one character set, the first solid tile of the one in: _tilefsc, see backgroundProgram.)
    const first = Math.max(0, data.tiles.findIndex((tile) => tile.solid));
    const solidChar = data.charSets.length > 1 ? v('_tilefsc') : data.bytes * (first + 1);
    const op = block.getFieldValue('OPERATION');
    if (op === 'on') return writeCell(block, String(solidChar));
    if (op === 'off') return writeCell(block, '0');
    // (Flip: read it first.)
    const read = readCell(block, 'solid').split('\n');
    const result = read.pop();
    return [...read, `if ${result} then ${v('_bgch')} = 0 else ${v('_bgch')} = ${solidChar}`].join('\n') + '\n' +
      writeCell(block, v('_bgch'));
  };
  // Playfield offset: the tiles of the map shown move a cell (the 2600 moves the playfield's pixels): an area's rows or columns each go
  // round inside the area, the first left (up) and the next right (down) for the alternate ones; "all left" and "all right" carry the
  // tile that leaves a row on to the next row (the last to the first), as the 2600's pixels do. The area is in cells of the map (columns
  // and rows from 0). _bgod: bit 0 columns, bit 1 the first goes right (down), bit 2 alternate, bit 3 carry.
  const OFFSET_FLAGS = {alternate: 4, alternate_rl: 6, left: 8, right: 10, wrap_left: 0, wrap_right: 2, alternate_ud: 5,
    alternate_du: 7, up: 1, down: 3, wrap_up: 1, wrap_down: 3};
  forBlock['background_offset'] = function(block) {
    use({cell: true, ram: true, offset: true});
    const flags = OFFSET_FLAGS[block.getFieldValue('DIRECTION')] || 0;
    const [ox, oy, ow, oh] = ['_bgox', '_bgoy', '_bgow', '_bgoh'].map(v);
    const area = block.getFieldValue('WHOLE') === 'TRUE' || !block.getInput('X1') ? [`${ox} = 0`, `${oy} = 0`, `${ow} = 255`, `${oh} = 255`] : [
      // (The corners in order, then the size.)
      `${ox} = ${value(block, 'X1') || '0'}`, `${ow} = ${value(block, 'X2') || '0'}`,
      `if ${ow} < ${ox} then temp1 = ${ow} : ${ow} = ${ox} : ${ox} = temp1`, `${ow} = ${ow} - ${ox}`, `${ow} = ${ow} + 1`,
      `${oy} = ${value(block, 'Y1') || '0'}`, `${oh} = ${value(block, 'Y2') || '0'}`,
      `if ${oh} < ${oy} then temp1 = ${oh} : ${oh} = ${oy} : ${oy} = temp1`, `${oh} = ${oh} - ${oy}`, `${oh} = ${oh} + 1`];
    return [...area, `${v('_bgod')} = ${flags}`, 'asm', 'jsr _bgoff', 'end'].join('\n') + '\n';
  };

  forBlock['background_clear'] = function() {
    use({ram: true});
    return 'gosub _bgclear\n';
  };

  // The background color (BACKGRND); the 7800 has no playfield color (the tiles have palettes).
  const backgroundColorOnly = (block) => {
    if (block.getFieldValue('VAR') !== 'COLUBK') {
      throw new Error(`"${block.toString(40)}": the playfield color is not on the Atari 7800 (the tiles take their colors from their palettes)`);
    }
  };
  // (With a fade of the background's color the color is kept in _palcol too, where the fade reads it: b7800/sprite-effects.js.)
  const backgroundFaded = () => B.enabledBlocks.some((block) => block.type === 'background_fade_to' && block.getFieldValue('VAR') === 'COLUBK');
  forBlock['background_set_color'] = function(block) {
    backgroundColorOnly(block);
    const color = value(block, 'VALUE') || '0';
    // (With a title screen the game's background color is kept in _ttgbk too, for after the title: see b7800/titlescreen.js.)
    if (!backgroundFaded() && B.title) return [`${B.devVar('_ttgbk')} = ${color}`, `BACKGRND = ${B.devVar('_ttgbk')}`].join('\n') + '\n';
    if (!backgroundFaded()) return `BACKGRND = ${color}\n`;
    const palcol = B.devVar('_palcol', 25);
    return [`${palcol}[24] = ${color}`, `BACKGRND = ${palcol}[24]`].join('\n') + '\n';
  };
  forBlock['background_get_color'] = function(block) {
    backgroundColorOnly(block);
    return [backgroundFaded() ? `${B.devVar('_palcol', 25)}[24]` : 'BACKGRND', B.ORDER_ATOMIC];
  };

  // Scrolling: Left moves the picture left (the view right, a pixel), Up moves it up (the view down, a line); 2x two lines. The view
  // stops at the map's edges; reaching one sets its edge bit (background_scroll_edge_reached).
  forBlock['background_scroll'] = function(block) {
    use({scroll: true});
    const steps = {up: ['_bgdown', 1], down: ['_bgup', 1], upup: ['_bgdown', 2], downdown: ['_bgup', 2], left: ['_bgright', 1],
      right: ['_bgleft', 1]}[block.getFieldValue('DIRECTION')];
    if (!steps) return '';
    let lines = Array(steps[1]).fill(`gosub ${steps[0]}`);
    // (With a Playfield transition, Up and Down go through it: a scroll its way brings in a row, 2x as well; see b7800/pf-draw.js.)
    if (B.pfTransition && steps[0] !== '_bgright' && steps[0] !== '_bgleft') {
      use({transition: true});
      const through = steps[0] === '_bgdown' ? '_bgtrup' : '_bgtrdown';
      const skip = B.newLabel('bgtr');
      lines = steps[1] === 2 ? [`if ${v('_bgtr')} then goto ${skip}`, `gosub ${steps[0]}`, `@${skip}`, `gosub ${through}`] : [`gosub ${through}`];
    }
    // (The sprites that scroll with the playfield move with it up and down: b7800/sprite-effects.js.)
    return (B.spriteFollow && !['left', 'right'].includes(block.getFieldValue('DIRECTION')) ? B.scrollFollowLines(lines) : lines).join('\n') + '\n';
  };
  forBlock['background_scroll_edge_reached'] = function(block) {
    use({scroll: true});
    const flag = bit(`edge_${block.getFieldValue('EDGE')}`);
    const body = B.statementToCode(block, 'DO');
    const skip = B.newLabel('bgedge');
    return [`if !${flag} then goto ${skip}`, `${flag} = 0`, body, `@${skip}`].join('\n') + '\n';
  };
  forBlock['background_scroll_position'] = function() {
    use();
    return [v('_bgsy'), B.ORDER_ATOMIC];
  };
  forBlock['background_scroll_set_row'] = function(block) {
    use({setRow: true});
    return [`${v('_bgnew')} = ${value(block, 'ROW') || '0'}`, 'gosub _bgsetrow'].join('\n') + '\n';
  };
  forBlock['background_scroll_reset'] = function() {
    use();
    return [`${v('_bgsxl')} = 0`, `${v('_bgsxh')} = 0`, `${v('_bgsy')} = 0`, `${v('_bgfy')} = 0`, `${bit('dirty')} = 1`].join('\n') + '\n';
  };

  // A tile's column or row as a sprite's x or y on the screen (where the view is now, its lines into its top row too), and back.
  forBlock['background_pixel_to_sprite'] = function(block) {
    use();
    const coord = value(block, 'COORD') || '0';
    const result = B.preambleResult();
    if (block.getFieldValue('AXIS') === 'Y') {
      return [[`${result} = (${coord} - ${v('_bgsy')}) * ${B.options.zoneHeight} - ${v('_bgfy')}`, result].join('\n'), B.ORDER_ATOMIC];
    }
    const t = v('_bgt');
    const {clocks, shift} = B.backgroundData();
    return [[`${result} = ${coord}`, 'asm', `lda ${v('_bgsxh')}`, `sta ${t}`, `lda ${v('_bgsxl')}`, ...times(shift, [`lsr ${t}`, 'ror']),
      `sta ${t}`, `lda ${result}`, 'sec', `sbc ${t}`, ...times(shift, ['asl']), `sta ${result}`, `lda ${v('_bgsxl')}`,
      `and #${clocks - 1}`, `sta ${t}`, `lda ${result}`, 'sec', `sbc ${t}`, `sta ${result}`, 'end', result].join('\n'), B.ORDER_ATOMIC];
  };
  forBlock['background_sprite_to_pixel'] = function(block) {
    use();
    const coord = value(block, 'COORD') || '0';
    const result = B.preambleResult();
    if (block.getFieldValue('AXIS') === 'Y') {
      return [[`${result} = (${coord} + ${v('_bgfy')}) / ${B.options.zoneHeight} + ${v('_bgsy')}`, result].join('\n'), B.ORDER_ATOMIC];
    }
    return [[`${result} = ${coord}`, 'asm', `lda ${result}`, 'clc', `adc ${v('_bgsxl')}`, `sta ${result}`, `lda ${v('_bgsxh')}`, 'adc #0',
      ...times(B.backgroundData().shift, ['lsr', `ror ${result}`]), 'end', result].join('\n'), B.ORDER_ATOMIC];
  };

  // ---------------------------------------------------------------- The program's part
  // The pixels of the filled characters the background rows are drawn with (the score's, the text's), each once.
  B.fillPixels = function() {
    const rows = [this.scoreBkRow(), this.textBkRow ? this.textBkRow() : null].filter(Boolean);
    return [...new Set(rows.map((row) => row.pixel))];
  };
  // The tiles as one graphic: the empty tile, then each tile.
  // The characters as one graphic: the empty tile, the tiles (when a block uses a background), the score's digits (when it is shown,
  // see b7800/score.js), the title's Game select glyphs (b7800/titlescreen.js titleGameSelectPixels), the filled characters of the background rows (fillPixels), the text's scroll cursor (the arrow and the end
  // icon), the pieces of the text box's frames, then the text's glyphs (when a block uses text, b7800/text.js); they have to be in the
  // tiles' graphics block.
  // {name, files, lines, digitBase, gameSelectBase and glyphBase: the character of the first digit and glyph, fillChar: a filled character's by its
  // pixel, cursorChar: the arrow's}; null when there are no characters.
  B.characterGraphics = function() {
    if (this.charGraphicsMade !== undefined) return this.charGraphicsMade;
    const withScore = this.scoreData().shown;
    if (!this.bg.used && !withScore && !this.textUsed && !this.titleGameSelect) {
      this.charGraphicsMade = null;
      return null;
    }
    const data = this.backgroundData();
    const format = data.format;
    const zone = this.options.zoneHeight;
    const bytes = data.bytes;
    const tileWidth = tileWidthOf(format, bytes);
    // (Each character set's tiles, all as many as the set with the most: the score's digits and the rest after them are at the same
    // characters in every one, see charSetLines below.)
    const tileCount = this.bg.used ? data.tileCount : 0;
    const tileRows = (tiles) => Array.from({length: zone}, (_, y) => [
      ...Array(tileWidth).fill(0),
      ...tiles.flatMap((tile) => Array.from({length: tileWidth}, (__, x) => (tile.pixels[y] || [])[x] || 0)),
      ...Array(tileWidth * (tileCount - tiles.length)).fill(0),
    ]);
    const rows = Array.from({length: zone}, () => Array(tileWidth * (tileCount + 1)).fill(0));
    const digits = withScore ? this.scoreDigitPixels(tileWidth, zone) : [];
    digits.forEach((row, y) => rows[y].push(...row));
    const gameSelectBase = bytes * rows[0].length / tileWidth;
    if (this.titleGameSelect) this.titleGameSelectPixels(tileWidth, zone).forEach((row, y) => rows[y].push(...row));
    // (The filled characters of the background rows, one for each pixel they are drawn in: see fillPixels.)
    const fills = this.fillPixels();
    const fillBase = bytes * rows[0].length / tileWidth;
    fills.forEach((pixel) => rows.forEach((row) => row.push(...Array(tileWidth).fill(pixel))));
    // (The text's scroll cursor: the arrow, then the end icon.)
    const cursorChar = bytes * rows[0].length / tileWidth;
    if (this.textCursorDrawn && this.textCursorDrawn()) this.textCursorPixels(tileWidth, zone).forEach((row, y) => rows[y].push(...row));
    // (The pieces of the text box's frames: b7800/text.js textFramePixels.)
    const frameBase = bytes * rows[0].length / tileWidth;
    if (this.textFramesUsed && this.textFramesUsed.size) this.textFramePixels(tileWidth, zone, frameBase).forEach((row, y) => rows[y].push(...row));
    const glyphBase = bytes * rows[0].length / tileWidth;
    const glyphs = this.textUsed ? this.textGlyphPixels(tileWidth, zone, glyphBase) : [];
    glyphs.forEach((row, y) => rows[y].push(...row));
    const width = rows[0].length;
    // (A graphics block line is 256 bytes: a character is 2, or 1.)
    if (width / tileWidth * bytes > 256) {
      throw new Error(`The tiles and the score's digits are ${width / tileWidth * bytes} bytes across, more than the 256 of a graphics block: ` +
        (data.charSets.length > 1 ? 'take tiles away from the tile sets a background uses together' : 'take tiles away') +
        (data.turned ? ' (a mirrored or flipped tile on a map takes the room of a tile)' : '') +
        ' (or the secondary score font, or letters from the messages shown)');
    }
    const colors = incgraphicColors(format);
    // (A character set's graphic: its tiles, then what follows them in every set.)
    const sets = this.bg.used ? data.charSets : [data.charSets[0]];
    const tail = rows.map((row) => row.slice(tileWidth * (tileCount + 1)));
    const files = {};
    const names = sets.map((set, k) => {
      const name = this.nameDB_.getName(k ? `tiles7800s${k}` : 'tiles7800', Blockly.Names.DEVELOPER_VARIABLE_TYPE).replace(/[^A-Za-z0-9]/g, '');
      const setRows = tileRows(this.bg.used ? set.tiles : []).map((row, y) => [...row, ...tail[y]]);
      const pixels = setRows.flatMap((row) => row.map((raw, x) => pngIndexOf(format, clampValue(format, raw), x)));
      files[`gfx/${name}.png`] = encodeIndexedPng(width, zone, pixels, PNG_PALETTE.slice(0, colors.length));
      return name;
    });
    const incgraphic = (name) => `incgraphic gfx/${name}.png ${format} ${colors.join(' ')}`;
    // Packed (the Options tab's Pack tile sets, with RAM on the cartridge): each character set kept packed in ROM (7800basic's
    // inccompress, LZSA1) and unpacked into the cartridge's RAM, at its top, when a background of it is chosen (see packedCharSets).
    const packing = this.charPacking(width / tileWidth * bytes);
    // (Not packed, each character set starts a graphics block: the first set's the first block, the others each after the rest.)
    const lines = packing ? [] : [incgraphic(names[0])];
    const laterLines = packing ? [] : names.slice(1).flatMap((name) => ['newblock', incgraphic(name)]);
    this.charGraphicsMade = {name: names[0], names, files, lines, laterLines, digitBase: bytes * (tileCount + 1), gameSelectBase, glyphBase,
      fillChar: (pixel) => fillBase + bytes * fills.indexOf(pixel), cursorChar,
      packed: packing ? {address: packing.address, packs: names.map((name) => ({name, bin: `${name}z.bin`, asm: `${name}.asm`,
        source: packing.dumpSource(incgraphic(name))}))} : null};
    return this.charGraphicsMade;
  };

  // Whether the character sets are packed (asked 2026-12-20: "implement lzh compression for 7800 graphics", "compression should be
  // checkbox options under ROM options"): the Options tab's Pack tile sets, a ROM size with RAM on the cartridge, and room at the top of
  // that RAM for a graphics block (a line of 256 bytes for each line of a zone: $7000 with 16-line zones, $7800 with 8) above the map
  // kept in RAM. {address, dumpSource: the program that writes a graphic's block out (set dumpgraphics), for hooks/7800-compiler.js};
  // null when not packed (with a warning when asked for and it cannot be). widthBytes: the characters' bytes across.
  B.charPacking = function(widthBytes) {
    if (this.charPackingMade !== undefined) return this.charPackingMade;
    const made = (() => {
      // (Not with banksets: the graphics chip reads its half of the cartridge's RAM, which the program can not read back while unpacking.)
      if (!this.bg.used || !this.config || this.config.packTiles7800 !== true || this.options.bankset) return null;
      if (!hasCartRam7800(this.options.romSize)) {
        this.warnings.push('Pack tile sets is on, but the ROM size has no RAM on the cartridge to unpack them into: they are kept unpacked.');
        return null;
      }
      const blockBytes = this.options.zoneHeight * 256;
      const address = 0x8000 - blockBytes;
      const data = this.backgroundData();
      const mapBytes = this.bg.ram ? Math.max(1, ...data.backgrounds.map((background) => background.map7800.width * background.map7800.height)) : 0;
      if (0x4000 + mapBytes > address) {
        this.warnings.push(`Pack tile sets is on, but the map kept in the cartridge's RAM (${mapBytes} bytes) leaves no room for the ` +
          `tiles (${blockBytes} bytes at its top): they are kept unpacked.`);
        return null;
      }
      this.cartRamEnd = address - 1;
      const hex = '$' + address.toString(16).toUpperCase();
      const dumpSource = (incgraphic) => this.graphicDumpSource([incgraphic], hex, this.options.charBytes === 2);
      return {address, hex, widthBytes, dumpSource};
    })();
    this.charPackingMade = made;
    return made;
  };

  // The program that writes a graphics block out (set dumpgraphics, at hex): its incgraphic lines alone, for hooks/7800-compiler.js
  // (packed tile sets above, packed pictures in b7800/pictures.js).
  B.graphicDumpSource = function(incgraphics, hex, doubleWide = false) {
    return [`set romsize ${this.options.romSize}`, `set zoneheight ${this.options.zoneHeight}`, `set screenheight ${this.options.screenHeight}`,
      ...(doubleWide ? ['set doublewide on'] : []), `displaymode ${this.options.displayMode}`, `set dumpgraphics ${hex}`, ...incgraphics, 'main',
      'drawscreen', 'goto main'].map((line) => (line === 'main' ? line : ` ${line}`)).join('\n') + '\n';
  };

  // The palette colors of the backgrounds (b7800/background.js _bgselect puts them in; each keeps those its card sets, see palettes7800FollowingProject): [p, c]
  // (c from 0) of each color one has apart from the project's,
  // and where the game keeps the color that is in (the color registers cannot be read): _palcol's byte with the color blocks, else a
  // byte for it (_bgpc), which the title screen's and the bands' restores read (b7800/titlescreen.js titleGameColorWrites).
  B.bgPaletteColors = function() {
    if (this.bgPaletteColorsMade) return this.bgPaletteColorsMade;
    const backgrounds = this.bg.used ? this.backgroundData().backgrounds : [];
    const projectPalettes = palettes7800Of(this.config);
    this.bgPaletteColorsMade = Array.from({length: 24}, (_, i) => [Math.floor(i / 3), i % 3])
        .filter(([p, c]) => backgrounds.some((background) => {
          const color = backgroundPaletteColor7800(background, p, c);
          return color !== null && color !== projectPalettes[p][c];
        }));
    return this.bgPaletteColorsMade;
  };
  B.bgPaletteRam = function(p, c) {
    if (!this.bgPaletteColors().some(([bp, bc]) => bp === p && bc === c)) return null;
    return this.paletteRamUsed ? `${this.devVar('_palcol', this.pfFades.has('bk') ? 25 : 24)}+${p * 3 + c}` : this.devVar(`_bgpc${p}${c + 1}`);
  };

  // Whether the view scrolls up and down a line at a time (see the top of this file): once a block scrolls the background.
  B.fineScrollUsed = function() {
    return !!(this.bg.used && this.bg.scroll);
  };
  // The assembly lines that put 7800basic's DLL back on the screen (before adjustvisible changes it, and for the title screen).
  B.fineScrollOffAsm = function() {
    return this.fineScrollUsed() ? ['jsr _bgfyoff'] : [];
  };
  // A solid row's top (plusOne: its bottom) as a sprite's y on the screen, in A: _sbrow (see _bgsolid) times a zone's lines, less the lines
  // the view is into its top row; 0 when that is above the screen.
  B.solidRowYAsm = function(plusOne = false) {
    const label = this.newLabel('fyrow');
    return [`lda ${v('_sbrow')}`, ...(plusOne ? ['clc', 'adc #1'] : []), ...Array(Math.log2(this.options.zoneHeight)).fill('asl'),
      ...(this.fineScrollUsed() ? ['sec', `sbc ${v('_bgfy')}`, `bcs ${label}`, 'lda #0', `@${label}`] : [])];
  };

  // The program's background parts: {subroutines, asmTables, dims, setup}; null when no block uses a background. (The tiles' graphic is
  // characterGraphics'.)
  B.backgroundProgram = function() {
    if (!this.bg.used) return null;
    const data = this.backgroundData();
    const graphics = this.characterGraphics();
    const rows = data.rows;
    const {clocks, shift, across} = data;
    const fineMask = `#${clocks - 1}`;
    // (The tiles a row of the screen draws: one more than across while the view is between two.)
    const tilesDrawn = across + 1;
    const maxId = Math.max(0, ...data.backgrounds.map((background) => background.id));
    const byId = new Map(data.backgrounds.map((background) => [background.id, background]));
    const [cur, w, h, bl, bh, sxl, sxh, sy, pfine, tx, n, r, nrows, i, rs, rl, rp, t, d, nw, bo] =
      ['_bgcur', '_bgw', '_bgh', '_bgbl', '_bgbh', '_bgsxl', '_bgsxh', '_bgsy', '_bgpfine', '_bgtx', '_bgn', '_bgr', '_bgrows', '_bgi',
        '_bgrs', '_bgrl', '_bgrp', '_bgt', '_bgd', '_bgnew', '_bgbo'].map(v);
    // (The run list, and its end terminator's two bytes; _bgbo the place of the next run in it.)
    const runList = this.devVar('_bgruns', RUN_LIST_RUNS * 5 + 2);
    const dirtyBit = bit('dirty');
    const fine = this.fineScrollUsed();
    const zone = this.options.zoneHeight;
    const fy = v('_bgfy');
    const dbl = this.options.doubleBuffer;
    if (dbl) this.devVar('_bgpfine', 2);
    // The tiles' palettes in the status bands (asked 2026-12-17): a band whose zones some configuration has (b7800/bands.js: the
    // project's bands, and those the cards set) and in which a tile has another palette gets a separate table, read by the rows in its
    // zones (the top band's the first zones, the bottom band's the last of the screen; _bandk the configuration shown).
    const zoneCount = this.options.screenHeight / this.options.zoneHeight;
    const bandConfigs = this.bandConfigs();
    const bandTables = ['top', 'bottom'].filter((band) => bandConfigs.configs.some((config) => config[band]) &&
      data.bandPalettes[band].some((palette, k) => palette !== data.palettes[k]));
    // (Every tile in one palette everywhere: the drawing of a row has nothing to look at.)
    const onePalette = new Set(data.palettes).size <= 1 && !bandTables.length;
    // The runs of a row: a run is the cells from its first that is not empty, of one palette (the empty cells after it are in it); a cell
    // of another palette ends it. table: the palette by character (see the tables); suffix: the labels' (one copy a table).
    const runsOf = (table, suffix) => {
      const l = (name) => `_bgplot${name}${suffix}`;
      return ['ldy #0', `@${l('skip')}`, `cpy ${n}`, `bcs ${l('none')}`, 'lda (temp6),y', `bne ${l('first')}`, 'iny', `jmp ${l('skip')}`,
        `@${l('none')}`, 'jmp _bgplotrowend',
        `@${l('first')}`, 'tax', `lda ${table},x`, `sta ${rp}`, `sty ${rs}`, `sty ${rl}`,
        `@${l('next')}`, 'iny', `cpy ${n}`, `bcs ${l('last')}`, 'lda (temp6),y', `beq ${l('next')}`, 'tax', `lda ${table},x`, `cmp ${rp}`,
        `bne ${l('break')}`, `sty ${rl}`, `jmp ${l('next')}`,
        `@${l('break')}`, 'pha', `sty ${i}`, 'jsr _bgemit', 'pla', `ldy ${i}`, `sta ${rp}`, `sty ${rs}`, `sty ${rl}`, `jmp ${l('next')}`,
        `@${l('last')}`, 'jsr _bgemit'];
    };
    const dims = [];
    // (The map shown in RAM, when the blocks change tiles: as big as the largest map; in the cartridge's RAM at $4000 when it has some.)
    let ram = null;
    if (this.bg.ram) {
      const bytes = Math.max(1, ...data.backgrounds.map((background) => background.map7800.width * background.map7800.height));
      ram = v('_bgram');
      // (Not with banksets: the graphics chip would read the other half of the cartridge's RAM.)
      if (hasCartRam7800(this.options.romSize) && !this.options.bankset) {
        this.devVars.delete(ram);
        dims.push(`dim ${ram} = $4000`);
        this.cartRamReserved = bytes;
      } else {
        this.devVars.get(ram).bytes = bytes;
      }
    }
    const asm = (lines) => ['asm', ...lines, 'end'];
    // (Adds a 16-bit value's low byte to the pointer in temp6/temp7 or temp8/temp9.)
    const addTo = (lo, hi, what, label) => ['clc', `lda ${lo}`, `adc ${what}`, `sta ${lo}`, `bcc ${label}`, `inc ${hi}`, `@${label}`];
    const subroutines = [];
    // (The screen colors, when a background's card sets one: _bgscr by id, the project's for the others and for none. Kept where
    // Background set color keeps it: _palcol's 25th byte with a fade of it, else _ttgbk with a title screen, for after the title.)
    const screenColors = data.backgrounds.some((background) => backgroundScreenColor7800Of(background) !== null);
    const hexByte = (n) => '$' + n.toString(16).toUpperCase().padStart(2, '0');
    const screenStores = !screenColors ? [] : ['lda _bgscr,x', 'sta BACKGRND',
      ...(backgroundFaded() ? [`sta ${this.devVar('_palcol', 25)}+24`] : this.title ? [`sta ${v('_ttgbk')}`] : [])];
    // (The palette colors a card sets: _bgp by color and id, the project's for the others; each kept where the game keeps it.)
    const paletteColors = this.bgPaletteColors();
    const paletteStores = paletteColors.flatMap(([p, c]) => [`lda _bgp${p}${c + 1},x`, `sta P${p}C${c + 1}`, `sta ${this.bgPaletteRam(p, c)}`]);
    const projectPalettes = palettes7800Of(this.config);
    const setup = this.paletteRamUsed ? [] : paletteColors.map(([p, c]) => `${this.bgPaletteRam(p, c)} = ${hexByte(projectPalettes[p][c])}`);
    // The character sets (the tile sets the backgrounds use, see backgroundData): with more than one, the tables by tile of each in ROM
    // (name and the set's place) and the one of the set in copied into RAM (name, which the program reads), see _bgchars; packed, see
    // charPacking.
    const multiSet = data.charSets.length > 1;
    const packed = graphics.packed;
    const charSet = multiSet || packed ? v('_bgcs') : null;
    const padded = (list) => [...list, ...Array(data.tileCount - list.length).fill(0)];
    const palTable = (palettes) => [0, 0, ...padded(palettes).flatMap((palette) => [palette << 5, 0])];
    const solidTable = (tiles) => [0, ...padded(tiles.map((tile) => (tile.solid ? 1 : 0)))];
    const firstSolidChar = (tiles) => data.bytes * (Math.max(0, tiles.findIndex((tile) => tile.solid)) + 1);
    // (By character, the number of the tile it shows, for a mirrored or flipped tile the number of the tile it turns: the Get tile block's.)
    const baseTable = (set) => [0, ...padded(set.tiles.map((tile, i) => (tile.turnOf ? set.tiles.findIndex((other) => other.id === tile.turnOf) : i) + 1))];
    const setTables = !multiSet ? [] : [
      ...(onePalette ? [] : [{name: '_tilepalc', of: (set) => palTable(set.palettes)}]),
      ...bandTables.map((band) => ({name: `_tilepal${band[0]}`, of: (set) => palTable(set.bandPalettes[band])})),
      {name: '_tilesolid', of: (set) => solidTable(set.tiles)},
      {name: '_tilefsc', of: (set) => [firstSolidChar(set.tiles)]},
      ...(this.bg.tilebase ? [{name: '_tilebase', of: baseTable}] : []),
    ].map((table) => ({...table, length: table.of(data.charSets[0]).length}));
    setTables.forEach(({name, length}) => {
      if (this.devVar(name, length) !== name) throw new Error(`The table ${name} has another name`);
    });
    // Choosing a background (_bgnew its id): its size and cells (copied into RAM when the blocks change tiles), the view at the top
    // left, its screen color, its palette colors and its status bands (b7800/bands.js). An id that is no background's shows none.
    subroutines.push('@_bgselect', ...asm([
      `ldx ${nw}`, `cpx #${maxId + 1}`, 'bcc _bgselect1', 'ldx #0', '@_bgselect1', 'lda _bgwid,x', 'bne _bgselect2', 'ldx #0',
      '@_bgselect2', `stx ${cur}`, ...screenStores, ...paletteStores, 'lda _bgwid,x', `sta ${w}`, 'lda _bghgt,x', `sta ${h}`, 'lda _bgptrlo,x', `sta ${bl}`,
      'lda _bgptrhi,x', `sta ${bh}`, 'lda #0', `sta ${sxl}`, `sta ${sxh}`, `sta ${sy}`, ...(fine ? [`sta ${fy}`] : []), ...setBit('dirty'),
      ...(ram ? [
        `lda ${cur}`, 'beq _bgselectdone', `lda ${bl}`, 'sta temp6', `lda ${bh}`, 'sta temp7', `lda #<${ram}`, 'sta temp8', `sta ${bl}`,
        `lda #>${ram}`, 'sta temp9', `sta ${bh}`, `ldx ${h}`, '@_bgcopyrow', 'ldy #0', '@_bgcopycell', 'lda (temp6),y', 'sta (temp8),y',
        'iny', `cpy ${w}`, 'bne _bgcopycell', ...addTo('temp6', 'temp7', w, '_bgcopy1'), ...addTo('temp8', 'temp9', w, '_bgcopy2'), 'dex',
        'bne _bgcopyrow', '@_bgselectdone'] : []),
    ]), ...(multiSet ? asm([`ldx ${cur}`, 'lda _bgcset,x', 'cmp #255', 'beq _bgcsetsame', `cmp ${charSet}`, 'beq _bgcsetsame',
      'jsr _bgchars', '@_bgcsetsame']) : []), ...this.bandSelectLines(), 'return');
    // The character set (A, its place) put in (asked 2026-12-20: a background's tile sets; packed, unpacked into the cartridge's RAM, see
    // charPacking): CHARBASE pointed at it (packed, the place they are unpacked to, always the same, see the setup), and with more than
    // one character set its tables (the tiles' palettes by character and whether each tile is solid, which differ from set to set) copied
    // where the program reads them. _bgcs the set in (255: none yet). Takes temp1 to temp9 (lzsa1_unpack's).
    if (multiSet || packed) {
      subroutines.push(...asm(['@_bgchars', `sta ${charSet}`, 'tax',
        ...(packed ? ['lda _bgzlo,x', 'sta LZSA_SRC_LO', 'lda _bgzhi,x', 'sta LZSA_SRC_HI', `lda #<${packed.address}`, 'sta LZSA_DST_LO',
          `lda #>${packed.address}`, 'sta LZSA_DST_HI', 'jsr lzsa1_unpack', `ldx ${charSet}`] : ['lda _bgchr,x', 'sta sCHARBASE', 'sta CHARBASE']),
        ...setTables.flatMap(({name, length}) => [`lda ${name}lo,x`, 'sta temp1', `lda ${name}hi,x`, 'sta temp2', `ldy #${length - 1}`,
          `@${name}cp`, 'lda (temp1),y', `sta ${name},y`, 'dey', 'cpy #255', `bne ${name}cp`]),
        'rts']));
      setup.push(`${charSet} = 255`, ...asm(['lda #0', 'jsr _bgchars']));
    }
    // The cell at _bgcc, _bgcr (see cellLines).
    if (this.bg.cell) {
      subroutines.push(...asm([
        '@_bgcell', `lda ${cur}`, 'beq _bgcellout', `lda ${v('_bgcc')}`, `cmp ${w}`, 'bcs _bgcellout', `lda ${v('_bgcr')}`, `cmp ${h}`,
        'bcs _bgcellout', `lda ${bl}`, 'sta temp8', `lda ${bh}`, 'sta temp9', `ldx ${v('_bgcr')}`, 'beq _bgcellcol', '@_bgcellrow',
        ...addTo('temp8', 'temp9', w, '_bgcell1'), 'dex', 'bne _bgcellrow', '@_bgcellcol', ...addTo('temp8', 'temp9', v('_bgcc'), '_bgcell2'),
        'lda #1', 'rts', '@_bgcellout', 'lda #0', 'rts',
      ]));
    }
    // Playfield offset (see background_offset): the area _bgox, _bgoy, _bgow wide and _bgoh tall (cut to the map), _bgod how it moves.
    // _bgrotrow turns the row at temp8/temp9 (_bgow cells) a cell left (temp4 0) or right (1); _bgrotcol the column from temp8/temp9
    // (_bgoh cells) up (0) or down (1). (temp5 counts the rows or columns, temp3 holds the cell that goes round, temp1 and temp2 and temp6
    // and temp7 point at cells.)
    if (this.bg.offset) {
      const [ox, oy, ow, oh, od] = ['_bgox', '_bgoy', '_bgow', '_bgoh', '_bgod'].map(v);
      // (The direction of row or column temp5: bit 1, the other way for an odd one when it alternates.)
      const directionOf = (label) => [`lda ${od}`, 'lsr', 'and #1', 'sta temp4', `lda ${od}`, 'and #4', `beq ${label}`, 'lda temp5', 'and #1',
        'eor temp4', 'sta temp4', `@${label}`];
      subroutines.push(...asm([
        '@_bgoff', `lda ${ox}`, `sta ${v('_bgcc')}`, `lda ${oy}`, `sta ${v('_bgcr')}`, 'jsr _bgcell', 'bne _bgoff1', 'rts',
        '@_bgoff1', `lda ${w}`, 'sec', `sbc ${ox}`, `cmp ${ow}`, 'bcs _bgoff2', `sta ${ow}`, '@_bgoff2', `lda ${h}`, 'sec', `sbc ${oy}`,
        `cmp ${oh}`, 'bcs _bgoff3', `sta ${oh}`, '@_bgoff3', `lda ${ow}`, 'beq _bgoff0', `lda ${oh}`, 'bne _bgoff4', '@_bgoff0', 'rts', '@_bgoff4',
        'lda #0', 'sta temp5',
        `lda ${od}`, 'and #1', 'bne _bgoffcol',
        '@_bgoffrow', ...directionOf('_bgoffrow1'), 'jsr _bgrotrow', ...addTo('temp8', 'temp9', w, '_bgoffrow2'), 'inc temp5', 'lda temp5',
        `cmp ${oh}`, 'bne _bgoffrow',
        // (Carry: the column of the rows' ends goes round too, the last column up for left, the first down for right.)
        `lda ${od}`, 'and #8', 'beq _bgoff8', 'jsr _bgcell', `lda ${od}`, 'lsr', 'and #1', 'sta temp4', 'bne _bgoffcarry', `ldx ${ow}`, 'dex',
        'txa', 'clc', 'adc temp8', 'sta temp8', 'bcc _bgoffcarry', 'inc temp9', '@_bgoffcarry', 'jsr _bgrotcol', 'jmp _bgoff8',
        '@_bgoffcol', ...directionOf('_bgoffcol1'), 'jsr _bgrotcol', 'inc temp8', 'bne _bgoffcol2', 'inc temp9', '@_bgoffcol2', 'inc temp5',
        'lda temp5', `cmp ${ow}`, 'bne _bgoffcol',
        '@_bgoff8', ...setBit('dirty'), 'rts',
        '@_bgrotrow', `ldx ${ow}`, 'dex', 'bne _bgrotrow1', 'rts', '@_bgrotrow1', 'stx temp2', 'lda temp4', 'bne _bgrotrow3', 'ldy #0',
        'lda (temp8),y', 'sta temp3', '@_bgrotrow2', 'iny', 'lda (temp8),y', 'dey', 'sta (temp8),y', 'iny', 'cpy temp2', 'bne _bgrotrow2',
        'lda temp3', 'sta (temp8),y', 'rts',
        '@_bgrotrow3', 'ldy temp2', 'lda (temp8),y', 'sta temp3', '@_bgrotrow4', 'dey', 'lda (temp8),y', 'iny', 'sta (temp8),y', 'dey',
        'bne _bgrotrow4', 'lda temp3', 'sta (temp8),y', 'rts',
        '@_bgrotcol', `ldx ${oh}`, 'dex', 'bne _bgrotcol1', 'rts', '@_bgrotcol1', 'lda temp8', 'sta temp6', 'lda temp9', 'sta temp7', 'ldy #0',
        'lda temp4', 'bne _bgrotcol3', 'lda (temp6),y', 'sta temp3',
        '@_bgrotcol2', 'lda temp6', 'clc', `adc ${w}`, 'sta temp1', 'lda temp7', 'adc #0', 'sta temp2', 'lda (temp1),y', 'sta (temp6),y',
        'lda temp1', 'sta temp6', 'lda temp2', 'sta temp7', 'dex', 'bne _bgrotcol2', 'lda temp3', 'sta (temp6),y', 'rts',
        // (Down: from the bottom cell up.)
        '@_bgrotcol3', 'stx temp1', '@_bgrotcol4', ...addTo('temp6', 'temp7', w, '_bgrotcol5'), 'dec temp1', 'bne _bgrotcol4',
        'lda (temp6),y', 'sta temp3',
        '@_bgrotcol6', 'lda temp6', 'sec', `sbc ${w}`, 'sta temp1', 'lda temp7', 'sbc #0', 'sta temp2', 'lda (temp1),y', 'sta (temp6),y',
        'lda temp1', 'sta temp6', 'lda temp2', 'sta temp7', 'dex', 'bne _bgrotcol6', 'lda temp3', 'sta (temp6),y', 'rts',
      ]));
    }
    // The solid tiles under a box (see b7800/solid.js): _sbx, _sby, _sbw and _sbh the box on the screen, _sbdir the order the cells
    // are looked at in (bit 0 the rows from the bottom up, bit 1 the columns from the right). A is 1 when a cell of a solid tile is in
    // it (the first in that order: _sbrow its row on the screen, _sbcol its column of the map), else 0. Only the rows the screen shows
    // count; a box past the screen's left edge or top (its x or y wrapped round, as the graphics chip draws it) has its part on the screen
    // tested, and on the left the map's columns left of the screen too.
    // (temp1 and temp2 the first and last row, temp3 to temp4 the x in the map, temp5 and temp6 the first and last column, temp7 the row
    // looked at, temp8 and temp9 its cells.)
    if (this.bg.solid) {
      const [sbx, sby, sbw, sbh, sbdir, sbrow, sbcol] = ['_sbx', '_sby', '_sbw', '_sbh', '_sbdir', '_sbrow', '_sbcol'].map(v);
      const byZone = Array(Math.log2(this.options.zoneHeight)).fill('lsr');
      const byTile = (hi) => times(shift, [`lsr ${hi}`, 'ror']);
      subroutines.push(...asm([
        // (The early ways out go back to _bgsnone0, near enough for a branch.)
        '@_bgsnone0', 'lda #0', 'rts',
        '@_bgsolid', `lda ${cur}`, 'beq _bgsnone0', `lda ${sbw}`, 'beq _bgsnone0', `lda ${sbh}`, 'beq _bgsnone0',
        // (The box's lines on the screen, and the lines the view is into its top row: the rows of the screen they are in. A box whose
        // bottom goes past line 255 is drawn from the screen's top, as the graphics chip wraps the y round: its lines from the top.)
        `lda ${sbh}`, 'sec', 'sbc #1', 'clc', `adc ${sby}`, 'bcc _bgsy1',
        ...(fine ? ['clc', `adc ${fy}`, 'bcc _bgsy0', 'lda #255', '@_bgsy0'] : []), ...byZone, `cmp #${rows}`, 'bcc _bgsy2',
        `lda #${rows - 1}`, '@_bgsy2', 'sta temp2', 'lda #0', 'sta temp1', 'jmp _bgsy3',
        '@_bgsy1', `lda ${sby}`, ...(fine ? ['clc', `adc ${fy}`, 'bcs _bgsnone0'] : []), ...byZone, `cmp #${rows}`, 'bcs _bgsnone0', 'sta temp1',
        `lda ${sbh}`, 'sec', 'sbc #1', 'clc', `adc ${sby}`, ...(fine ? ['clc', `adc ${fy}`, 'bcc _bgs1', 'lda #255', '@_bgs1'] : []),
        ...byZone, `cmp #${rows}`, 'bcc _bgs2', `lda #${rows - 1}`, '@_bgs2', 'sta temp2', '@_bgsy3',
        // (The rows of the map: the last one at most its height less 1.)
        'lda temp1', 'clc', `adc ${sy}`, `cmp ${h}`, 'bcs _bgsnone0', 'lda temp2', 'clc', `adc ${sy}`, `cmp ${h}`, 'bcc _bgs3', `lda ${h}`,
        'clc', `sbc ${sy}`, 'sta temp2', '@_bgs3',
        // (A way out near enough for the columns' branches.)
        'jmp _bgs3a', '@_bgsnone1', 'lda #0', 'rts', '@_bgs3a',
        // (The columns: the box's x and the view's, in tiles. A box whose right end goes past x 255 is drawn from the screen's left edge,
        // as the graphics chip wraps the x round: its x is then less than 0, temp7 255 the high byte added; temp3/temp4 its left end and
        // temp8/temp9 its right end in the map, signed. All of it left of the map: none; its left end there: the first column.)
        'lda #0', 'sta temp7', `lda ${sbw}`, 'sec', 'sbc #1', 'clc', `adc ${sbx}`, 'bcc _bgsx1', 'dec temp7', '@_bgsx1',
        `lda ${sbx}`, 'clc', `adc ${sxl}`, 'sta temp3', `lda ${sxh}`, 'adc temp7', 'sta temp4',
        `lda ${sbw}`, 'sec', 'sbc #1', 'clc', 'adc temp3', 'sta temp8', 'lda temp4', 'adc #0', 'sta temp9', 'bmi _bgsnone1',
        'lda temp4', 'bpl _bgsx2', 'lda #0', 'sta temp3', 'sta temp4', '@_bgsx2',
        'lda temp4', 'sta temp5', 'lda temp3', ...byTile('temp5'), `cmp ${w}`, 'bcs _bgsnone1', 'sta temp5',
        'lda temp8', ...byTile('temp9'), `cmp ${w}`, 'bcc _bgs4', `lda ${w}`, 'sec', 'sbc #1', '@_bgs4', 'sta temp6',
        `lda ${sbdir}`, 'lsr', 'lda temp1', 'bcc _bgs5', 'lda temp2', '@_bgs5', 'sta temp7',
        // A row: its cells at _bgbl/_bgbh + (row + top row) * width.
        '@_bgsrow', 'lda temp7', 'clc', `adc ${sy}`, 'sta temp8', 'lda #0', 'ldx #8', 'lsr temp8', '@_bgsmul', 'bcc _bgsmul1', 'clc',
        `adc ${w}`, '@_bgsmul1', 'ror', 'ror temp8', 'dex', 'bne _bgsmul', 'sta temp9', 'lda temp8', 'clc', `adc ${bl}`, 'sta temp8',
        'lda temp9', `adc ${bh}`, 'sta temp9',
        `lda ${sbdir}`, 'and #2', 'bne _bgsright', 'ldy temp5',
        '@_bgsleft1', 'lda (temp8),y', ...charToTile(), 'tax', 'lda _tilesolid,x', 'bne _bgshit', 'cpy temp6', 'iny', 'bcc _bgsleft1', 'jmp _bgsnext',
        '@_bgsright', 'ldy temp6',
        '@_bgsright1', 'lda (temp8),y', ...charToTile(), 'tax', 'lda _tilesolid,x', 'bne _bgshit', 'cpy temp5', 'beq _bgsnext', 'dey',
        'jmp _bgsright1',
        '@_bgsnext', `lda ${sbdir}`, 'lsr', 'bcs _bgsup', 'lda temp7', 'cmp temp2', 'beq _bgsnone', 'inc temp7', 'jmp _bgsrow',
        '@_bgsup', 'lda temp7', 'cmp temp1', 'beq _bgsnone', 'dec temp7', 'jmp _bgsrow',
        '@_bgshit', 'lda temp7', `sta ${sbrow}`, `sty ${sbcol}`, 'lda #1', 'rts',
        '@_bgsnone', 'lda #0', 'rts',
      ]));
    }
    // Every cell of the map shown made empty (in RAM).
    if (ram) {
      subroutines.push('@_bgclear', ...asm([
        `lda ${cur}`, 'beq _bgcleardone', `lda ${bl}`, 'sta temp8', `lda ${bh}`, 'sta temp9', `ldx ${h}`, '@_bgclearrow', 'ldy #0', 'lda #0',
        '@_bgclearcell', 'sta (temp8),y', 'iny', `cpy ${w}`, 'bne _bgclearcell', ...addTo('temp8', 'temp9', w, '_bgclear1'), 'dex',
        'bne _bgclearrow', ...setBit('dirty'), '@_bgcleardone',
      ]), 'return');
    }
    // (The last top row: the map's height less the rows shown, in A.)
    const maxSy = (label) => [`lda ${h}`, 'sec', `sbc #${rows}`, `bcs ${label}`, 'lda #0', `@${label}`];
    // Scrolling a line down or up, a pixel right or left (see background_scroll). Down stops at the last top row (no lines into it:
    // the map's last row at the bottom of the screen), up at the first. Onto another row the background is drawn again.
    if (this.bg.scroll) {
      subroutines.push('@_bgdown', ...asm([
        ...maxSy('_bgdown1'), `cmp ${sy}`, 'beq _bgdowndone', 'bcc _bgdowndone', `inc ${fy}`, `lda ${fy}`, `cmp #${zone}`, 'bne _bgdowndone',
        'lda #0', `sta ${fy}`, `inc ${sy}`, ...setBit('dirty'), ...maxSy('_bgdown2'), `cmp ${sy}`, 'bne _bgdowndone', ...setBit('edge_bottom'),
        '@_bgdowndone',
      ]), 'return');
      subroutines.push('@_bgup', ...asm([
        `lda ${sy}`, `ora ${fy}`, 'beq _bgupdone', `lda ${fy}`, 'bne _bgup1', `lda #${zone}`, `sta ${fy}`, `dec ${sy}`, ...setBit('dirty'),
        '@_bgup1', `dec ${fy}`, `lda ${sy}`, `ora ${fy}`, 'bne _bgupdone', ...setBit('edge_top'), '@_bgupdone',
      ]), 'return');
      // (The farthest x, (width - tiles across) * a tile's clocks, in _bgt (low) and _bgd (high).)
      const maxX = [`lda ${w}`, 'sec', `sbc #${across}`, 'bcs _bgmaxx1', 'lda #0', '@_bgmaxx1', `sta ${t}`, 'lda #0',
        `sta ${d}`, ...times(shift, [`asl ${t}`, `rol ${d}`])];
      subroutines.push('@_bgright', ...asm([
        ...maxX, `lda ${sxl}`, `cmp ${t}`, `lda ${sxh}`, `sbc ${d}`, 'bcs _bgrightdone', `inc ${sxl}`, 'bne _bgright1', `inc ${sxh}`,
        '@_bgright1', `lda ${sxl}`, `and ${fineMask}`, 'bne _bgright2', ...setBit('dirty'), '@_bgright2', `lda ${sxl}`, `cmp ${t}`,
        'bne _bgrightdone', `lda ${sxh}`, `cmp ${d}`, 'bne _bgrightdone', ...setBit('edge_right'), '@_bgrightdone',
      ]), 'return');
      subroutines.push('@_bgleft', ...asm([
        `lda ${sxl}`, `ora ${sxh}`, 'beq _bgleftdone', `lda ${sxl}`, `and ${fineMask}`, 'bne _bgleft1', ...setBit('dirty'), '@_bgleft1',
        `lda ${sxl}`, 'bne _bgleft2', `dec ${sxh}`, '@_bgleft2', `dec ${sxl}`, `lda ${sxl}`, `ora ${sxh}`, 'bne _bgleftdone',
        ...setBit('edge_left'), '@_bgleftdone',
      ]), 'return');
    }
    if (this.bg.setRow) {
      subroutines.push('@_bgsetrow', ...asm([
        ...maxSy('_bgsetrow1'), `cmp ${nw}`, 'bcc _bgsetrow2', `lda ${nw}`, '@_bgsetrow2', `sta ${sy}`, ...(fine ? ['lda #0', `sta ${fy}`] : []),
        ...setBit('dirty'),
      ]), 'return');
    }
    // The Draw blocks' engine, Playfield area is clear and the transition (b7800/pf-draw.js).
    const drawn = this.pfDrawProgram();
    subroutines.push(...drawn.subroutines);
    // The start of a frame (see frameLines): the background drawn again when it changed, else the saved one back (its x moved when the
    // view moved within a tile).
    // (Its tables, made with the others below.)
    let fineTablesOf = () => [];
    if (fine) {
      // The DLL for the lines the view is into its top row (A; see the top of this file): 0 7800basic's, else the copy, made again (in
      // the time between frames: MARIA reads the one shown during the screen) with the scrolling area of the bands shown (_bgfzt its
      // first zone, _bgfzb the zone after its last, by _bandk). _bgfys the lines of the DLL shown, _bgfyt and _bgfyb the area's first
      // line and the line under it (for the sprites). temp1 to temp3.
      const bandConfigs = this.bandConfigs();
      const [fys, fyt, fyb] = ['_bgfys', '_bgfyt', '_bgfyb'].map(v);
      const zoneCount = this.options.screenHeight / zone;
      const area = (config) => [config.top || 0, Math.min(rows, zoneCount - (config.bottom || 0))];
      const dllBytes = 3 * (8 + zoneCount) + 3;
      const dll = this.devVar('_bgdll', dllBytes);
      const zoneShifts = times(Math.log2(zone), ['asl']);
      fineTablesOf = () => [...(bandConfigs.any ? [...byteRows('_bgfzt', bandConfigs.configs.map((config) => area(config)[0])),
        ...byteRows('_bgfzb', bandConfigs.configs.map((config) => area(config)[1]))] : []),
      // (The copy has room for 7800basic's DLL and the blank entry.)
      `if (DLLLUTEND-DLLLUT) > ${dllBytes - 3}`, 'echo "The DLL is longer than the copy for smooth scrolling"', 'err', 'endif'];
      // (The area's first zone in temp2 and the zone after its last in temp3, their lines in _bgfyt and _bgfyb; none: to the label.)
      const areaLines = (none) => [...(bandConfigs.any ? [`ldx ${v('_bandk')}`, 'lda _bgfzt,x', 'sta temp2', 'lda _bgfzb,x'] :
        [`lda #${area({})[0]}`, 'sta temp2', `lda #${area({})[1]}`]),
      'sta temp3', 'cmp temp2', `beq ${none}`, `bcc ${none}`, ...zoneShifts, `sta ${fyb}`, 'lda temp2', ...zoneShifts, `sta ${fyt}`,
      // (Their entries: 3 bytes each, from DLLLUTVISSTART.)
      'lda temp3', 'asl', 'adc temp3', 'adc #(DLLLUTVISSTART-DLLLUT)', 'sta temp3', 'lda temp2', 'asl', 'adc temp2',
      'adc #(DLLLUTVISSTART-DLLLUT)', 'sta temp2'];
      // (The copy of the DLL load reads, with the blank entry, and MARIA pointed at it.)
      const copyLines = (load) => ['ldy #0', '@_bgfys3', load, `sta ${dll},y`, 'iny', 'cpy temp3', 'bne _bgfys3',
        `lda #(WZONEHEIGHT*4-1)`, 'clc', `adc ${fys}`, `sta ${dll},y`, 'lda #$21', `sta ${dll}+1,y`, 'lda #0', `sta ${dll}+2,y`,
        '@_bgfys4', load, `sta ${dll}+3,y`, 'iny', 'cpy #(DLLLUTEND-DLLLUT)', 'bne _bgfys4',
        'ldy temp2', `lda ${dll},y`, 'and #$F0', 'sta temp2', 'lda #(WZONEHEIGHT-1)', 'sec', `sbc ${fys}`, 'ora temp2', `sta ${dll},y`,
        `lda #>${dll}`, 'sta DPPH', `lda #<${dll}`, 'sta DPPL', 'rts'];
      // Double buffered (the Options tab's Double buffering, see b7800.js frameLines): _bgfyset only keeps the lines of the frame being
      // drawn (in _bgfys, which the sprites plotted in it go by), and _bgfyapply, right after the buffers flip, makes the copy from the
      // DLL of the buffer shown, which 7800basic's flip has just pointed MARIA at (DLLMEM, or DLLMEM+DBOFFSET while doublebufferstate is
      // 1). _bgfyoff points MARIA at the DLL shown right away.
      const shownDll = (lo, hi, label) => ['lda doublebufferstate', 'cmp #1', `beq ${label}`, 'lda #<DLLMEM', lo, 'lda #>DLLMEM', hi,
        `jmp ${label}x`, `@${label}`, 'lda #<(DLLMEM+DBOFFSET)', lo, 'lda #>(DLLMEM+DBOFFSET)', hi, `@${label}x`];
      subroutines.push(...asm(this.options.doubleBuffer ? this.longBranches([
        '@_bgfyoff', 'lda #0', `sta ${fys}`,
        '@_bgfys0', ...shownDll('sta DPPL', 'sta DPPH', '_bgfys5'), 'rts',
        '@_bgfyset', `sta ${fys}`, 'tax', 'beq _bgfys6', ...areaLines('_bgfysnone'), '@_bgfys6', 'rts',
        '@_bgfysnone', 'lda #0', `sta ${fys}`, 'rts',
        '@_bgfyapply', `lda ${fys}`, 'bne _bgfya1', 'rts',
        '@_bgfya1', ...areaLines('_bgfyanone'), ...shownDll('sta temp4', 'sta temp5', '_bgfya2'), ...copyLines('lda (temp4),y'),
        '@_bgfyanone', 'lda #0', `sta ${fys}`, 'rts',
      ]) : [
        '@_bgfyoff', 'lda #0',
        '@_bgfyset', `cmp ${fys}`, 'bne _bgfys1', 'rts',
        '@_bgfys1', `sta ${fys}`, 'tax', 'bne _bgfys2',
        '@_bgfys0', 'lda #>DLLMEM', 'sta DPPH', 'lda #<DLLMEM', 'sta DPPL', 'rts',
        '@_bgfys2', ...areaLines('_bgfysnone'),
        ...this.visibleWait('_bgfyswait'),
        ...copyLines('lda DLLMEM,y'),
        // (No area between the bands: nothing to scroll by lines.)
        '@_bgfysnone', 'lda #0', `sta ${fys}`, 'jmp _bgfys0',
      ]));
    }
    subroutines.push('@_bgframe',
        ...(fine ? asm([`lda ${cur}`, 'beq _bgframefy', `lda ${fy}`, '@_bgframefy', 'jsr _bgfyset']) : []),
        `if ${cur} = 0 then clearscreen : return`,
        `if ${dirtyBit} then goto _bgframefull`,
        'restorescreen',
        // (Double buffered: the objects of the buffer being drawn, which has its pixels into the first tile in _bgpfine+1 while
        // doublebufferdloffset is not 0; no wait, the buffer is not the one shown. In a frame before double buffering is on, the one
        // shown, as without it.)
        ...asm(dbl ? this.longBranches([
          `lda ${sxl}`, `and ${fineMask}`, `sta ${t}`, 'ldy #0', 'lda doublebufferdloffset', 'beq _bgpatchdb', 'iny', '@_bgpatchdb',
          `lda ${pfine},y`, 'sec', `sbc ${t}`, 'beq _bgpatchdone', `sta ${d}`, `lda ${t}`, `sta ${pfine},y`,
          'lda doublebufferstate', 'bne _bgpatchgo', ...this.visibleWait('_bgpatchwait'), '@_bgpatchgo',
          `ldx #${rows - 1}`, '@_bgpatchzone', 'lda DLPOINTL,x', 'clc', 'adc doublebufferdloffset', 'sta temp6',
          'lda DLPOINTH,x', 'adc #0', 'sta temp7', 'ldy #4', '@_bgpatchobj', 'tya', 'sec', 'sbc #4', 'cmp dlendsave,x', 'bcs _bgpatchnext',
          'lda (temp6),y', 'clc', `adc ${d}`, 'sta (temp6),y', 'tya', 'clc', 'adc #5', 'tay', 'jmp _bgpatchobj', '@_bgpatchnext', 'dex',
          'bpl _bgpatchzone', '@_bgpatchdone',
        ]) : [
          `lda ${sxl}`, `and ${fineMask}`, `sta ${t}`, `lda ${pfine}`, 'sec', `sbc ${t}`, 'beq _bgpatchdone', `sta ${d}`, `lda ${t}`, `sta ${pfine}`,
          ...this.visibleWait('_bgpatchwait'), `ldx #${rows - 1}`, '@_bgpatchzone', 'lda DLPOINTL,x', 'sta temp6',
          'lda DLPOINTH,x', 'sta temp7', 'ldy #4', '@_bgpatchobj', 'tya', 'sec', 'sbc #4', 'cmp dlendsave,x', 'bcs _bgpatchnext',
          'lda (temp6),y', 'clc', `adc ${d}`, 'sta (temp6),y', 'tya', 'clc', 'adc #5', 'tay', 'jmp _bgpatchobj', '@_bgpatchnext', 'dex',
          'bpl _bgpatchzone', '@_bgpatchdone',
        ]),
        'return',
        '@_bgframefull',
        `${dirtyBit} = 0`,
        'clearscreen',
        ...asm([
          'lda #0', `sta ${bo}`,
          // (The first cell drawn: _bgbl/_bgbh + top row * width + first column.)
          `lda ${bl}`, 'sta temp6', `lda ${bh}`, 'sta temp7', `ldx ${sy}`, 'beq _bgplotnoy', '@_bgplotyrow',
          ...addTo('temp6', 'temp7', w, '_bgplot1'), 'dex', 'bne _bgplotyrow', '@_bgplotnoy',
          `lda ${sxh}`, `sta ${t}`, `lda ${sxl}`, ...times(shift, [`lsr ${t}`, 'ror']), `sta ${tx}`,
          // (Double buffered, both buffers: the flip after savescreen copies the objects into the other.)
          ...addTo('temp6', 'temp7', tx, '_bgplot2'), `lda ${sxl}`, `and ${fineMask}`, `sta ${pfine}`, ...(dbl ? [`sta ${pfine}+1`] : []),
          `lda ${w}`, 'sec', `sbc ${tx}`, `cmp #${tilesDrawn}`, 'bcc _bgplot3', `lda #${tilesDrawn}`, '@_bgplot3', `sta ${n}`,
          `lda ${h}`, 'sec', `sbc ${sy}`, `cmp #${rows}`, 'bcc _bgplot4', `lda #${rows}`, '@_bgplot4', `sta ${nrows}`, 'lda #0', `sta ${r}`,
          '@_bgplotrow', `lda ${r}`, `cmp ${nrows}`, 'bcc _bgplotgo', 'jmp _bgplotdone', '@_bgplotgo',
          // (While a background comes in, the row's cells are found for each row: b7800/pf-draw.js.)
          ...(this.bg.transition ? [`lda ${v('_bgtr')}`, 'beq _bgplottr', 'jsr _bgtrrowp', '@_bgplottr'] : []),
          ...(onePalette ? [
            // (One palette for every tile: the row is one run, its empty cells drawn empty.)
            'lda #0', `sta ${rs}`, `ldy ${n}`, 'dey', `sty ${rl}`, `lda #${data.palettes.length ? data.palettes[0] << 5 : 0}`, `sta ${rp}`,
            'jsr _bgemit',
          ] : [
            // (A row in a status band's zones: the runs of the band's table, below.)
            ...bandTables.flatMap((band) => [`ldx ${v('_bandk')}`, `lda ${r}`, `cmp _bandz${band[0]},x`,
              band === 'top' ? `bcs _bgplotnot${band[0]}` : `bcc _bgplotnot${band[0]}`, `jmp _bgplotrow${band[0]}`, `@_bgplotnot${band[0]}`]),
            ...runsOf('_tilepalc', ''),
          ]),
          '@_bgplotrowend', ...addTo('temp6', 'temp7', w, '_bgplot6'), `inc ${r}`, 'jmp _bgplotrow',
          // (The rows of a band's zones: the same runs with the band's palettes, then the next row.)
          ...bandTables.flatMap((band) => [`@_bgplotrow${band[0]}`, ...runsOf(`_tilepal${band[0]}`, band[0]), 'jmp _bgplotrowend']),
          // A run: the cells from _bgrs to _bgrl in palette _bgrp (shifted), at x _bgrs * a tile's clocks - the pixels into the first
          // tile. (A run of more than 32: an object of its first 32, then the rest.)
          ...(tilesDrawn > MAX_OBJECT_CHARS ? [
            '@_bgemit', `lda ${rl}`, 'sec', `sbc ${rs}`, `cmp #${MAX_OBJECT_CHARS}`, 'bcc _bgemit1', `lda ${rl}`, 'pha', `lda ${rs}`, 'clc',
            `adc #${MAX_OBJECT_CHARS - 1}`, `sta ${rl}`, 'jsr _bgemit1', 'pla', `sta ${rl}`, `lda ${rs}`, 'clc', `adc #${MAX_OBJECT_CHARS}`,
            `sta ${rs}`, 'jmp _bgemit',
            '@_bgemit1',
          ] : ['@_bgemit']),
          `ldx ${bo}`, 'clc', 'lda temp6', `adc ${rs}`, `sta ${runList},x`, 'lda temp7', 'adc #0', `sta ${runList}+1,x`, `lda ${rl}`, 'sec',
          `sbc ${rs}`, 'eor #$1F', 'and #$1F', `ora ${rp}`, `sta ${runList}+2,x`, `lda ${rs}`, ...times(shift, ['asl']), 'sec', `sbc ${pfine}`,
          `sta ${runList}+3,x`, `lda ${r}`, `sta ${runList}+4,x`, 'txa', 'clc', 'adc #5', `sta ${bo}`, `cmp #${RUN_LIST_RUNS * 5}`,
          'bcs _bgflush', 'rts',
          '@_bgplotdone', 'jsr _bgflush', 'jmp _bgplotend',
          // The runs in the list plotted (in the time between frames: plotcharloop waits for it), the list made empty.
          '@_bgflush', `ldx ${bo}`, 'lda #0', `sta ${runList},x`, `sta ${runList}+1,x`, `sta ${bo}`, `lda #<${runList}`, 'sta temp8',
          `lda #>${runList}`, 'sta temp9', 'jmp plotcharloop',
          '@_bgplotend',
        ]),
        'savescreen',
        'return');
    // The tables, in assembly: the maps (a byte a cell), and by background id their place, width and height; by tile its palette (shifted
    // to the display list's bits) and whether it is solid.
    const lo = [0];
    const hi = [0];
    const wid = [0];
    const hgt = [0];
    const maps = [];
    for (let id = 1; id <= maxId; id++) {
      const background = byId.get(id);
      const label = `_bgmap${id}`;
      lo.push(background ? `<${label}` : 0);
      hi.push(background ? `>${label}` : 0);
      wid.push(background ? background.map7800.width : 0);
      hgt.push(background ? background.map7800.height : 0);
      if (background) maps.push(`@${label}`, ...background.map7800.cells.map((row) => `.byte ${row.map((cell) => data.charOf(cell, id)).join(',')}`));
      // (Its ROM bytes: a byte a cell, and its place, width and height in the tables by id.)
      if (background) this.addRomBytes('backgrounds', id, background.map7800.cells.reduce((total, row) => total + row.length, 0) + 4);
    }
    const byteRows = (label, values) => {
      const out = [`@${label}`];
      for (let k = 0; k < values.length; k += 16) out.push(`.byte ${values.slice(k, k + 16).join(',')}`);
      return out;
    };
    const asmTables = asm([
      ...fineTablesOf(),
      ...byteRows('_bgptrlo', lo), ...byteRows('_bgptrhi', hi), ...byteRows('_bgwid', wid), ...byteRows('_bghgt', hgt),
      ...(screenColors ? byteRows('_bgscr', Array.from({length: maxId + 1}, (_, id) => {
        const color = byId.has(id) ? backgroundScreenColor7800Of(byId.get(id)) : null;
        return color === null ? this.startScreenColor : hexByte(color);
      })) : []),
      ...paletteColors.flatMap(([p, c]) => byteRows(`_bgp${p}${c + 1}`, Array.from({length: maxId + 1}, (_, id) => {
        const color = byId.has(id) ? backgroundPaletteColor7800(byId.get(id), p, c) : null;
        return hexByte(color === null ? projectPalettes[p][c] : color);
      }))),
      // (By character, a tile's at 2 times its number: the run loop of _bgframefull reads it so. With more than one character set, in
      // RAM, see setTables.)
      ...(onePalette || multiSet ? [] : byteRows('_tilepalc', palTable(data.charSets[0].palettes))),
      // (A band's: its palettes by character, and by configuration the zones it starts the rows that read them at: the top band's rows
      // are those under its zone count, the bottom band's those from the screen's zones less its zone count, 255 with no bottom band.)
      ...bandTables.flatMap((band) => [
        ...(multiSet ? [] : byteRows(`_tilepal${band[0]}`, palTable(data.charSets[0].bandPalettes[band]))),
        ...byteRows(`_bandz${band[0]}`, bandConfigs.configs.map((config) => (band === 'top' ? config.top : config.bottom ? zoneCount - config.bottom : 255))),
      ]),
      ...(multiSet ? [] : byteRows('_tilesolid', solidTable(data.charSets[0].tiles))),
      ...(multiSet || !this.bg.tilebase ? [] : byteRows('_tilebase', baseTable(data.charSets[0]))),
      // (Each character set's tables, and by set where they are; by background id its set, 255 for none.)
      ...setTables.flatMap(({name, of}) => [...data.charSets.flatMap((set, k) => byteRows(`${name}${k}`, of(set))),
        ...byteRows(`${name}lo`, data.charSets.map((_, k) => `<${name}${k}`)), ...byteRows(`${name}hi`, data.charSets.map((_, k) => `>${name}${k}`))]),
      ...(multiSet ? byteRows('_bgcset', Array.from({length: maxId + 1}, (_, id) => (byId.has(id) ? data.setOf(id) : 255))) : []),
      ...(multiSet && !packed ? byteRows('_bgchr', graphics.names.map((name) => `>${name}`)) : []),
      ...(packed ? [...byteRows('_bgzlo', packed.packs.map(({bin}) => `<${bin.replace(/\.bin$/, '')}`)),
        ...byteRows('_bgzhi', packed.packs.map(({bin}) => `>${bin.replace(/\.bin$/, '')}`))] : []),
      ...this.chipTables(maps),
      ...drawn.tables,
      // (The tiles start a graphics block: a tile's character is its place in it.)
      ...graphics.names.flatMap((name) => [`if <${name} != 0`, 'echo "The tiles do not start a graphics block"', 'err', 'endif']),
      // (Packed: where the character sets' labels are, from their graphics blocks written out, see hooks/7800-compiler.js.)
      ...(packed ? packed.packs.map(({asm: file}) => ` include ${file}`) : []),
    ]).join('\n') + (packed ? '\n' + packed.packs.map(({bin}) => `inccompress ${bin}`).join('\n') : '');
    return {subroutines: subroutines.join('\n'), asmTables, dims, setup};
  };
};
