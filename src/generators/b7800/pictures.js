'use strict';

// The pictures of the Pictures tab in the game (asked 2026-12-17: banners during the game; utils/pictures-7800.js, blocks/picture.js).
//
// A picture the blocks show is cut into pieces: across, at most 32 bytes each (what a display list object draws), as evenly as they
// go; down, as many zones as fit in a graphics block's 256 bytes with the piece's bytes across on each line of a zone. Each piece is a
// sprite to 7800basic (incgraphic; one taller than a zone is a tall sprite, whole zones, as the Sprite tab's animations are), so a
// picture at any line is drawn with plotsprite, piece by piece, from its x and y. Each shown picture has its x, its y and a bit that it
// is shown (the "pic" flag family); _picplot plots the ones shown every frame, after the background, the score and the text and
// before the sprites (commongamelogic), so the sprites are drawn over it.
// A picture of more than one frame (asked 2026-12-20) has each frame's pieces, a frame byte (_picNf, 0 for the first) and a timer
// (_picNt, the frames of the game left on it) and a pause bit (the "picpause" flag family): _picplot draws the frame it is on, then, not
// paused, counts the timer down and goes on to the next frame (after the last the first again, or, played once, it stays on the last).
// _picNd puts the duration of the frame it is on in the timer. Show picture starts it at the first frame when it was not shown.
import {usePicturesStorage} from '../../hooks/project';
import {pictureFrameDuration7800, pictureFrames7800, pictureLoops7800, processPicturesStorageDefaults} from '../../utils/pictures-7800';
import {FORMATS_7800, clampValue, formatOf, incgraphicColors, paletteOf, pngIndexOf} from '../../utils/sprite-7800';
import {encodeIndexedPng} from '../../utils/png-indexed';

const BLOCK_BYTES = 256;
const OBJECT_BYTES = 32;
// (The PNG's colors: any, incgraphic goes by the index; the Sprite tab's, see b7800/sprites.js.)
const PNG_PALETTE = Array.from({length: 16}, (_, i) => [(i * 53) & 255, (i * 97 + 40) & 255, (i * 151 + 80) & 255]);

export default (Blockly, B) => {
  const {forBlock} = B;
  const value = (block, name) => B.valueToCode(block, name, B.ORDER_NONE) || '0';

  // The stored pictures, by id.
  const picturesById = () => {
    try {
      return new Map(processPicturesStorageDefaults(usePicturesStorage()).pictures.map((picture) => [String(picture.id), picture]));
    } catch (e) {
      return new Map();
    }
  };
  // The picture a block names: recorded as used; a picture no longer on the Pictures tab stops the build with the block's text.
  const pictureOf = (block) => {
    const id = String(block.getFieldValue('PICTURE'));
    if (!B.pictureList) B.pictureList = picturesById();
    if (!B.pictureList.has(id)) throw new Error(`"${block.toString(40)}": the picture is not on the Pictures tab (deleted?): pick another.`);
    B.picturesUsed.add(id);
    return id;
  };
  const xOf = (id) => B.devVar(`_pic${id}x`);
  const yOf = (id) => B.devVar(`_pic${id}y`);
  const shownOf = (id) => B.flagBit('pic', id);
  const frameOf = (id) => B.devVar(`_pic${id}f`);
  const timerOf = (id) => B.devVar(`_pic${id}t`);
  const pausedOf = (id) => B.flagBit('picpause', id);
  const frameCount = (id) => pictureFrames7800(B.pictureList.get(id)).length;

  forBlock['picture_show'] = function(block) {
    const id = pictureOf(block);
    // (A picture with frames starts at its first when it was not shown: a Show every frame, to move it, leaves it playing.)
    const start = frameCount(id) > 1 ? `if !${shownOf(id)} then ${frameOf(id)} = 0 : gosub _pic${id}d\n` : '';
    return `${start}${xOf(id)} = ${value(block, 'X')}\n${yOf(id)} = ${value(block, 'Y')}\n${shownOf(id)} = 1\n`;
  };
  // Set picture frame: the frame by its number on the card (1 for the first; past the last, the last), its duration from the start.
  forBlock['picture_set_frame'] = function(block) {
    const id = pictureOf(block);
    const count = frameCount(id);
    if (count < 2) return '';
    const f = frameOf(id);
    return `${f} = ${value(block, 'FRAME')}\nif ${f} then ${f} = ${f} - 1\nif ${f} >= ${count} then ${f} = ${count - 1}\ngosub _pic${id}d\n`;
  };
  forBlock['picture_animation'] = function(block) {
    const id = pictureOf(block);
    if (frameCount(id) < 2) return '';
    return `${pausedOf(id)} = ${block.getFieldValue('ACTION') === 'PAUSE' ? 1 : 0}\n`;
  };
  forBlock['picture_hide'] = function(block) {
    return `${shownOf(pictureOf(block))} = 0\n`;
  };

  // The pictures' graphics and their plotting: {graphics (incgraphic and newblock lines, going on from the sprites' last block, which has
  // blockUsed bytes of it taken), files, subroutines}; null when no block shows a picture.
  B.pictureProgram = function(blockUsedBefore = BLOCK_BYTES) {
    if (!this.picturesUsed.size) return null;
    const zone = this.options.zoneHeight;
    const screen = this.options.displayMode;
    const files = {};
    // (The pieces, each {line (its incgraphic), bytes (its bytes in a graphics block)}, packed below.)
    const pieces = [];
    const plot = ['@_picplot'];
    // (Each animated picture's subroutine putting its frame's duration in its timer.)
    const durations = [];
    [...this.picturesUsed].sort((a, b) => Number(a) - Number(b)).forEach((id) => {
      const picture = this.pictureList.get(id);
      const format = formatOf(picture, screen);
      const {perByte} = FORMATS_7800[format];
      const colors = incgraphicColors(format);
      const palette = paletteOf(picture, format);
      const frames = pictureFrames7800(picture);
      const first = frames[0].pixels;
      const drawnWidth = Math.max(1, ...first.map((row) => (row || []).length));
      const bytesAcross = Math.ceil(drawnWidth / perByte);
      const drawnHeight = Math.max(1, first.length);
      const zones = Math.ceil(drawnHeight / zone);
      // (A picture no taller than a zone keeps its height; a taller one is whole zones.)
      const height = drawnHeight > zone ? zones * zone : drawnHeight;
      const across = Math.ceil(bytesAcross / OBJECT_BYTES);
      const pieceBytes = Math.ceil(bytesAcross / across);
      const zonesEach = Math.max(1, Math.floor(BLOCK_BYTES / pieceBytes));
      const down = Math.ceil(zones / zonesEach);
      // (x in plotsprite's units: a 320 format's pixel is half of one.)
      const half = format.startsWith('320') ? 2 : 1;
      const skip = `_picskip${id}`;
      const animated = frames.length > 1;
      const advance = `_picadv${id}`;
      plot.push(`if !${shownOf(id)} then goto ${skip}`);
      // (The frame it is on: a jump to its pieces, the first's falling through.)
      if (animated) frames.slice(1).forEach((_, k) => plot.push(`if ${frameOf(id)} = ${k + 1} then goto _picfr${id}x${k + 1}`));
      frames.forEach((frame, k) => {
        const rows = frame.pixels;
        if (k) plot.push(`@_picfr${id}x${k}`);
        for (let d = 0; d < down; d++) {
          const firstRow = d * zonesEach * zone;
          const pieceRows = Math.min(height, (d + 1) * zonesEach * zone) - firstRow;
          for (let a = 0; a < across; a++) {
            const bytes = Math.min(pieceBytes, bytesAcross - a * pieceBytes);
            const firstColumn = a * pieceBytes * perByte;
            const width = bytes * perByte;
            const blockBytes = bytes * Math.ceil(pieceRows / zone);
            const name = this.nameDB_.getName(animated ? `pic${id}f${k}p${d}x${a}` : `pic${id}p${d}x${a}`, Blockly.Names.DEVELOPER_VARIABLE_TYPE)
                .replace(/[^A-Za-z0-9]/g, '');
            const pixels = [];
            for (let y = 0; y < pieceRows; y++) {
              for (let x = 0; x < width; x++) pixels.push(pngIndexOf(format, clampValue(format, (rows[firstRow + y] || [])[firstColumn + x]), x));
            }
            files[`gfx/${name}.png`] = encodeIndexedPng(width, pieceRows, pixels, PNG_PALETTE.slice(0, colors.length));
            pieces.push({line: `incgraphic gfx/${name}.png ${format} ${colors.join(' ')}`, bytes: blockBytes});
            this.addRomBytes('pictures', id, blockBytes * zone);
            // (A piece's place: the picture's, moved by the pieces before it.)
            const dx = (firstColumn / half) | 0;
            const dy = firstRow;
            let px = xOf(id);
            let py = yOf(id);
            if (dx) {
              plot.push(`${this.devVar('_picpx')} = ${xOf(id)} + ${dx}`);
              px = this.devVar('_picpx');
            }
            if (dy) {
              plot.push(`${this.devVar('_picpy')} = ${yOf(id)} + ${dy}`);
              py = this.devVar('_picpy');
            }
            plot.push(`plotsprite ${name} ${palette} ${px} ${py}`);
          }
        }
        if (animated && k < frames.length - 1) plot.push(`goto ${advance}`);
      });
      if (animated) {
        const f = frameOf(id);
        const t = timerOf(id);
        const last = frames.length - 1;
        // (Paused, or played once and on the last frame: it stays. Else the timer counts down; at 0 the next frame and its duration.)
        plot.push(`@${advance}`, `if ${pausedOf(id)} then goto ${skip}`,
            ...(pictureLoops7800(picture) ? [] : [`if ${f} = ${last} then goto ${skip}`]),
            `${t} = ${t} - 1`, `if ${t} then goto ${skip}`, `${f} = ${f} + 1`, `if ${f} > ${last} then ${f} = 0`, `gosub _pic${id}d`);
        const each = frames.map(pictureFrameDuration7800);
        durations.push(`@_pic${id}d`, `${t} = ${each[0]}`,
            ...each.slice(1).map((duration, k) => (duration === each[0] ? null : `if ${f} = ${k + 1} then ${t} = ${duration}`)).filter(Boolean),
            'return');
      }
      plot.push(`@${skip}`);
    });
    plot.push('return', ...durations);
    // The pieces in graphics blocks, the biggest first, each in the first block with room for it (the sprites' last block first, then
    // new ones): fewer blocks than in their order, and a block with 16-line zones takes 8K of the ROM.
    const blocks = [{used: blockUsedBefore, lines: []}];
    pieces.sort((a, b) => b.bytes - a.bytes).forEach((piece) => {
      let block = blocks.find((open) => open.used + piece.bytes <= BLOCK_BYTES);
      if (!block) blocks.push(block = {used: 0, lines: []});
      block.used += piece.bytes;
      block.lines.push(piece.line);
    });
    const lines = blocks.flatMap((block, i) => (i ? ['newblock', ...block.lines] : block.lines));
    return {graphics: lines, files, subroutines: plot.join('\n')};
  };
};
