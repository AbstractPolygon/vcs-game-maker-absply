import {getCanonicalNoteRows, RAW_FREQUENCY_ROWS, voiceNoteRows} from './music-notes';

// The rows of the Music tab's piano roll (views/MusicEditor.vue) and its fixed sizes.

// The only row an untunable instrument has (utils/music-notes.js): no pitch, a hit a note.
const HIT_ROW = [{midi: 'hit', label: 'Hit'}];
// Below the Hit row: a row for each frequency (RAW_FREQUENCY_ROWS), for a sound type with no in-tune notes.
const FREQUENCY_ROWS = RAW_FREQUENCY_ROWS;

// Every row of the piano roll (the rows drawn are taken from it, and the Move tool's drag finds a row by index). The pitched rows depend
// on the kernel (getCanonicalNoteRows), so they are read when needed and kept only while they are the same.
let sharedNoteRowsCache = {source: null, rows: [...HIT_ROW, ...FREQUENCY_ROWS]};
// The rows of a voice instrument (voiceNoteRows) are among them while the project has one (the editor sets it: setVoiceRowsWanted).
let voiceRowsWanted = false;
export const setVoiceRowsWanted = (wanted) => {
  voiceRowsWanted = wanted;
};
export const currentSharedNoteRows = () => {
  const canonical = getCanonicalNoteRows();
  const key = voiceRowsWanted ? 'voice' : '';
  if (sharedNoteRowsCache.source !== canonical || sharedNoteRowsCache.key !== key) {
    let source = canonical;
    if (voiceRowsWanted) {
      const have = new Set(canonical.map((row) => row.midi));
      source = [...canonical, ...voiceNoteRows().filter((row) => !have.has(row.midi))].sort((a, b) => b.midi - a.midi);
    }
    sharedNoteRowsCache = {source: canonical, key, rows: [...source, ...HIT_ROW, ...FREQUENCY_ROWS]};
  }
  return sharedNoteRowsCache.rows;
};

// A row's height (.piano-roll-cell's CSS height): the Move tool turns a drag's pixels into rows with it.
export const PIANO_ROLL_ROW_HEIGHT_PX = 20;

// A step's width at 100% zoom (the piano roll zooms only across: pianoRollZoom times this).
export const PIANO_ROLL_CELL_WIDTH_BASE = 28;
// The row labels' column (.piano-roll-label-spacer and .piano-roll-label's flex-basis), which does not zoom: taken off before the
// steps share the width (handleFitZoom). Room past the widest label ("C#4/Db4", about 50px): a wider label grew its row's column and
// put the rows out of line.
export const PIANO_ROLL_LABEL_WIDTH = 58;

// The piano roll opens with middle C (C4, or the shown row nearest to it) in the middle of its view (it opened at its top row, B8, far
// above the notes of most songs).
const MIDDLE_C = 60;
export const middleCRowIndex = (rows) => {
  let nearest = -1;
  let nearestDistance = Infinity;
  rows.forEach((row, index) => {
    if (typeof row.midi !== 'number') return;
    const distance = Math.abs(row.midi - MIDDLE_C);
    if (distance < nearestDistance) {
      nearest = index;
      nearestDistance = distance;
    }
  });
  return Math.max(0, nearest);
};
// The piano roll draws the rows in its view and this many above and below (the rest are space of the same height): a pattern of 64 steps
// has over a hundred rows, 6500 cells, and drawing them all made the Pattern Editor slow to open and every redraw slow. The rows drawn
// change when the view is scrolled past them.
export const ROLL_EXTRA_ROWS = 16;
