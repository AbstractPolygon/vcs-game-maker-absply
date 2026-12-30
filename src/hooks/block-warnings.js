// The warning icons the Blocks tab puts on blocks the build would stop at (asked 2026-12-29: "do 1,2,3,4,8", 8: "warning icons on blocks").
//
// - A block the second console's build does not have (generators/b7800.js supports7800) is marked as soon as it is on the canvas: see
//   showBlockWarnings in components/BlocklyComponent.vue, run after every change.
// - Any other block the build stops at (a pool sprite where the second console has none, a picture deleted from the Pictures tab, ...) is
//   marked when the code is made (a build, or the Generated tab) and stops there: the generators put the block's id on the error
//   (blockToCode in generators/bbasic.js and generators/b7800.js), and hooks/rom.js hands it here. Copies of blocks the build makes (the
//   Sprite pool's, the scenes') carry the id of the block they copy, with a space and a number after it (see copyIdOf).
// The marks of the last time the code was made stay until the code is made again, or the block is changed.
import Vue from 'vue';
import VueCompositionApi, {ref} from '@vue/composition-api';

// (Used before any other file sets it up: utils/sprite-pool.js imports this, and hooks/rom.js imports that first.)
Vue.use(VueCompositionApi);

const buildWarnings = ref(new Map());
export const useBuildWarnings = () => buildWarnings;

// The id a copy of a block takes (utils/sprite-pool.js, utils/scene.js): the block's id, a space and a number (no id Blockly makes has a
// space), so the copy's error finds the block on the canvas.
let copies = 0;
export const copyIdOf = (id) => `${String(id).split(' ')[0]} ${copies += 1}`;
const blockIdOf = (id) => String(id).split(' ')[0];
// The blocks of a copy (an element of a workspace's DOM, cloned) take ids of copies; with dropOthers, anything else in it that has an id
// (a variable field) loses it.
export const giveCopyIds = (root, dropOthers) => [root, ...root.querySelectorAll('[id]')].forEach((element) => {
  if (!element.getAttribute('id')) return;
  if (element.localName === 'block' || element.localName === 'shadow') element.setAttribute('id', copyIdOf(element.getAttribute('id')));
  else if (dropOthers) element.removeAttribute('id');
});

// The text of an error about a block: without the block's text the generators put at its start ("set Player 0 x to": ...), its first letter
// a capital.
const warningTextOf = (error) => {
  const text = String((error && error.message) || error).replace(/^"[^"]*":\s*/, '');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// The code was made: no block stopped it.
export const clearBuildWarnings = () => {
  if (buildWarnings.value.size) buildWarnings.value = new Map();
};
// Making the code stopped at an error: the blocks it names get its text (and no others keep theirs).
export const recordBuildError = (error) => {
  const ids = [...(error && error.blockIds ? error.blockIds : []), ...(error && error.blockId ? [error.blockId] : [])];
  const marks = new Map();
  ids.forEach((id) => marks.set(blockIdOf(id), warningTextOf(error)));
  buildWarnings.value = marks;
};
// A block that was changed loses its mark (the change may have put it right; the next build says).
export const forgetBuildWarning = (id) => {
  if (!buildWarnings.value.has(id)) return;
  const marks = new Map(buildWarnings.value);
  marks.delete(id);
  buildWarnings.value = marks;
};
