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
// Packed (the Options tab's Pack pictures, with RAM on the cartridge; asked 2026-12-21: "for packed pictures, snap them to zone edges to
// save space"): each frame kept packed in ROM (7800basic's inccompress, LZSA1) and unpacked into the cartridge's RAM when it is first
// drawn (see packedPlot). The graphics chip blanks the lines around a graphic only for ROM ($8000 up), so a packed picture's top is
// snapped down to a zone's edge: each zone of it is then one object reading only the bytes of that zone, and no zeros are needed around it.
import {usePicturesStorage} from '../../hooks/project';
import {pictureFrameDuration7800, pictureFrames7800, pictureLoops7800, processPicturesStorageDefaults} from '../../utils/pictures-7800';
import {FORMATS_7800, clampValue, formatOf, incgraphicColors, paletteOf, pngIndexOf} from '../../utils/sprite-7800';
import {encodeIndexedPng} from '../../utils/png-indexed';
import {hasCartRam7800} from '../../hooks/rom-7800';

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

  // Where the packed pictures are unpacked (see the top): blocks of the cartridge's RAM, a page for each line of a zone, from the top of
  // the RAM the variables can have (below the packed tile sets) down; a picture takes its bytes across times its zones of each page,
  // beside the other pictures in the same block. placeAll(byte counts) gives a {base, offset} for each, null when the RAM has no room for all; null when not packed
  // (with a warning when asked for and it cannot be).
  B.picturePacking = function() {
    if (!this.config || this.config.packPictures7800 !== true) return null;
    if (this.options.bankset) {
      this.warnings.push('Pack pictures is on, but with banksets the program can not unpack into the graphics chip\'s RAM: they are kept unpacked.');
      return null;
    }
    if (!hasCartRam7800(this.options.romSize)) {
      this.warnings.push('Pack pictures is on, but the ROM size has no RAM on the cartridge to unpack them into: they are kept unpacked.');
      return null;
    }
    const blockBytes = this.options.zoneHeight * 256;
    const top = Math.floor((this.cartRamEnd + 1) / blockBytes) * blockBytes;
    // (Above the map kept in RAM, at its start.)
    const floor = 0x4000 + this.cartRamReserved;
    let blocks = [];
    // (All of a picture's chunks or none.)
    const placeAll = (sizes) => {
      const tried = blocks.map((block) => ({...block}));
      const places = [];
      for (const bytes of sizes) {
        let block = tried.find((open) => open.used + bytes <= BLOCK_BYTES);
        if (!block) {
          const base = top - blockBytes * (tried.length + 1);
          if (base < floor) return null;
          tried.push(block = {base, used: 0});
        }
        places.push({base: block.base, offset: block.used});
        block.used += bytes;
      }
      blocks = tried;
      // (The variables in the cartridge's RAM stop below them.)
      if (blocks.length) this.cartRamEnd = Math.min(this.cartRamEnd, blocks[blocks.length - 1].base - 1);
      return places;
    };
    return {placeAll};
  };

  // The pictures' graphics and their plotting: {graphics (incgraphic and newblock lines, going on from the sprites' last block, which has
  // blockUsed bytes of it taken), files, subroutines, packs (the packed frames, for hooks/7800-compiler.js), asmTables}; null when no
  // block shows a picture.
  B.pictureProgram = function(blockUsedBefore = BLOCK_BYTES) {
    if (!this.picturesUsed.size) return null;
    const zone = this.options.zoneHeight;
    const screen = this.options.displayMode;
    const files = {};
    const packing = this.picturePacking();
    // (Packed: each frame's block written out by a separate program, its pages packed; the tables and data of the packed frames; the
    // routines unpacking them.)
    const packs = [];
    const packTables = [];
    const packData = [];
    const unpackers = [];
    const hex = (n, digits = 4) => '$' + n.toString(16).toUpperCase().padStart(digits, '0');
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
      // Packed: each zone of a frame a separate graphic (a zone tall, its pieces across), the zones in chunks of as many as a graphics
      // block's 256 bytes across hold, each chunk in a block by itself: the bytes of zone z and piece a are at its place in the chunk (z
      // times the bytes across, and the pieces before it) of each page. Each chunk has its place in the cartridge's RAM.
      const chunkZones = Math.floor(BLOCK_BYTES / bytesAcross);
      const chunks = Array.from({length: Math.ceil(zones / chunkZones)}, (_, c) => ({first: c * chunkZones,
        count: Math.min(chunkZones, zones - c * chunkZones)}));
      const places = packing ? packing.placeAll(chunks.map((chunk) => chunk.count * bytesAcross)) : null;
      if (packing && !places) {
        this.warnings.push(`Pack pictures: "${picture.name || `Picture ${id}`}" does not fit in the cartridge's RAM left: it is kept unpacked.`);
      }
      if (places) {
        chunks.forEach((chunk, c) => Object.assign(chunk, places[c]));
        const base = this.nameDB_.getName(`pic${id}`, Blockly.Names.DEVELOPER_VARIABLE_TYPE).replace(/[^A-Za-z0-9]/g, '');
        const firstStreams = [];
        frames.forEach((frame, k) => {
          const rows = frame.pixels;
          chunks.forEach((chunk, c) => {
            const lines = [];
            for (let z = chunk.first; z < chunk.first + chunk.count; z++) {
              for (let a = 0; a < across; a++) {
                const bytes = Math.min(pieceBytes, bytesAcross - a * pieceBytes);
                const width = bytes * perByte;
                const firstColumn = a * pieceBytes * perByte;
                const name = `${base}f${k}z${z}x${a}`;
                const pixels = [];
                for (let y = 0; y < zone; y++) {
                  for (let x = 0; x < width; x++) {
                    pixels.push(pngIndexOf(format, clampValue(format, (rows[z * zone + y] || [])[firstColumn + x]), x));
                  }
                }
                files[`gfx/${name}.png`] = encodeIndexedPng(width, zone, pixels, PNG_PALETTE.slice(0, colors.length));
                lines.push(`incgraphic gfx/${name}.png ${format} ${colors.join(' ')}`);
              }
            }
            const stem = `${base}f${k}c${c}`;
            const pages = Array.from({length: zone}, (_, p) => `${stem}p${p}.bin`);
            packs.push({source: this.graphicDumpSource(lines, hex(chunk.base)), bin: `${stem}.bin`, asm: `${stem}.asm`,
              pages: {length: chunk.count * bytesAcross, names: pages}});
            packData.push(...pages.map((page) => `inccompress ${page}`));
            if (!c) firstStreams.push(pages[0].replace(/\.bin$/, ''));
          });
        });
        // (The labels of frame 0's first chunk: the graphics' mode.)
        packTables.push(` include ${base}f0c0.asm`);
        const mode = `${base}f0z0x0_mode`;
        // (Not unpacked yet: the frame in RAM plus 1 in _picNu, 0 for none, with frames; a bit without.)
        const unpackLabel = `_picu${id}`;
        const checkLabel = `_picok${id}`;
        const flag = animated ? null : this.flagBit('picunp', id).match(/^(.*)\{(\d+)\}$/);
        const unpacked = animated ? this.devVar(`_pic${id}u`) : null;
        const page = this.devVar('_picpg');
        plot.push('asm', ...(animated ? [`ldx ${frameOf(id)}`, 'inx', `cpx ${unpacked}`, `beq ${checkLabel}`, `stx ${unpacked}`] :
          [`lda ${flag[1]}`, `and #${1 << Number(flag[2])}`, `bne ${checkLabel}`, `lda ${flag[1]}`, `ora #${1 << Number(flag[2])}`,
            `sta ${flag[1]}`]), `jsr ${unpackLabel}`, `@${checkLabel}`);
        // (Each zone's pieces, from the picture's x and its y snapped down to a zone's edge; a zone past the screen's bottom left out, so
        // 7800basic does not take it for one above the top.)
        chunks.forEach((chunk) => {
          for (let z = chunk.first; z < chunk.first + chunk.count; z++) {
            const next = `_picz${id}x${z}`;
            plot.push(`lda ${yOf(id)}`, `and #${256 - zone}`, ...(z ? ['clc', `adc #${z * zone}`, `bcs ${next}`] : []),
                `cmp #${this.options.screenHeight}`, `bcs ${next}`, 'sta temp5');
            for (let a = 0; a < across; a++) {
              const bytes = Math.min(pieceBytes, bytesAcross - a * pieceBytes);
              const dx = (a * pieceBytes * perByte / half) | 0;
              plot.push(`lda #${chunk.offset + (z - chunk.first) * bytesAcross + a * pieceBytes}`, 'sta temp1', `lda #>${hex(chunk.base)}`,
                  'sta temp2', `lda #${(palette << 5) | ((32 - bytes) & 31)}`, 'sta temp3', `lda ${xOf(id)}`, ...(dx ? ['clc', `adc #${dx}`] : []),
                  'sta temp4', `lda #(${mode} | %01000000)`, 'sta temp6', 'jsr plotsprite');
            }
            plot.push(`@${next}`);
          }
        });
        plot.push('end');
        // The unpacker: the frame's packed pages one after another, chunk by chunk (lzsa1_unpack leaves the source after the page it
        // unpacked, and inccompress puts them one after another), each to its page of the chunk's block at the chunk's offset.
        // (lzsa1_unpack takes temp1 to temp9.)
        if (animated) {
          packTables.push(`@_picz${id}lo`, `.byte ${firstStreams.map((label) => `<${label}`).join(',')}`,
              `@_picz${id}hi`, `.byte ${firstStreams.map((label) => `>${label}`).join(',')}`);
        }
        unpackers.push(`@${unpackLabel}`, ...(animated ? [`ldx ${frameOf(id)}`, `lda _picz${id}lo,x`, 'sta LZSA_SRC_LO', `lda _picz${id}hi,x`,
          'sta LZSA_SRC_HI'] : [`lda #<${firstStreams[0]}`, 'sta LZSA_SRC_LO', `lda #>${firstStreams[0]}`, 'sta LZSA_SRC_HI']),
        ...chunks.flatMap((chunk, c) => {
          const loop = `${unpackLabel}c${c}`;
          return [`lda #>${hex(chunk.base)}`, `sta ${page}`, `@${loop}`, `lda #${chunk.offset}`, 'sta LZSA_DST_LO', `lda ${page}`,
            'sta LZSA_DST_HI', 'jsr lzsa1_unpack', `inc ${page}`, `lda ${page}`, `cmp #(>${hex(chunk.base)})+${zone}`, `bne ${loop}`];
        }), 'rts');
      }
      // (The frame it is on: a jump to its pieces, the first's falling through.)
      if (animated && !places) frames.slice(1).forEach((_, k) => plot.push(`if ${frameOf(id)} = ${k + 1} then goto _picfr${id}x${k + 1}`));
      (places ? [] : frames).forEach((frame, k) => {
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
    plot.push('return', ...durations, ...(unpackers.length ? ['asm', ...unpackers, 'end'] : []));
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
    return {graphics: lines, files, subroutines: plot.join('\n'), packs,
      asmTables: packs.length ? ['asm', ...packTables, 'end', ...packData].join('\n') : null};
  };
};
