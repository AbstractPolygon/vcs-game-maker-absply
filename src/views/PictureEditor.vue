<template>
  <div>
    <v-card class="editor-container" :ripple="false" @click="deselectCard">
      <v-card-title>Pictures</v-card-title>
      <v-card-text class="tab-intro-section">
        <p class="v-messages theme--light v-messages__message player-intro-paragraph">
          Draw big pictures here to show during the game, up to the whole screen, with the "Show picture" and "Hide picture" blocks
          (Actions tab, Pictures). A picture is drawn behind the sprites. Each picture picks one of the two graphics formats the display
          mode shows (Options tab), a palette (the sprites' palettes below; 160B uses a group of four) and its size (Set size in the
          toolbar). Its frames play as a sprite animation's, in a loop or once. The build cuts a picture into pieces a graphics block
          holds, so a big picture takes more ROM and more of a frame's time than a sprite.
        </p>

        <graphic-editor-toolbar class="tight-under-intro" :active-editor="effectiveFrameEditor" :card-columns.sync="cardColumns"
          card-columns-what="pictures" :show-color-swatch="false" :show-eyedropper="true" @height-hotkey="handleSetSizeHotkey">
          <template v-slot:zoom>
            <editor-zoom v-model="zoom" :levels="zoomLevels" />
          </template>
          <template v-slot:before-tools>
            <pixel-grid-toggle v-model="showPixelGrid" />
          </template>
          <template v-slot:after-tools>
            <div class="text-center">
              <v-dialog v-model="sizeMenuVisible" width="480">
                <template v-slot:activator="{ on, attrs }">
                  <v-btn
                    text
                    small
                    class="unified-toolbar-height-btn"
                    title="Set size (H)"
                    :disabled="!selectedPicture"
                    v-bind="attrs"
                    v-on="on"
                    @click="openSizeMenu"
                  >
                    <v-icon>mdi-resize</v-icon>
                  </v-btn>
                </template>

                <v-card>
                  <v-list>
                    <v-list-item>
                      <v-list-item-content>
                        <v-list-item-title>Set size for every frame on this card</v-list-item-title>
                      </v-list-item-content>
                    </v-list-item>
                  </v-list>

                  <v-divider></v-divider>

                  <v-list v-if="selectedPicture">
                    <v-list-item>
                      <v-list-item-action>
                        <v-slider
                          v-model="widthMenuValue"
                          :min="widthStep(selectedPicture)"
                          :max="maxWidth(selectedPicture)"
                          :step="widthStep(selectedPicture)"
                          label="Width"
                          class="align-center"
                          style="width: 400px"
                        >
                          <template v-slot:append>
                            <v-text-field
                              v-model="widthMenuValue"
                              class="mt-0 pt-0"
                              type="number"
                              :step="widthStep(selectedPicture)"
                              style="width: 60px"
                            ></v-text-field>
                          </template>
                        </v-slider>
                      </v-list-item-action>
                    </v-list-item>
                    <v-list-item>
                      <v-list-item-action>
                        <v-slider
                          v-model="heightMenuValue"
                          :min="1"
                          :max="MAX_HEIGHT"
                          label="Height"
                          class="align-center"
                          style="width: 400px"
                        >
                          <template v-slot:append>
                            <v-text-field
                              v-model="heightMenuValue"
                              class="mt-0 pt-0"
                              type="number"
                              style="width: 60px"
                            ></v-text-field>
                          </template>
                        </v-slider>
                      </v-list-item-action>
                    </v-list-item>
                  </v-list>

                  <div class="unified-toolbar-scale-checkbox">
                    <v-checkbox
                      v-model="sizeMenuScaleContents"
                      label="Scale existing contents (nearest neighbor)"
                      hide-details
                      dense
                    />
                  </div>

                  <v-card-actions>
                    <v-spacer></v-spacer>
                    <v-btn text @click="sizeMenuVisible = false">Cancel</v-btn>
                    <v-btn color="primary" text @click="handleSetSize()">Set size</v-btn>
                  </v-card-actions>
                </v-card>
              </v-dialog>
            </div>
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
          No pictures yet: the + button makes one.
        </p>

        <!-- The pictures: cards as the Sprite tab's animations (asked 2026-12-20: "you didn't copy the exact layout of sprites for
             pictures"): the ID and its bytes beside the collapse button, the name, the format, the palette and Loop / Once under it,
             delete and duplicate in the top right corner, the frames side by side (each with its ID, its Duration, its delete, Copy, Paste
             and Clear) and the + after them that adds a frame; a selected card outlined, the frame the toolbar draws on outlined in it. -->
        <v-list class="animation-list" :class="{'animation-list-columns': cardColumns}" :style="cardColumns ? {'--sprite-card-min': cardColumnMin()} : null">
          <v-list-item
            class="entry-list-item"
            v-for="(picture, index) in state.pictures"
            v-bind:key="picture.id"
          >
            <v-list-item-content>
              <v-card
                outlined
                :ripple="false"
                class="animation-card picture-card"
                :class="[dragCardClass(index), {'animation-card-selected': selectedCardIds.includes(picture.id), 'animation-card-open': !isCollapsed(picture)}]"
                v-on="dragTargetListeners(index)"
                @click.stop="selectCard(picture.id, $event)"
              >
                <div
                  class="animation-drag-handle"
                  title="Drag to reorder"
                  v-bind="dragAttrs(index)"
                  v-on="dragHandleListeners(index)"
                />
                <v-list-item-title>
                  <v-btn
                    :title="isCollapsed(picture) ? 'Expand this picture' : 'Collapse this picture'"
                    icon
                    small
                    absolute
                    top
                    left
                    class="animation-collapse-btn"
                    @click="() => toggleCollapsed(picture)"
                  >
                    <v-icon>{{ isCollapsed(picture) ? 'mdi-chevron-down' : 'mdi-chevron-up' }}</v-icon>
                  </v-btn>
                  <div class="animation-id-badge"><span title="The number of this picture for the Show picture block">ID:{{ picture.id }}</span><graphic-bytes
                    :graphic="picture" :estimate="bytesEstimate(picture)" :estimate-title="BYTES_ESTIMATE_TITLE" /></div>
                  <v-text-field
                    class="animation-name-field"
                    label="Picture name"
                    :value="picture.name"
                    @change="(name) => changePicture(picture, ['name'], () => { picture.name = name; })"
                  />

                  <!-- The picture's format (of the two the screen shows), its palette, and whether its frames play in a loop or once. -->
                  <div v-if="!isCollapsed(picture)" class="animation-7800-controls">
                    <v-btn-toggle
                      :value="format(picture)"
                      class="animation-preview-scale-toggle"
                      dense
                      mandatory
                      @change="(value) => handleSetFormat(picture, value)"
                    >
                      <v-btn
                        v-for="value in formats"
                        :key="value"
                        :value="value"
                        x-small
                        :title="`${value}: ${formatDescriptions[value]}`"
                      >{{ value }}</v-btn>
                    </v-btn-toggle>
                    <v-select
                      :value="palette(picture)"
                      :items="paletteItems(picture)"
                      class="animation-7800-palette"
                      label="Palette"
                      dense
                      hide-details
                      @change="(value) => changePicture(picture, ['palette7800'], () => Vue.set(picture, 'palette7800', value))"
                    />
                    <v-btn-toggle
                      :value="loops(picture) ? 'loop' : 'once'"
                      class="animation-preview-scale-toggle picture-play-toggle"
                      dense
                      mandatory
                      @change="(mode) => changePicture(picture, ['loop'], () => Vue.set(picture, 'loop', mode === 'loop'))"
                    >
                      <v-btn value="loop" x-small title="Play the frames again and again while the picture is shown">LOOP</v-btn>
                      <v-btn value="once" x-small title="Play the frames once, then stay on the last">ONCE</v-btn>
                    </v-btn-toggle>
                  </div>

                  <div class="animation-corner-toolbar">
                    <confirm-delete-menu
                      :title="deleteQuestion(picture.id, 'picture')"
                      :selected="picture.id === selectedCardId && selectedCardIds.includes(picture.id)"
                      :activator-title="deleteQuestion(picture.id, 'picture').replace('?', '')"
                      icon-btn-class="player-icon-btn-size"
                      @confirm="handleDeletePicture(picture)"
                    />
                    <v-btn
                      icon
                      small
                      title="Duplicate this picture"
                      class="titlescreen-play-btn player-icon-btn-size"
                      @click.stop="() => handleDuplicatePicture(picture)"
                    >
                      <v-icon>mdi-content-duplicate</v-icon>
                    </v-btn>
                  </div>
                </v-list-item-title>

                <v-list v-if="!isCollapsed(picture)" class="animation-frame-list">
                  <v-list-item
                    v-for="(frame, frameIndex) in picture.frames"
                    v-bind:key="frame.id"
                    class="pixel-editor-parent-container"
                    :class="frameDrag(picture).dragCardClass(frameIndex)"
                    v-on="frameDrag(picture).dragTargetListeners(frameIndex)"
                  >
                    <div
                      class="pixel-editor-container"
                      :class="{
                        'pixel-editor-container-wide': zoom >= 1,
                        'pixel-editor-container-active': frameHighlightState(picture, frame) === 'blue',
                        'pixel-editor-container-active-grey': frameHighlightState(picture, frame) === 'grey',
                      }"
                      :style="{width: frameEditorWidth(picture)}"
                      v-on="frameHandleListeners(picture, frameIndex)"
                      @mousedown="(event) => armFrameDrag(event, picture, frame)"
                      @click="(event) => selectFrame(frameOwner(picture), picture.frames, frame, event)"
                      @mouseup="disarmFrameDrag"
                    >
                      <frame-select-mark :selected="() => isFrameSelected(frameOwner(picture), frame)" />
                      <v-text-field
                        label="Duration"
                        :value="frame.duration"
                        hide-details
                        type="number"
                        min="1"
                        max="255"
                        step="1"
                        title="How long this frame shows, in frames of the game (1 to 255; 60 a second)"
                        @change="(value) => handleSetDuration(picture, frame, value)"
                      />
                      <pixel-editor
                        :ref="pixelEditorRefKey(picture, frame)"
                        :key="`${picture.id}:${frame.id}:${width(picture)}:${height(picture)}`"
                        :width="width(picture)"
                        :height="height(picture)"
                        :maxHeight="MAX_HEIGHT"
                        :aspectRatio="(width(picture) / height(picture)) * 2 * pixelWidth(picture) * CLOCK_ASPECT_PER_LINE_PAIR"
                        v-model="frame.pixels"
                        :fgColor="drawColor(picture)"
                        :indexColors="indexColors(picture)"
                        :cellColors="cellColors(picture, frame)"
                        :cellColorsCover="true"
                        :offChecker="true"
                        :normalizePixels="normalizer(picture)"
                        :name="`${picture.name || `picture${picture.id}`}${picture.frames.length > 1 ? `_${frameIndex + 1}` : ''}`"
                        :showClearButton="true"
                        :showGrid="showPixelGrid"
                        :hideToolbar="true"
                        @pick-value="(value) => { drawValue = value; }"
                        @input="save"
                        @activate="(editor) => setActiveFrame(editor, picture.id, frame.id)"
                      >
                        <template v-slot:toolbar-end>
                          <v-btn
                            icon
                            small
                            title="Copy this frame's image"
                            class="player-icon-btn-size"
                            @click="() => handleCopyFrame(frame)"
                          >
                            <v-icon>mdi-content-copy</v-icon>
                          </v-btn>
                          <v-btn
                            icon
                            small
                            :disabled="!copiedPicture"
                            title="Paste the copied image onto this frame (a picture of one frame takes its size; with more frames it is fitted to theirs)"
                            class="player-icon-btn-size"
                            @click="() => handlePasteFrame(picture, frame)"
                          >
                            <v-icon>mdi-content-paste</v-icon>
                          </v-btn>
                        </template>
                        <template v-slot:badge>
                          <div class="frame-number-badge" :title="`Frame ${frameIndex + 1} of the picture (Set picture frame takes this number)`">ID:{{ frameIndex + 1 }}</div>
                          <div class="frame-corner-toolbar">
                            <confirm-delete-menu
                              v-if="picture.frames.length > 1"
                              :title="() => deleteFrameQuestion(frameOwner(picture), picture.frames, frame)"
                              :selected="frameHighlightState(picture, frame) === 'blue'"
                              :select-priority="2"
                              :activator-title="() => deleteFrameQuestion(frameOwner(picture), picture.frames, frame).replace('?', '') + ' (Ctrl+click or Shift+click frames outside their pixels to select several)'"
                              icon-btn-class="player-icon-btn-size"
                              @confirm="handleDeleteFrame(picture, frame)"
                            />
                          </div>
                        </template>
                      </pixel-editor>
                    </div>
                  </v-list-item>
                  <v-list-item class="add-frame-list-item">
                    <v-btn
                      class="add-frame-buttom"
                      color="primary"
                      title="Add animation frame"
                      dark
                      fab
                      @click="handleAddFrame(picture)"
                    >
                      <v-icon>mdi-plus</v-icon>
                    </v-btn>
                  </v-list-item>
                </v-list>
              </v-card>
            </v-list-item-content>
          </v-list-item>
        </v-list>
      </v-card-text>
    </v-card>

    <v-btn
      class="add-animation-buttom"
      color="primary"
      title="Add picture"
      dark
      absolute
      right
      fab
      @click="handleAddPicture"
    >
      <v-icon>mdi-plus</v-icon>
    </v-btn>
  </div>
</template>

<script>
import Vue from 'vue';
import {computed, defineComponent, getCurrentInstance, ref} from '@vue/composition-api';

import ConfirmDeleteMenu from '../components/ConfirmDeleteMenu.vue';
import EditorZoom from '../components/EditorZoom.vue';
import FrameSelectMark from '../components/FrameSelectMark';
import GraphicBytes from '../components/GraphicBytes.vue';
import GraphicEditorToolbar from '../components/GraphicEditorToolbar.vue';
import Palettes7800 from '../components/Palettes7800.vue';
import PixelEditor from '../components/PixelEditor.vue';
import PixelGridToggle from '../components/PixelGridToggle.vue';
import {useCardSelection} from '../hooks/card-selection';
import {useCollapsedIds} from '../hooks/collapse';
import {beginCardDelete, recordCardDelete} from '../hooks/delete-history';
import {useDragReorder} from '../hooks/drag-reorder';
import {useFrameSelection} from '../hooks/frame-selection';
import {useConfigurationStorage, usePictureCardColumnsStorage, usePicturesStorage, usePixelGridOverlayStorage} from '../hooks/project';
import {options7800Of} from '../hooks/rom-7800';
import {useEditorZoom, ZOOM_LEVELS} from '../hooks/zoom';
import {CLOCK_ASPECT_PER_LINE_PAIR} from '../utils/pixel-aspect';
import {PICTURE_DEFAULT_DURATION_7800, PICTURE_MAX_HEIGHT_7800, newPicture7800, pictureFrameDuration7800, pictureHeight7800, pictureLoops7800, pictureMaxWidth7800,
  pictureWidth7800, processPicturesStorageDefaults} from '../utils/pictures-7800';
import {resizePixelMatrixHeight} from '../utils/pixels';
import {recordFieldsChange} from '../utils/row-color-history';
import {resizeRowsToWidth, scaleRowsToWidth} from '../utils/wide-sprite';
import {FORMATS_7800, FORMAT_DESCRIPTIONS_7800, cellColors7800Of, clampValue, formatOf, formatsOfScreen, indexColors7800Of, palettes7800Of,
  palettesShownOf, palettesUsableOf, paletteOf, widthStepOf} from '../utils/sprite-7800';

// The pixel editor's width at zoom 1 for a picture 8 pixels wide (the Sprite tab's).
const EDITOR_BASE_WIDTH = 275;
const ZOOM_LEVELS_PICTURES = [0.125, 0.25, ...ZOOM_LEVELS];
const BYTES_ESTIMATE_TITLE = 'About this many bytes of ROM: each line of the picture, rounded up to whole zones, its bytes across (the build ' +
  'cuts it into pieces of up to 32 bytes; a little code to plot each piece comes on top)';
// (The image copied with a card's Copy button, for Paste on any picture card: {pixels}.)
const copiedPicture = ref(null);

// The Pictures tab of a second console project (asked 2026-12-17): see utils/pictures-7800.js.
export default defineComponent({
  components: {ConfirmDeleteMenu, EditorZoom, FrameSelectMark, GraphicBytes, GraphicEditorToolbar, Palettes7800, PixelEditor, PixelGridToggle},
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
    const cardColumns = usePictureCardColumnsStorage();
    const {isCollapsed, toggleCollapsed} = useCollapsedIds('pictures-7800');
    const drawValue = ref(1);

    // The cards selected as on the Sprite tab (hooks/card-selection.js: Shift+click a run, Ctrl/Cmd+click one more; deleting one of
    // several selected deletes them all, dragging one moves them all); the card clicked last is the one the toolbar works on.
    const selectedCardId = ref(null);
    const {selectedCardIds, selectCard, deselectCard, idsToDelete, deleteQuestion} =
      useCardSelection(() => state.value.pictures.map((picture) => picture.id), selectedCardId);
    const selectedPicture = computed(() => state.value.pictures.find((picture) => picture.id === selectedCardId.value) || null);
    // The frame last drawn on (the toolbar's), outlined blue while its card is selected and grey when no card is (as a sprite frame).
    const {selectFrame, isFrameSelected, framesToDelete, deleteFrameQuestion, forgetFrames} = useFrameSelection();
    const frameOwner = (picture) => `picture${picture.id}`;
    const activeFrameEditor = ref(null);
    const activePictureId = ref(null);
    const activeFrameId = ref(null);
    const setActiveFrame = (editor, pictureId, frameId) => {
      activeFrameEditor.value = editor;
      activePictureId.value = pictureId;
      activeFrameId.value = frameId;
    };
    const frameHighlightState = (picture, frame) => {
      if (activePictureId.value !== picture.id || activeFrameId.value !== frame.id) return null;
      return selectedPicture.value && selectedPicture.value.id === picture.id ? 'blue' : 'grey';
    };
    const pixelEditorRefKey = (picture, frame) => `pixelEditor_${picture.id}_${frame.id}`;
    // The editor the toolbar works on: the frame last drawn on in the selected card, else that card's first frame.
    const effectiveFrameEditor = computed(() => {
      const picture = selectedPicture.value;
      if (activeFrameEditor.value && picture && activePictureId.value === picture.id) return activeFrameEditor.value;
      if (picture && picture.frames.length) {
        const refs = instance.proxy.$refs[pixelEditorRefKey(picture, picture.frames[0])];
        return Array.isArray(refs) ? refs[0] || null : refs || null;
      }
      return null;
    });

    const format = (picture) => formatOf(picture, screen.value);
    const palette = (picture) => paletteOf(picture, format(picture));
    const width = (picture) => pictureWidth7800(picture);
    const height = (picture) => pictureHeight7800(picture);
    const widthStep = (picture) => widthStepOf(format(picture));
    const maxWidth = (picture) => pictureMaxWidth7800(format(picture));
    const pixelWidth = (picture) => (format(picture).startsWith('320') ? 0.5 : 1);
    const frameEditorWidth = (picture) => `${Math.round(EDITOR_BASE_WIDTH * zoom.value * pixelWidth(picture) * (width(picture) / 8))}px`;
    // With the cards in columns, a column is as wide as the widest frame editor needs, and at least 520px (as on the Sprite tab).
    const cardColumnMin = () => {
      const widest = Math.max(0, ...state.value.pictures.map((picture) => parseInt(frameEditorWidth(picture), 10)));
      return `${Math.max(520, widest + 40)}px`;
    };
    const indexColors = (picture) => indexColors7800Of(format(picture), palette(picture), palettes.value);
    const drawColor = (picture) => {
      const colors = indexColors(picture);
      return colors[Math.min(colors.length, drawValue.value) - 1] || colors[0];
    };
    const cellColors = (picture, frame) => cellColors7800Of(format(picture), palette(picture), palettes.value, frame.pixels);
    const loops = (picture) => pictureLoops7800(picture);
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

    // The picture the palette cards and the Draw colors are of: the one selected, else the one of the frame last drawn on, else the first.
    const workedPicture = computed(() => selectedPicture.value ||
      state.value.pictures.find((picture) => picture.id === activePictureId.value) || state.value.pictures[0] || null);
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
    // (Every frame: they are all one size.)
    const handleSetFormat = (picture, value) => changePicture(picture, ['format7800', 'frames'], () => {
      const step = widthStepOf(value);
      const columns = Math.min(pictureMaxWidth7800(value), Math.max(step, Math.ceil(width(picture) / step) * step));
      Vue.set(picture, 'format7800', value);
      picture.frames = picture.frames.map((frame) => ({...frame,
        pixels: frame.pixels.map((row) => Array.from({length: columns}, (_, x) => clampValue(value, (row || [])[x])))}));
    });
    // Set size (the toolbar's, as the Sprite tab's, H): every frame of the selected picture, rows and columns added see-through at the
    // right and the bottom or taken off there, or the pictures scaled to the size (nearest neighbor); one Undo step.
    const sizeMenuVisible = ref(false);
    const widthMenuValue = ref(0);
    const heightMenuValue = ref(0);
    const sizeMenuScaleContents = ref(false);
    const openSizeMenu = () => {
      if (!selectedPicture.value) return;
      widthMenuValue.value = width(selectedPicture.value);
      heightMenuValue.value = height(selectedPicture.value);
      sizeMenuScaleContents.value = false;
    };
    const handleSetSizeHotkey = () => {
      if (!selectedPicture.value) return;
      openSizeMenu();
      sizeMenuVisible.value = true;
    };
    const handleSetSize = () => {
      const picture = selectedPicture.value;
      if (!picture) return;
      const step = widthStep(picture);
      const columns = Math.min(maxWidth(picture), Math.max(step, Math.round((Number(widthMenuValue.value) || step) / step) * step));
      const rows = Math.min(PICTURE_MAX_HEIGHT_7800, Math.max(1, Math.round(Number(heightMenuValue.value) || 1)));
      const scale = sizeMenuScaleContents.value;
      changePicture(picture, ['frames'], () => {
        picture.frames = picture.frames.map((frame) => {
          const across = scale ? scaleRowsToWidth(frame.pixels, columns) : resizeRowsToWidth(frame.pixels, columns);
          return {...frame, pixels: resizePixelMatrixHeight(across, rows, columns, scale)};
        });
      });
      sizeMenuVisible.value = false;
    };
    // The ROM bytes of a picture, about (see BYTES_ESTIMATE_TITLE): bytes across times its lines rounded up to whole zones.
    const bytesEstimate = (picture) => {
      const zone = options7800Of(configurationStorage.value || {}).zoneHeight || 16;
      return Math.ceil(width(picture) / widthStep(picture)) * Math.ceil(height(picture) / zone) * zone * picture.frames.length;
    };
    // Copy and Paste of a frame's image (as a sprite frame's), one Undo step. A picture of one frame takes the copy's size, fitted to its
    // format (its width to whole bytes of it, at most the screen's; at most the tallest picture); with more frames the copy is fitted to
    // their size (cut off or filled see-through at the right and the bottom). The numbers past the format's colors are brought down.
    const handleCopyFrame = (frame) => {
      copiedPicture.value = {pixels: frame.pixels.map((row) => row.slice())};
    };
    const handlePasteFrame = (picture, frame) => {
      if (!copiedPicture.value) return;
      const value = format(picture);
      const step = widthStepOf(value);
      const source = copiedPicture.value.pixels;
      const alone = picture.frames.length === 1;
      const rows = alone ? Math.min(PICTURE_MAX_HEIGHT_7800, Math.max(1, source.length)) : height(picture);
      const columns = alone ? Math.min(pictureMaxWidth7800(value), Math.max(step, Math.ceil(Math.max(...source.map((row) => row.length), 1) /
        step) * step)) : width(picture);
      changePicture(picture, ['frames'], () => {
        picture.frames = picture.frames.map((each) => (each !== frame ? each : {...each,
          pixels: Array.from({length: rows}, (_, y) => Array.from({length: columns}, (__, x) => clampValue(value, (source[y] || [])[x] || 0)))}));
      });
    };
    // The + after the frames (as the Sprite tab's): with a frame of this picture last drawn on, a copy of it right after it, with its
    // duration; else a copy of the last frame at the end. A frame deleted, or every selected frame of the picture when it is one of them
    // (a picture keeps one at least).
    const handleAddFrame = (picture) => changePicture(picture, ['frames'], () => {
      const frames = picture.frames;
      const selectedIndex = activePictureId.value === picture.id ? frames.findIndex((frame) => frame.id === activeFrameId.value) : -1;
      const previous = selectedIndex >= 0 ? frames[selectedIndex] : frames[frames.length - 1];
      const id = frames.reduce((highest, frame) => Math.max(highest, Number(frame.id) || 0), 0) + 1;
      const added = {id, pixels: previous.pixels.map((row) => row.slice()),
        duration: selectedIndex >= 0 ? previous.duration : PICTURE_DEFAULT_DURATION_7800};
      const next = frames.slice();
      next.splice(selectedIndex >= 0 ? selectedIndex + 1 : next.length, 0, added);
      picture.frames = next;
    });
    const handleDeleteFrame = (picture, frame) => {
      const doomed = framesToDelete(frameOwner(picture), picture.frames, frame);
      if (picture.frames.length - doomed.length < 1) return;
      changePicture(picture, ['frames'], () => {
        picture.frames = picture.frames.filter(({id}) => !doomed.includes(id));
      });
      forgetFrames(doomed);
    };
    const handleSetDuration = (picture, frame, value) => changePicture(picture, ['frames'], () => {
      picture.frames = picture.frames.map((each) => (each !== frame ? each : {...each, duration: pictureFrameDuration7800({duration: value})}));
    });
    // A copy of a picture after it, with the next free ID (the blocks name pictures by ID, so the others keep theirs).
    const handleDuplicatePicture = (picture) => {
      const id = state.value.pictures.reduce((highest, other) => Math.max(highest, Number(other.id) || 0), 0) + 1;
      const copy = {...JSON.parse(JSON.stringify(picture)), id, name: `${picture.name || 'Picture'} copy`};
      const at = state.value.pictures.indexOf(picture);
      state.value.pictures.splice(at + 1, 0, copy);
      selectCard(id);
      redraw();
    };
    const handleAddPicture = () => {
      const id = state.value.pictures.reduce((highest, picture) => Math.max(highest, Number(picture.id) || 0), 0) + 1;
      state.value.pictures.push(newPicture7800(id, formats.value[0]));
      selectCard(id);
      redraw();
    };
    // The picture, or every selected one when it is one of them (through the card delete history: Undo puts them back). The blocks that
    // show one are left as they are: the build names them.
    const handleDeletePicture = (picture) => {
      const doomed = idsToDelete(picture.id);
      const before = beginCardDelete();
      state.value.pictures = state.value.pictures.filter((other) => !doomed.includes(other.id));
      if (doomed.includes(selectedCardId.value)) deselectCard();
      redraw();
      recordCardDelete(before);
    };

    // The cards and the frames of a card dragged to a new place (as on the Sprite tab; Undo puts them back). A picture keeps its ID, which
    // the blocks name it by.
    const {dragAttrs, dragCardClass, dragHandleListeners, dragTargetListeners} = useDragReorder(
        () => state.value.pictures,
        (items) => {
          state.value.pictures = items;
          redraw();
        },
        () => state.value.pictures.map((picture, index) => (selectedCardIds.value.includes(picture.id) ? index : -1))
            .filter((index) => index >= 0),
        {sideBySide: () => cardColumns.value},
    );
    const frameDrags = new Map();
    const frameDrag = (picture) => {
      const current = () => state.value.pictures.find(({id}) => id === picture.id) || picture;
      if (!frameDrags.has(picture)) {
        frameDrags.set(picture, useDragReorder(
            () => current().frames,
            (items) => {
              current().frames = items;
              redraw();
            },
        ));
      }
      return frameDrags.get(picture);
    };
    // (A frame is dragged from any part of it that is not the drawing, a field or a button, as a sprite frame.)
    const FRAME_DRAG_BLOCKED = 'canvas, input, textarea, select, button, a, .v-input, .v-btn, .editor-sidebar';
    let armedFrame = null;
    const armFrameDrag = (event, picture, frame) => {
      const armed = event.button === 0 && !event.target.closest(FRAME_DRAG_BLOCKED);
      armedFrame = armed ? `${picture.id}:${frame.id}` : null;
      event.currentTarget.draggable = armed;
    };
    const disarmFrameDrag = (event) => {
      armedFrame = null;
      if (event && event.currentTarget) event.currentTarget.draggable = false;
    };
    const frameHandleListeners = (picture, frameIndex) => {
      const listeners = frameDrag(picture).dragHandleListeners(frameIndex);
      return {
        dragend: (event) => {
          disarmFrameDrag(event);
          listeners.dragend(event);
        },
        dragstart: (event) => {
          if (!armedFrame) return;
          listeners.dragstart(event);
          const box = event.currentTarget.closest('.pixel-editor-container');
          if (box && event.dataTransfer.setDragImage) {
            const rect = box.getBoundingClientRect();
            event.dataTransfer.setDragImage(box, event.clientX - rect.left, event.clientY - rect.top);
          }
        },
      };
    };

    return {Vue, state, save, formats, zoom, zoomLevels: ZOOM_LEVELS_PICTURES, showPixelGrid, cardColumns, cardColumnMin, drawValue, format,
      palette, width, height, widthStep, maxWidth, pixelWidth, frameEditorWidth, indexColors, drawColor, cellColors, normalizer, formatDescriptions,
      paletteItems, changePicture, workedPicture, paletteCardsSelected, paletteCardsUsable, paletteCardTitle, handleSelectPalette,
      handleSetFormat, handleAddPicture, handleDeletePicture, MAX_HEIGHT: PICTURE_MAX_HEIGHT_7800, CLOCK_ASPECT_PER_LINE_PAIR,
      isCollapsed, toggleCollapsed, bytesEstimate, BYTES_ESTIMATE_TITLE, copiedPicture, handleCopyFrame, handlePasteFrame,
      handleDuplicatePicture, loops, handleAddFrame, handleDeleteFrame, handleSetDuration,
      selectedCardId, selectedCardIds, selectCard, deselectCard, deleteQuestion, selectedPicture, selectFrame, isFrameSelected,
      deleteFrameQuestion, frameOwner, setActiveFrame, frameHighlightState, pixelEditorRefKey, effectiveFrameEditor,
      sizeMenuVisible, widthMenuValue, heightMenuValue, sizeMenuScaleContents, openSizeMenu, handleSetSizeHotkey, handleSetSize,
      dragAttrs, dragCardClass, dragHandleListeners, dragTargetListeners, frameDrag, frameHandleListeners, armFrameDrag, disarmFrameDrag};
  },
});
</script>

<style scoped>
/* The Sprite tab's look (components/PlayerEditor.vue, asked 2026-12-20: "you didn't copy the exact layout of sprites for pictures"):
   these are its rules for the parts the cards here have, with its comments there. The selected card's outline is App.vue's shared
   .animation-card-selected. */
.editor-container {
  position: absolute;
  overflow: auto;
  top: 0;
  bottom: 0;
  width: 100%;
}

.entry-list-item {
  padding-left: 0;
  padding-right: 0;
}

.animation-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 4px;
}

.animation-list-columns {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--sprite-card-min, 520px)), 1fr));
  align-items: start;
}

/* (Here in one column too: a picture can be as wide as the screen, wider than its card at the larger zooms; its frame shrinks to the card.) */
.pixel-editor-parent-container,
.pixel-editor-container {
  max-width: 100%;
}

.animation-frame-list {
  padding: 0;
  margin-top: 8px;
}

.pixel-editor-container {
  position: relative;
  padding-top: 8px;
  cursor: grab;
}

.pixel-editor-parent-container.drag-reorder-over {
  border-top: none !important;
  border-left: 3px solid var(--v-primary-base, #1976d2) !important;
}

.pixel-editor-parent-container.drag-reorder-over.drag-reorder-over-after {
  border-left: none !important;
  border-right: 3px solid var(--v-primary-base, #1976d2) !important;
}

.entry-list-item >>> .v-list-item__content {
  padding: 0;
  overflow: visible;
  min-width: 0;
}

.animation-card {
  position: relative;
  width: 100%;
  padding: 12px 16px;
}

.animation-card-open {
  padding-bottom: 19px;
}

.animation-drag-handle {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 32px;
  cursor: grab;
}

.drag-reorder-dragging {
  opacity: 0.4;
}

.drag-reorder-over {
  border-top: 3px solid var(--v-primary-base, #1976d2) !important;
}

.pixel-editor-parent-container {
  display: inline-block;
  vertical-align: middle;
  padding-left: 0;
}

.frame-number-badge {
  text-align: left;
  font-size: 0.75rem;
  font-family: monospace;
  opacity: 0.75;
  margin-top: -8px;
}

.pixel-editor-parent-container >>> .editor-with-sidebar {
  margin-top: 6px;
}

.animation-collapse-btn {
  top: 2px !important;
  left: 4px !important;
  box-shadow: none !important;
}

.animation-id-badge {
  position: absolute;
  top: 8px;
  left: 32px;
  font-size: 0.75em;
  font-family: monospace;
  opacity: 0.6;
}

.animation-name-field {
  margin-top: 30px;
  margin-bottom: -15px;
}

.animation-preview-scale-toggle {
  margin: 13px 40px 0 0;
}

.animation-7800-controls {
  display: flex;
  align-items: flex-end;
  flex-wrap: wrap;
  gap: 4px 16px;
}

.animation-7800-controls .animation-preview-scale-toggle {
  margin-right: 0;
}

.animation-7800-palette {
  flex: 0 0 96px;
  font-size: 13px;
}

.animation-preview-scale-toggle >>> .v-btn {
  height: 24px !important;
  min-width: 32px !important;
  font-size: 11px;
}

.animation-preview-scale-toggle >>> .v-btn.v-btn--active {
  background-color: var(--v-primary-base, #1976d2) !important;
  color: #fff !important;
}

.animation-corner-toolbar {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  gap: 4px;
}

.frame-corner-toolbar {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  gap: 4px;
}

.pixel-editor-container-wide >>> .pixel-editor-toolbar-row {
  flex-wrap: nowrap;
}

.pixel-editor-container-active >>> .v-card,
.pixel-editor-container[data-frame-selected] >>> .v-card {
  border-color: var(--v-primary-base, #1976d2) !important;
  outline: 2px solid var(--v-primary-base, #1976d2) !important;
}

.pixel-editor-container-active-grey >>> .v-card {
  border-color: rgba(0, 0, 0, 0.24) !important;
  outline: 2px solid rgba(0, 0, 0, 0.24) !important;
}

.unified-toolbar-height-btn {
  width: auto !important;
  min-width: 0 !important;
  margin-left: 0 !important;
  padding: 0 4px !important;
  font-size: 0.75rem;
  color: rgba(0, 0, 0, 0.55);
  background-color: transparent !important;
  box-shadow: none !important;
}

.unified-toolbar-height-btn::before {
  display: none;
}

.unified-toolbar-height-btn:not(.v-btn--disabled):hover {
  color: rgba(0, 0, 0, 0.87) !important;
}

.unified-toolbar-height-btn:not(.v-btn--disabled):active {
  transform: scale(0.92);
}

.unified-toolbar-height-btn >>> .v-icon {
  font-size: 16px;
  margin-top: -1px;
  transition: color 0.15s ease;
}

.unified-toolbar-scale-checkbox {
  margin-top: -30px;
  padding-left: 16px;
}

.add-frame-list-item {
  display: inline-block;
  vertical-align: middle;
  width: auto;
  margin-top: 16px;
  margin-left: -20px;
}

.add-frame-buttom {
  width: 36px;
  height: 36px;
}

.add-animation-buttom {
  bottom: 8px;
}

.v-btn--absolute {
  box-shadow: none !important;
}

.titlescreen-play-btn:active >>> .v-icon {
  color: var(--v-primary-base, #1976d2) !important;
}
</style>
