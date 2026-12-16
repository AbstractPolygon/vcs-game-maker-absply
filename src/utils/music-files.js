// The Music tab's .vcsmus files (a song, a pattern, every song as a bank; see views/MusicEditor.vue): what the export and import
// handlers share. A file holds the song or pattern without its id, the app's version, and the Sound tab instruments it plays (matched by
// name on import, see importSoundEffects in the view).
import {saveAs} from 'file-saver';

import {appVersionField} from './app-version';
import {getDateInfix} from './date';
import {openFileDialog} from './file';

/**
 * The instruments (Sound tab ids, as strings) the patterns' rows play.
 * @param {!Array<!Object>} patterns
 * @return {!Set<string>}
 */
export const soundEffectIdsUsedBy = (patterns) => {
  const ids = new Set();
  (patterns || []).forEach((pattern) => (pattern.tracks || []).forEach((track) => {
    if (track.soundEffectId != null) ids.add(String(track.soundEffectId));
  }));
  return ids;
};

/**
 * Points the rows of imported patterns at this project's instruments: idMap is the file's id -> this project's id (importSoundEffects).
 * A row whose instrument the file did not bring is cleared (null, no selection) rather than left on whatever instrument has that number
 * here, which would show the wrong one.
 * @param {!Array<!Object>} patterns
 * @param {!Object<string, number>} idMap
 */
export const remapTrackInstruments = (patterns, idMap) => {
  (patterns || []).forEach((pattern) => (pattern.tracks || []).forEach((track) => {
    if (track.soundEffectId != null) track.soundEffectId = idMap[track.soundEffectId] != null ? idMap[track.soundEffectId] : null;
  }));
};

/**
 * A name made safe for a file name (letters and digits, the rest an underscore).
 * @param {?string} name
 * @param {string} fallback The name when it has none.
 * @return {string}
 */
export const fileSafeName = (name, fallback) => (name || fallback).replace(/[^A-Za-z0-9]+/g, '_');

/**
 * Saves data (with the app's version) as a .vcsmus file named prefix-date.vcsmus.
 * @param {!Object} data
 * @param {string} prefix
 */
export const saveMusicFile = (data, prefix) => {
  const blob = new Blob([JSON.stringify({...appVersionField(), ...data}, null, 2)], {type: 'application/json'});
  saveAs(blob, `${prefix}-${getDateInfix()}.vcsmus`);
};

/**
 * Asks for a .vcsmus file and reads it: the promise of its parsed contents, without the app's version.
 * @param {function(?Object): boolean} isValid Whether the contents are what the import wants.
 * @param {string} invalidMessage The error when they are not.
 * @return {!Promise<!Object>}
 */
export const readMusicFile = (isValid, invalidMessage) => openFileDialog('.vcsmus,.json')
    .then((file) => file.text())
    .then((text) => {
      const parsed = JSON.parse(text);
      if (!parsed || !isValid(parsed)) throw new Error(invalidMessage);
      // eslint-disable-next-line no-unused-vars
      const {'app-version': appVersion, ...data} = parsed;
      return data;
    });
