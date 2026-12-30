'use strict';

// The Title tab's pages on the Atari 7800. The 2600's Titlescreen Kernel draws the page's graphics one under the other; here a page is a
// separate frame (Draw title screen: _ttdraw), its graphics plotted as sprites in 160B, 12 colors from four palettes (palettes 0 to 3 or
// 4 to 7: the graphic's card picks them, else the Title tab's setting), which are loaded while the title shows (with the page's
// background color) and put back for the game's first frame after it (_ttrest). A page whose graphics take both groups shows 24 colors.
// A pixel drawn in a palette color (utils/pixels.js titlePixelPaletteOf: 0 to 11 of the graphic's group) is in that register, with the
// title screen's color for it (its palettes7800, else the project's), not in its row's color.
// Each frame of a graphic is one picture: its pixels in their row's color (the right half in the right colors of a two-tone graphic),
// the ball's cells behind them and the picture background (the box) behind both, a pixel of the picture a pixel of the screen, a row
// one line (48x1) or two (48x2, 96x2), 48 wide from x 56 and 96 wide from x 32, as the 2600 centers them. A picture is cut into pieces of
// at most 32 bytes across (what a display list object draws) and, down, of as many zones as fit in a graphics block's 256 bytes.
// Each page gives its colors slots, the color registers of the four palettes: the colors blocks change (a single-color graphic's set or
// faded color, a picture background's set color, the row colors of a faded graphic) a slot each, kept in _ttcol, and the other colors
// share the slots that are left, the most used first; past 12 a color is drawn in the nearest one, with a warning.
// A graphic with a window smaller than its picture shows the window's rows; when a scroll or window block works on it, its picture is
// cut into slices of a zone each, and each frame it plots the slices the window shows from its scroll position (_ttsc), the window a
// whole number of zones from a zone's edge (snapped, with a warning), the parts of the first and last slices outside it taken off the
// display lists again; the graphics under it move with its window (_ttnx, the line under it).
// A Picture card (asked 2026-12-20: "pictures can be selected on the title page to display, but they'll be drawn on the pictures tab")
// is a picture of the Pictures tab at the card's x and y, not in the cards' order down the page: a graphic of the page as the others
// are, its pixels in the colors of its palettes on the title (its palette's three in 160A, its group's twelve in 160B), its frames played
// as a graphic's (their durations, Once when the picture does not loop). A picture card "in the page's order" (card.flow, the old title
// graphics made into pictures: utils/title-pictures-7800.js) is placed where a graphic there would be, the cards after it under it; its x
// is still the card's X. The title blocks work on picture cards (asked 2026-12-20): Set color sets every color the picture shows and Fade
// fades them all (its colors then kept in _ttcol, not in the palette registers it is drawn in); its picture background (card.background,
// card.boxMode: off, fit (the picture's box) or full (across the screen, columns 16 to 143), on the picture's lines) and the Set picture background blocks;
// its window (card.scrollWindow and scrollStart, in lines) and the scroll and window blocks, a free picture's scrolling moving nothing
// else (the colors on card.fixedColors7800 left by Set color and Fade), a block's rows its lines (card.scrollRowLines 2: rows of two lines, as an old two-line graphic's). A palette color the card sets (card.colors7800, titlePictureCardColor) is drawn as a row color is, in a free register of the page.

import {usePicturesStorage, useTitleScreenStorage} from '../../hooks/project';
import {TITLE_PICTURE_CARD, cardFrameHeight, isCardAnimated, isSingleColorTitleCard, padTitleCardFrames, processTitleScreenStorageForBuild,
  setDrawnTitleScreenIds, titleCardHasBall, titleCardTypeInfo, titleFrameBallLines, titleFrameBox, titleScrollStartOf, gameSelectGames, titlePictureCardColor, titlePictureCardFixed} from '../../blocks/titlescreen';
import {findTextStringById} from '../../blocks/text-strings';
import {clampFrameDuration} from '../../utils/duration';
import {titlePlayerSizeCode} from '../../utils/title-player-size';
import {encodeIndexedPng} from '../../utils/png-indexed';
import {NTSC_7800_COLORS} from '../../utils/palette-7800';
import {FORMATS_7800, backgroundPalettes7800Of, palettes7800Of, paletteOf, shownColor} from '../../utils/sprite-7800';
import {pictureFrameDuration7800, pictureFrames7800, pictureLoops7800, processPicturesStorageDefaults} from '../../utils/pictures-7800';
import {lastBank7800, lastBankBlocks7800} from '../../hooks/rom-7800';
import {TITLE_PIXEL_PALETTE_BASE, titlePixelPaletteOf} from '../../utils/pixels';
import {gameSelectGlyphs} from '../bbasic/titlescreen';
import {fontToDigits} from '../../utils/score-font';

const FADE_STEPS = 4;
const FADE_INCREMENT = 4;
const BLOCK_BYTES = 256;
const OBJECT_BYTES = 32;
const SLOTS = 12;
const SCREEN_WIDTH = 160;
const PNG_PALETTE = Array.from({length: 16}, (_, i) => [(i * 53) & 255, (i * 97 + 40) & 255, (i * 151 + 80) & 255]);
const INCGRAPHIC_160B = Array.from({length: SLOTS + 1}, (_, i) => i).join(' ');
// The picture background's modes of Set title screen picture background: the playfield blocks on (PF1, PF2) as on the 2600.
const BOX_MODES = [null, [255, 255], [0, 0], [0, 252]];
const BOX_MODE_INDEX = {full: 1, off: 2};
// The sizes of a Player card the sprites draw (their copies, as Player set width/quantity: b7800/sprite-effects.js); 5 and 7, stretched,
// are drawn as one copy.
const COPY_SIZES = [1, 2, 3, 4, 6];
const SPECIAL_KINDS = ['score', 'text', 'player', 'gameselect'];
// The Game select card's x: "GAME" from 56 (the 2600's 48 wide in the middle), then a gap and the two digits from 88.
const GAMESELECT_X = 56;
const GAMESELECT_DIGITS_X = 88;
const hex = (n) => `$${(Number(n) & 255).toString(16).toUpperCase().padStart(2, '0')}`;
const rgbOf = (byte) => {
  const text = NTSC_7800_COLORS[byte & 255] || '000000';
  return [0, 2, 4].map((i) => parseInt(text.slice(i, i + 2), 16));
};
const distance = (a, b) => {
  const [x, y] = [rgbOf(a), rgbOf(b)];
  return x.reduce((sum, value, i) => sum + (value - y[i]) ** 2, 0);
};

// The columns of the screen a picture background covers, from its PF1 and PF2 bits: PF1 bit 7 the leftmost block (4 color clocks from
// clock 16), PF2 bit 0 the ninth (from 48), and the right half mirrored, as the 2600's kernel draws it.
const boxColumns = (pf1, pf2) => {
  const on = new Set();
  const block = (start) => {
    for (let x = start; x < start + 4; x++) {
      on.add(x);
      on.add(SCREEN_WIDTH - 1 - x);
    }
  };
  for (let bit = 7; bit >= 0; bit--) if (pf1 & (1 << bit)) block(16 + 4 * (7 - bit));
  for (let bit = 0; bit < 8; bit++) if (pf2 & (1 << bit)) block(48 + 4 * bit);
  return on;
};

export default (Blockly, B) => {
  const {forBlock} = B;
  const value = (block, name) => B.valueToCode(block, name, B.ORDER_NONE);
  const v = (name, bytes) => B.devVar(name, bytes);
  const code = (lines) => lines.filter((line) => line !== '').join('\n') + '\n';
  const literalNumber = (text) => (/^\s*\d+\s*$/.test(String(text)) ? Number(text) : null);
  const eventOf = (block) => {
    let up = block.getParent();
    while (up && up.type !== 'event_block') up = up.getParent();
    return up ? up.getFieldValue('EVENT') : null;
  };
  const insideShowing = (block) => {
    for (let up = block.getSurroundParent(); up; up = up.getSurroundParent()) if (up.type === 'titlescreen_while_showing') return true;
    return false;
  };
  const flag = (key) => B.flagBit('tt', key);

  // A Picture card as a graphic of the page: {...card, frames (the picture's, each pixel a title pixel in a palette color of the group:
  // utils/pixels.js titlePixelPaletteOf), playOnce, paletteGroup7800 (the picture's palette's group), pictureInfo (its typeInfo: width
  // and picture)}, or null (with a warning) when it names no picture of the Pictures tab or one in a 320 format (the title is drawn in
  // 160B).
  B.titlePictureCard = function(page, card, pictures) {
    const picture = pictures.get(String(card.pictureId));
    const what = `Title screen page "${page.name}": its picture card with id ${card.id}`;
    if (!picture) {
      this.warnings.push(`${what} names no picture of the Pictures tab; it is left out.`);
      return null;
    }
    const format = FORMATS_7800[picture.format7800] ? picture.format7800 : '160A';
    if (FORMATS_7800[format].screen !== '160A') {
      this.warnings.push(`${what} shows "${picture.name}", a picture in ${format}: the title is drawn in 160 pixels, so it is left out.`);
      return null;
    }
    const palette = paletteOf(picture, format);
    const group = palette & 4;
    const frames = pictureFrames7800(picture).map((frame, f) => ({id: f + 1, duration: pictureFrameDuration7800(frame),
      pixels: (frame.pixels || []).map((row) => (row || []).map((_, x) => {
        const shown = shownColor(format, palette, row, x);
        return shown && shown.color ? TITLE_PIXEL_PALETTE_BASE + (shown.palette - group) * 3 + shown.color - 1 : 0;
      }))}));
    const width = Math.max(1, ...frames[0].pixels.map((row) => row.length));
    return {...card, frames, playOnce: !pictureLoops7800(picture), paletteGroup7800: group, pictureInfo: {width, picture: true}};
  };

  // ---------------------------------------------------------------- What the blocks use, known before they are made
  // this.title: null without a Draw title screen block naming a page; else {pages (those a Draw block names, as built: hidden graphics
  // left out), cards (by "pageId:cardId": {ref, page, card, typeInfo}), the refs of the graphics each kind of block works on, varKeys (the
  // colors kept in _ttcol, by key: "c:ref" a graphic's color, "b:ref" its picture background's, "r:ref:color" a row color of a faded one),
  // anims (the graphics with frames, in the order of their counters _ttfc0...), ...}.
  B.titleScan = function() {
    this.title = null;
    this.titleLoopDraw = false;
    this.titleScoreCard = false;
    this.titlePlayers = false;
    this.titleGameSelect = null;
    const blocks = (type) => this.enabledBlocks.filter((block) => block.type === type);
    const draws = blocks('titlescreen_draw').filter((block) => block.getFieldValue('SCREEN'));
    setDrawnTitleScreenIds(draws.map((block) => block.getFieldValue('SCREEN')));
    let pictures = null;
    const pictureCard = (page, card) => {
      if (!pictures) {
        pictures = new Map(processPicturesStorageDefaults(usePicturesStorage()).pictures.map((picture) => [String(picture.id), picture]));
      }
      return this.titlePictureCard(page, card, pictures);
    };
    const pages = draws.length ? processTitleScreenStorageForBuild(useTitleScreenStorage(), {pictures: true}).screens.map((page) => ({...page,
      cards: (page.cards || []).map((card) => (card.type === TITLE_PICTURE_CARD ? pictureCard(page, card) : card)).filter(Boolean)})) : [];
    if (!pages.length) return;
    const cards = new Map();
    pages.forEach((page) => (page.cards || []).forEach((card) => {
      const typeInfo = card.pictureInfo || titleCardTypeInfo(card);
      if (typeInfo) cards.set(`${page.id}:${card.id}`, {ref: `${page.id}:${card.id}`, page, card, typeInfo});
    }));
    const targets = (type, keep = () => true) => [...new Set(blocks(type).filter(keep).map((block) => block.getFieldValue('CARD'))
        .filter((ref) => cards.has(ref)))];
    const animated = (ref) => isCardAnimated(cards.get(ref).card);
    const single = (ref) => isSingleColorTitleCard(cards.get(ref).card);
    const picture = (ref) => !!cards.get(ref).typeInfo.picture;
    // (The graphics a picture background block works on: the 48-wide ones and the pictures.)
    const boxable = (ref) => picture(ref) || cards.get(ref).typeInfo.width === 48;
    const fades = targets('titlescreen_card_color_fade');
    const anims = [...cards.keys()].filter(animated);
    const scrolls = (ref) => {
      const windowRows = Number(cards.get(ref).card.scrollWindow) || 0;
      return windowRows > 0 && windowRows < cardFrameHeight(cards.get(ref).card);
    };
    const scrollRefs = [...new Set(['titlescreen_scroll_set', 'titlescreen_scroll_by', 'titlescreen_window_set'].flatMap((type) => targets(type)))]
        .filter(scrolls);
    const title = {
      pages, cards, anims,
      colorRefs: new Set([...targets('titlescreen_card_color_set'), ...fades].filter(single)),
      rowFadeRefs: new Set(fades.filter((ref) => !single(ref) && !picture(ref))),
      // (The pictures a Set or Fade color block names: their colors in _ttcol, "r:ref:pN" for palette color N of the group.)
      pictureColorRefs: new Set([...targets('titlescreen_card_color_set'), ...fades].filter(picture)),
      fadeRefs: fades,
      boxColorRefs: new Set(targets('titlescreen_box_color_set').filter(boxable)),
      boxModeRefs: targets('titlescreen_box_set').filter(boxable),
      holdRefs: targets('titlescreen_card_frame_set').filter(animated),
      onceRefs: [...new Set([...anims.filter((ref) => cards.get(ref).card.playOnce), ...targets('titlescreen_card_frame_set'),
        ...targets('titlescreen_card_animate')])].filter(animated),
      reverseRefs: targets('titlescreen_card_animate', (block) => block.getFieldValue('DIRECTION') === 'reverse').filter(animated),
      finishedRefs: targets('titlescreen_animation_finished').filter(animated),
      animateIds: blocks('titlescreen_card_animate').filter((block) => cards.has(block.getFieldValue('CARD')) &&
        animated(block.getFieldValue('CARD'))).map((block) => block.id),
      // (The graphics a scroll or window block works on, each with a scroll position _ttsc0...; those of a window block with a window
      // _ttwn0... by the same number; the edges a When title screen scroll reaches block watches, as "ref|top" or "ref|bottom".)
      scrollRefs,
      windowRefs: new Set(targets('titlescreen_window_set').filter((ref) => scrollRefs.includes(ref))),
      edgeWatches: [...new Set(blocks('titlescreen_scroll_edge_reached').filter((block) => scrollRefs.includes(block.getFieldValue('CARD')))
          .map((block) => `${block.getFieldValue('CARD')}|${block.getFieldValue('EDGE')}`))],
      bgUsed: blocks('titlescreen_bg_set').length + blocks('titlescreen_bg_reset').length > 0,
      endUsed: blocks('titlescreen_end').length > 0,
      showing: blocks('titlescreen_while_showing'),
      showingDraw: draws.some(insideShowing),
      multiPage: pages.length > 1,
      varKeys: new Map(),
    };
    // A set or fade block that names the score card: the Atari 7800 keeps the score's color in its palette, and the title does not change it.
    const scoreRefs = new Set(pages.flatMap((page) => (page.cards || []).filter((card) => card.type === 'score').map((card) => `${page.id}:${card.id}`)));
    if (['titlescreen_card_color_set', 'titlescreen_card_color_fade'].some((type) => blocks(type).some((block) => scoreRefs.has(block.getFieldValue('CARD'))))) {
      this.warnings.push('A "Set title screen graphic color" or "Fade title screen graphic color" block names the score card: the Atari 7800 does ' +
        'not do that yet; the title shows the score in the score color.');
    }
    // (The colors kept in _ttcol, with the color each starts with.)
    const keep = (key, start) => {
      if (!title.varKeys.has(key)) title.varKeys.set(key, {index: title.varKeys.size, start: Number(start) || 0});
    };
    title.colorRefs.forEach((ref) => keep(`c:${ref}`, cards.get(ref).card.color));
    title.boxColorRefs.forEach((ref) => {
      const {page, card} = cards.get(ref);
      keep(`b:${ref}`, titleFrameBox(card, (card.frames || [])[0], Number(page.backgroundColor) || 0).background);
    });
    const titlePalettes = backgroundPalettes7800Of(this.config, useTitleScreenStorage().value);
    title.pictureColorRefs.forEach((ref) => {
      const {card} = cards.get(ref);
      const used = new Set();
      card.frames.forEach((frame) => frame.pixels.forEach((row) => row.forEach((value) => {
        const n = titlePixelPaletteOf(value);
        if (n !== null && !titlePictureCardFixed(card, n)) used.add(n);
      })));
      const group = card.paletteGroup7800 || 0;
      [...used].sort((a, b) => a - b).forEach((n) => {
        const set = titlePictureCardColor(card, n);
        keep(`r:${ref}:p${n}`, set !== null ? set : titlePalettes[group + Math.floor(n / 3)][n % 3]);
      });
    });
    title.rowFadeRefs.forEach((ref) => {
      const {card, typeInfo} = cards.get(ref);
      const first = padTitleCardFrames(card, typeInfo).paddedFrames[0];
      [...new Set(first.colorRows || [])].forEach((color) => keep(`r:${ref}:${color}`, color));
    });
    // The frames each graphic with frames plays for, and where they end on its counter.
    title.durations = new Map(anims.map((ref) => {
      const durations = cards.get(ref).card.frames.map((frame) => Math.min(255, clampFrameDuration(frame.duration)));
      const total = durations.reduce((sum, d) => sum + d, 0);
      if (total > 255) {
        throw new Error(`The title screen graphic with id ${cards.get(ref).card.id} on page "${cards.get(ref).page.name}" plays for ${total} ` +
          'frames in all (the Duration of every frame added up), but an animation can last at most 255.');
      }
      return [ref, durations];
    }));
    // A Draw title screen block that follows Start title screen in Title screen start is drawn every frame of Title screen update when
    // that has no Draw block (or one in While title screen is showing does), as on the 2600.
    title.startDraw = null;
    blocks('titlescreen_start').filter((start) => eventOf(start) === 'title_start').forEach((start) => {
      for (let next = start.getNextBlock(); next && !title.startDraw; next = next.getNextBlock()) {
        if (next.type === 'titlescreen_draw' && next.isEnabled() && next.getFieldValue('SCREEN')) title.startDraw = next;
      }
    });
    if (!title.startDraw && title.showingDraw) {
      title.startDraw = draws.find((block) => insideShowing(block) && eventOf(block) === 'title_update') || null;
    }
    // The Score, Text and Player cards (by ref: {kind, page, card, entry (a Text card's message)}): the score's zone then comes from
    // _scorez, the message is one the program keeps, and Player 0 and 1 are sprites the program keeps (their animations going on while
    // the title shows). Not in a game of 320 pixels (the title is drawn in 160A; see titleGraphics), nor a second Player card on a page.
    title.special = new Map();
    title.gameSelectRef = null;
    if (!this.options.displayMode.startsWith('320')) {
      pages.forEach((page) => {
        let player = false;
        (page.cards || []).forEach((card) => {
          const ref = `${page.id}:${card.id}`;
          if (card.type === 'score') title.special.set(ref, {kind: 'score', page, card});
          if (card.type === 'text') {
            const entry = card.textId === undefined || card.textId === '' ? null : findTextStringById(card.textId);
            if (!entry) return;
            this.textUsed = true;
            this.textShown.add(String(entry.id));
            title.special.set(ref, {kind: 'text', page, card, entry});
          }
          if (card.type === 'player' && !player) {
            player = true;
            title.special.set(ref, {kind: 'player', page, card});
          }
          // (The project's first Game select card, as the 2600 draws one.)
          if (card.type === 'gameselect' && title.gameSelectRef === null) {
            title.gameSelectRef = ref;
            title.special.set(ref, {kind: 'gameselect', page, card});
          }
        });
      });
    }
    const specials = [...title.special.values()];
    this.titleScoreCard = specials.some(({kind}) => kind === 'score');
    title.playerPages = specials.filter(({kind}) => kind === 'player');
    if (title.playerPages.length) {
      this.titlePlayers = true;
      this.spritesUsed.add(0).add(1);
      if (title.playerPages.some(({card}) => [0, 1].some((p) => COPY_SIZES.includes(titlePlayerSizeCode(card, p))))) this.spriteSize = true;
    }
    // The Game select card: its color in _ttcol when a set or fade block names it (as a single-color graphic's), and its glyphs in the
    // characters' graphic (b7800/background.js characterGraphics).
    const gameSelectRef = title.gameSelectRef;
    if (gameSelectRef) {
      const named = (type) => blocks(type).some((block) => block.getFieldValue('CARD') === gameSelectRef);
      const {card} = title.special.get(gameSelectRef);
      if (named('titlescreen_card_color_set') || named('titlescreen_card_color_fade')) {
        title.colorRefs.add(gameSelectRef);
        keep(`c:${gameSelectRef}`, card.color === undefined ? 0x0e : card.color);
      }
      if (named('titlescreen_card_color_fade')) title.fadeRefs.push(gameSelectRef);
      this.titleGameSelect = card;
    }
    this.title = title;
  };

  // ---------------------------------------------------------------- Variables
  const colorVar = (key) => `${v('_ttcol', B.title.varKeys.size)}[${B.title.varKeys.get(key).index}]`;
  const animIndex = (ref) => B.title.anims.indexOf(ref);
  const counter = (ref) => v(`_ttfc${animIndex(ref)}`);
  const refOf = (block) => {
    const ref = block.getFieldValue('CARD');
    return B.title && B.title.cards.has(ref) ? ref : null;
  };
  // (The color blocks work on the Game select card too.)
  const colorRefOf = (block) => {
    const ref = block.getFieldValue('CARD');
    return refOf(block) || (B.title && B.title.gameSelectRef && ref === B.title.gameSelectRef ? ref : null);
  };
  const ended = () => flag('ended');
  const pageVar = () => v('_ttpg');
  const scrollAt = (ref) => B.title.scrollRefs.indexOf(ref);
  const scrollVar = (ref) => v(`_ttsc${scrollAt(ref)}`);
  const windowVar = (ref) => v(`_ttwn${scrollAt(ref)}`);
  const rowsOf = (ref) => cardFrameHeight(B.title.cards.get(ref).card);
  const windowOf = (ref) => Number(B.title.cards.get(ref).card.scrollWindow) || 0;
  // A block's rows in lines of the picture: a picture card's scrollRowLines (2 for an old two-line graphic made into a picture:
  // utils/title-pictures-7800.js), else 1 (a graphic's scroll counts its rows).
  const rowLinesOf = (ref) => (B.title.cards.get(ref).typeInfo.picture && Number(B.title.cards.get(ref).card.scrollRowLines) === 2 ? 2 : 1);
  const inLines = (ref, amount) => {
    if (rowLinesOf(ref) === 1) return amount;
    const n = literalNumber(amount);
    return n !== null ? String(n * 2) : `(${amount}) * 2`;
  };

  // ---------------------------------------------------------------- Showing it
  forBlock['titlescreen_draw'] = function(block) {
    const t = B.title;
    const id = block.getFieldValue('SCREEN');
    const page = t && t.pages.find((candidate) => String(candidate.id) === String(id));
    if (!page) return 'rem No title screen selected\n';
    // (Inside While title screen is showing the block picks the page the loop draws; the loop's draw, with such a block, draws the page
    // picked.)
    const loopDrawsPicked = B.titleLoopDraw && t.showingDraw;
    const draws = !insideShowing(block) || B.titleLoopDraw;
    // (With Player cards on several pages, a page's card puts its sprites as it says when the page is drawn after another one, as on
    // the 2600.)
    const playerPage = t.playerPages.length > 1 && t.multiPage && !loopDrawsPicked ?
      t.playerPages.find((candidate) => String(candidate.page.id) === String(page.id)) : null;
    const playerSkip = playerPage ? B.newLabel('ttplr') : null;
    const lines = [...(playerPage ? [`if ${pageVar()} = ${page.id} then goto ${playerSkip}`, ...B.titlePlayerCardLines(playerPage.card, true),
      `@${playerSkip}`] : []),
    ...(t.multiPage && !loopDrawsPicked ? [`${pageVar()} = ${page.id}`] : []), ...(draws ? ['gosub _ttdraw'] : [])];
    if (!t.endUsed) return code(lines);
    const skip = B.newLabel('ttdraw');
    return code([`if ${ended()} then goto ${skip}`, ...lines, `@${skip}`]);
  };
  // Its blocks run every frame of the Title screen loop (see titleLoopLines): nothing here.
  forBlock['titlescreen_while_showing'] = function() {
    return 'rem "While title screen is showing": its blocks run in the Title screen loop\n';
  };
  // The loop goes on drawing the game's frame from then on (see titleLoopLines).
  forBlock['titlescreen_end'] = function(block) {
    if (eventOf(block) !== 'title_update') return 'rem "End title screen" only works inside "Title screen update"\n';
    if (!B.title) return 'rem No title screen to end\n';
    return code([`${ended()} = 1`]);
  };
  forBlock['titlescreen_start'] = function(block) {
    if (eventOf(block) === 'title_start') return 'rem "Start title screen" in "Title screen start": the title shows in "Title screen update"\n';
    return 'goto title_start_begin\n';
  };
  forBlock['titlescreen_bg_set'] = function(block) {
    if (!B.title) return 'rem No title screen background color to set\n';
    return code([`${v('_ttbg')} = ${value(block, 'VALUE') || '0'}`, `${flag('bg')} = 1`]);
  };
  forBlock['titlescreen_bg_reset'] = function() {
    if (!B.title) return 'rem No title screen background color to reset\n';
    return code([`${flag('bg')} = 0`]);
  };

  // ---------------------------------------------------------------- The game number (Game select blocks; see generators/bbasic/titlescreen.js)
  forBlock['gamenumber_set'] = function(block) {
    return code([`${v('_gamenum')} = ${value(block, 'VALUE') || '1'}`]);
  };
  forBlock['gamenumber_change'] = function(block) {
    const name = v('_gamenum');
    const delta = value(block, 'DELTA') || '1';
    const most = gameSelectGames();
    // (A typed-in number from its block: the code of a negative one is its byte, 245 for -11.)
    const typed = block.getInputTargetBlock('DELTA');
    const literal = typed && typed.type === 'math_number' && Number.isInteger(Number(typed.getFieldValue('NUM'))) ? Number(typed.getFieldValue('NUM')) : null;
    const up = `if ${name} > ${most} then ${name} = 1`;
    const down = [`if ${name} = 0 then ${name} = ${most}`, `if ${name} > ${most} then ${name} = ${most}`];
    if (literal !== null && literal < 0) return code([`${name} = ${name} - ${-literal}`, ...down]);
    if (literal !== null) return code([`${name} = ${name} + ${literal}`, up]);
    const skip = B.newLabel('gamenum');
    return code([`temp6 = ${delta}`, `${name} = ${name} + temp6`, `if temp6 < 128 then ${up}`, `if temp6 < 128 then goto ${skip}`, ...down, `@${skip}`]);
  };
  forBlock['gamenumber_get'] = function() {
    return [v('_gamenum'), B.ORDER_ATOMIC];
  };

  // ---------------------------------------------------------------- Colors
  forBlock['titlescreen_card_color_set'] = function(block) {
    const ref = colorRefOf(block);
    // (A picture: every color it shows.)
    if (ref && B.title.pictureColorRefs.has(ref)) {
      const keys = [...B.title.varKeys.keys()].filter((key) => key.startsWith(`r:${ref}:p`));
      if (!keys.length) return 'rem The title screen picture has no colors to set\n';
      return code([`temp1 = ${value(block, 'VALUE') || '0'}`, ...keys.map((key) => `${colorVar(key)} = temp1`)]);
    }
    if (!ref || !B.title.colorRefs.has(ref)) return 'rem No single-color title screen graphic selected\n';
    return code([`${colorVar(`c:${ref}`)} = ${value(block, 'VALUE') || '0'}`]);
  };
  // Fade title screen graphic color: its colors (a single-color graphic's, or each row color of a multicolor one) step toward the color's
  // brightness, FADE_INCREMENT a step, in its hue, FADE_STEPS steps over the frames, until they are the color (see titleCommonLines).
  forBlock['titlescreen_card_color_fade'] = function(block) {
    const ref = colorRefOf(block);
    const index = ref ? B.title.fadeRefs.indexOf(ref) : -1;
    if (index === -1 || !(B.title.colorRefs.has(ref) || B.title.rowFadeRefs.has(ref) || B.title.pictureColorRefs.has(ref))) {
      return 'rem No title screen graphic to fade selected\n';
    }
    const frames = value(block, 'FRAMES') || '1';
    const n = literalNumber(frames);
    const [target, pace, timer] = [v('_ttft', B.title.fadeRefs.length), v('_ttfp', B.title.fadeRefs.length), v('_ttfm', B.title.fadeRefs.length)];
    return code([`${target}[${index}] = ${value(block, 'VALUE') || '0'}`,
      ...(n !== null ? [`${pace}[${index}] = ${Math.max(1, Math.min(255, Math.floor(n / FADE_STEPS)))}`] :
        [`${pace}[${index}] = (${frames}) / ${FADE_STEPS}`, `if ${pace}[${index}] = 0 then ${pace}[${index}] = 1`]),
      `${timer}[${index}] = ${pace}[${index}]`, `${flag(`fade${index}`)} = 1`]);
  };
  forBlock['titlescreen_box_set'] = function(block) {
    const ref = refOf(block);
    const at = ref ? B.title.boxModeRefs.indexOf(ref) : -1;
    if (at === -1) return 'rem No 48-wide title screen graphic or picture selected\n';
    const mode = BOX_MODE_INDEX[block.getFieldValue('MODE')] || 3;
    const frames = B.title.cards.get(ref).card.frames.length || 1;
    return code([`${v(`_ttbx${at}`)} = ${mode * frames}`]);
  };
  forBlock['titlescreen_box_color_set'] = function(block) {
    const ref = refOf(block);
    if (!ref || !B.title.boxColorRefs.has(ref)) return 'rem No 48-wide title screen graphic or picture selected\n';
    return code([`${colorVar(`b:${ref}`)} = ${value(block, 'VALUE') || '0'}`]);
  };

  // ---------------------------------------------------------------- Animation (the counters as the 2600's: see titleCommonLines)
  const bitOf = (list, ref, key) => {
    const at = list.indexOf(ref);
    return at === -1 ? null : flag(`${key}${at}`);
  };
  const startsOf = (durations) => durations.map((_, i) => durations.slice(0, i).reduce((sum, d) => sum + d, 0));
  forBlock['titlescreen_card_frame_set'] = function(block) {
    const ref = refOf(block);
    if (!ref || animIndex(ref) === -1) return 'rem No title screen graphic with several frames selected\n';
    const t = B.title;
    const hold = block.getFieldValue('HOLD') === 'TRUE';
    const durations = t.durations.get(ref);
    const starts = startsOf(durations);
    // (The counter goes up before the frame is picked, so it is set a frame early unless held; the first frame from 255.)
    const counterFor = (i) => (hold ? starts[i] : starts[i] ? starts[i] - 1 : 255);
    const finished = bitOf(t.finishedRefs, ref, 'fin');
    const latch = bitOf(t.finishedRefs, ref, 'lat');
    const finishLines = (i) => (finished ? [`${finished} = 0`, `${latch} = ${counterFor(i) === 255 ? 1 : 0}`] : []);
    const c = counter(ref);
    const number = value(block, 'VALUE') || '0';
    const literal = literalNumber(number);
    const lines = [];
    if (literal !== null) {
      const i = Math.min(literal, durations.length - 1);
      lines.push(`${c} = ${counterFor(i)}`, ...finishLines(i));
    } else {
      lines.push(`temp1 = ${number}`, `if temp1 >= ${durations.length} then temp1 = ${durations.length - 1}`);
      durations.forEach((_, i) => lines.push(`if temp1 = ${i} then ${c} = ${counterFor(i)}`,
          ...finishLines(i).map((line) => `if temp1 = ${i} then ${line}`)));
    }
    const holdBit = bitOf(t.holdRefs, ref, 'hold');
    if (holdBit) lines.push(`${holdBit} = ${hold ? 1 : 0}`);
    const reverse = bitOf(t.reverseRefs, ref, 'rev');
    if (reverse) lines.push(`${reverse} = 0`);
    const once = bitOf(t.onceRefs, ref, 'once');
    if (once) lines.push(`${once} = ${!hold && block.getFieldValue('PLAYBACK') === 'once' ? 1 : 0}`);
    return code(lines);
  };
  // Starts the animation over (from the last frame in reverse) when it runs after a frame it did not run in, so an "if" that stays true
  // does not start it every frame.
  forBlock['titlescreen_card_animate'] = function(block) {
    const ref = refOf(block);
    if (!ref || animIndex(ref) === -1) return 'rem No title screen graphic with several frames selected\n';
    const t = B.title;
    const reverse = block.getFieldValue('DIRECTION') === 'reverse';
    const total = t.durations.get(ref).reduce((sum, d) => sum + d, 0);
    const trigger = t.animateIds.indexOf(block.id);
    const skip = B.newLabel('ttanim');
    const lines = [...(trigger === -1 ? [] : [`${flag(`ran${trigger}`)} = 1`, `if ${flag(`was${trigger}`)} then goto ${skip}`]),
      `${counter(ref)} = ${reverse ? total : 255}`];
    const hold = bitOf(t.holdRefs, ref, 'hold');
    if (hold) lines.push(`${hold} = 0`);
    const once = bitOf(t.onceRefs, ref, 'once');
    if (once) lines.push(`${once} = ${block.getFieldValue('PLAYBACK') === 'once' ? 1 : 0}`);
    const rev = bitOf(t.reverseRefs, ref, 'rev');
    if (rev) lines.push(`${rev} = ${reverse ? 1 : 0}`);
    const finished = bitOf(t.finishedRefs, ref, 'fin');
    if (finished) lines.push(`${finished} = 0`, `${bitOf(t.finishedRefs, ref, 'lat')} = 1`);
    if (trigger !== -1) lines.push(`@${skip}`);
    return code(lines);
  };
  // Runs once each time the graphic's animation finishes.
  forBlock['titlescreen_animation_finished'] = function(block) {
    const ref = refOf(block);
    const finished = ref ? bitOf(B.title.finishedRefs, ref, 'fin') : null;
    if (!finished) return '';
    const skip = B.newLabel('ttfin');
    return code([`if !${finished} then goto ${skip}`, `${finished} = 0`, B.statementToCode(block, 'DO'), `@${skip}`]);
  };

  // ---------------------------------------------------------------- Scrolling (as the 2600's: rows of the picture; see titleProgram)
  forBlock['titlescreen_scroll_set'] = function(block) {
    const ref = refOf(block);
    if (!ref || scrollAt(ref) === -1) return 'rem No scrolling title screen graphic selected\n';
    return code([`${scrollVar(ref)} = ${inLines(ref, value(block, 'VALUE') || '0')}`]);
  };
  // The window from 1 row to the picture's; the scroll position goes up when the window would pass the picture's bottom.
  forBlock['titlescreen_window_set'] = function(block) {
    const ref = refOf(block);
    if (!ref || !B.title.windowRefs.has(ref)) return 'rem No scrolling title screen graphic selected\n';
    const rows = rowsOf(ref);
    const scroll = scrollVar(ref);
    const least = rowLinesOf(ref);
    return code([`temp1 = ${inLines(ref, value(block, 'VALUE') || '1')}`, least === 1 ? 'if temp1 = 0 then temp1 = 1' : `if temp1 < ${least} then temp1 = ${least}`, `if temp1 > ${rows} then temp1 = ${rows}`,
      `${windowVar(ref)} = temp1`, `temp2 = ${rows} - temp1`, `if ${scroll} > temp2 then ${scroll} = temp2`]);
  };
  // With "stop at edge" the position stays between 0 and the picture's rows less the window, and the edge's bit is set when it gets there.
  forBlock['titlescreen_scroll_by'] = function(block) {
    const ref = refOf(block);
    if (!ref || scrollAt(ref) === -1) return 'rem No scrolling title screen graphic selected\n';
    const scroll = scrollVar(ref);
    const amount = inLines(ref, value(block, 'VALUE') || '0');
    const down = block.getFieldValue('DIRECTION') === 'down';
    if (block.getFieldValue('STOP') !== 'TRUE') return code([`${scroll} = ${scroll} ${down ? '+' : '-'} ${amount}`]);
    const watch = B.title.edgeWatches.indexOf(`${ref}|${down ? 'bottom' : 'top'}`);
    const flagLine = watch === -1 ? '' : `if temp1 >= temp2 then ${flag(`edge${watch}`)} = 1`;
    if (!down) {
      return code([`temp1 = ${amount}`, `temp2 = ${scroll}`, `${scroll} = 0`, `if temp1 < temp2 then ${scroll} = temp2 - temp1`, flagLine]);
    }
    const windowed = B.title.windowRefs.has(ref);
    const most = windowed ? 'temp3' : String(rowsOf(ref) - windowOf(ref));
    return code([...(windowed ? [`temp3 = ${rowsOf(ref)} - ${windowVar(ref)}`] : []), `temp1 = ${amount}`, 'temp2 = 0',
      `if ${scroll} < ${most} then temp2 = ${most} - ${scroll}`, `if temp1 < temp2 then ${scroll} = ${scroll} + temp1`,
      `if temp1 >= temp2 then ${scroll} = ${most}`, flagLine]);
  };
  // Runs once after a Scroll title screen graphic block with "stop at edge" got to the edge.
  forBlock['titlescreen_scroll_edge_reached'] = function(block) {
    const ref = refOf(block);
    const watch = ref ? B.title.edgeWatches.indexOf(`${ref}|${block.getFieldValue('EDGE')}`) : -1;
    if (watch === -1) return '';
    const bit = flag(`edge${watch}`);
    const skip = B.newLabel('ttedge');
    return code([`if !${bit} then goto ${skip}`, `${bit} = 0`, B.statementToCode(block, 'DO'), `@${skip}`]);
  };

  // ---------------------------------------------------------------- The Player card's sprites (Player 0 and 1 of the game's sprites)
  // Set title screen player sprite frame: the frame of the animation the player shows (a frame past the end the last one).
  forBlock['titlescreen_player_frame_set'] = function(block) {
    if (!B.title || !B.title.playerPages.length) return 'rem No title screen player sprite configured\n';
    return code([`${v('_sprw')} = ${Number(block.getFieldValue('PLAYER')) ? 1 : 0}`, `${v('_sprfr')} = ${value(block, 'VALUE') || '0'}`,
      'gosub _sprsetframe']);
  };
  // What a Player card puts in force: its animations (withAnimations), the start X and Y it has (counted from its window's top left), the
  // copies of its sizes; or (center) its animations and both players side by side in the middle of its window, where the 2600 starts
  // them.
  B.titlePlayerCardLines = function(card, withAnimations, center = false) {
    const lines = [];
    const windowLines = Math.max(1, Math.ceil(Math.max(1, Math.round(Number(card.windowHeight) || 50)) / this.options.zoneHeight)) *
      this.options.zoneHeight;
    [0, 1].forEach((p) => {
      const animation = card[`player${p}Animation`];
      const chosen = animation !== undefined && animation !== null && animation !== '';
      if (withAnimations && chosen) {
        lines.push(`${v('_sprw')} = ${p}`, `${v('_sprv')} = ${Number(animation) || 0}`, `${v('_sprfr')} = 0`, `${v('_spran')} = 0`,
            'gosub _sprsetanim');
      }
      if (center) {
        const shown = this.spriteGraphics().animations[chosen ? Number(animation) : 0];
        const height = Math.min(windowLines, shown ? Number(shown.height) || 1 : 1);
        lines.push(`${v('_sprx')}[${p}] = ${p ? 92 : 64}`, `${v('_spry')}[${p}] = ${Math.floor((windowLines - height) / 2)}`);
        return;
      }
      ['x', 'y'].forEach((axis) => {
        const at = card[`player${p}${axis.toUpperCase()}`];
        if (at === undefined || at === null || at === '' || !Number.isFinite(Number(at))) return;
        lines.push(`${v(`_spr${axis}`)}[${p}] = ${Math.max(0, Math.min(255, Math.round(Number(at))))}`);
      });
      const size = titlePlayerSizeCode(card, p);
      if (COPY_SIZES.includes(size)) lines.push(`${v('_sprz')}[${p}] = ${size}`);
    });
    return lines;
  };
  // The end of Title screen start: the Player card's start X, Y and size, when one page has one (as on the 2600: the card has the say
  // over the blocks there).
  B.titleStartEndLines = function() {
    const t = this.title;
    return t && t.playerPages.length === 1 ? this.titlePlayerCardLines(t.playerPages[0].card, false) : [];
  };

  // After End title screen has run, the blocks of Title screen update that work on the title's graphics do nothing (as on the 2600).
  Object.keys(forBlock).filter((key) => key.startsWith('titlescreen_') && !['titlescreen_end', 'titlescreen_draw', 'titlescreen_start']
      .includes(key)).forEach((key) => {
    const generate = forBlock[key];
    forBlock[key] = function(block, ...rest) {
      const made = generate.call(this, block, ...rest);
      if (!B.title || !B.title.endUsed || typeof made !== 'string' || !made.trim() || made.startsWith('rem') ||
        eventOf(block) !== 'title_update') return made;
      const skip = B.newLabel('ttafter');
      return code([`if ${ended()} then goto ${skip}`, made.replace(/\n$/, ''), `@${skip}`]);
    };
  });

  // ---------------------------------------------------------------- The program's part
  // The work of every frame (in commongamelogic): the triggers of the Animate blocks, each graphic's counter (as the 2600's: up a frame
  // while its page is the one picked and it is not held, down in reverse; at the end it goes round, or stays on the last frame when it
  // plays once; the finished bit the first time it gets there) and the fades' steps.
  B.titleCommonLines = function() {
    const t = this.title;
    if (!t) return [];
    const lines = [];
    t.animateIds.forEach((id, i) => lines.push(`${flag(`was${i}`)} = 0`, `if ${flag(`ran${i}`)} then ${flag(`was${i}`)} = 1`,
        `${flag(`ran${i}`)} = 0`));
    t.anims.forEach((ref) => {
      const c = counter(ref);
      const total = t.durations.get(ref).reduce((sum, d) => sum + d, 0);
      const conditions = [...(t.multiPage ? [`${pageVar()} = ${ref.split(':')[0]}`] : []),
        ...(bitOf(t.holdRefs, ref, 'hold') ? [`!${bitOf(t.holdRefs, ref, 'hold')}`] : [])];
      const rev = bitOf(t.reverseRefs, ref, 'rev');
      const forward = [...conditions, ...(rev ? [`!${rev}`] : [])];
      const when = (list, then) => (list.length ? `if ${list.join(' && ')} then ${then}` : then);
      const once = bitOf(t.onceRefs, ref, 'once');
      const finished = bitOf(t.finishedRefs, ref, 'fin');
      const latch = bitOf(t.finishedRefs, ref, 'lat');
      const notRev = rev ? [`!${rev}`] : [];
      lines.push(when(forward, `${c} = ${c} + 1`));
      if (finished) {
        lines.push(when([`${c} >= ${total}`, `!${latch}`, ...notRev], `${finished} = 1`), when([`${c} >= ${total}`, ...notRev], `${latch} = 1`));
      }
      if (once) lines.push(when([`${c} >= ${total}`, once, ...forward], `${c} = ${total - 1}`));
      if (rev) {
        const back = [...conditions, rev];
        if (finished) lines.push(when([...back, `${c} = 0`, `!${latch}`], `${finished} = 1`), when([...back, `${c} = 0`], `${latch} = 1`));
        lines.push(when([...back, `${c} = 0`, ...(once ? [`!${once}`] : [])], `${c} = ${total}`), when([...back, `${c} > 0`], `${c} = ${c} - 1`));
        if (finished) lines.push(when([rev, `${c} >= ${total - 1}`], `${latch} = 0`));
      }
      lines.push(when([`${c} >= ${total}`, ...forward], `${c} = 0`));
      if (finished) lines.push(when([`${c} = 0`, ...notRev], `${latch} = 0`));
    });
    // (A fade's colors: a graphic's one, or the row colors of a multicolor graphic, side by side in _ttcol.)
    t.fadeRefs.forEach((ref, i) => {
      const keys = [...t.varKeys.keys()].filter((key) => key === `c:${ref}` || key.startsWith(`r:${ref}:`));
      if (!keys.length) return;
      const on = flag(`fade${i}`);
      const skip = this.newLabel('ttfade');
      const first = t.varKeys.get(keys[0]).index;
      const n = t.fadeRefs.length;
      const [target, pace, timer] = [v('_ttft', n), v('_ttfp', n), v('_ttfm', n)];
      lines.push(`if !${on} then goto ${skip}`, `${timer}[${i}] = ${timer}[${i}] - 1`, `if ${timer}[${i}] then goto ${skip}`,
          `${timer}[${i}] = ${pace}[${i}]`, `temp1 = ${target}[${i}]`, `temp2 = ${keys.length}`,
          'asm', `ldx #${first}`, 'jsr _ttfade', 'end', `if !temp3 then ${on} = 0`, `@${skip}`);
    });
    this.titleFadeUsed = t.fadeRefs.length > 0;
    return lines;
  };

  // The pictures of a graphic's frames (as many as its picture background modes, a picture background block's four after each other):
  // [{lines: [[token or null for each of the 160 columns]]}], a token the color: "f:byte" one that does not change, "v:key" one in _ttcol.
  const cardPictures = (t, ref) => {
    const {page, card, typeInfo} = t.cards.get(ref);
    const pageColor = Number(page.backgroundColor) || 0;
    const {frames, frameHeight, paddedFrames} = padTitleCardFrames(card, typeInfo);
    const lpr = typeInfo.doubleLine ? 2 : 1;
    const x0 = typeInfo.picture ? Math.max(0, Math.min(SCREEN_WIDTH - 1, Math.round(Number(card.x)) || 0)) : typeInfo.width === 96 ? 32 : 56;
    const single = isSingleColorTitleCard(card);
    const faded = t.rowFadeRefs.has(ref);
    const twoTone = !!card.twoTone && typeInfo.width === 48 && typeInfo.doubleLine;
    const ball = titleCardHasBall(card);
    const modes = t.boxModeRefs.includes(ref) ? BOX_MODES : [null];
    const pictures = [];
    modes.forEach((mode) => frames.forEach((frame, f) => {
      const rows = paddedFrames[f].pixelRows;
      const colors = (faded ? paddedFrames[0].colorRows : paddedFrames[f].colorRows) || [];
      const box = titleFrameBox(card, frame, pageColor);
      const [pf1, pf2] = typeInfo.width === 48 ? (mode || [box.pf1, box.pf2]) : [0, 0];
      let boxOn = boxColumns(pf1, pf2);
      // (A picture's: off, its box (fit) or across the screen (full: the 48-wide graphics' full box, columns 16 to 143, asked 2026-12-20:
      // all 160 made the console drop graphics on busy lines, and an old graphic made into a picture looks as it did), the card's setting
      // or the block's mode.)
      if (typeInfo.picture) {
        const boxMode = mode === null ? card.boxMode : ['', 'full', 'off', 'fit'][BOX_MODES.indexOf(mode)];
        const right = Math.min(SCREEN_WIDTH, x0 + typeInfo.width);
        boxOn = new Set(boxMode === 'full' ? [...boxColumns(255, 255)] :
          boxMode === 'fit' ? Array.from({length: Math.max(0, right - x0)}, (_, i) => x0 + i) : []);
      }
      const boxToken = t.boxColorRefs.has(ref) ? `v:b:${ref}` :
        (box.background === pageColor && !t.bgUsed ? null : `f:${box.background & 255}`);
      const ballLines = ball ? titleFrameBallLines(frame, frameHeight, box.background, !single) : null;
      const lines = [];
      for (let y = 0; y < frameHeight; y++) {
        const rowToken = single ? (t.colorRefs.has(ref) ? `v:c:${ref}` : `f:${(card.color || 0) & 255}`) :
          (faded ? `v:r:${ref}:${colors[y] || 0}` : `f:${(colors[y] || 0) & 255}`);
        const rightToken = !twoTone ? rowToken : single ? `f:${(card.rightColor !== undefined ? card.rightColor : card.color || 0) & 255}` :
          `f:${((card.rightRowColors || [])[y] !== undefined ? card.rightRowColors[y] : colors[y] || 0) & 255}`;
        const ballRow = ballLines && ballLines.rows[y];
        const line = Array.from({length: SCREEN_WIDTH}, (_, x) => {
          const px = x - x0;
          if (px >= 0 && px < typeInfo.width && rows[y][px]) {
            const n = titlePixelPaletteOf(rows[y][px]);
            if (n !== null) {
              if (t.pictureColorRefs.has(ref) && !titlePictureCardFixed(card, n)) return `v:r:${ref}:p${n}`;
              const set = typeInfo.picture ? titlePictureCardColor(card, n) : null;
              return set !== null ? `f:${set}` : `p:${n}`;
            }
            return px >= 24 && twoTone ? rightToken : rowToken;
          }
          if (ballRow && ballRow.on && px >= ballRow.x && px < ballRow.x + ballRow.width) return `f:${ballRow.c & 255}`;
          return boxOn.has(x) ? boxToken : null;
        });
        for (let i = 0; i < lpr; i++) lines.push(line);
      }
      pictures.push(lines);
    }));
    return {pictures, frames: frames.length, modes: modes.length, frameHeight, lpr};
  };
  const NO_LINE = [];

  // The graphics of the title screen: {lines (newblock and incgraphic), files (the PNGs), pages: [{page, writes (the color registers'
  // values: [register, "#$xx" or a _ttcol byte]), cards: [{ref, top, anchor, anim, boxAt, frames, modes, across, scroll (a scrolling
  // graphic's {slices, zones, rows, lpr}, else null), pieces: [{a (across), first (slice down), x, y, bytes, slices, names: [a picture's
  // name for each frame and mode]}]}]}]}; null without a title screen.
  B.titleGraphics = function() {
    if (this.titleGraphicsMade !== undefined) return this.titleGraphicsMade;
    const t = this.title;
    if (!t) {
      this.titleGraphicsMade = null;
      return null;
    }
    const zone = this.options.zoneHeight;
    const screenHeight = this.options.screenHeight;
    const defaultGroup = Number(this.config.titlePalettes7800) === 0 ? 0 : 4;
    // (A graphic's palettes: 0 to 3 or 4 to 7, its card's paletteGroup7800 when set, else the Title tab's.)
    const groupOf = (card) => (card.paletteGroup7800 === 0 || card.paletteGroup7800 === 4 ? card.paletteGroup7800 : defaultGroup);
    const groupsUsed = new Set();
    const files = {};
    let made = 0;
    // A picture's name and PNG (its ROM bytes, its bytes across on each line of a zone, counted with the card that has it first: see
    // romBytes).
    const nameOf = (item) => {
      const name = this.nameDB_.getName(`ttg${made++}`, Blockly.Names.DEVELOPER_VARIABLE_TYPE).replace(/[^A-Za-z0-9]/g, '');
      files[`gfx/${name}.png`] = encodeIndexedPng(item.width, item.height, item.pixels, PNG_PALETTE.slice(0, SLOTS + 1));
      this.addRomBytes('title', item.ref, item.bytes * zone);
      this.romBytes.titleGraphics += item.bytes * zone;
      return name;
    };
    const pages = t.pages.map((page) => {
      // (The graphics one under the other from the top; a Space card is its lines of nothing. A graphic with a window smaller than its
      // picture shows the window's rows from its scroll start; one a scroll or window block works on starts at a zone's edge and takes
      // whole zones, its picture with a slice of nothing more than it needs below (see titleProgram), and the graphics under it are
      // drawn from the line under its window: anchor is that line as laid out here.)
      let top = 0;
      let anchor = null;
      const placed = [];
      (page.cards || []).forEach((card) => {
        const ref = `${page.id}:${card.id}`;
        if (card.type === 'space') {
          top += Math.max(0, Number(card.lines) || 0);
          return;
        }
        // (A Score, Text or Player card: from the next zone edge, whole zones: the score's row, the message's rows, the window's.)
        const special = t.special.get(ref);
        if (special && special.kind === 'score' && !this.scoreData().shown) {
          this.warnings.push(`Title screen page "${page.name}": its score card is left out on the Atari 7800, where the score is shown ` +
            'only with the Options tab\'s Show score on.');
          return;
        }
        if (special) {
          const zones = ['score', 'gameselect'].includes(special.kind) ? 1 : special.kind === 'text' ? this.textShownLines(special.entry) :
            Math.max(1, Math.ceil(Math.max(1, Math.round(Number(card.windowHeight) || 50)) / zone));
          const snapped = Math.ceil(top / zone) * zone;
          if (snapped !== top) {
            this.warnings.push(`Title screen page "${page.name}": its ${card.type} card starts on line ${snapped} on the Atari 7800, at a ` +
              `zone's edge (on the 2600 line ${top}).`);
          }
          if (anchor === null && snapped >= screenHeight) {
            this.warnings.push(`Title screen page "${page.name}": its ${card.type} card is past the bottom of the screen on the Atari 7800; ` +
              'it is left out.');
            return;
          }
          if (special.kind === 'player' && [0, 1].some((p) => [5, 7].includes(titlePlayerSizeCode(card, p)))) {
            this.warnings.push(`Title screen page "${page.name}": the Atari 7800 draws a player of the player card at its size, not ` +
              'stretched; Double size and Quad size are one copy.');
          }
          if (special.kind === 'player' && [0, 1].some((p) => card[`player${p}Mirror`])) {
            this.warnings.push(`Title screen page "${page.name}": the Atari 7800 does not mirror a sprite yet; a Mirrored player of ` +
              'its player card faces the way it was drawn.');
          }
          // (A window at most to the screen's bottom.)
          const shown = special.kind === 'player' ? Math.min(zones, Math.max(1, (screenHeight - snapped) / zone)) : zones;
          placed.push({ref, top: snapped, anchor, special, zones: shown});
          top = snapped + shown * zone;
          return;
        }
        if (SPECIAL_KINDS.includes(card.type)) {
          this.warnings.push(`Title screen page "${page.name}": its ${card.type} card is left out on the Atari 7800 (` +
            (this.options.displayMode.startsWith('320') ? 'the title is drawn in 160A, the game in 320 pixels)' :
              card.type === 'player' ? 'a page draws one player card)' : card.type === 'gameselect' ? 'the project draws one game select card)' :
                'it names no text of the Text tab)'));
          return;
        }
        if (!t.cards.has(ref)) {
          this.warnings.push(`Title screen page "${page.name}": its ${card.type} card is not on the Atari 7800 yet; it is left out.`);
          return;
        }
        const drawn = cardPictures(t, ref);
        // (A picture at its y, the cards after it going on from where they were; its window as a graphic's, a scrolling one from a zone's
        // edge in whole zones. A picture in the page's order goes on below as a graphic.)
        if (card.pictureInfo && !card.flow) {
          const y = Math.max(0, Math.round(Number(card.y)) || 0);
          if (y >= screenHeight) {
            this.warnings.push(`Title screen page "${page.name}": its picture card with id ${card.id} is at y ${y}, past the bottom of the ` +
              `screen (${screenHeight} lines); it is left out.`);
            return;
          }
          const pictureWindow = Number(card.scrollWindow) || 0;
          if (t.scrollRefs.includes(ref)) {
            const snapped = Math.min(Math.ceil(y / zone) * zone, Math.floor((screenHeight - 1) / zone) * zone);
            const zones = Math.ceil(pictureWindow / zone);
            if (snapped !== y || zones * zone !== pictureWindow) {
              this.warnings.push(`Title screen page "${page.name}": the scrolling picture with id ${card.id} starts on line ${snapped} and ` +
                `shows ${zones * zone} lines on the Atari 7800, whole zones of ${zone} lines (its card says line ${y} and ${pictureWindow} lines).`);
            }
            const slices = Math.ceil(drawn.frameHeight / zone) + 1;
            const pictures = drawn.pictures.map((one) => [...one, ...Array(slices * zone - one.length).fill(NO_LINE)]);
            placed.push({ref, top: snapped, anchor: null, ...drawn, pictures, scroll: {slices, zones}, group: groupOf(card)});
            return;
          }
          let pictures = drawn.pictures;
          if (pictureWindow > 0 && pictureWindow < drawn.frameHeight) {
            const start = titleScrollStartOf(card);
            pictures = pictures.map((one) => one.slice(start, start + pictureWindow));
          }
          placed.push({ref, top: y, anchor: null, ...drawn, pictures, group: groupOf(card)});
          return;
        }
        const {frameHeight, lpr} = drawn;
        const windowRows = Number(card.scrollWindow) || 0;
        if (t.scrollRefs.includes(ref)) {
          const snapped = Math.ceil(top / zone) * zone;
          const zones = Math.ceil((windowRows * lpr) / zone);
          if (snapped !== top || zones * zone !== windowRows * lpr) {
            this.warnings.push(`Title screen page "${page.name}": the scrolling graphic with id ${card.id} starts on line ${snapped} and shows ` +
              `${zones * zone} lines on the Atari 7800, whole zones of ${zone} lines (on the 2600 line ${top} and ${windowRows * lpr} lines).`);
          }
          const slices = Math.ceil((frameHeight * lpr) / zone) + 1;
          const pictures = drawn.pictures.map((picture) => [...picture, ...Array(slices * zone - picture.length).fill(NO_LINE)]);
          placed.push({ref, top: snapped, anchor, ...drawn, pictures, scroll: {slices, zones}, group: groupOf(card)});
          top = snapped + zones * zone;
          anchor = top;
          return;
        }
        let pictures = drawn.pictures;
        if (windowRows > 0 && windowRows < frameHeight) {
          const start = titleScrollStartOf(card);
          pictures = pictures.map((picture) => picture.slice(start * lpr, (start + windowRows) * lpr));
        }
        placed.push({ref, top, anchor, ...drawn, pictures, group: groupOf(card)});
        top += pictures[0].length;
      });
      // Each group of palettes the page's graphics take: the palettes of it the page's Score, Text and Player cards draw in keep the game's
      // colors (written with the page's, see titleProgram); the page's slots of the group are the others' registers.
      const titleColors = backgroundPalettes7800Of(this.config, useTitleScreenStorage().value);
      const specialPalettes = [...new Set(placed.filter(({special}) => special).flatMap(({special}) => this.titleCardPalettes(special)))];
      const pageGroups = [...new Set(placed.filter(({special}) => !special).map(({group}) => group))].sort((a, b) => a - b);
      if (!pageGroups.length) pageGroups.push(defaultGroup);
      const slotOf = new Map();
      const slotWrites = [];
      const reservedAll = [];
      pageGroups.forEach((group) => {
        groupsUsed.add(group);
        const reserved = specialPalettes.filter((palette) => palette >= group && palette < group + 4).sort((a, b) => a - b);
        reservedAll.push(...reserved);
        // (The palette colors the pixels drawn in one take: their registers, with the title's colors.)
        const counts = new Map();
        placed.filter((card) => !card.special && card.group === group).forEach(({pictures}) => (pictures || []).forEach((picture) =>
          picture.forEach((line) => line.forEach((token) => {
            if (token) counts.set(token, (counts.get(token) || 0) + 1);
          }))));
        const pinned = [...counts.keys()].filter((token) => token.startsWith('p:')).map((token) => Number(token.slice(2)));
        const free = Array.from({length: SLOTS}, (_, s) => s)
            .filter((s) => !reserved.includes(group + Math.floor(s / 3)) && !pinned.includes(s));
        // The slots: the colors in _ttcol first, then the others, the most used first.
        const kept = [...counts.keys()].filter((token) => token.startsWith('v:'));
        const fixed = [...counts.keys()].filter((token) => token.startsWith('f:')).sort((a, b) => counts.get(b) - counts.get(a));
        const groupSlots = new Map();
        slotOf.set(group, groupSlots);
        pinned.forEach((n) => {
          groupSlots.set(`p:${n}`, n);
          const palette = group + Math.floor(n / 3);
          if (reserved.includes(palette)) {
            this.warnings.push(`Title screen page "${page.name}": palette ${palette} keeps the game's colors for its score, text or player ` +
              'card, so the pixels drawn in it show those.');
          } else {
            slotWrites.push([`P${palette}C${(n % 3) + 1}`, `#${hex(titleColors[palette][n % 3])}`]);
          }
        });
        const slots = [];
        [...kept, ...fixed].forEach((token) => {
          if (slots.length < free.length) {
            groupSlots.set(token, free[slots.length]);
            slots.push(token);
          }
        });
        const which = pageGroups.length > 1 ? ` in palettes ${group} to ${group + 3}` : '';
        const left = [...kept, ...fixed].filter((token) => !groupSlots.has(token));
        const colorOf = (token) => (token.startsWith('f:') ? Number(token.slice(2)) : (t.varKeys.get(token.slice(2)) || {start: 0}).start);
        if (left.length && slots.length) {
          this.warnings.push(`Title screen page "${page.name}": ${slots.length + left.length} colors${which}, the Atari 7800 draws a ` +
            `graphic in ${free.length}${reserved.length ? ' (the palettes of its score, text or player card keep the game\'s colors)' : ''}; ` +
            `${left.length} are drawn in the nearest of the others` +
            (pageGroups.length > 1 ? '.' : ' (a graphic can take palettes 0 to 3 or 4 to 7 on its card: two groups give a page 24).'));
          left.forEach((token) => {
            const color = colorOf(token);
            let best = 0;
            slots.forEach((other, k) => {
              if (distance(color, colorOf(other)) < distance(color, colorOf(slots[best]))) best = k;
            });
            groupSlots.set(token, free[best]);
          });
        } else if (left.length) {
          // (No slot left: the pixels drawn in palette colors (pictures among them) and the palettes the score, text and player cards keep
          // take all 12.)
          const takers = [pinned.length ? 'the pixels drawn in palette colors (pictures too)' : '',
            reserved.length ? 'the palettes its score, text or player cards keep' : ''].filter(Boolean).join(' and ');
          this.warnings.push(`Title screen page "${page.name}": ${takers} take all 12 colors${which || ' of the title'}, so ${left.length} ` +
            `other color${left.length > 1 ? 's are' : ' is'} drawn in palette ${group} color 1 (a graphic can take palettes 0 to 3 or 4 to 7 on its card).`);
          left.forEach((token) => groupSlots.set(token, 0));
        }
        slotWrites.push(...slots.map((token, k) => [`P${group + Math.floor(free[k] / 3)}C${(free[k] % 3) + 1}`,
          token.startsWith('f:') ? `#${hex(Number(token.slice(2)))}` : `${v('_ttcol', t.varKeys.size)}+${t.varKeys.get(token.slice(2)).index}`]));
      });
      const writes = [...slotWrites, ...this.titleGameColorWrites(reservedAll)];
      // (A Game select card's color, in the score palette's register, with the page's colors: written later the screen would have drawn
      // the card by then. With a Score card on the page, the score's color: the two draw in the same one.)
      const gameSelect = placed.find(({special}) => special && special.kind === 'gameselect');
      if (gameSelect) {
        const {register} = this.scoreData();
        if (placed.some(({special}) => special && special.kind === 'score')) {
          this.warnings.push(`Title screen page "${page.name}": its game select card is drawn in the score's palette on the Atari 7800, ` +
            'so with the score card on the page it shows the score\'s color.');
        } else {
          const ref = gameSelect.ref;
          const color = gameSelect.special.card.color === undefined ? 0x0e : gameSelect.special.card.color;
          const source = t.colorRefs.has(ref) ? `${v('_ttcol', t.varKeys.size)}+${t.varKeys.get(`c:${ref}`).index}` : `#${hex(color)}`;
          writes.splice(0, writes.length, ...writes.filter(([to]) => to !== register), [register, source]);
        }
      }
      // Each graphic's size across: its pieces at most OBJECT_BYTES across each.
      const sized = placed.map(({ref, top: y, anchor, special, zones, pictures, frames, modes, frameHeight, lpr, scroll, group}) => {
        const base = {ref, top: y, anchor, special: special || null, zones, group: special ? null : group, anim: special ? -1 : animIndex(ref),
          boxAt: special ? -1 : t.boxModeRefs.indexOf(ref), frames, modes, across: 0, scroll: scroll ? {...scroll, rows: frameHeight, lpr} : null};
        if (special) return {base: {...base, scroll: null}};
        let minX = SCREEN_WIDTH;
        let maxX = -1;
        pictures.forEach((picture) => picture.forEach((line) => line.forEach((token, x) => {
          if (token) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
          }
        })));
        if (maxX < 0) return {base};
        minX -= minX % 2;
        const totalBytes = Math.ceil((maxX + 1 - minX) / 2);
        const across = Math.ceil(totalBytes / OBJECT_BYTES);
        let height = pictures[0].length;
        if (scroll) {
          if (pictures.length * across * scroll.slices > 256) {
            throw new Error(`The scrolling title screen graphic with id ${t.cards.get(ref).card.id} on page "${page.name}" is too tall to ` +
              `scroll on the Atari 7800: its pictures take ${pictures.length * across * scroll.slices} slices, at most 256.`);
          }
        } else if (y + height > screenHeight) {
          this.warnings.push(`Title screen page "${page.name}": its graphics go past the bottom of the screen (${screenHeight} lines); ` +
            'the lines past it are left out.');
          height = Math.max(0, screenHeight - y);
        }
        return {base: {...base, across}, pictures, minX, totalBytes, pieceBytes: Math.ceil(totalBytes / across), height};
      });
      // A graphic's pieces: down, as many zones as fit in a graphics block (and on the screen), or a zone each (oneZone: the pages in
      // banks, whose blocks the pieces then fill tighter), each one a zone of the screen (shift: the lines over the graphic in its first
      // zone), so the display reads no line past a piece: the first block of a bank is at $8000, and what is under it is no DMA hole
      // (the program's bank 1 at 144k, 272k and 528k). A scrolling graphic's slices go anywhere down: they go in a later block (spans).
      // A piece's items are its pictures, a frame and mode each ({key, pixels, width, height, bytes, spans}), named when they are placed
      // (see below).
      const cut = (oneZone) => sized.map(({base, pictures, minX, totalBytes, pieceBytes, height}) => {
        const result = {...base, pieces: []};
        if (!pictures) return result;
        const shift = oneZone && !base.scroll ? base.top % zone : 0;
        const zonesDown = Math.ceil((height + shift) / zone);
        const perPiece = oneZone ? 1 : Math.max(1, Math.floor(BLOCK_BYTES / pieceBytes));
        for (let a = 0; a < base.across; a++) {
          const startX = minX + a * pieceBytes * 2;
          const bytes = Math.min(pieceBytes, totalBytes - a * pieceBytes);
          for (let first = 0; first < zonesDown; first += perPiece) {
            const slices = Math.min(perPiece, zonesDown - first);
            const lineCount = slices * zone;
            const items = pictures.map((picture) => {
              const pixels = [];
              for (let row = 0; row < lineCount; row++) {
                const at = first * zone + row - shift;
                const line = at >= 0 && at < height ? picture[at] : null;
                for (let x = 0; x < bytes * 2; x++) {
                  const token = line ? line[startX + x] : null;
                  pixels.push(token ? slotOf.get(base.group).get(token) + 1 : 0);
                }
              }
              return {key: `${bytes * 2}x${lineCount}:${pixels.join(',')}`, pixels, width: bytes * 2, height: lineCount, bytes: bytes * slices,
                ref: base.ref, spans: !!(oneZone && base.scroll)};
            });
            result.pieces.push({a, first, x: startX, y: base.top - shift + first * zone, bytes, slices, items});
          }
        }
        return result;
      });
      return {page, writes, cut, color: Number(page.backgroundColor) || 0};
    });
    // Where the pictures go. As they come, in blocks after the sprites' (a picture the same as one before is that one): the last bank
    // has room for perBank blocks. When they do not fit there with the other graphics (otherGraphicBlocks, see generators/b7800.js), a
    // bankswitched size puts the pages in separate banks from bank 2 (see placeInBanks), and _ttshow switches the page's bank in while
    // the page is shown. Only when the size has too few banks for them do they go in bank 1 after the program, in what is left of 8K
    // (asked 2026-12-28: a 512kBANKRAM build of 11K of program failed, the title's block at $A000 leaving bank 1's program 8K: the
    // program has all of bank 1's 16K, the only room for it in a bankswitched size).
    const perBank = lastBankBlocks7800(zone);
    const spill = Math.floor(8192 / (zone * 512));
    const others = this.otherGraphicBlocks || 0;
    const romSize = this.options.romSize;
    const lastBank = lastBank7800(romSize);
    const inOrder = pages.map(({cut}) => cut(false));
    let blocksInOrder = 0;
    let used = BLOCK_BYTES;
    const seen = new Set();
    inOrder.forEach((cards) => cards.forEach(({pieces}) => pieces.forEach(({items}) => items.forEach(({key, bytes}) => {
      if (seen.has(key)) return;
      seen.add(key);
      if (used + bytes > BLOCK_BYTES) {
        blocksInOrder++;
        used = 0;
      }
      used += bytes;
    }))));
    const fitsWithSpill = others + blocksInOrder <= perBank + spill;
    let placed = null;
    let banked = blocksInOrder > 0 && !fitsWithSpill;
    if (lastBank && blocksInOrder > 0 && others + blocksInOrder > perBank) {
      placed = this.titlePlaceInBanks(pages.map(({cut}) => cut(true)), perBank);
      // (With code in the other banks, never in bank 1: it is not in while that code runs.)
      banked = placed.banks.length <= lastBank - 2 || !fitsWithSpill || this.codeBanksShared;
    }
    if (!banked || !lastBank) {
      if (banked && (others + blocksInOrder) * zone * 512 > parseInt(romSize, 10) * 1024) {
        throw new Error(`The title screen's graphics take ${blocksInOrder} graphics blocks of ${zone / 2}K and the game's ${others}: ` +
          `${(blocksInOrder + others) * zone / 2}K with the gaps between the blocks, more than the ${romSize} ROM size has, which does not ` +
          `switch banks (sizes up to 48k keep every graphic in place). ${this.titleBankAdvice(this.titlePlaceInBanks(pages.map(({cut}) => cut(true)), perBank).banks.length)}`);
      }
      const lines = ['newblock'];
      const byContent = new Map();
      let blockUsed = 0;
      const pagesMade = pages.map(({page, writes, color}, p) => ({page, writes, color, bank: null, split: -1, cards: inOrder[p].map((card) => ({
        ...card, pieces: card.pieces.map((piece) => ({...piece, names: piece.items.map((item) => {
          if (byContent.has(item.key)) return byContent.get(item.key);
          if (blockUsed + item.bytes > BLOCK_BYTES) {
            lines.push('newblock');
            blockUsed = 0;
          }
          blockUsed += item.bytes;
          const name = nameOf(item);
          lines.push(`incgraphic gfx/${name}.png 160B ${INCGRAPHIC_160B}`);
          byContent.set(item.key, name);
          return name;
        })})),
      }))}));
      this.titleGraphicsMade = {lines, banks: [], files, pages: pagesMade, groups: [...groupsUsed].sort((a, b) => a - b), banked: false};
      return this.titleGraphicsMade;
    }
    const cutPages = pages.map(({cut}) => cut(true));
    const {banks, pageBanks} = placed || this.titlePlaceInBanks(cutPages, perBank);
    if (banks.length > lastBank - 2) {
      throw new Error(`The title screen's pages take ${banks.length} banks of 16K, and the ${romSize} ROM size has ${lastBank - 2} for ` +
        `them. ${this.titleBankAdvice(banks.length)}`);
    }
    // (The names, bank by bank: a picture in a bank is named once there.)
    const bankLines = [];
    const names = banks.map((bank, b) => {
      const named = new Map();
      bankLines.push('', `bank ${b + 2}`);
      bank.blocks.filter((block) => block.items.length).forEach((block, k) => {
        if (k) bankLines.push('newblock');
        block.items.forEach((item) => {
          const name = nameOf(item);
          named.set(item.key, name);
          bankLines.push(`incgraphic gfx/${name}.png 160B ${INCGRAPHIC_160B}`);
        });
      });
      return named;
    });
    // (The bank a page is in, or the one each picture of its split graphic is in; the other graphics are in each of them at the same
    // place, named in the first.)
    const pagesMade = pages.map(({page, writes, color}, p) => {
      const {first, split, byPicture} = pageBanks[p];
      return {page, writes, color, bank: first + 2, split, bankByPicture: byPicture.map((b) => b + 2), cards: cutPages[p].map((card, c) => ({
        ...card, pieces: card.pieces.map((piece) => ({...piece, names: piece.items.map((item, i) =>
          names[c === split ? byPicture[i] : first].get(item.key))})),
      }))};
    });
    this.titleGraphicsMade = {lines: [], banks: bankLines, files, pages: pagesMade, groups: [...groupsUsed].sort((a, b) => a - b), banked: true};
    return this.titleGraphicsMade;
  };

  // The pages' pictures in banks of perBank blocks: a page in a separate bank, or, when a graphic of it has frames or picture
  // background modes, that graphic's pictures (the split graphic: the one of the most bytes) in as many banks as they need, a picture's
  // items together, and the page's other graphics in each of those banks, first (so at the same place in each); a page that fits a
  // bank another page left room in goes there. A bank: {blocks: [{used, items}], keys}; pageBanks: [{first (a bank's index), split (the
  // split graphic's index on the page, -1 none), byPicture (the bank of each of its pictures)}].
  B.titlePlaceInBanks = function(cutPages, perBank) {
    const banks = [];
    const newBank = () => {
      const bank = {blocks: Array.from({length: perBank}, () => ({used: 0, items: []})), keys: new Set()};
      banks.push(bank);
      return bank;
    };
    // (All the items in the bank, or none: whether they went in.)
    const put = (bank, items) => {
      const used = bank.blocks.map((block) => block.used);
      const added = new Map();
      for (const item of items) {
        if (bank.keys.has(item.key) || added.has(item.key)) continue;
        const at = used.findIndex((bytes, k) => bytes + item.bytes <= BLOCK_BYTES && !(item.spans && k === 0));
        if (at === -1) return false;
        used[at] += item.bytes;
        added.set(item.key, {at, item});
      }
      added.forEach(({at, item}, key) => {
        bank.blocks[at].used += item.bytes;
        bank.blocks[at].items.push(item);
        bank.keys.add(key);
      });
      return true;
    };
    const tooBig = (page) => new Error(`Title screen page "${page.page.name}": its graphics do not fit a bank of 16K on the Atari 7800; ` +
      'make them smaller or take some out.');
    const pageBanks = cutPages.map((cards, p) => {
      const itemsOf = (list, picture = null) => list.flatMap(({pieces}) => pieces.flatMap(({items}) => (picture === null ? items : [items[picture]])));
      const indexed = cards.map((card, c) => c).filter((c) => (cards[c].anim !== -1 || cards[c].boxAt !== -1) && cards[c].pieces.length);
      const bytesOf = (c) => itemsOf([cards[c]]).reduce((sum, item) => sum + item.bytes, 0);
      const split = indexed.length ? indexed.reduce((best, c) => (bytesOf(c) > bytesOf(best) ? c : best)) : -1;
      const shared = itemsOf(cards.filter((card, c) => c !== split));
      const page = {page: this.title.pages[p]};
      if (split === -1) {
        let at = banks.findIndex((bank) => put(bank, shared));
        if (at === -1) {
          if (!put(newBank(), shared)) throw tooBig(page);
          at = banks.length - 1;
        }
        return {first: at, split, byPicture: []};
      }
      // (The whole page in a bank another left room in, when it fits.)
      const pictures = cards[split].pieces[0].items.length;
      const whole = banks.findIndex((candidate) => put(candidate, [...shared, ...itemsOf([cards[split]])]));
      if (whole !== -1) return {first: whole, split, byPicture: Array(pictures).fill(whole)};
      let bank = newBank();
      const first = banks.length - 1;
      if (!put(bank, shared)) throw tooBig(page);
      const byPicture = cards[split].pieces[0].items.map((item, i) => {
        const group = itemsOf([cards[split]], i);
        if (!put(bank, group)) {
          bank = newBank();
          if (!put(bank, shared) || !put(bank, group)) throw tooBig(page);
        }
        return banks.indexOf(bank);
      });
      return {first, split, byPicture};
    });
    return {banks, pageBanks};
  };

  // Which ROM size to choose for title pages that take that many separate banks (banks; the first and the last bank are the program's and the
  // graphics' that are always there).
  B.titleBankAdvice = function(banks) {
    const size = ['128k', '256k', '512k'].find((candidate) => lastBank7800(candidate) - 2 >= banks);
    return size ? `Choose ${size} or larger in the Atari 7800 Options: there the title screen's pages go in separate banks (${banks} banks ` +
      'of 16K).' : `The pages would take ${banks} banks of 16K, more than the largest size has: make the title screen's graphics smaller.`;
  };

  // The loop of Title screen update when a Draw title screen block draws there (as on the 2600): every frame the frame's work, the
  // blocks of While title screen is showing, the event's blocks (whose Draw block draws the frame); after End title screen the game's
  // frame instead. Lines, or null when the loop is the usual one.
  B.titleLoopLines = function(updateCode) {
    const t = this.title;
    if (!t) return null;
    let draw = '';
    if (t.startDraw && !/gosub _ttdraw/.test(updateCode)) {
      this.titleLoopDraw = true;
      try {
        draw = this.blockToCode(t.startDraw, true);
      } finally {
        this.titleLoopDraw = false;
      }
    }
    if (!/gosub _ttdraw/.test(updateCode + draw)) return null;
    const showing = t.showing.map((block) => this.statementToCode(block, 'DO')).join('\n');
    const loop = flag('loop');
    return [
      '@title_update_begin',
      ...(t.endUsed ? [`if ${ended()} then goto _ttended`] : []),
      `${loop} = 1`,
      'gosub commongamelogic',
      showing,
      ...(t.endUsed ? ['goto _ttbody', '@_ttended', `${loop} = 0`, ...this.frameLines(), '@_ttbody'] : []),
      updateCode,
      draw,
      'goto title_update_begin',
    ];
  };

  // The lines at the start of Title screen start (the title's state as the Title tab sets it) and of the other start events (the loop over).
  B.titleStartLines = function() {
    const t = this.title;
    if (!t) return [];
    return [
      `${flag('loop')} = 0`,
      ...(t.endUsed ? [`${ended()} = 0`] : []),
      ...(t.bgUsed ? [`${flag('bg')} = 0`] : []),
      ...[...t.varKeys.values()].map(({index, start}) => `${v('_ttcol', t.varKeys.size)}[${index}] = ${hex(start)}`),
      ...t.anims.map((ref) => `${counter(ref)} = 0`),
      ...t.holdRefs.map((ref) => `${bitOf(t.holdRefs, ref, 'hold')} = 0`),
      ...t.onceRefs.map((ref) => `${bitOf(t.onceRefs, ref, 'once')} = ${t.cards.get(ref).card.playOnce ? 1 : 0}`),
      ...t.reverseRefs.map((ref) => `${bitOf(t.reverseRefs, ref, 'rev')} = 0`),
      ...t.finishedRefs.flatMap((ref) => [`${bitOf(t.finishedRefs, ref, 'fin')} = 0`, `${bitOf(t.finishedRefs, ref, 'lat')} = 0`]),
      ...t.boxModeRefs.map((ref, i) => `${v(`_ttbx${i}`)} = 0`),
      ...t.fadeRefs.map((ref, i) => `${flag(`fade${i}`)} = 0`),
      ...t.scrollRefs.map((ref) => `${scrollVar(ref)} = ${titleScrollStartOf(t.cards.get(ref).card)}`),
      ...t.scrollRefs.filter((ref) => t.windowRefs.has(ref)).map((ref) => `${windowVar(ref)} = ${windowOf(ref)}`),
      ...t.edgeWatches.map((watch, i) => `${flag(`edge${i}`)} = 0`),
      ...(t.playerPages.length ? this.titlePlayerCardLines(t.playerPages[0].card, true, true) : []),
    ];
  };
  B.titleLeaveLines = function() {
    return this.title ? [`${flag('loop')} = 0`] : [];
  };
  // At the start of a frame of the game: the game's colors put back when the title's are in.
  B.titleRestoreLine = function() {
    return this.title ? [`if ${flag('pal')} then gosub _ttrest`] : [];
  };
  // The bit the sprites' work skips on while the title is drawn in its loop (see b7800/sprites.js).
  B.titleLoopBit = function() {
    return this.title ? flag('loop') : null;
  };

  // A scrolling graphic's plots: its window's zones from its top (the line under the window above it when there is one, next), at most
  // to the screen's bottom; the slices from the one its scroll position is in (at most the picture's rows less the window), from a line
  // above the top when the position is inside a slice, and then one more; the parts of those two outside the window taken off again
  // (dlend of the zone over the window and of the one under it put back). Its slices' addresses in tables: picture by picture, piece by
  // piece across, slice by slice down ({label}sl/sh, from {label}b's byte for the picture); next gets the line under the window.
  // (temp7 is the window's rows and then the scroll position, temp8 the window's first zone, temp9 the zone under it: plotsprite leaves
  // them.)
  B.titleScrollLines = function(card, label, tables, next) {
    const {slices, rows, lpr} = card.scroll;
    const ref = card.ref;
    const zone = this.options.zoneHeight;
    const zoneShift = zone === 16 ? 4 : 3;
    const screenHeight = this.options.screenHeight;
    const rowsPerZone = zone / lpr;
    const rowShift = Math.log2(rowsPerZone);
    const scroll = scrollVar(ref);
    const [count, y, slice, over, under] = ['_ttwc', '_ttwy', '_ttwk', '_tts0', '_tts1'].map((name) => v(name));
    const repeat = (n, op) => Array(Math.max(0, n)).fill(op);
    const pictures = card.frames * card.modes;
    const multi = pictures > 1 && card.across > 0;
    if (card.across) {
      const entries = [];
      for (let f = 0; f < pictures; f++) {
        for (let a = 0; a < card.across; a++) {
          for (let k = 0; k < slices; k++) {
            const piece = card.pieces.find((candidate) => candidate.a === a && k >= candidate.first && k < candidate.first + candidate.slices);
            entries.push(`${piece.names[f]}+${(k - piece.first) * piece.bytes}`);
          }
        }
      }
      const byteLines = (list) => Array.from({length: Math.ceil(list.length / 16)}, (_, i) => `.byte ${list.slice(i * 16, i * 16 + 16).join(',')}`);
      tables.push(`@${label}sl`, ...byteLines(entries.map((entry) => `<(${entry})`)), `@${label}sh`,
          ...byteLines(entries.map((entry) => `>(${entry})`)));
      if (multi) tables.push(`@${label}b`, ...byteLines(Array.from({length: pictures}, (_, f) => f * card.across * slices)));
    }
    const top = card.anchor === null ? [`lda #${card.top}`] : [`lda ${next}`, 'clc', `adc #${card.top - card.anchor}`, `bcs ${label}y`];
    const lines = [
      this.title.windowRefs.has(ref) ? `lda ${windowVar(ref)}` : `lda #${windowOf(ref)}`, 'sta temp7',
      'clc', `adc #${rowsPerZone - 1}`, 'ror', ...repeat(rowShift - 1, 'lsr'), `sta ${count}`,
      ...top, `cmp #${screenHeight}`, `bcs ${label}y`, `sta ${y}`, ...repeat(zoneShift, 'lsr'), 'sta temp8',
      'lda #WZONECOUNT', 'sec', 'sbc temp8', `cmp ${count}`, `bcs ${label}n`, `sta ${count}`, `@${label}n`,
      'lda temp8', 'clc', `adc ${count}`, 'sta temp9', ...(next ? [...repeat(zoneShift, 'asl'), `sta ${next}`] : []),
      `lda #${rows}`, 'sec', 'sbc temp7', `cmp ${scroll}`, `bcc ${label}m`, `lda ${scroll}`, `@${label}m`, 'sta temp7',
      ...repeat(rowShift, 'lsr'), ...(multi ? [`ldx ${v('_ttix')}`, 'clc', `adc ${label}b,x`] : []), `sta ${slice}`,
      'lda temp7', `and #${rowsPerZone - 1}`, ...(lpr === 2 ? ['asl'] : []), `beq ${label}o`,
      `inc ${count}`, 'eor #$FF', 'sec', `adc ${y}`, `sta ${y}`, `@${label}o`,
      'ldx temp8', 'dex', `bmi ${label}s`, 'lda dlend,x', `sta ${over}`, `@${label}s`,
      'ldx temp9', 'cpx #WZONECOUNT', `bcs ${label}t`, 'lda dlend,x', `sta ${under}`, `@${label}t`,
      `@${label}r`,
    ];
    for (let a = 0; a < card.across; a++) {
      const piece = card.pieces.find((candidate) => candidate.a === a);
      lines.push(`lda ${slice}`, ...(a ? ['clc', `adc #${a * slices}`] : []), 'tax', `lda ${label}sl,x`, 'sta temp1', `lda ${label}sh,x`,
          'sta temp2', `lda #${(card.group << 5) | ((32 - piece.bytes) & 31)}`, 'sta temp3', `lda #${piece.x}`, 'sta temp4',
          `lda ${y}`, 'sta temp5', `lda #(${piece.names[0]}_mode | %01000000)`, 'sta temp6', 'jsr plotsprite');
    }
    lines.push(`inc ${slice}`, `lda ${y}`, 'clc', `adc #${zone}`, `sta ${y}`, `dec ${count}`, `bne ${label}r`,
        'ldx temp8', 'dex', `bmi ${label}u`, `lda ${over}`, 'sta dlend,x', `@${label}u`,
        'ldx temp9', 'cpx #WZONECOUNT', `bcs ${label}x`, `lda ${under}`, 'sta dlend,x',
        ...(next ? [`jmp ${label}x`, `@${label}y`, `lda #${screenHeight}`, `sta ${next}`] : [`@${label}y`]), `@${label}x`);
    return lines;
  };

  // The palettes a Score, Text or Player card draws in: the score's (and its bars'), the text's, those of the card's animations.
  B.titleCardPalettes = function(special) {
    const paletteOf = (register) => (/^P(\d)C/.exec(register || '') || [])[1];
    if (special.kind === 'score') {
      return [this.scoreData().palette, ...(this.scoreBarsUsed ? [Number(paletteOf(this.scoreBarPaint().register))] : [])]
          .filter((palette) => Number.isInteger(palette));
    }
    if (special.kind === 'text') return [this.textData().paint.palette];
    if (special.kind === 'gameselect') return [this.scoreData().palette];
    const list = this.spriteGraphics().animations;
    return [0, 1].flatMap((p) => {
      const chosen = special.card[`player${p}Animation`];
      const animation = chosen === undefined || chosen === null || chosen === '' ? null : list[Number(chosen)];
      return animation ? [animation.palette, ...animation.framePalettes.filter((palette) => palette !== 255)] : [];
    });
  };
  // The game's colors of palettes, as [register, source] (as _ttrest puts them back: _palcol's or the project's, or the byte a color a
  // background sets is kept in, the score's and the text's colors when a block keeps them).
  B.titleGameColorWrites = function(palettes) {
    if (!palettes.length) return [];
    const palcol = this.paletteRamUsed ? this.devVar('_palcol', this.pfFades.has('bk') ? 25 : 24) : null;
    const projectPalettes = palettes7800Of(this.config);
    // (A color a background's card sets is kept in RAM: b7800/background.js bgPaletteRam.)
    const writes = palettes.flatMap((palette) => [0, 1, 2].map((c) => [`P${palette}C${c + 1}`,
      palcol ? `${palcol}+${palette * 3 + c}` : this.bgPaletteRam(palette, c) || `#${hex((projectPalettes[palette] || [])[c] || 0)}`]));
    const inPalettes = (register) => palettes.includes(Number((/^P(\d)C/.exec(register || '') || [])[1]));
    if (this.scoreColorUsed && inPalettes(this.scoreData().register)) writes.push([this.scoreData().register, this.devVar('_scorecol')]);
    const textRegister = this.textColorUsed ? this.characterPaint(this.config.textPalette7800).register : null;
    if (textRegister && inPalettes(textRegister)) writes.push([textRegister, this.devVar('_txtcol')]);
    return writes;
  };
  // The zones under a Player card's window whose display list ends are kept while its sprites are plotted: as many as the tallest
  // animation goes down from inside the window.
  B.titlePlayerZonesBelow = function() {
    const tallest = Math.max(1, ...this.spriteGraphics().animations.map((animation) => Number(animation.height) || 1));
    return Math.min(this.options.screenHeight / this.options.zoneHeight, Math.ceil(tallest / this.options.zoneHeight) + 1);
  };

  // A Score, Text or Player card's lines on its page (its zone the card's top, or the line under the scrolling graphic's window above it
  // plus the gap, left out past the screen's bottom): the score plotted on that zone (_scorez, see b7800/score.js); the message's rows
  // (its background row first, when the text has one); for the players, their window's top in _ttpt (255: not drawn), then, after the
  // page's graphics (parts.end), the display list ends of the zones under the window kept in _ttpd, and (parts.basic) Player 1 and Player
  // 0 plotted (_ttpl) and those ends put back, so a sprite stops at the window's last zone.
  B.titleSpecialLines = function(card, label, next, parts) {
    const zone = this.options.zoneHeight;
    const zoneShift = zone === 16 ? 4 : 3;
    const screenHeight = this.options.screenHeight;
    const repeat = (n, op) => Array(n).fill(op);
    const {special} = card;
    const fixedZone = card.anchor === null ? card.top / zone : null;
    const topLines = (skip) => [`lda ${next}`, 'clc', `adc #${card.top - card.anchor}`, `bcs ${skip}`, `cmp #${screenHeight}`, `bcs ${skip}`];
    if (special.kind === 'score') {
      return [...(fixedZone !== null ? [`lda #${fixedZone}`] : [...topLines(`${label}x`), ...repeat(zoneShift, 'lsr')]),
        `sta ${v('_scorez')}`, ...(this.options.doubleBuffer ? ['jsr ._scorewrite'] : []), 'jsr ._scoreplot', `@${label}x`];
    }
    if (special.kind === 'gameselect') return this.titleGameSelectLines(card, label, fixedZone, topLines, parts);
    if (special.kind === 'text') {
      const {lineChars, x, paletteWidth, fill} = this.textLayout;
      const at = v('_ttwy');
      const lines = fixedZone !== null ? [] : [...topLines(`${label}x`), ...repeat(zoneShift, 'lsr'), `sta ${at}`];
      for (let l = 0; l < card.zones; l++) {
        if (fixedZone !== null && fixedZone + l >= screenHeight / zone) break;
        const zoneLoad = fixedZone !== null ? [`lda #${fixedZone + l}`] : [`lda ${at}`, 'clc', `adc #${l}`, 'cmp #WZONECOUNT', `bcs ${label}x`];
        const plot = (lo, hi) => [lo, 'sta temp1', hi, 'sta temp2', `lda ${paletteWidth(lineChars)}`, 'sta temp3', `lda #${x}`, 'sta temp4',
          ...zoneLoad, 'sta temp5', 'jsr plotcharacters'];
        if (fill) lines.push(...plot('lda #<_txtfill', 'lda #>_txtfill'));
        const line = `_txtmsg${special.entry.id}+${l * lineChars}`;
        lines.push(...plot(`lda #<(${line})`, `lda #>(${line})`));
      }
      return [...lines, `@${label}x`];
    }
    const below = this.titlePlayerZonesBelow();
    const [top, under, kept] = [v('_ttpt'), v('_ttpz'), this.devVar('_ttpd', below)];
    parts.end.push(`lda ${top}`, 'cmp #255', `beq ${label}e`, ...repeat(zoneShift, 'lsr'), 'clc', `adc #${card.zones}`, `sta ${under}`, 'tax',
        'ldy #0', `@${label}v`, 'cpx #WZONECOUNT', `bcs ${label}e`, 'lda dlend,x', `sta ${kept},y`, 'inx', 'iny', `cpy #${below}`,
        `bne ${label}v`, `@${label}e`);
    parts.basic.push(`if ${top} = 255 then goto ${label}o`, `${v('_ttpw')} = ${card.zones * zone}`, `${v('_sprw')} = 1`, 'gosub _ttpl',
        `${v('_sprw')} = 0`, 'gosub _ttpl', 'asm', `ldx ${under}`, 'ldy #0', `@${label}r`, 'cpx #WZONECOUNT', `bcs ${label}q`, `lda ${kept},y`,
        'sta dlend,x', 'inx', 'iny', `cpy #${below}`, `bne ${label}r`, `@${label}q`, 'end', `@${label}o`);
    return fixedZone !== null ? [`lda #${card.top}`, `sta ${top}`] :
      [...topLines(`${label}s`), `jmp ${label}k`, `@${label}s`, 'lda #255', `@${label}k`, `sta ${top}`];
  };
  // The Game select card's lines (as a Score card's, on its zone; its color is one of the page's, see titleGraphics): the game number's two
  // digits into _ttgsd (a number under 10 in the tens' place and a blank after it, as the 2600's; past 99 it shows 99), then "GAME" (a
  // table of its characters, where the screen can always read it: parts.tables) and the digits plotted as characters, in the score's
  // palette.
  B.titleGameSelectLines = function(card, label, fixedZone, topLines, parts) {
    const data = this.scoreData();
    const dc = data.charsPerDigit;
    const bytes = this.backgroundData().bytes;
    const step = bytes * dc;
    const base = this.characterGraphics().gameSelectBase;
    const digitBase = base + 3 * step;
    const zoneShift = this.options.zoneHeight === 16 ? 4 : 3;
    const digits = this.devVar('_ttgsd', 2 * dc);
    const at = v('_ttgz');
    const zoneLines = fixedZone !== null ? [] : [...topLines(`${label}x`), ...Array(zoneShift).fill('lsr'), `sta ${at}`];
    const zoneLoad = fixedZone !== null ? `lda #${fixedZone}` : `lda ${at}`;
    // (A digit in A: its characters at offset in _ttgsd.)
    const store = (offset) => [...Array(Math.log2(step)).fill('asl'), 'clc', `adc #${digitBase}`, `sta ${digits}+${offset}`,
      ...Array.from({length: dc - 1}, (_, k) => ['clc', `adc #${bytes}`, `sta ${digits}+${offset + k + 1}`]).flat()];
    const digitLines = [`lda ${v('_gamenum')}`, 'ldx #0', `@${label}t`, 'cmp #10', `bcc ${label}d`, 'sbc #10', 'inx', `jmp ${label}t`,
      `@${label}d`, 'tay', 'cpx #10', `bcc ${label}n`, 'ldx #9', 'ldy #9', `@${label}n`, 'txa', `beq ${label}o`,
      ...store(0), 'tya', ...store(dc), `jmp ${label}p`,
      `@${label}o`, 'tya', ...store(0), 'lda #0', ...Array.from({length: dc}, (_, k) => `sta ${digits}+${dc + k}`), `@${label}p`];
    const word = `${label}gl`;
    parts.tables.push(`@${word}`, `.byte ${Array.from({length: 3 * dc}, (_, i) => base + Math.floor(i / dc) * step + (i % dc) * bytes).join(',')}`);
    const plot = (address, chars, x) => [`lda #<${address}`, 'sta temp1', `lda #>${address}`, 'sta temp2',
      `lda #${hex((data.palette << 5) | ((32 - chars) & 31))}`, 'sta temp3', `lda #${x}`, 'sta temp4', zoneLoad, 'sta temp5', 'jsr plotcharacters'];
    return [...zoneLines, ...digitLines, ...plot(word, 3 * dc, GAMESELECT_X), ...plot(digits, 2 * dc, GAMESELECT_DIGITS_X),
      `@${label}x`];
  };
  // The pixels of the Game select card's glyphs, rows of the zone's height: "GAME" (three glyphs of 8 bits), then the digits 0 to 9, in
  // the card's font (the kernel's 5 rows, or a font of the Score tab), each as wide as a score digit's characters, in the score's pixel.
  B.titleGameSelectPixels = function(tileWidth, zoneHeight) {
    const data = this.scoreData();
    const digitWidth = tileWidth * data.charsPerDigit;
    const {rows, label, digits} = gameSelectGlyphs(this.titleGameSelect);
    const bits = (byte) => String(byte).replace('%', '').padStart(8, '0').split('').map(Number);
    const glyphs = [...label.map((column) => [...column].reverse().map(bits)), ...fontToDigits(digits, rows).slice(0, 10)];
    const top = Math.max(0, Math.floor((zoneHeight - rows) / 2));
    return Array.from({length: zoneHeight}, (_, y) => glyphs.flatMap((glyph) => Array.from({length: digitWidth}, (__, x) => {
      const bit = Math.floor(x / data.pixelsPerBit);
      const row = glyph[y - top];
      return bit < 8 && row && row[bit] ? data.pixel : 0;
    })));
  };
  // A player of a Player card (_sprw): drawn when shown and its Y (from the window's top) is inside the window (_ttpw lines from _ttpt),
  // with its copies, as the sprites' loop draws it (b7800/sprites.js).
  B.titlePlayerRoutine = function() {
    const [w, flags, px, py, frame, palette, animation] = ['_sprw', '_sprflags', '_plotx', '_ploty', '_sprfr', '_sprtm', '_spran']
        .map((name) => this.devVar(name));
    const of = (name) => `${this.devVar(name)}[${w}]`;
    const plot = this.spriteNoise ? 'gosub _sprplotone' : 'gosub _sprplot';
    const copies = this.spriteSize ? this.devVar('_sprcz') : null;
    return ['@_ttpl', `${flags} = ${of('_sprs')}`, `if !${flags}{0} then return`, `${py} = ${of('_spry')}`,
      `if ${py} >= ${v('_ttpw')} then return`, `${py} = ${py} + ${v('_ttpt')}`, `${px} = ${of('_sprx')}`, `${frame} = ${of('_sprf')}`,
      `${palette} = ${of('_sprp')}`, `${animation} = ${of('_spra')}`, plot,
      ...(copies ? [`${copies} = ${of('_sprz')}`, `if !${copies} then return`, `${px} = _sprcopy2[${copies}]`, `${px} = ${px} + ${of('_sprx')}`,
        plot, `${copies} = _sprcopy3[${copies}]`, `if !${copies} then return`, `${px} = ${copies} + ${of('_sprx')}`, plot] : []),
      'return'];
  };

  // {graphics, files, subroutines, tables, setup}; null without a title screen.
  B.titleProgram = function() {
    const graphics = this.titleGraphics();
    if (!graphics) return null;
    const t = this.title;
    const routines = [];
    const tables = [];
    const asmLines = [];
    // (Each page: its colors and background, then its graphics, each piece a plotsprite and one more for each zone it goes down.)
    // (A page in a separate bank: the bank _ttshow switches in, the split graphic's picture's from its table; see titleGraphics. While
    // it is in, bank 1 is not, except where the first bank is always there (144k, 272k and 528k): a Text card's message, read from
    // bank 1, is left out.)
    const romAt4k = /^(144|272|528)k/.test(this.options.romSize);
    const bankValue = (bank) => bank - (romAt4k ? 2 : 1);
    // (Tables the screen reads while a page in a separate bank shows: in the last bank, with _ttshow.)
    const fixedTables = [];
    const everyBank = [];
    graphics.pages.forEach(({page, writes, cards, color, bank, split, bankByPicture}, p) => {
      const lines = [];
      writes.forEach(([register, source]) => lines.push(`lda ${source}`, `sta ${register}`));
      if (graphics.banked) lines.push(`lda #${bankValue(bank)}`, `sta ${v('_ttbnk')}`);
      // (The game's graphics past the last bank's room are in bank 1, which is not in while the page shows.)
      if (graphics.banked && !romAt4k && (this.otherGraphicBlocks || 0) > Math.floor(16384 / (this.options.zoneHeight * 512)) &&
          cards.some((card) => card.special && card.special.kind !== 'text')) {
        this.warnings.push(`Title screen page "${page.name}": its score or player card may show the wrong graphics on the Atari 7800 at the ` +
          `${this.options.romSize} ROM size: the game's graphics take more than the last bank, and the rest are in bank 1, which is not in ` +
          'while the page shows (at 144k, 272k and 528k it is).');
      }
      if (t.bgUsed) {
        const bg = /^(.*)\{(\d+)\}$/.exec(flag('bg'));
        lines.push(`lda ${bg[1]}`, `and #${1 << Number(bg[2])}`, `beq _ttbk${p}`, `lda ${v('_ttbg')}`, `jmp _ttbj${p}`, `@_ttbk${p}`,
            `lda #${hex(color)}`, `@_ttbj${p}`, 'sta BACKGRND');
      } else {
        lines.push(`lda #${hex(color)}`, 'sta BACKGRND');
      }
      const zone = this.options.zoneHeight;
      const screenHeight = this.options.screenHeight;
      const anchored = cards.some((card) => card.anchor !== null);
      const next = () => v('_ttnx');
      // (The tables the screen reads: in the last bank while the pages are in separate banks; with code in the other banks, copied to each.)
      const playerParts = {end: [], basic: [], tables: graphics.banked && !romAt4k ? fixedTables : this.codeBanksShared ? everyBank : tables};
      cards.forEach((card, c) => {
        const label = `_tt${p}c${c}`;
        lines.push(`@_ttq${p}c${c}`);
        this.romBytes.titleCode.push({ref: card.ref, start: `_ttq${p}c${c}`, end: c + 1 < cards.length ? `_ttq${p}c${c + 1}` : `_ttq${p}e`});
        if (card.special && card.special.kind === 'text' && graphics.banked && !romAt4k) {
          this.warnings.push(`Title screen page "${page.name}": its text card is left out on the Atari 7800 at the ${this.options.romSize} ` +
            'ROM size, where the title screen\'s pages are in separate banks (at 144k, 272k and 528k it is shown).');
          return;
        }
        if (card.special) {
          lines.push(...this.titleSpecialLines(card, label, anchored ? next() : null, playerParts));
          return;
        }
        // (A picture at its x and y: its scrolling moves nothing under it, so it does not give the line under its window.)
        const entry = t.cards.get(card.ref);
        const free = !!entry && !!entry.typeInfo.picture && !entry.card.flow;
        if (!card.pieces.length && !(card.scroll && anchored && !free)) return;
        const indexed = card.anim !== -1 || card.boxAt !== -1;
        if (indexed && card.pieces.length) {
          lines.push('ldx #0');
          if (card.anim !== -1) {
            const ref = t.anims[card.anim];
            const durations = t.durations.get(ref);
            const limits = durations.slice(0, -1).map((_, i) => durations.slice(0, i + 1).reduce((sum, d) => sum + d, 0));
            tables.push(`@${label}lim`, `.byte ${limits.join(',')}`);
            lines.push(`lda ${counter(ref)}`, `@${label}f`, `cpx #${durations.length - 1}`, `bcs ${label}g`, `cmp ${label}lim,x`,
                `bcc ${label}g`, 'inx', `jmp ${label}f`, `@${label}g`);
          }
          if (card.boxAt !== -1) lines.push('txa', 'clc', `adc ${v(`_ttbx${card.boxAt}`)}`, 'tax');
          lines.push(`stx ${v('_ttix')}`);
          if (graphics.banked && c === split) {
            tables.push(`@${label}bk`, `.byte ${bankByPicture.map(bankValue).join(',')}`);
            lines.push(`lda ${label}bk,x`, `sta ${v('_ttbnk')}`);
          }
        }
        if (card.scroll) {
          lines.push(...this.titleScrollLines(card, label, tables, anchored && !free ? next() : null));
          return;
        }
        card.pieces.forEach((piece, k) => {
          if (indexed) {
            tables.push(`@${label}p${k}l`, `.byte ${piece.names.map((name) => `<${name}`).join(',')}`,
                `@${label}p${k}h`, `.byte ${piece.names.map((name) => `>${name}`).join(',')}`);
            lines.push(`ldx ${v('_ttix')}`, `lda ${label}p${k}l,x`, 'sta temp1', `lda ${label}p${k}h,x`, 'sta temp2');
          } else {
            lines.push(`lda #<${piece.names[0]}`, 'sta temp1', `lda #>${piece.names[0]}`, 'sta temp2');
          }
          // (Under a scrolling graphic's window a piece is drawn from the line under it, and left out past the screen's bottom.)
          const skip = `${label}p${k}x`;
          const offScreen = [`bcs ${skip}`, `cmp #${screenHeight}`, `bcs ${skip}`];
          const yLines = card.anchor === null ? [`lda #${piece.y}`] : [`lda ${next()}`, 'clc', `adc #${piece.y - card.anchor}`, ...offScreen];
          lines.push(`lda #${(card.group << 5) | ((32 - piece.bytes) & 31)}`, 'sta temp3', `lda #${piece.x}`, 'sta temp4',
              ...yLines, 'sta temp5', `lda #(${piece.names[0]}_mode | %01000000)`, 'sta temp6', 'jsr plotsprite');
          for (let s = 1; s < piece.slices; s++) {
            lines.push('clc', 'lda temp1', `adc #${piece.bytes}`, 'sta temp1', 'clc', 'lda temp5', `adc #${zone}`,
                ...(card.anchor === null ? [] : offScreen), 'sta temp5', 'jsr plotsprite');
          }
          if (card.anchor !== null) lines.push(`@${skip}`);
        });
      });
      lines.push(`@_ttq${p}e`);
      routines.push(`@_ttp${p}`, 'asm', ...this.longBranches([...lines, ...playerParts.end]), 'end', ...playerParts.basic, 'return');
    });
    const game320 = this.options.displayMode.startsWith('320');
    const pagePick = t.multiPage ? graphics.pages.map(({page}, p) => `if ${pageVar()} = ${page.id} then gosub _ttp${p}`) : ['gosub _ttp0'];
    // (The status bands off while it is drawn, and on again in _ttrest: see b7800/bands.js.)
    // (And 7800basic's DLL, without the game's smooth scrolling: b7800/background.js.)
    const fineOff = this.fineScrollUsed() ? ['asm', ...this.fineScrollOffAsm(), 'end'] : [];
    // (Double buffered, the title is drawn without it: turned off on its first frame, see b7800.js frameLines.)
    const singleBuffer = this.options.doubleBuffer ? ['asm', 'lda doublebufferstate', 'beq ._ttsingle', 'end', 'doublebuffer off', '@_ttsingle'] : [];
    routines.unshift('@_ttdraw', ...singleBuffer, ...(game320 ? ['displaymode 160A'] : []), `${flag('pal')} = 1`, ...fineOff, ...this.bandSwitchLines(false), 'clearscreen',
        ...pagePick, ...(graphics.banked ? ['asm', 'jsr _ttshow', 'end'] : ['drawscreen']), 'return');
    // The game's colors back: the four palettes the title took (the colors of the sprite color blocks' _palcol when it is there, else the
    // project's), the score's and the text's colors when a block keeps them, and the background's (_ttgbk, or _palcol's 25th byte).
    // (And the score's zone back at the bottom, after a Score card.)
    const palcol = this.paletteRamUsed ? this.devVar('_palcol', this.pfFades.has('bk') ? 25 : 24) : null;
    // (The Game select card's palette too, the score's, which it writes its color in.)
    const restPalettes = [...new Set([...graphics.groups.flatMap((group) => [0, 1, 2, 3].map((i) => group + i)),
      ...(t.gameSelectRef ? [this.scoreData().palette] : [])])];
    const rest = this.titleGameColorWrites(restPalettes).flatMap(([register, source]) => [`lda ${source}`, `sta ${register}`]);
    rest.push(palcol && this.pfFades.has('bk') ? `lda ${palcol}+24` : `lda ${this.devVar('_ttgbk')}`, 'sta BACKGRND',
        ...(this.titleScoreCard ? [`lda #${this.scoreData().zone}`, `sta ${v('_scorez')}`] : []));
    routines.push('@_ttrest', `${flag('pal')} = 0`, ...(game320 ? [`displaymode ${this.options.displayMode}`] : []), 'asm', ...rest, 'end',
        ...this.bandSwitchLines(true), 'return');
    if (this.titleFadeUsed) {
      // A fade's step: x the first of its colors in _ttcol, temp2 how many, temp1 the color they go to; temp3 not 0 when one is not there.
      const col = this.devVar('_ttcol', t.varKeys.size);
      routines.push('asm', '@_ttfade', 'lda #0', 'sta temp3', 'lda temp1', 'and #$0F', 'sta temp4',
          '@_ttfade1', `lda ${col},x`, 'and #$0F', 'cmp temp4', 'beq _ttfade4', 'bcc _ttfade2',
          `sbc #${FADE_INCREMENT}`, 'bcc _ttfade4', 'cmp temp4', 'bcc _ttfade4', 'beq _ttfade4', 'jmp _ttfade3',
          '@_ttfade2', `adc #${FADE_INCREMENT}`, 'cmp temp4', 'bcs _ttfade4',
          '@_ttfade3', 'sta temp5', 'lda temp1', 'and #$F0', 'ora temp5', `sta ${col},x`, 'inc temp3', 'jmp _ttfade5',
          '@_ttfade4', 'lda temp1', `sta ${col},x`,
          '@_ttfade5', 'inx', 'dec temp2', 'bne _ttfade1', 'rts', 'end');
    }
    if (t.playerPages.length) routines.push(...this.titlePlayerRoutine());
    if (tables.length) asmLines.push('asm', '@_tttab_s', ...tables, '@_tttab_e', 'end');
    this.everyBankTables(everyBank);
    // (A card's tables, by the label they start with: _tt<page>c<card>.)
    let owner = null;
    tables.forEach((line) => {
      const start = /^@_tt(\d+)c(\d+)/.exec(line);
      if (start) owner = (graphics.pages[Number(start[1])].cards[Number(start[2])] || {}).ref || null;
      else if (owner) this.addRomBytes('title', owner, this.byteRowBytes([line]));
    });
    // (The title's code between _ttcode_s and _ttcode_e, which the build measures for the Title tab's total.)
    routines.unshift('@_ttcode_s');
    routines.push('@_ttcode_e');
    const setup = [`${this.devVar('_ttgbk')} = ${this.startScreenColor}`,
      ...(this.titleScoreCard ? [`${v('_scorez')} = ${this.scoreData().zone}`] : []), ...this.titleStartLines()];
    // _ttshow (in the last bank, which is always there): the page's bank in for the frame (drawscreen returns near the start of the
    // screen), then, where bank 1 is the program's, the screen's end waited for and bank 1 back in: the program's work of a frame (the
    // title's blocks, the music) runs off the screen. The bank switched in as 7800basic's loadrombank does it.
    const select = (source) => [`lda ${source}`, 'ifconst BANKRAM', 'sta currentbank', 'ora currentrambank', 'endif', 'ifconst MCPDEVCART',
      'ora #$18', 'sta $3000', 'else', 'sta $8000', 'endif'];
    const lastBankCode = graphics.banked ? ['asm', '@_ttshow', ...select(v('_ttbnk')), 'jsr drawscreen',
      ...(romAt4k ? [] : ['jsr drawwait', ...select('#0')]), 'rts', ...fixedTables, 'end'] : [];
    return {graphics: graphics.lines, banks: graphics.banks, files: graphics.files, subroutines: routines.join('\n'), tables: asmLines.join('\n'),
      setup, lastBankCode, interruptsInLastBank: graphics.banked && !romAt4k};
  };
};

