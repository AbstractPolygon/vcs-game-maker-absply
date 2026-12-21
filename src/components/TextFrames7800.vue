<template>
  <!-- The text box frames of a second console project (asked 2026-12-20): utils/text-frames-7800.js. Each frame is a card with its name,
       its palette and its 9 pieces in their places, each a character of the tiles (the Playfield tab's format, a tile wide and a zone
       tall). The Show text box block draws one round its text. -->
  <div class="text-frames-section">
    <div class="option-section-header" @click="toggleCollapsed(sectionEntry)">
      <v-btn icon small :title="isCollapsed(sectionEntry) ? 'Expand this section' : 'Collapse this section'">
        <v-icon>{{ isCollapsed(sectionEntry) ? 'mdi-chevron-right' : 'mdi-chevron-down' }}</v-icon>
      </v-btn>
      <span class="text-subtitle-1">Text Box Frames</span>
    </div>
    <div v-if="!isCollapsed(sectionEntry)" class="option-section-content">
      <p class="v-messages theme--light v-messages__message">
        Draw the frames the "Show text box" block draws round a box of text: the four corners, the four edges and the fill. Each piece is a
        character of the tiles ({{ format }}, {{ tileWidth }} by {{ zoneHeight }} pixels: the Playfield tab's format and the Options tab's
        zone height). The box draws the corners once and repeats the edges and the fill to its size; an empty fill lets the background show
        through. Each frame has its palette.
      </p>
      <graphic-editor-toolbar :active-editor="activeEditor" :bleed="16" :show-color-swatch="false" :show-eyedropper="true">
        <template v-slot:zoom>
          <editor-zoom v-model="zoom" :levels="ZOOM_LEVELS_FRAMES" />
        </template>
        <template v-slot:before-tools>
          <pixel-grid-toggle v-model="showPixelGrid" />
        </template>
        <template v-slot:after-tools>
          <v-btn small text title="Add a text box frame" @click.stop="handleAddFrame">
            <v-icon left>mdi-plus</v-icon>Add frame
          </v-btn>
        </template>
        <template v-slot:below-tools>
          <palettes-7800
            collapse-name="text-frames-7800-palettes"
            :selected="paletteCardsSelected"
            :usable="paletteCardsUsable"
            :card-title="paletteCardTitle"
            :draw-colors="workedFrame ? indexColors(workedFrame) : null"
            :draw-value.sync="drawValue"
            @select="handleSelectPalette"
          />
        </template>
      </graphic-editor-toolbar>

      <p v-if="!state.frames.length" class="v-messages theme--light v-messages__message mt-4">
        No frames yet: Add frame makes one.
      </p>

      <div class="text-frame-list">
        <v-card
          v-for="frame in state.frames"
          :key="frame.id"
          outlined
          :ripple="false"
          class="text-frame-card"
          :class="{'text-frame-card-selected': selectedId === frame.id}"
          @click.stop="selectedId = frame.id"
        >
          <div class="text-frame-header">
            <span class="text-frame-id" :title="`Frame ID ${frame.id}`">{{ frame.id }}</span>
            <v-text-field
              :value="frame.name"
              label="Name"
              hide-details
              dense
              class="text-frame-name"
              @change="(name) => changeFrame(frame, ['name'], () => { frame.name = name; })"
            />
            <v-select
              :value="palette(frame)"
              :items="paletteItems"
              label="Palette"
              hide-details
              dense
              class="text-frame-palette"
              @change="(value) => changeFrame(frame, ['palette7800'], () => Vue.set(frame, 'palette7800', value))"
            />
            <v-spacer />
            <confirm-delete-menu
              :title="`Delete frame ${frame.id}?`"
              :activator-title="`Delete frame ${frame.id}`"
              @confirm="handleDeleteFrame(frame)"
            />
          </div>
          <div class="text-frame-grid" :style="{gridTemplateColumns: `repeat(3, ${pieceWidth}px)`}">
            <div v-for="key in FRAME_PIECES_7800" :key="key" class="text-frame-piece" :title="FRAME_PIECE_NAMES_7800[key]">
              <pixel-editor
                :key="`${frame.id}:${key}:${tileWidth}:${zoneHeight}`"
                :width="tileWidth"
                :height="zoneHeight"
                :aspectRatio="pieceAspect"
                v-model="frame.pieces[key]"
                :fgColor="drawColor(frame)"
                :indexColors="indexColors(frame)"
                :cellColors="cellColors(frame, key)"
                :cellColorsCover="true"
                :offChecker="true"
                :normalizePixels="normalizer"
                :allowChangingHeight="false"
                :showGrid="showPixelGrid && zoom >= 1"
                :hideToolbar="true"
                :name="`${frame.name || `frame${frame.id}`}-${key}`"
                @pick-value="(value) => { drawValue = value; }"
                @input="save"
                @activate="(editor) => { activeEditor = editor; selectedId = frame.id; }"
              />
            </div>
          </div>
        </v-card>
      </div>
    </div>
  </div>
</template>

<script>
import Vue from 'vue';
import {computed, defineComponent, getCurrentInstance, ref, watch} from '@vue/composition-api';

import ConfirmDeleteMenu from './ConfirmDeleteMenu.vue';
import EditorZoom from './EditorZoom.vue';
import GraphicEditorToolbar from './GraphicEditorToolbar.vue';
import Palettes7800 from './Palettes7800.vue';
import PixelEditor from './PixelEditor.vue';
import PixelGridToggle from './PixelGridToggle.vue';
import {useCollapsedIds} from '../hooks/collapse';
import {beginCardDelete, recordCardDelete} from '../hooks/delete-history';
import {useBackgroundsStorage, useConfigurationStorage, usePixelGridOverlayStorage, useTextFramesStorage} from '../hooks/project';
import {options7800Of} from '../hooks/rom-7800';
import {useEditorZoom} from '../hooks/zoom';
import {CLOCK_ASPECT} from '../utils/pixel-aspect';
import {recordFieldsChange} from '../utils/row-color-history';
import {FORMATS_7800, cellColors7800Of, clampValue, indexColors7800Of, palettes7800Of, palettesShownOf, palettesUsableOf,
  paletteOf} from '../utils/sprite-7800';
import {FRAME_PIECES_7800, FRAME_PIECE_NAMES_7800, framePiece7800, newTextFrame7800,
  processTextFramesStorageDefaults} from '../utils/text-frames-7800';
import {tileClocksOf, tileFormatOf, tileWidthOf} from '../utils/tiles-7800';

const ZOOM_LEVELS_FRAMES = [0.5, 1, 1.5, 2, 3, 4];

export default defineComponent({
  components: {ConfirmDeleteMenu, EditorZoom, GraphicEditorToolbar, Palettes7800, PixelEditor, PixelGridToggle},
  setup() {
    const instance = getCurrentInstance();
    const storage = useTextFramesStorage();
    const state = ref(processTextFramesStorageDefaults(storage));
    const save = () => {
      storage.value = {...state.value, frames: state.value.frames.map((frame) => ({...frame, pieces: {...frame.pieces}}))};
    };
    const configurationStorage = useConfigurationStorage();
    const backgroundsStorage = useBackgroundsStorage();
    const options = computed(() => options7800Of(configurationStorage.value || {}));
    const format = computed(() => tileFormatOf(backgroundsStorage.value, options.value.displayMode));
    const tileWidth = computed(() => tileWidthOf(format.value, options.value.charBytes));
    const zoneHeight = computed(() => options.value.zoneHeight);
    const palettes = computed(() => palettes7800Of(configurationStorage.value || {}));
    const step = computed(() => FORMATS_7800[format.value].paletteStep);
    const paletteItems = computed(() => Array.from({length: 8 / step.value}, (_, i) => i * step.value)
        .map((value) => ({value, text: step.value > 1 ? `${value} to ${value + step.value - 1}` : String(value)})));
    const {isCollapsed, toggleCollapsed} = useCollapsedIds('text-frames-7800');
    const zoom = useEditorZoom('text-frames-7800', 1, ZOOM_LEVELS_FRAMES);
    const showPixelGrid = usePixelGridOverlayStorage();
    const selectedId = ref(null);
    const activeEditor = ref(null);
    const drawValue = ref(1);

    // A piece on screen: its clocks 8 CSS pixels wide at the zoom 1 (as a tile of the Playfield tab), a zone of lines tall.
    const pieceAspect = computed(() => (tileClocksOf(format.value, options.value.charBytes) * CLOCK_ASPECT) / zoneHeight.value);
    const pieceWidth = computed(() => Math.max(16, Math.round(8 * tileClocksOf(format.value, options.value.charBytes) * CLOCK_ASPECT * zoom.value)));

    // Every piece the size of a character and in the format's values (the tiles' format or size changed since it was drawn).
    const fit = () => {
      let changed = false;
      state.value.frames.forEach((frame) => FRAME_PIECES_7800.forEach((key) => {
        const fitted = framePiece7800(frame, key, tileWidth.value, zoneHeight.value).map((row) => row.map((value) => clampValue(format.value, value)));
        if (JSON.stringify(fitted) !== JSON.stringify(frame.pieces[key])) {
          frame.pieces[key] = fitted;
          changed = true;
        }
      }));
      if (changed) save();
    };
    fit();
    watch(() => [format.value, tileWidth.value, zoneHeight.value], fit);

    const palette = (frame) => paletteOf(frame, format.value);
    const indexColors = (frame) => indexColors7800Of(format.value, palette(frame), palettes.value);
    const drawColor = (frame) => {
      const colors = indexColors(frame);
      return colors[Math.min(colors.length, drawValue.value) - 1] || colors[0];
    };
    const cellColors = (frame, key) => cellColors7800Of(format.value, palette(frame), palettes.value, frame.pieces[key]);
    const normalizer = (after) => after.map((row) => row.map((value) => clampValue(format.value, value)));

    const redraw = () => {
      save();
      instance.proxy.$forceUpdate();
    };
    // A change to a frame that Undo takes back (see recordFieldsChange).
    const changeFrame = (frame, fields, change) => {
      recordFieldsChange([{owner: frame, fields}], change, {afterChange: redraw});
      redraw();
    };
    // The frame the palette cards and the Draw colors are of: the one selected, else the first.
    const workedFrame = computed(() => state.value.frames.find((frame) => frame.id === selectedId.value) || state.value.frames[0] || null);
    const paletteCardsSelected = computed(() => (workedFrame.value ? palettesShownOf(format.value, palette(workedFrame.value)) : []));
    const paletteCardsUsable = computed(() => palettesUsableOf(format.value));
    const paletteCardTitle = (value) => (paletteCardsUsable.value.includes(value) ? `Palette ${value}: click to use it for the selected frame` :
      `Palette ${value}: a ${format.value} frame takes its colors from palette ` +
        `${paletteCardsUsable.value.join(', ').replace(/, (\d)$/, ' or $1')} only`);
    const handleSelectPalette = (value) => {
      const frame = workedFrame.value;
      if (frame) changeFrame(frame, ['palette7800'], () => Vue.set(frame, 'palette7800', value));
    };
    const handleAddFrame = () => {
      const id = state.value.frames.reduce((highest, frame) => Math.max(highest, Number(frame.id) || 0), 0) + 1;
      state.value.frames.push(newTextFrame7800(id, tileWidth.value, zoneHeight.value));
      selectedId.value = id;
      redraw();
    };
    // (Through the card delete history: Undo puts it back. The blocks that draw it are left as they are: the build names them.)
    const handleDeleteFrame = (frame) => {
      const before = beginCardDelete();
      state.value.frames = state.value.frames.filter((other) => other !== frame);
      if (selectedId.value === frame.id) selectedId.value = null;
      redraw();
      recordCardDelete(before);
    };

    return {Vue, state, save, format, tileWidth, zoneHeight, paletteItems, isCollapsed, toggleCollapsed, sectionEntry: {id: 'frames'}, zoom,
      ZOOM_LEVELS_FRAMES, showPixelGrid, selectedId, activeEditor, drawValue, pieceAspect, pieceWidth, palette, indexColors, drawColor,
      cellColors, normalizer, changeFrame, workedFrame, paletteCardsSelected, paletteCardsUsable, paletteCardTitle, handleSelectPalette,
      handleAddFrame, handleDeleteFrame, FRAME_PIECES_7800, FRAME_PIECE_NAMES_7800};
  },
});
</script>

<style scoped>
.text-frames-section {
  margin-top: 12px;
}
/* (The Text Minikernel Font section's look: components/TextFontEditor.vue.) */
.option-section-header {
  display: flex;
  align-items: center;
  cursor: pointer;
  user-select: none;
}
.option-section-content {
  padding-left: 4px;
}
.text-frame-list {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 8px;
}
.text-frame-card {
  padding: 8px 12px 12px;
}
.text-frame-card-selected {
  border-color: var(--v-primary-base, #1976d2) !important;
}
.text-frame-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}
.text-frame-id {
  font-weight: bold;
  min-width: 20px;
}
.text-frame-name {
  max-width: 160px;
}
.text-frame-palette {
  max-width: 100px;
}
.text-frame-grid {
  display: grid;
  gap: 4px;
}
.text-frame-piece {
  min-width: 0;
}
</style>
