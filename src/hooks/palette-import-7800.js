'use strict';

// The question an image import of a second console project asks when a graphic's colors are in no palette (utils/palette-import-7800.js;
// asked 2026-12-28: ask on each import), shown by components/PaletteImportDialog7800.vue in App.vue, and the Undo step of an import that
// changes palettes and graphics together.
import Vue from 'vue';
import {reactive} from '@vue/composition-api';
import {useConfigurationStorage} from './project';
import {recordReorder} from './reorder-history';
import {fitImportPalettes7800} from '../utils/palette-import-7800';

export const paletteImportQuestion7800 = reactive({open: false, request: null});
let pending = null;

// Asks about one graphic (the request of fitImportPalettes7800's ask); the answer comes from answerPaletteImport7800.
const askPaletteImport7800 = (request) => new Promise((resolve, reject) => {
  pending = {resolve, reject};
  paletteImportQuestion7800.request = request;
  paletteImportQuestion7800.open = true;
});

// The dialog's answer: {action: 'nearest' | 'nearest-all' | 'overwrite', palette}, or null to stop the import.
export const answerPaletteImport7800 = (answer) => {
  const waiting = pending;
  pending = null;
  paletteImportQuestion7800.open = false;
  paletteImportQuestion7800.request = null;
  if (!waiting) return;
  if (answer) waiting.resolve(answer);
  else waiting.reject(new Error('import stopped'));
};

/**
 * Fits an import's graphics into palettes, asking about the ones whose colors no palette holds (fitImportPalettes7800).
 * @param {!Array<!Object>} graphics the graphics (fitImportPalettes7800).
 * @param {!Array<!Array<number>>} palettes the 8 palettes they are drawn in.
 * @param {?number} seeThrough the color see-through in an image without see-through pixels (importSeeThrough7800).
 * @return {Promise<?Object>} its result, or null when the user stopped the import.
 */
export const fitImportPalettesAsking7800 = async (graphics, palettes, seeThrough = null) => {
  try {
    return await fitImportPalettes7800(graphics, palettes, askPaletteImport7800, seeThrough);
  } catch (err) {
    if (err && err.message === 'import stopped') return null;
    throw err;
  }
};

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

/**
 * An import's change, one Undo step: what change() does to the targets' fields, and the palettes put in.
 * @param {{palettes: ?Array<Array<number>>, owner: ?Object, targets: !Array<{owner: !Object, fields: !Array<string>}>, change: function(),
 *   afterChange: function()}} options palettes: the 8 palettes to put in (null: none changed); owner: what keeps them (the title screen's
 *   palettes7800), null for the project's (the configuration); targets: the objects and fields change() may touch; afterChange: saves and
 *   redraws (after the change and after its Undo and Redo).
 */
export const recordImportChange7800 = ({palettes = null, owner = null, targets = [], change, afterChange = () => {}}) => {
  const configRef = useConfigurationStorage();
  const all = palettes && owner ? [...targets, {owner, fields: ['palettes7800']}] : targets;
  const snapshot = () => all.map((target) => target.fields.map((field) => (field in target.owner ? {has: true, value: clone(target.owner[field])} : {has: false})));
  const putConfig = (value) => {
    const now = {...(configRef.value || {})};
    if (value === undefined) delete now.palettes7800;
    else now.palettes7800 = clone(value);
    configRef.value = now;
  };
  const configBefore = clone((configRef.value || {}).palettes7800);
  const before = snapshot();
  change();
  if (palettes && owner) Vue.set(owner, 'palettes7800', clone(palettes));
  const after = snapshot();
  // (Saved before the configuration changes: a tab can read its storage again on that change.)
  afterChange();
  if (palettes && !owner) putConfig(palettes);
  const configAfter = clone((configRef.value || {}).palettes7800);
  const restore = (state, config) => {
    all.forEach((target, i) => target.fields.forEach((field, j) => {
      const saved = state[i][j];
      if (saved.has) Vue.set(target.owner, field, clone(saved.value));
      else Vue.delete(target.owner, field);
    }));
    afterChange();
    if (palettes && !owner) putConfig(config);
  };
  recordReorder({
    undo: () => restore(before, configBefore),
    redo: () => restore(after, configAfter),
    isCurrent: () => JSON.stringify(snapshot()) === JSON.stringify(after) &&
      JSON.stringify((configRef.value || {}).palettes7800) === JSON.stringify(configAfter),
  });
};
