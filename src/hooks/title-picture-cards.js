import Vue from 'vue';
import {usePicturesStorage} from './project';
import {FORMATS_7800, paletteOf, shownColor} from '../utils/sprite-7800';
import {pictureFrames7800, processPicturesStorageDefaults} from '../utils/pictures-7800';
import {titlePictureCardColor} from '../blocks/titlescreen';
import {recordFieldsChange} from '../utils/row-color-history';
import {colorByteToCss} from '../utils/palette';
import {CLOCK_ASPECT} from '../utils/pixel-aspect';

// The Title tab's Picture cards (second console: views/TitleScreenEditor.vue): the picture picked, its preview, the note under it and
// the colors the card sets.

export const PICTURE_ROW_LINES_ITEMS = [{text: 'Lines', value: 1}, {text: 'Rows of 2 lines', value: 2}];
export const PICTURE_PLACE_ITEMS = [{text: 'At X and Y', value: false}, {text: 'In the page\'s order', value: true}];
export const PICTURE_BOX_ITEMS = [{text: 'None', value: 'off'}, {text: 'Behind the picture', value: 'fit'}, {text: 'Across the screen', value: 'full'}];

/**
 * The Picture cards' parts for the editor's template.
 * @param {Object} editor handleChildChange (after a change), titlePalettesShown (a computed: the title's palettes), pageColorOf(screen)
 *   (the page's color), previewWidth() (the preview's width in the page, in pixels: the screen's 160 at the tab's zoom).
 * @return {Object} pictureList and the functions the template uses.
 */
export function useTitlePictureCards({handleChildChange, titlePalettesShown, pageColorOf, previewWidth}) {
  // A Picture card (second console): the pictures of the Pictures tab, its preview (the screen's width in the page's color, the picture's
  // first frame at its x in the title's palettes: the colors the title shows it in) and the note under it.
  const picturesStorage = usePicturesStorage();
  const pictureList = () => processPicturesStorageDefaults(picturesStorage).pictures;
  const pictureCardOptions = () => {
    const pictures = pictureList();
    return pictures.length ? pictures.map((picture) => ({text: `${picture.name || `Picture ${picture.id}`} (ID:${picture.id})`, value: picture.id})) :
      [{text: 'No pictures on the Pictures tab', value: ''}];
  };
  const pictureOfCard = (card) => pictureList().find((picture) => String(picture.id) === String(card.pictureId)) || null;
  const handlePictureCardChange = (card, field, value) => {
    recordFieldsChange([{owner: card, fields: [field]}], () => Vue.set(card, field, value), {afterChange: handleChildChange});
    handleChildChange();
  };
  const previewCache = new WeakMap();
  const pictureCardPreview = (screen, card) => {
    const picture = pictureOfCard(card);
    if (!picture) return null;
    const format = FORMATS_7800[picture.format7800] ? picture.format7800 : '160A';
    if (FORMATS_7800[format].screen !== '160A') return null;
    const pixels = pictureFrames7800(picture)[0].pixels;
    const palette = paletteOf(picture, format);
    const x0 = Math.max(0, Math.min(159, Math.round(Number(card.x)) || 0));
    const palettes = titlePalettesShown.value;
    const boxMode = card.boxMode || 'off';
    const boxColor = card.background === undefined || card.background === null ? pageColorOf(screen) : card.background;
    const key = JSON.stringify([format, palette, x0, pageColorOf(screen), palettes, boxMode, boxColor, card.colors7800 || null]);
    const cached = previewCache.get(pixels);
    let url = cached && cached.key === key ? cached.url : null;
    if (!url) {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = Math.max(1, pixels.length);
      const context = canvas.getContext('2d');
      context.fillStyle = colorByteToCss(pageColorOf(screen));
      context.fillRect(0, 0, canvas.width, canvas.height);
      if (boxMode !== 'off') {
        const width = Math.max(1, ...pixels.map((row) => (row || []).length));
        context.fillStyle = colorByteToCss(boxColor);
        // (Across the screen: columns 16 to 143, as the build draws it.)
        if (boxMode === 'full') context.fillRect(16, 0, 128, canvas.height);
        else context.fillRect(x0, 0, Math.min(width, 160 - x0), canvas.height);
      }
      pixels.forEach((row, y) => (row || []).forEach((_, x) => {
        const shown = shownColor(format, palette, row, x);
        if (!shown || !shown.color || x0 + x > 159) return;
        const set = titlePictureCardColor(card, (shown.palette - (palette & 4)) * 3 + shown.color - 1);
        context.fillStyle = colorByteToCss(set !== null ? set : palettes[shown.palette][shown.color - 1]);
        context.fillRect(x0 + x, y, 1, 1);
      }));
      url = canvas.toDataURL();
      previewCache.set(pixels, {key, url});
    }
    return {url, style: {width: `${previewWidth()}px`, maxWidth: '100%',
      aspectRatio: `${160 * CLOCK_ASPECT} / ${Math.max(1, pixels.length)}`}};
  };
  const pictureCardHint = (card) => {
    const picture = pictureOfCard(card);
    if (!picture) return 'Pick a picture of the Pictures tab (draw one there first).';
    if (FORMATS_7800[picture.format7800] && FORMATS_7800[picture.format7800].screen !== '160A') {
      return `"${picture.name}" is in ${picture.format7800}: the title is drawn in 160 pixels, so the build leaves it out.`;
    }
    return 'Edit it on the Pictures tab.';
  };
  const pictureCardRows = (card) => {
    const picture = pictureOfCard(card);
    return picture ? pictureFrames7800(picture)[0].pixels.length : 0;
  };
  const pictureCardScrolls = (card) => {
    const windowRows = Number(card.scrollWindow) || 0;
    return windowRows > 0 && windowRows < pictureCardRows(card);
  };
  // The palette colors (0 to 11 of its group) the picture of a card shows, and their colors on the card.
  const pictureCardGroup = (card) => {
    const picture = pictureOfCard(card);
    return picture ? paletteOf(picture, FORMATS_7800[picture.format7800] ? picture.format7800 : '160A') & 4 : 0;
  };
  const pictureCardSlots = (card) => {
    const picture = pictureOfCard(card);
    if (!picture) return [];
    const format = FORMATS_7800[picture.format7800] ? picture.format7800 : '160A';
    if (FORMATS_7800[format].screen !== '160A') return [];
    const palette = paletteOf(picture, format);
    const used = new Set();
    pictureFrames7800(picture).forEach((frame) => (frame.pixels || []).forEach((row) => (row || []).forEach((_, x) => {
      const shown = shownColor(format, palette, row, x);
      if (shown && shown.color) used.add((shown.palette - (palette & 4)) * 3 + shown.color - 1);
    })));
    return [...used].sort((a, b) => a - b);
  };
  const pictureCardColorAt = (card, n) => titlePictureCardColor(card, n);
  const pictureCardTitleColorCss = (card, n) => {
    const group = pictureCardGroup(card);
    return colorByteToCss(titlePalettesShown.value[group + Math.floor(n / 3)][n % 3]);
  };
  const handlePictureCardColor = (card, n, byte) => {
    const next = Array.from({length: 12}, (_, i) => titlePictureCardColor(card, i));
    next[n] = byte === null || byte === undefined ? null : byte;
    handlePictureCardChange(card, 'colors7800', next.some((color) => color !== null) ? next : null);
  };

  return {pictureList, pictureCardOptions, handlePictureCardChange, pictureCardPreview, pictureCardHint, pictureCardRows, pictureCardScrolls,
    pictureCardGroup, pictureCardSlots, pictureCardColorAt, pictureCardTitleColorCss, handlePictureCardColor};
}
