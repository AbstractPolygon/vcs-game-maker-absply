import {computed, onBeforeUnmount, ref} from '@vue/composition-api';

// The Music tab's piano roll sizes (views/MusicEditor.vue): its zoom, the pitch grid's height and the volume row's height, each kept in
// localStorage for every song, and the handles that drag the two heights.

// The zoom: 25% to 1600%, a continuous slider (hooks/zoom.js's steps stop at 400%), kept apart from the graphic editors' zoom.
const PIANO_ROLL_ZOOM_KEY = 'vcs-game-maker.zoom.music-piano-roll';
export const clampPianoRollZoom = (value) => (Number.isFinite(value) ? Math.min(16, Math.max(0.25, value)) : 1);

// The volume row's height (.piano-roll-volume-cell): 64px (the default) to 320px.
const VOLUME_ROW_HEIGHT_KEY = 'vcs-game-maker.music-piano-roll.volume-row-height';
const VOLUME_ROW_HEIGHT_MIN = 64;
const VOLUME_ROW_HEIGHT_MAX = 320;
const clampVolumeRowHeight = (value) =>
  (Number.isFinite(value) ? Math.min(VOLUME_ROW_HEIGHT_MAX, Math.max(VOLUME_ROW_HEIGHT_MIN, value)) :
    VOLUME_ROW_HEIGHT_MIN);

// The pitch grid's height: 120px to 800px, 340px by default.
const PIANO_ROLL_HEIGHT_KEY = 'vcs-game-maker.music-piano-roll.pitch-grid-height';
const PIANO_ROLL_HEIGHT_MIN = 120;
const PIANO_ROLL_HEIGHT_MAX = 800;
const PIANO_ROLL_HEIGHT_DEFAULT = 340;
const clampPianoRollHeight = (value) =>
  (Number.isFinite(value) ? Math.min(PIANO_ROLL_HEIGHT_MAX, Math.max(PIANO_ROLL_HEIGHT_MIN, value)) :
    PIANO_ROLL_HEIGHT_DEFAULT);

/**
 * The piano roll's zoom and heights, and the drags of its height handles (their window listeners removed on unmount).
 * @return {Object} pianoRollZoom, stepPianoRollZoom, volumeRowHeight, startVolumeRowResize, pianoRollHeight, startPianoRollResize,
 *   startPianoRollResizeTop.
 */
export function usePianoRollSize() {
  const pianoRollZoomStored = ref(clampPianoRollZoom(parseFloat(localStorage.getItem(PIANO_ROLL_ZOOM_KEY))));
  const pianoRollZoom = computed({
    get: () => pianoRollZoomStored.value,
    set(value) {
      const zoom = clampPianoRollZoom(value);
      pianoRollZoomStored.value = zoom;
      localStorage.setItem(PIANO_ROLL_ZOOM_KEY, String(zoom));
    },
  });

  const volumeRowHeightStored = ref(
      clampVolumeRowHeight(parseFloat(localStorage.getItem(VOLUME_ROW_HEIGHT_KEY))));
  const volumeRowHeight = computed({
    get: () => volumeRowHeightStored.value,
    set(value) {
      const height = clampVolumeRowHeight(value);
      volumeRowHeightStored.value = height;
      localStorage.setItem(VOLUME_ROW_HEIGHT_KEY, String(height));
    },
  });

  // The volume row's handle (.piano-roll-volume-resize-handle): a drag down makes the row taller.
  const volumeRowResizing = ref(null);
  const handleVolumeRowResizeMove = (event) => {
    if (!volumeRowResizing.value) return;
    const {startClientY, startHeight} = volumeRowResizing.value;
    volumeRowHeight.value = startHeight + (event.clientY - startClientY);
  };
  const stopVolumeRowResize = () => {
    volumeRowResizing.value = null;
    window.removeEventListener('mousemove', handleVolumeRowResizeMove);
    window.removeEventListener('mouseup', stopVolumeRowResize);
  };
  const startVolumeRowResize = (event) => {
    volumeRowResizing.value = {startClientY: event.clientY, startHeight: volumeRowHeight.value};
    window.addEventListener('mousemove', handleVolumeRowResizeMove);
    window.addEventListener('mouseup', stopVolumeRowResize);
  };

  const pianoRollHeightStored = ref(
      clampPianoRollHeight(parseFloat(localStorage.getItem(PIANO_ROLL_HEIGHT_KEY))));
  const pianoRollHeight = computed({
    get: () => pianoRollHeightStored.value,
    set(value) {
      const height = clampPianoRollHeight(value);
      pianoRollHeightStored.value = height;
      localStorage.setItem(PIANO_ROLL_HEIGHT_KEY, String(height));
    },
  });

  // The pitch grid's handles: the bottom one (on the volume row's top edge) makes it taller dragged down, the top one dragged up (sign).
  const pianoRollResizing = ref(null);
  const handlePianoRollResizeMove = (event) => {
    if (!pianoRollResizing.value) return;
    const {startClientY, startHeight, sign} = pianoRollResizing.value;
    pianoRollHeight.value = startHeight + sign * (event.clientY - startClientY);
  };
  const stopPianoRollResize = () => {
    pianoRollResizing.value = null;
    window.removeEventListener('mousemove', handlePianoRollResizeMove);
    window.removeEventListener('mouseup', stopPianoRollResize);
  };
  const startPianoRollResize = (event) => {
    pianoRollResizing.value = {startClientY: event.clientY, startHeight: pianoRollHeight.value, sign: 1};
    window.addEventListener('mousemove', handlePianoRollResizeMove);
    window.addEventListener('mouseup', stopPianoRollResize);
  };
  const startPianoRollResizeTop = (event) => {
    pianoRollResizing.value = {startClientY: event.clientY, startHeight: pianoRollHeight.value, sign: -1};
    window.addEventListener('mousemove', handlePianoRollResizeMove);
    window.addEventListener('mouseup', stopPianoRollResize);
  };

  // The zoom buttons: x1.25 or /1.25 a click (a fixed step of points would be too fine at 25% and too slow toward 1600%).
  const stepPianoRollZoom = (direction) => {
    pianoRollZoom.value = direction > 0 ? pianoRollZoom.value * 1.25 : pianoRollZoom.value / 1.25;
  };

  onBeforeUnmount(() => {
    stopVolumeRowResize();
    stopPianoRollResize();
  });

  return {
    pianoRollZoom, stepPianoRollZoom, volumeRowHeight, startVolumeRowResize, pianoRollHeight, startPianoRollResize,
    startPianoRollResizeTop,
  };
}
