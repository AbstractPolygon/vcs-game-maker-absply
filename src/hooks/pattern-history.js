'use strict';

import {ref} from '@vue/composition-api';
import {noteEdit} from './reorder-history';
import {newestSteps} from './undo-limit';
import {watchDeep} from './watch-deep';

// Undo and redo for the Music tab's pattern editor (see MusicEditor.vue): one pair of stacks for each pattern, holding JSON snapshots of the
// fields an edit of a pattern changes (never its id). A pattern is named by its song and its id, since pattern ids are numbered within a song;
// the song by a number given to its object, not its id: the songs are numbered by their place, so a song deleted would hand its history to
// the next one. (A song read again from storage, as after an Undo of a deleted song, starts with no history.)
const PATTERN_HISTORY_KEYS = ['name', 'tempo', 'useOwnTempo', 'stepCount', 'tracks'];
const snapshotPattern = (pattern) => JSON.stringify(PATTERN_HISTORY_KEYS.reduce((acc, key) => {
  acc[key] = pattern[key]; return acc;
}, {}));
const songNumbers = new WeakMap();
let lastSongNumber = 0;
const songNumber = (song) => {
  if (!songNumbers.has(song)) songNumbers.set(song, ++lastSongNumber);
  return songNumbers.get(song);
};
const patternKey = (song, pattern) => `${songNumber(song)}:${pattern.id}`;
// Edits that come quickly (a drag, typing a name) are one step: the snapshot is taken after a pause this long.
const SETTLE_MS = 500;

/**
 * The pattern history of the songs.
 * @param {function(): !Array<!Object>} songsOf The songs (read again each time).
 * @return {{canUndo: function(!Object, !Object): boolean, canRedo: function(!Object, !Object): boolean,
 *     undo: function(!Object, !Object): boolean, redo: function(!Object, !Object): boolean}} undo and redo return whether a step was applied.
 */
export const usePatternHistory = (songsOf) => {
  const undoStacks = ref({});
  const redoStacks = ref({});
  // The last snapshot of each pattern (bookkeeping only, not reactive): an edit is a pattern whose snapshot differs from it.
  const lastSnapshots = {};
  const takeAllSnapshots = () => songsOf().forEach((song) => song.patterns.forEach((pattern) => {
    lastSnapshots[patternKey(song, pattern)] = snapshotPattern(pattern);
  }));
  // (Taken now: the watcher sees a change only after it is made, so the first edit of a pattern would have nothing to go back to.)
  takeAllSnapshots();

  // The songs and patterns there are: a change in these (a song deleted, moved or added) is not an edit of a pattern, even when a pattern now
  // has the number another had (the cards are numbered by their place).
  const songsShape = () => songsOf().map((song) => `${song.id}:${song.patterns.map((pattern) => pattern.id).join(',')}`).join('|');
  let lastSongsShape = songsShape();
  let settleTimer = null;
  watchDeep(songsOf, () => {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      const shape = songsShape();
      if (shape !== lastSongsShape) {
        lastSongsShape = shape;
        takeAllSnapshots();
        return;
      }
      songsOf().forEach((song) => song.patterns.forEach((pattern) => {
        const key = patternKey(song, pattern);
        const snapshot = snapshotPattern(pattern);
        const last = lastSnapshots[key];
        if (last !== undefined && last !== snapshot) {
          noteEdit();
          undoStacks.value = {...undoStacks.value, [key]: newestSteps([...(undoStacks.value[key] || []), last])};
          // (A new edit ends the redo history.)
          if ((redoStacks.value[key] || []).length) redoStacks.value = {...redoStacks.value, [key]: []};
        }
        lastSnapshots[key] = snapshot;
      }));
    }, SETTLE_MS);
  });

  // Moves the newest step of one stack onto the other, and puts the pattern back as it was then.
  const step = (from, to, song, pattern) => {
    if (!song || !pattern) return false;
    const key = patternKey(song, pattern);
    const stack = from.value[key] || [];
    if (!stack.length) return false;
    to.value = {...to.value, [key]: newestSteps([...(to.value[key] || []), snapshotPattern(pattern)])};
    from.value = {...from.value, [key]: stack.slice(0, -1)};
    const snapshot = stack[stack.length - 1];
    const data = JSON.parse(snapshot);
    PATTERN_HISTORY_KEYS.forEach((name) => {
      pattern[name] = data[name];
    });
    // (Recorded here, so the watcher does not take the restore for a new edit.)
    lastSnapshots[key] = snapshot;
    return true;
  };

  return {
    canUndo: (song, pattern) => !!(song && pattern && (undoStacks.value[patternKey(song, pattern)] || []).length),
    canRedo: (song, pattern) => !!(song && pattern && (redoStacks.value[patternKey(song, pattern)] || []).length),
    undo: (song, pattern) => step(undoStacks, redoStacks, song, pattern),
    redo: (song, pattern) => step(redoStacks, undoStacks, song, pattern),
  };
};
