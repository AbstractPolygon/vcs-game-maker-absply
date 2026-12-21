'use strict';

// The title graphics of a second console project as pictures (asked 2026-12-20, "yes do all 3"): a 48x1, 48x2 or 96x2 card of the Title tab
// is made into a picture of the Pictures tab (160B, the 12 colors of its group of the title's palettes) and a Picture card in its place,
// in the page's order (flow), with the same id so the blocks that name it go on naming it. A pixel in a palette color stays in it; a row
// color, a single color, the right color of a two-color graphic and the ball's colors each take one of the 12 the palette pixels leave,
// set to that color on the card (colors7800: the page draws it as it drew a row color), the most used first, and the ones past those the
// nearest of them (of the title's 12 when the palette pixels take them all). The fade and Set color blocks changed only its row colors:
// the others are listed on the card (fixedColors7800) for them to leave. A graphic of two lines a
// row has each row twice (a picture row is a line), and the scroll and window blocks count rows of two lines on it (scrollRowLines).
// Its picture background is the first frame's (across the screen, none, or behind the
// picture for any other shape), its window and scroll start in lines, its frames and durations, Once as Play animation once.
// The card as it was is kept on the Picture card (card2600): back on the 2600 it comes back, with the picture's id (picture7800Id), which
// the next change to the second console fills again. A Picture card made so whose picture is not on the Pictures tab (a project opened
// put its pictures in after its title, over the ones made: found 2026-12-20, the Title tab blank) has it made again from card2600, under
// the same id, the card's settings kept.
import {TITLE_PICTURE_CARD, TITLE_SCREEN_KERNEL_TYPES, isSingleColorTitleCard, migrateCardFrames, padTitleCardFrames, titleCardHasBall,
  titleCardTypeInfo, titleFrameBallLines, titleFrameBox} from '../blocks/titlescreen';
import {NTSC_7800_COLORS} from './palette-7800';
import {titlePixelPaletteOf} from './pixels';
import {backgroundPalettes7800Of} from './sprite-7800';

const SCREEN_WIDTH = 160;

const rgbOf = (byte) => {
  const hex = NTSC_7800_COLORS[(Number(byte) || 0) & 255] || '000000';
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
};
// The index of the color of a list nearest a color byte.
const nearestIndexOf = (colors, byte) => {
  const [r, g, b] = rgbOf(byte);
  let best = 0;
  let bestDistance = Infinity;
  colors.map(rgbOf).forEach(([r2, g2, b2], i) => {
    const distance = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
};

const isKernelImage = (card) => !!card && !!TITLE_SCREEN_KERNEL_TYPES[card.type];

// The lines a card takes on the page, for a picture's y (a Space card's lines, a graphic's rows or window).
const linesOf = (card) => {
  if (!card) return 0;
  if (card.type === 'space') return Math.max(0, Number(card.lines) || 0);
  if (!isKernelImage(card)) return 0;
  const typeInfo = titleCardTypeInfo(card);
  const rows = (card.frames && card.frames[0] && card.frames[0].pixels && card.frames[0].pixels.length) || 1;
  const windowRows = Number(card.scrollWindow) || 0;
  return (windowRows > 0 && windowRows < rows ? windowRows : rows) * (typeInfo.doubleLine ? 2 : 1);
};

// A kernel image card as {picture, card}: the picture (id) and its Picture card at y.
const cardToPicture = (page, original, id, y, group, groupColors) => {
  const card = migrateCardFrames(original);
  const typeInfo = titleCardTypeInfo(card);
  const {frames, frameHeight, paddedFrames} = padTitleCardFrames(card, typeInfo);
  const lpr = typeInfo.doubleLine ? 2 : 1;
  const x0 = typeInfo.width === 96 ? 32 : 56;
  const single = isSingleColorTitleCard(card);
  const twoTone = !!card.twoTone && typeInfo.width === 48 && typeInfo.doubleLine;
  const ball = titleCardHasBall(card);
  const pageColor = Number(page.backgroundColor) || 0;
  const firstBox = titleFrameBox(card, frames[0], pageColor);
  const [pf1, pf2] = typeInfo.width === 48 ? [firstBox.pf1, firstBox.pf2] : [0, 0];
  const boxMode = pf1 === 255 && pf2 === 255 ? 'full' : !pf1 && !pf2 ? 'off' : 'fit';
  // (Each frame's rows: the columns of the screen drawn, each {n} a palette color or {c} a color byte, fixed for the ball's (the old fade
  // and Set color changed the row colors only); as the second console draws the card, the pixels over the ball. A pixel in the page's
  // color is kept, not left see-through: a fade or Set color can change it.)
  const drawn = frames.map((frame, f) => {
    const rows = paddedFrames[f].pixelRows;
    const colors = paddedFrames[f].colorRows || [];
    const box = titleFrameBox(card, frame, pageColor);
    const ballLines = ball ? titleFrameBallLines(frame, frameHeight, box.background, !single) : null;
    return Array.from({length: frameHeight}, (_, y) => {
      const rowColor = single ? card.color || 0 : colors[y] || 0;
      const rightColor = !twoTone ? rowColor : single ? (card.rightColor !== undefined ? card.rightColor : card.color || 0) :
        ((card.rightRowColors || [])[y] !== undefined ? card.rightRowColors[y] : rowColor);
      const line = new Map();
      const ballRow = ballLines && ballLines.rows[y];
      if (ballRow && ballRow.on) {
        for (let px = ballRow.x; px < ballRow.x + ballRow.width; px++) line.set(x0 + px, {c: (Number(ballRow.c) || 0) & 255, fixed: true});
      }
      (rows[y] || []).forEach((pixel, px) => {
        if (!pixel || px >= typeInfo.width) return;
        const n = titlePixelPaletteOf(pixel);
        const color = px >= 24 && twoTone ? rightColor : rowColor;
        line.set(x0 + px, n !== null ? {n} : {c: (Number(color) || 0) & 255});
      });
      return line;
    });
  });
  // (The picture: the graphic's columns and any ball outside them, on the screen, an even number of pixels wide.)
  const columns = drawn.flatMap((lines) => lines.flatMap((line) => [...line.keys()])).filter((x) => x >= 0 && x < SCREEN_WIDTH);
  let left = Math.min(x0, ...columns);
  const right = Math.min(SCREEN_WIDTH - 1, Math.max(x0 + typeInfo.width - 1, ...columns));
  const width = Math.min(SCREEN_WIDTH, Math.ceil((right - left + 1) / 2) * 2);
  left = Math.min(left, SCREEN_WIDTH - width);
  // (The palette colors the pixels take, then the colors, the most used first, in the others: a row color and a ball's apart, by key
  // "r:color" or "f:color".)
  const pinned = new Set();
  const counts = new Map();
  const keyOf = (pixel) => `${pixel.fixed ? 'f' : 'r'}:${pixel.c}`;
  drawn.forEach((lines) => lines.forEach((line) => line.forEach((pixel) => {
    if (pixel.n !== undefined) pinned.add(pixel.n);
    else counts.set(keyOf(pixel), (counts.get(keyOf(pixel)) || 0) + 1);
  })));
  const free = Array.from({length: 12}, (_, n) => n).filter((n) => !pinned.has(n));
  const colors7800 = Array(12).fill(null);
  const valueOf = new Map();
  const colorOfKey = (key) => Number(key.slice(2));
  const byUse = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a));
  byUse.slice(0, free.length).forEach((key, k) => {
    colors7800[free[k]] = colorOfKey(key);
    valueOf.set(key, free[k] + 1);
  });
  byUse.slice(free.length).forEach((key) => {
    const taken = free.length ? free.map((n) => colors7800[n]) : groupColors;
    const k = nearestIndexOf(taken, colorOfKey(key));
    valueOf.set(key, (free.length ? free[k] : k) + 1);
  });
  // (The colors the fade and Set color blocks leave: the palette pixels' and the ball's, when there are row colors to change.)
  const changed = new Set(byUse.filter((key) => key.startsWith('r:')).map((key) => valueOf.get(key) - 1));
  const fixedColors7800 = changed.size ? Array.from({length: 12}, (_, n) => n).filter((n) => !changed.has(n) &&
    (pinned.has(n) || colors7800[n] !== null)) : [];
  const valueAt = (pixel) => (!pixel ? 0 : pixel.n !== undefined ? pixel.n + 1 : valueOf.get(keyOf(pixel)));
  const picture = {
    id,
    name: `${page.name || `Title Screen ${page.id}`} ${card.type} ${card.id}`,
    format7800: '160B',
    palette7800: group,
    loop: !card.playOnce,
    frames: drawn.map((lines, f) => ({
      id: f + 1,
      duration: frames[f].duration,
      pixels: lines.flatMap((line) => {
        const row = Array.from({length: width}, (_, i) => valueAt(line.get(left + i)));
        return Array.from({length: lpr}, () => row.slice());
      }),
    })),
  };
  const windowRows = Number(card.scrollWindow) || 0;
  const scrolls = windowRows > 0 && windowRows < frameHeight;
  const start = scrolls ? Math.max(0, Math.min(frameHeight - windowRows, Math.round(Number(card.scrollStart) || 0))) : 0;
  const pictureCard = {
    id: card.id,
    type: TITLE_PICTURE_CARD,
    pictureId: id,
    x: left,
    y,
    flow: true,
    ...(card.hidden ? {hidden: true} : {}),
    ...(boxMode !== 'off' ? {boxMode, background: firstBox.background} : {}),
    ...(colors7800.some((color) => color !== null) ? {colors7800} : {}),
    ...(fixedColors7800.length ? {fixedColors7800} : {}),
    ...(scrolls ? {scrollWindow: windowRows * lpr} : {}),
    ...(start ? {scrollStart: start * lpr} : {}),
    // (The scroll and window blocks naming it count its rows, two lines each, as they did.)
    ...(lpr === 2 ? {scrollRowLines: 2} : {}),
    card2600: original,
  };
  return {picture, card: pictureCard};
};

/**
 * The title graphics of the second console as pictures: every 48x1, 48x2 and 96x2 card of the pages made into a picture and a Picture
 * card (see above).
 * @param {object} config The project's configuration (the default palette group of the title, titlePalettes7800).
 * @param {object} title The title screen storage's value.
 * @param {object} picturesData The pictures storage's value ({pictures}).
 * @return {?{title: object, pictures: object}} The values to store, or null when no card is to be made into a picture.
 */
export const titleKernelImagesToPictures7800 = (config, title, picturesData) => {
  const screens = title && Array.isArray(title.screens) ? title.screens : [];
  const pictures = picturesData && Array.isArray(picturesData.pictures) ? picturesData.pictures.slice() : [];
  const hasPicture = (id) => pictures.some((picture) => picture && String(picture.id) === String(id));
  const lost = (card) => !!card && card.type === TITLE_PICTURE_CARD && isKernelImage(card.card2600) && !hasPicture(card.pictureId);
  if (!screens.some((screen) => (screen.cards || []).some((card) => isKernelImage(card) || lost(card)))) return null;
  let nextId = Math.max(0, ...pictures.map((picture) => Number(picture && picture.id) || 0)) + 1;
  const palettes = backgroundPalettes7800Of(config, title);
  const defaultGroup = Number(config && config.titlePalettes7800) === 0 ? 0 : 4;
  const nextScreens = screens.map((screen) => {
    let y = 0;
    const cards = (screen.cards || []).map((card) => {
      const top = y;
      y += linesOf(card);
      if (lost(card)) {
        const original = {...card.card2600};
        const group = original.paletteGroup7800 === 0 || original.paletteGroup7800 === 4 ? original.paletteGroup7800 : defaultGroup;
        const id = hasPicture(card.pictureId) || card.pictureId === undefined || card.pictureId === '' ? nextId++ : card.pictureId;
        nextId = Math.max(nextId, (Number(id) || 0) + 1);
        const made = cardToPicture(screen, original, id, top, group, palettes.slice(group, group + 4).flat());
        pictures.push(made.picture);
        return {...made.card, ...card, pictureId: id};
      }
      if (!isKernelImage(card)) return card;
      const group = card.paletteGroup7800 === 0 || card.paletteGroup7800 === 4 ? card.paletteGroup7800 : defaultGroup;
      // (The picture it had before, when it is still there; else a new one.)
      const at = card.picture7800Id !== undefined ? pictures.findIndex((picture) => picture && String(picture.id) === String(card.picture7800Id)) : -1;
      const id = at === -1 ? nextId++ : pictures[at].id;
      const original = {...card};
      delete original.picture7800Id;
      const made = cardToPicture(screen, original, id, top, group, palettes.slice(group, group + 4).flat());
      if (at === -1) pictures.push(made.picture);
      else pictures[at] = {...pictures[at], ...made.picture, name: pictures[at].name || made.picture.name};
      return made.card;
    });
    return {...screen, cards};
  });
  return {title: {...title, screens: nextScreens}, pictures: {...(picturesData || {}), pictures}};
};

/**
 * Back on the 2600: each Picture card made from a title graphic made into that graphic again, with its picture's id.
 * @param {object} title The title screen storage's value.
 * @return {?object} The title to store, or null when there is none to change.
 */
export const titlePicturesToKernelImages = (title) => {
  const screens = title && Array.isArray(title.screens) ? title.screens : [];
  const made = (card) => !!card && card.type === TITLE_PICTURE_CARD && isKernelImage(card.card2600);
  if (!screens.some((screen) => (screen.cards || []).some(made))) return null;
  const back = (card) => {
    const original = {...card.card2600, id: card.id, picture7800Id: card.pictureId};
    delete original.hidden;
    return card.hidden ? {...original, hidden: true} : original;
  };
  return {...title, screens: screens.map((screen) => ({...screen, cards: (screen.cards || []).map((card) => (made(card) ? back(card) : card))}))};
};
