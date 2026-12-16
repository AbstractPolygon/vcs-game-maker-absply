'use strict';

import Vue from 'vue';
import {computed, ref} from '@vue/composition-api';
import {DEFAULT_PATTERN_STEPS, LENGTH_UNITS_PER_STEP, patternSongSteps, songClips} from '../blocks/music';
import {channelOptions} from '../blocks/sound';
import {usePlaybackStatusState} from './music-editor-state';
import {recordReorder, tryRedoReorder, tryUndoReorder} from './reorder-history';

// The Music tab's Sequencer, the playlist (see MusicEditor.vue and MUSIC-SEQUENCER-PLAN.md): one lane per channel the kernel has (the choices
// of the Channel dropdown), the song's clips on them from their start step (steps of the song's tempo), as wide as they play (a pattern with
// a tempo of the pattern is wider or narrower). A song made before the playlist shows its sequence as clips on lane 0, one after the other;
// its first change here stores them as the song's clips (song.clips), which the ROM then plays (see resolveProjectMusic). A clip's ID is its
// place in the song's clips (1 = first), as the sequence chips' were, for the "When sequence chip ... has finished playing" blocks.
const PLAYLIST_STEP_PX = 10;
const MAX_CLIP_REPEATS = 16;
const SEQUENCER_ZOOM_KEY = 'vcs-game-maker.sequencerZoom';
const PLAYLIST_LABEL_PX = 84;
const PLAYLIST_MIN_STEPS = 256;
const PLAYLIST_ROOM_STEPS = 64;
const PLAYLIST_RULER_MIN_PX = 4096;
const PLAYLIST_ROW_PX = 20;
const PLAYLIST_NOTES_MIN_PX = 40;
const PLAYLIST_LANE_MAX_PX = 200;
const PLAYLIST_LANE_HEIGHT_KEY = 'vcs-game-maker.sequencerLaneHeight';
const PLAYLIST_TALL_HEIGHT_KEY = 'vcs-game-maker.sequencerTallHeight';
const PLAYLIST_NOTE_TOP_PX = 15;
const MAX_CLIP_NOTE_BARS = 1500;

const playlistLanes = () => channelOptions().map(([text, value]) => ({text, value: Number(value)}));
const findPattern = (song, patternId) => (song.patterns || []).find(({id}) => `${id}` === `${patternId}`);
const clipPatternSteps = (song, patternId) => patternSongSteps(song, findPattern(song, patternId));
// A channel or lane the kernel does not have (2 or 3 stored under DPC+, then the project made PXE, which has channels 0 and 1) is shown as
// channel 0, where the build plays it; the stored value is kept (see storeClips, and a row's Channel select), so it is back under DPC+.
export const shownLane = (lane) => (playlistLanes().some(({value}) => value === Number(lane)) ? Number(lane) : 0);
const playlistClips = (song) => songClips(song).map((clip, index) => ({...clip, lane: shownLane(clip.lane), storedLane: clip.lane, index}));
// (How long a clip plays: its whole plays, or its length when it is cut short, see clipParts.)
const clipSteps = (song, clip) => {
  const whole = clipPatternSteps(song, clip.patternId) * clip.count;
  return clip.length > 0 ? Math.min(clip.length, whole) : whole;
};
const clipEnd = (song, clip) => clip.start + clipSteps(song, clip);
const clipOverlaps = (song, clips, clip) => clips.some((other) => other.index !== clip.index && other.lane === clip.lane &&
  other.start < clipEnd(song, clip) && clip.start < clipEnd(song, other));
const clampLaneHeight = (value) => (Number.isFinite(value) ? Math.round(Math.min(PLAYLIST_LANE_MAX_PX, Math.max(PLAYLIST_ROW_PX, value))) : null);

/**
 * The Sequencer of the Music tab.
 * @param {!Object} options clampZoom (the zoom range, the piano roll's), playheadIndex (the place among the song's clips of the clip
 *     playing, or null), playSong(song, clipIndex), sequenceColor(patternId), editPattern(song, pattern) (shows a pattern in the Pattern
 *     Editor) and changed() (after the song's clips change).
 * @return {!Object} What the template uses, and placeSequencerPlayhead for the playback.
 */
export const useMusicPlaylist = ({clampZoom, playheadIndex, playSong, sequenceColor, editPattern, changed}) => {
  const {playingSongIdRef: playingSongId} = usePlaybackStatusState();
  // A clip as it is being dragged (moved or made to repeat more or fewer times), shown where it would go.
  const playlistDrag = ref(null);
  const shownClip = (song, clip) => {
    const drag = playlistDrag.value;
    return drag && drag.songId === song.id && drag.index === clip.index ? {...clip, start: drag.start, lane: drag.lane, count: drag.count, length: drag.length} : clip;
  };
  const clipsOnLane = (song, lane) => playlistClips(song).map((clip) => shownClip(song, clip)).filter((clip) => clip.lane === lane);
  // The toolbar's zoom (25% to 1600% of 10px a step, a page setting kept as the piano roll's is), its snap (a dragged clip starts on a
  // slice of a step, the slices per step beside it; off: anywhere, to the 1/32 step of a note's length) and Undo and Redo (the clips'
  // changes are kept with the moves and deletes of songs, see storeClips).
  const sequencerZoomStored = ref(clampZoom(parseFloat(localStorage.getItem(SEQUENCER_ZOOM_KEY))));
  const sequencerZoom = computed({
    get: () => sequencerZoomStored.value,
    set: (value) => {
      sequencerZoomStored.value = clampZoom(value);
      localStorage.setItem(SEQUENCER_ZOOM_KEY, `${sequencerZoomStored.value}`);
    },
  });
  const playlistStepPx = () => PLAYLIST_STEP_PX * sequencerZoom.value;
  const stepSequencerZoom = (direction) => {
    sequencerZoom.value = direction > 0 ? sequencerZoom.value * 1.25 : sequencerZoom.value / 1.25;
  };
  // (Fit: the song's clips, to the end of the last one, fill the width the lanes have beside their labels.)
  const handleFitSequencerZoom = (song) => {
    const el = document.querySelector(`[data-song-id="${song.id}"] .playlist-scroll`);
    const steps = Math.max(16, ...playlistClips(song).map((clip) => clipEnd(song, clip)));
    if (!el) return;
    sequencerZoom.value = Math.max(1, el.clientWidth - PLAYLIST_LABEL_PX - 8) / (steps * PLAYLIST_STEP_PX);
  };
  const sequencerSnapEnabled = ref(true);
  const sequencerSubdivision = ref(1);
  const snapClipStart = (start) => {
    const slices = sequencerSnapEnabled.value ? Number(sequencerSubdivision.value) || 1 : LENGTH_UNITS_PER_STEP;
    return Math.max(0, Math.round(start * slices) / slices);
  };
  // The Sequencer's playhead: a line across the ruler and the lanes where the song is (see getSongPlaybackStep), on the song playing,
  // moved every frame by setting it on its elements (a Vue update would draw the whole grid again).
  const placeSequencerPlayhead = (step) => {
    document.querySelectorAll('.playlist-playhead').forEach((element) => {
      const shown = step !== null && playingSongId.value != null && `${playingSongId.value}` === element.getAttribute('data-playhead-song');
      element.style.display = shown ? 'block' : 'none';
      if (shown) element.style.transform = `translateX(${step * playlistStepPx() - 1}px)`;
    });
  };
  const handleSequencerUndo = () => tryUndoReorder();
  const handleSequencerRedo = () => tryRedoReorder();
  // How many steps the lanes show: the song and 64 steps past its last clip (room to drag clips along), at least 256; wider than the frame,
  // so the lanes scroll sideways with a scrollbar as the piano roll does (its grid goes on to the longest pattern length).
  const playlistSteps = (song) => Math.max(PLAYLIST_MIN_STEPS,
      Math.ceil((Math.max(0, ...playlistClips(song).map((clip) => clipEnd(song, clip))) + PLAYLIST_ROOM_STEPS) / 16) * 16);
  // (At least as wide as the song; wider to fill the frame, see .playlist-lane.)
  const playlistTrackStyle = (song) => ({minWidth: `${playlistSteps(song) * playlistStepPx()}px`});
  // The grid, as the piano roll's: a column a step (a ruler mark's steps when the steps are closer than 6px), a line at each, every other
  // column tinted. The ruler has a cell a column with its number centred (the piano roll's step header) when the cells are wide enough for
  // it, else a number every 16 steps (64 zoomed out further). Its cells go on past the song, as far as a wide frame shows (the ruler hides
  // what is past its end).
  const playlistMarkSteps = () => [1, 4, 16, 64].find((steps) => steps * playlistStepPx() >= 8) || 64;
  const playlistColumnSteps = () => (playlistStepPx() >= 6 ? 1 : playlistMarkSteps());
  const playlistLabelSteps = () => (16 * playlistStepPx() >= 28 ? 16 : 64);
  const playlistRulerMarks = (song) => {
    const every = playlistColumnSteps();
    const cellPx = every * playlistStepPx();
    const centred = cellPx >= 18;
    const count = Math.ceil(Math.max(playlistSteps(song) * playlistStepPx(), PLAYLIST_RULER_MIN_PX) / cellPx);
    return Array.from({length: count}, (_, i) => i * every).map((step) => ({
      step, left: `${step * playlistStepPx()}px`, width: `${cellPx}px`, centred, label: centred || step % playlistLabelSteps() === 0,
    }));
  };
  // The lanes' height: a row of the piano roll's (20px) collapsed. The drag handle under them sets every lane's (spread over the lanes, so
  // the area grows by the drag) and clears the flips; a double-click on a lane's label flips that lane: collapsed when the others are tall,
  // else tall (the last tall height the handle set, 64px before one). A lane 40px or taller shows its clips' notes. Page settings, kept as
  // the zoom is.
  const playlistLaneHeight = ref(clampLaneHeight(parseFloat(localStorage.getItem(PLAYLIST_LANE_HEIGHT_KEY))) || PLAYLIST_ROW_PX);
  const playlistTallHeight = ref(Math.max(PLAYLIST_NOTES_MIN_PX,
      clampLaneHeight(parseFloat(localStorage.getItem(PLAYLIST_TALL_HEIGHT_KEY))) || 64));
  const playlistFlippedLanes = ref([]);
  const playlistLaneHeightOf = (lane) => {
    if (!playlistFlippedLanes.value.includes(lane)) return playlistLaneHeight.value;
    return playlistLaneHeight.value >= PLAYLIST_NOTES_MIN_PX ? PLAYLIST_ROW_PX : playlistTallHeight.value;
  };
  const playlistNotesShown = (lane) => playlistLaneHeightOf(lane) >= PLAYLIST_NOTES_MIN_PX;
  const togglePlaylistLane = (lane) => {
    const flipped = playlistFlippedLanes.value;
    playlistFlippedLanes.value = flipped.includes(lane) ? flipped.filter((other) => other !== lane) : [...flipped, lane];
  };
  const startPlaylistResize = (event) => {
    const startY = event.clientY;
    const startHeight = playlistLaneHeight.value;
    const lanes = Math.max(1, playlistLanes().length);
    playlistFlippedLanes.value = [];
    const handleMove = (moveEvent) => {
      playlistLaneHeight.value = clampLaneHeight(startHeight + (moveEvent.clientY - startY) / lanes);
      if (playlistLaneHeight.value >= PLAYLIST_NOTES_MIN_PX) playlistTallHeight.value = playlistLaneHeight.value;
    };
    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      localStorage.setItem(PLAYLIST_LANE_HEIGHT_KEY, `${playlistLaneHeight.value}`);
      localStorage.setItem(PLAYLIST_TALL_HEIGHT_KEY, `${playlistTallHeight.value}`);
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  };
  // A clip's notes, as FL Studio's playlist shows them: a bar for each note of each repeat (every instrument row of the pattern), across at
  // its step and as long as it plays, up and down by its pitch between the pattern's lowest and highest, under the clip's name.
  const clipNoteBars = (song, clip) => {
    const pattern = findPattern(song, clip.patternId);
    if (!pattern) return [];
    const notes = (pattern.tracks || []).flatMap((track) => (track.notes || []).filter((note) => Number.isFinite(note.midi)));
    if (!notes.length) return [];
    const stepCount = pattern.stepCount || DEFAULT_PATTERN_STEPS;
    const unitPx = (clipPatternSteps(song, clip.patternId) / stepCount) * playlistStepPx() / LENGTH_UNITS_PER_STEP;
    const repeatUnits = stepCount * LENGTH_UNITS_PER_STEP;
    const lowest = Math.min(...notes.map((note) => note.midi));
    const highest = Math.max(...notes.map((note) => note.midi));
    const pitches = highest - lowest + 1;
    const area = Math.max(4, playlistLaneHeightOf(clip.lane) - PLAYLIST_NOTE_TOP_PX - 4);
    const barHeight = Math.max(1, Math.min(4, area / pitches));
    const rowPx = pitches > 1 ? (area - barHeight) / (pitches - 1) : 0;
    const bars = [];
    const endUnits = clipSteps(song, clip) / clipPatternSteps(song, clip.patternId) * repeatUnits;
    for (let repeat = 0; repeat < clip.count && bars.length < MAX_CLIP_NOTE_BARS; repeat++) {
      notes.filter((note) => repeat * repeatUnits + note.step < endUnits).forEach((note, i) => {
        bars.push({key: `${repeat}:${i}`, style: {
          left: `${(repeat * repeatUnits + note.step) * unitPx}px`,
          width: `${Math.max(1, note.length * unitPx - 1)}px`,
          top: `${PLAYLIST_NOTE_TOP_PX + (highest - note.midi) * rowPx}px`,
          height: `${barHeight}px`,
        }});
      });
    }
    return bars.slice(0, MAX_CLIP_NOTE_BARS);
  };
  const clipBlocked = (song, clip) => clipOverlaps(song, playlistClips(song).map((other) => shownClip(song, other)), clip);
  // The clip the song is playing (the one the playhead is in).
  const clipPlaying = (song, clip) => playingSongId.value === song.id && playheadIndex() === clip.index;
  const clipStyle = (song, clip) => ({
    left: `${clip.start * playlistStepPx()}px`,
    width: `${Math.max(0.25, clipSteps(song, clip)) * playlistStepPx()}px`,
    background: sequenceColor(clip.patternId),
  });
  // The song's clips stored (and the change kept for Undo and Redo).
  const storeClips = (song, clips) => {
    const before = JSON.stringify(song.clips && song.clips.length ? song.clips : []);
    const after = clips.map(({lane, storedLane, patternId, start, count, length}, i) => ({id: i + 1,
      lane: storedLane !== undefined && shownLane(storedLane) === lane ? storedLane : lane, patternId, start, count, ...(length > 0 ? {length} : {})}));
    const restore = (json) => {
      Vue.set(song, 'clips', JSON.parse(json));
      changed();
    };
    restore(JSON.stringify(after));
    const afterJson = JSON.stringify(after);
    recordReorder({undo: () => restore(before), redo: () => restore(afterJson), isCurrent: () => JSON.stringify(song.clips) === afterJson});
  };
  // A clip dragged by its body moves along its lane (by steps) or to the lane under the pointer; by its right edge it repeats more or
  // fewer times. It cannot go where it would overlap a clip of that lane. A press without a move edits the clip's pattern.
  const handleClipPointerDown = (song, clip, event, mode = 'move') => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const startY = event.clientY;
    playlistDrag.value = {songId: song.id, index: clip.index, start: clip.start, lane: clip.lane, count: clip.count, length: clip.length, moved: false};
    const laneUnder = (moveEvent) => {
      const element = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY);
      const laneElement = element && element.closest('[data-playlist-lane]');
      return laneElement ? Number(laneElement.getAttribute('data-playlist-lane')) : null;
    };
    const handleMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const moved = playlistDrag.value.moved || Math.abs(dx) > 3 || Math.abs(moveEvent.clientY - startY) > 3;
      const steps = dx / playlistStepPx();
      if (mode === 'move') {
        const lane = laneUnder(moveEvent);
        playlistDrag.value = {...playlistDrag.value, moved, start: snapClipStart(clip.start + steps), lane: lane === null ? playlistDrag.value.lane : lane};
      } else {
        // (The right edge: the clip's length on the snap, from one slice to MAX_CLIP_REPEATS plays; the plays it starts as its count, and
        // a length only when it ends before its last play is over.)
        const per = clipPatternSteps(song, clip.patternId);
        const slice = 1 / (sequencerSnapEnabled.value ? Number(sequencerSubdivision.value) || 1 : LENGTH_UNITS_PER_STEP);
        const length = Math.min(per * MAX_CLIP_REPEATS, Math.max(slice, snapClipStart(clipSteps(song, clip) + steps)));
        const count = Math.max(1, Math.ceil(length / per - 1e-6));
        playlistDrag.value = {...playlistDrag.value, moved, count, length: length < per * count - 1e-6 ? length : undefined};
      }
    };
    const handleUp = () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
      const drag = playlistDrag.value;
      playlistDrag.value = null;
      if (!drag || !drag.moved) {
        // (A click edits the clip's pattern; while the song plays, it plays on from the clip, as a sequence chip did.)
        if (mode !== 'move') return;
        if (playingSongId.value === song.id) playSong(song, clip.index);
        const pattern = findPattern(song, clip.patternId);
        if (pattern) editPattern(song, pattern);
        return;
      }
      const clips = playlistClips(song);
      const moved = {...clips[clip.index], start: drag.start, lane: drag.lane, count: drag.count, length: drag.length};
      if (clipOverlaps(song, clips, moved)) return;
      storeClips(song, clips.map((other) => (other.index === clip.index ? moved : other)));
    };
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  };
  const handleRemoveClip = (song, clip) => {
    storeClips(song, playlistClips(song).filter((other) => other.index !== clip.index));
  };
  // A pattern added from the menu goes at the end of the lane chosen beside it.
  const playlistAddLane = ref(0);
  const handleAddClip = (song, patternId) => {
    if (patternId == null) return;
    const lane = playlistLanes().some(({value}) => value === playlistAddLane.value) ? playlistAddLane.value : 0;
    const clips = playlistClips(song);
    const start = Math.max(0, ...clips.filter((clip) => clip.lane === lane).map((clip) => clipEnd(song, clip)));
    storeClips(song, [...clips, {lane, patternId, start, count: 1, index: clips.length}]);
  };

  return {
    playlistLanes, clipsOnLane, clipStyle, clipBlocked, clipPlaying, playlistTrackStyle, playlistRulerMarks, handleClipPointerDown,
    handleRemoveClip, playlistAddLane, handleAddClip, playlistLaneHeightOf, playlistNotesShown, togglePlaylistLane, startPlaylistResize,
    clipNoteBars, sequencerZoom, stepSequencerZoom, handleFitSequencerZoom, sequencerSnapEnabled, sequencerSubdivision, handleSequencerUndo,
    handleSequencerRedo, placeSequencerPlayhead,
  };
};
