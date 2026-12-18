<template>
  <div>
    <v-card class="editor-container" :ripple="false" @click="selectedId = null">
      <v-card-title>Pictures</v-card-title>
      <v-card-text class="tab-intro-section">
        <p class="v-messages theme--light v-messages__message">
          Draw big pictures here to show during the game, up to the whole screen, with the "Show picture" and "Hide picture" blocks
          (Actions tab, Pictures). A picture is drawn behind the sprites. Each picture picks one of the two graphics formats the display
          mode shows (Options tab), a palette (the sprites' palettes below; 160B uses a group of four) and its size. The build cuts a
          picture into pieces a graphics block holds, so a big picture takes more ROM and more of a frame's time than a sprite.
        </p>

        <graphic-editor-toolbar :active-editor="activeEditor" :show-color-swatch="false" :show-eyedropper="true">
          <template v-slot:zoom>
            <editor-zoom v-model="zoom" :levels="zoomLevels" />
          </template>
          <template v-slot:before-tools>
            <pixel-grid-toggle v-model="showPixelGrid" />
          </template>
          <template v-slot:after-tools>
            <v-btn small text title="Add a picture" @click.stop="handleAddPicture">
              <v-icon left>mdi-plus</v-icon>Add picture
            </v-btn>
          </template>
          <template v-slot:below-tools>
            <palettes-7800
              collapse-name="pictures-7800-palettes"
              :selected="paletteCardsSelected"
              :usable="paletteCardsUsable"
              :card-title="paletteCardTitle"
              :draw-colors="workedPicture ? indexColors(workedPicture) : null"
              :draw-value.sync="drawValue"
              @select="handleSelectPalette"
            />
          </template>
        </graphic-editor-toolbar>

        <p v-if="!state.pictures.length" class="v-messages theme--light v-messages__message mt-4">
          No pictures yet: Add picture makes one.
        </p>

        <v-list class="picture-list">
          <v-list-item v-for="picture in state.pictures" :key="picture.id" class="entry-list-item">
            <v-list-item-content>
              <v-card
                outlined
                :ripple="false"
                class="picture-card"
                :class="{'picture-card-selected': selectedId === picture.id}"
                @click.stop="selectedId = picture.id"
              >
                <div class="picture-card-header">
                  <span class="picture-id" :title="`Picture ID ${picture.id}`">{{ picture.id }}</span>
                  <v-text-field
                    :value="picture.name"
                    label="Name"
                    hide-details
                    dense
                    class="picture-name"
                    @change="(name) => changePicture(picture, ['name'], () => { picture.name = name; })"
                  />
                  <v-select
                    :value="format(picture)"
                    :items="formats.map((value) => ({value, text: value}))"
                    label="Format"
                    hide-details
                    dense
                    class="picture-format"
                    :title="`${format(picture)}: ${formatDescriptions[format(picture)]}`"
                    @change="(value) => handleSetFormat(picture, value)"
                  />
                  <v-select
                    :value="palette(picture)"
                    :items="paletteItems(picture)"
                    label="Palette"
                    hide-details
                    dense
                    class="picture-palette"
                    @change="(value) => changePicture(picture, ['palette7800'], () => Vue.set(picture, 'palette7800', value))"
                  />
                  <v-text-field
                    :value="width(picture)"
                    label="Width"
                    type="number"
                    :min="widthStep(picture)"
                    :max="maxWidth(picture)"
                    :step="widthStep(picture)"
                    hide-details
                    dense
                    class="picture-size"
                    :title="`The width in pixels: ${widthStep(picture)} to ${maxWidth(picture)}, in steps of ${widthStep(picture)} (a byte of ${format(picture)})`"
                    @change="(value) => handleResize(picture, value, height(picture))"
                  />
                  <v-text-field
                    :value="height(picture)"
                    label="Height"
                    type="number"
                    min="1"
                    :max="MAX_HEIGHT"
                    hide-details
                    dense
                    class="picture-size"
                    :title="`The height in lines: 1 to ${MAX_HEIGHT} (the build rounds it up to whole zones)`"
                    @change="(value) => handleResize(picture, width(picture), value)"
                  />
                  <v-spacer />
                  <confirm-delete-menu
                    :title="`Delete picture ${picture.id}?`"
                    :activator-title="`Delete picture ${picture.id}`"
                    @confirm="handleDeletePicture(picture)"
                  />
                </div>
                <div class="picture-editor-container" :style="{width: editorWidth(picture)}">
                  <pixel-editor
                    :ref="`picture${picture.id}`"
                    :key="`${picture.id}:${width(picture)}:${height(picture)}`"
                    :width="width(picture)"
                    :height="height(picture)"
                    :maxHeight="MAX_HEIGHT"
                    :aspectRatio="(width(picture) / height(picture)) * 2 * pixelWidth(picture) * CLOCK_ASPECT_PER_LINE_PAIR"
                    v-model="picture.pixels"
                    :fgColor="drawColor(picture)"
                    :indexColors="indexColors(picture)"
                    :cellColors="cellColors(picture)"
                    :cellColorsCover="true"
                    :offChecker="true"
                    :normalizePixels="normalizer(picture)"
                    :name="picture.name || `picture${picture.id}`"
                    :showClearButton="true"
                    :showGrid="showPixelGrid"
                    :hideToolbar="true"
                    @pick-value="(value) => { drawValue = value; }"
                    @input="save"
                    @activate="(editor) => { activeEditor = editor; selectedId = picture.id; }"
                  />
                </div>
              </v-card>
            </v-list-item-content>
          </v-list-item>
        </v-list>
      </v-card-text>
    </v-card>
  </div>
</template>

<script>
import Vue from 'vue';
import {computed, defineComponent, getCurrentInstance, ref} from '@vue/composition-api';

import ConfirmDeleteMenu from '../components/ConfirmDeleteMenu.vue';
import EditorZoom from '../components/EditorZoom.vue';
import GraphicEditorToolbar from '../components/GraphicEditorToolbar.vue';
import Palettes7800 from '../components/Palettes7800.vue';
import PixelEditor from '../components/PixelEditor.vue';
import PixelGridToggle from '../components/PixelGridToggle.vue';
import {beginCardDelete, recordCardDelete} from '../hooks/delete-history';
import {useConfigurationStorage, usePicturesStorage, usePixelGridOverlayStorage} from '../hooks/project';
import {options7800Of} from '../hooks/rom-7800';
import {useEditorZoom, ZOOM_LEVELS} from '../hooks/zoom';
import {CLOCK_ASPECT_PER_LINE_PAIR} from '../utils/pixel-aspect';
import {PICTURE_MAX_HEIGHT_7800, newPicture7800, pictureHeight7800, pictureMaxWidth7800, pictureWidth7800,
  processPicturesStorageDefaults} from '../utils/pictures-7800';
import {recordFieldsChange} from '../utils/row-color-history';
import {FORMATS_7800, FORMAT_DESCRIPTIONS_7800, cellColors7800Of, clampValue, formatOf, formatsOfScreen, indexColors7800Of, palettes7800Of,
  palettesShownOf, palettesUsableOf, paletteOf, widthStepOf} from '../utils/sprite-7800';

// The pixel editor's width at zoom 1 for a picture 8 pixels wide (the Sprite tab's).
const EDITOR_BASE_WIDTH = 275;
const ZOOM_LEVELS_PICTURES = [0.125, 0.25, ...ZOOM_LEVELS];

// The Pictures tab of a second console project (asked 2026-12-17): see utils/pictures-7800.js.
export default defineComponent({
  components: {ConfirmDeleteMenu, EditorZoom, GraphicEditorToolbar, Palettes7800, PixelEditor, PixelGridToggle},
  setup() {
    const instance = getCurrentInstance();
    const storage = usePicturesStorage();
    const state = ref(processPicturesStorageDefaults(storage));
    const save = () => {
      storage.value = {...state.value, pictures: state.value.pictures.map((picture) => ({...picture}))};
    };
    const configurationStorage = useConfigurationStorage();
    const screen = computed(() => options7800Of(configurationStorage.value || {}).displayMode);
    const formats = computed(() => formatsOfScreen(screen.value));
    const palettes = computed(() => palettes7800Of(configurationStorage.value || {}));
    const zoom = useEditorZoom('pictures', 0.25, ZOOM_LEVELS_PICTURES);
    const showPixelGrid = usePixelGridOverlayStorage();
    const selectedId = ref(null);
    const activeEditor = ref(null);
    const drawValue = ref(1);

    const format = (picture) => formatOf(picture, screen.value);
    const palette = (picture) => paletteOf(picture, format(picture));
    const width = (picture) => pictureWidth7800(picture);
    const height = (picture) => pictureHeight7800(picture);
    const widthStep = (picture) => widthStepOf(format(picture));
    const maxWidth = (picture) => pictureMaxWidth7800(format(picture));
    const pixelWidth = (picture) => (format(picture).startsWith('320') ? 0.5 : 1);
    const editorWidth = (picture) => `${Math.round(EDITOR_BASE_WIDTH * zoom.value * pixelWidth(picture) * (width(picture) / 8))}px`;
    const indexColors = (picture) => indexColors7800Of(format(picture), palette(picture), palettes.value);
    const drawColor = (picture) => {
      const colors = indexColors(picture);
      return colors[Math.min(colors.length, drawValue.value) - 1] || colors[0];
    };
    const cellColors = (picture) => cellColors7800Of(format(picture), palette(picture), palettes.value, picture.pixels);
    // After a stroke: the numbers past the format's colors brought down, and 320C's pairs given one color (the one just drawn), as on the
    // Sprite tab.
    const normalizer = (picture) => (after, before) => {
      const pictureFormat = format(picture);
      return after.map((row, y) => {
        const out = row.map((value) => clampValue(pictureFormat, value));
        if (pictureFormat === '320C') {
          for (let x = 0; x + 1 < out.length; x += 2) {
            if (!out[x] || !out[x + 1] || out[x] === out[x + 1]) continue;
            if ((before[y] || [])[x] === out[x]) out[x] = out[x + 1];
            else out[x + 1] = out[x];
          }
        }
        return out;
      });
    };
    const formatDescriptions = FORMAT_DESCRIPTIONS_7800;
    const paletteItems = (picture) => {
      const step = FORMATS_7800[format(picture)].paletteStep;
      return Array.from({length: 8 / step}, (_, i) => i * step)
          .map((value) => ({value, text: step > 1 ? `${value} to ${value + step - 1}` : String(value)}));
    };

    const redraw = () => {
      save();
      instance.proxy.$forceUpdate();
    };
    // A change to a picture that Undo takes back (see recordFieldsChange).
    const changePicture = (picture, fields, change) => {
      recordFieldsChange([{owner: picture, fields}], change, {afterChange: redraw});
      redraw();
    };

    // The picture the palette cards and the Draw colors are of: the one selected, else the first.
    const workedPicture = computed(() => state.value.pictures.find((picture) => picture.id === selectedId.value) ||
      state.value.pictures[0] || null);
    const paletteCardsSelected = computed(() => (workedPicture.value ? palettesShownOf(format(workedPicture.value), palette(workedPicture.value)) : []));
    const paletteCardsUsable = computed(() => (workedPicture.value ? palettesUsableOf(format(workedPicture.value)) : [0, 1, 2, 3, 4, 5, 6, 7]));
    const paletteCardTitle = (value) => {
      if (!workedPicture.value || paletteCardsUsable.value.includes(value)) return `Palette ${value}: click to use it for the selected picture`;
      const pictureFormat = format(workedPicture.value);
      return `Palette ${value}: a ${pictureFormat} picture takes its colors from palette ` +
        `${palettesUsableOf(pictureFormat).join(', ').replace(/, (\d)$/, ' or $1')} only`;
    };
    const handleSelectPalette = (value) => {
      const picture = workedPicture.value;
      if (picture) changePicture(picture, ['palette7800'], () => Vue.set(picture, 'palette7800', value));
    };
    // A new format: the numbers past its colors brought down, and the width to whole bytes of it, at most the screen's.
    const handleSetFormat = (picture, value) => changePicture(picture, ['format7800', 'pixels'], () => {
      Vue.set(picture, 'format7800', value);
      const step = widthStepOf(value);
      const columns = Math.min(pictureMaxWidth7800(value), Math.max(step, Math.ceil(width(picture) / step) * step));
      picture.pixels = picture.pixels.map((row) => Array.from({length: columns}, (_, x) => clampValue(value, (row || [])[x])));
    });
    // A new size: rows and columns added see-through at the right and the bottom, or taken off there.
    const handleResize = (picture, columnsWanted, rowsWanted) => {
      const step = widthStep(picture);
      const columns = Math.min(maxWidth(picture), Math.max(step, Math.round((Number(columnsWanted) || step) / step) * step));
      const rows = Math.min(PICTURE_MAX_HEIGHT_7800, Math.max(1, Math.round(Number(rowsWanted) || 1)));
      changePicture(picture, ['pixels'], () => {
        picture.pixels = Array.from({length: rows}, (_, y) => Array.from({length: columns}, (__, x) => (picture.pixels[y] || [])[x] || 0));
      });
    };
    const handleAddPicture = () => {
      const id = state.value.pictures.reduce((highest, picture) => Math.max(highest, Number(picture.id) || 0), 0) + 1;
      state.value.pictures.push(newPicture7800(id, formats.value[0]));
      selectedId.value = id;
      redraw();
    };
    // (Through the card delete history: Undo puts it back. The blocks that show it are left as they are: the build names them.)
    const handleDeletePicture = (picture) => {
      const before = beginCardDelete();
      state.value.pictures = state.value.pictures.filter((other) => other !== picture);
      if (selectedId.value === picture.id) selectedId.value = null;
      redraw();
      recordCardDelete(before);
    };

    return {Vue, state, save, formats, zoom, zoomLevels: ZOOM_LEVELS_PICTURES, showPixelGrid, selectedId, activeEditor, drawValue, format,
      palette, width, height, widthStep, maxWidth, pixelWidth, editorWidth, indexColors, drawColor, cellColors, normalizer, formatDescriptions,
      paletteItems, changePicture, workedPicture, paletteCardsSelected, paletteCardsUsable, paletteCardTitle, handleSelectPalette,
      handleSetFormat, handleResize, handleAddPicture, handleDeletePicture, MAX_HEIGHT: PICTURE_MAX_HEIGHT_7800, CLOCK_ASPECT_PER_LINE_PAIR};
  },
});
</script>

<style scoped>
.picture-card {
  padding: 8px 12px 12px;
}
.picture-card-selected {
  border-color: var(--v-primary-base, #1976d2) !important;
}
.picture-card-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}
.picture-id {
  font-weight: bold;
  min-width: 20px;
}
.picture-name {
  max-width: 200px;
}
.picture-format,
.picture-palette {
  max-width: 110px;
}
.picture-size {
  max-width: 80px;
}
.picture-editor-container {
  max-width: 100%;
}
</style>
