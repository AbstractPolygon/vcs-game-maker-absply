<template>
  <div>
    <v-card class="editor-container" :ripple="false" :style="{'--sticky-toolbar-offset': `${folderToolbarHeight}px`}" @click="deselectCard">
      <v-card-title>Pictures</v-card-title>
      <v-card-text class="tab-intro-section">
        <p class="v-messages theme--light v-messages__message player-intro-paragraph">
          Draw big pictures, shown behind the sprites with the "Show picture" block.
        </p>

        <!-- The folders are pinned above the toolbar of the graphics (which sticks just under them), as on the Sprite tab. -->
        <div ref="folderToolbar" class="picture-folder-toolbar tab-folder-toolbar tight-under-intro" :class="{'folder-toolbar-pinned': folderToolbarPinned}">
          <card-folder-bar
            :folders="foldersOf()"
            :current="openFolderId()"
            root-label="Pictures"
            noun="picture"
            :accept="draggingCardIndex !== null"
            @update:current="openFolder"
            @change="redraw"
            @add-folder="handleAddFolder"
            @delete-folder="handleDeleteFolder"
            @drop-cards="handleDropCards"
          />
        </div>

        <graphic-editor-toolbar :active-editor="effectiveFrameEditor" :card-columns.sync="cardColumns"
          card-columns-what="pictures" :show-color-swatch="false" :show-eyedropper="true" @height-hotkey="handleSetSizeHotkey">
          <template v-slot:zoom>
            <editor-zoom v-model="zoom" :levels="zoomLevels" />
          </template>
          <template v-slot:before-tools>
            <transparency-checker-toggle />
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
              :color-owner="titleScreen"
              color-owner-name="the title screen"
              :save-background="saveTitleScreen"
              :show-bands="false"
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
            v-for="{card: picture, index} in visibleEntries()"
            v-bind:key="picture.id"
          >
            <v-list-item-content>
              <entry-card
                class="animation-card picture-card"
                :class="[dragCardClass(index), {'animation-card-selected': selectedCardIds.includes(picture.id), 'animation-card-open': !isCollapsed(picture)}]"
                v-on="dragTargetListeners(index)"
                noun="picture"
                part="animation"
                :collapsed="isCollapsed(picture)"
                :handle-attrs="dragAttrs(index)"
                :handle-listeners="cardHandleListeners(index)"
                @select="selectCard(picture.id, $event)"
                @toggle="() => toggleCollapsed(picture)"
              >
                <v-list-item-title>
                  <div class="animation-id-badge card-id-badge"><span title="The number of this picture for the Show picture block">ID:{{ picture.id }}</span><graphic-bytes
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
                    <!-- (The color behind its see-through pixels with the checkerboard off, for the editor only; asked 2026-12-21: "checkerboard
                         when on, when off, let user set bg color like on playfields".) -->
                    <div v-if="!showChecker" class="picture-backdrop" @click.stop>
                      <span class="picture-backdrop-label">Background</span>
                      <color-swatch-picker
                        :value="backdropByteOf(picture)"
                        atari7800
                        square
                        clear-label="Use the screen color"
                        :title="hasBackdrop(picture) ? 'The color behind see-through pixels here' : 'Behind see-through pixels: the screen color'"
                        @input="(byte) => handleSetBackdrop(picture, byte)"
                      />
                    </div>
                  </div>

                  <div class="animation-corner-toolbar card-corner-toolbar flat-icon-row">
                    <confirm-delete-menu
                      :title="deleteQuestion(picture.id, 'picture')"
                      :selected="picture.id === selectedCardId && selectedCardIds.includes(picture.id)"
                      :activator-title="deleteQuestion(picture.id, 'picture').replace('?', '')"
                      @confirm="handleDeletePicture(picture)"
                    />
                    <v-btn
                      icon
                      small
                      title="Duplicate this picture"
                      class="titlescreen-play-btn flat-icon-btn"
                      @click.stop="() => handleDuplicatePicture(picture)"
                    >
                      <v-icon>mdi-content-duplicate</v-icon>
                    </v-btn>
                    <!-- Import (asked 2026-12-21, as the Sprite tab's): images as frames, in their colors (utils/palette-import-7800.js). -->
                    <v-menu
                      top
                      :close-on-content-click="false"
                      :value="importMenuOpenId === picture.id"
                      @input="(open) => { if (!open) importMenuOpenId = null; }"
                    >
                      <template v-slot:activator="{ attrs }">
                        <v-btn
                          title="Import frames from image files"
                          icon
                          small
                          class="import-icon-btn flat-icon-btn"
                          v-bind="attrs"
                          @click.stop="importMenuOpenId = picture.id"
                        >
                          <v-icon>mdi-image-multiple</v-icon>
                        </v-btn>
                      </template>
                      <v-card @click.native.stop>
                        <v-card-text class="import-picture-menu">
                          <v-btn
                            color="primary"
                            block
                            title="Each image a frame in its colors, in the palette that holds them (asked when none does); see-through pixels stay see-through"
                            @click="() => { importMenuOpenId = null; handleImportFrames(picture); }"
                          >
                            Choose images&hellip;
                          </v-btn>
                          <v-checkbox
                            v-model="replaceFramesOnImport"
                            label="Replace frames"
                            title="Replace the frames, the picture taking the first image's size; off, added after them at the picture's size"
                            hide-details
                          />
                        </v-card-text>
                      </v-card>
                    </v-menu>
                    <!-- Preview (asked 2026-12-21, as the other graphic cards'): the picture alone in the emulator (hooks/rom.js
                         buildPicturePreviewRom). -->
                    <v-btn
                      :title="testingId === picture.id ? 'Building...' :
                        buildInProgress ? 'Another build is already running - try again once it finishes' :
                        'Test this picture in the emulator'"
                      icon
                      small
                      :disabled="buildInProgress && testingId !== picture.id"
                      :loading="testingId === picture.id"
                      class="titlescreen-play-btn flat-icon-btn"
                      @click.stop="() => handleTestPicture(picture)"
                    >
                      <v-icon>mdi-play</v-icon>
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
                        :offColor="offColorOf(picture)"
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
                            class="flat-icon-btn"
                            @click="() => handleCopyFrame(frame)"
                          >
                            <v-icon>mdi-content-copy</v-icon>
                          </v-btn>
                          <v-btn
                            icon
                            small
                            :disabled="!copiedPicture"
                            title="Paste the copied image onto this frame"
                            class="flat-icon-btn"
                            @click="() => handlePasteFrame(picture, frame)"
                          >
                            <v-icon>mdi-content-paste</v-icon>
                          </v-btn>
                        </template>
                        <template v-slot:badge>
                          <div class="frame-number-badge" :title="`Frame ${frameIndex + 1} of the picture (Set picture frame takes this number)`">ID:{{ frameIndex + 1 }}</div>
                          <div class="frame-corner-toolbar card-corner-toolbar flat-icon-row">
                            <confirm-delete-menu
                              v-if="picture.frames.length > 1"
                              :title="() => deleteFrameQuestion(frameOwner(picture), picture.frames, frame)"
                              :selected="frameHighlightState(picture, frame) === 'blue'"
                              :select-priority="2"
                              :activator-title="() => deleteFrameQuestion(frameOwner(picture), picture.frames, frame).replace('?', '') + ' (Ctrl+click or Shift+click frames outside their pixels to select several)'"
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
              </entry-card>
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
import EntryCard from '../components/EntryCard.vue';
import CardFolderBar from '../components/CardFolderBar.vue';
import {useCardFolders} from '../hooks/card-folders';
import {usePinnedFolders} from '../hooks/pinned-toolbar';
import Vue from 'vue';
import {computed, defineComponent, getCurrentInstance, ref} from '@vue/composition-api';

import ColorSwatchPicker from '../components/ColorSwatchPicker.vue';
import ConfirmDeleteMenu from '../components/ConfirmDeleteMenu.vue';
import EditorZoom from '../components/EditorZoom.vue';
import FrameSelectMark from '../components/FrameSelectMark';
import GraphicBytes from '../components/GraphicBytes.vue';
import GraphicEditorToolbar from '../components/GraphicEditorToolbar.vue';
import Palettes7800 from '../components/Palettes7800.vue';
import PixelEditor from '../components/PixelEditor.vue';
import PixelGridToggle from '../components/PixelGridToggle.vue';
import TransparencyCheckerToggle from '../components/TransparencyCheckerToggle.vue';
import {useTransparencyChecker} from '../hooks/transparency-checker';
import {useCardSelection} from '../hooks/card-selection';
import {useCollapsedIds} from '../hooks/collapse';
import {beginCardDelete, recordCardDelete} from '../hooks/delete-history';
import {useDragReorder} from '../hooks/drag-reorder';
import {useFrameSelection} from '../hooks/frame-selection';
import {useConfigurationStorage, usePictureCardColumnsStorage, usePicturesStorage, usePixelGridOverlayStorage, useTitleScreenStorage} from '../hooks/project';
import {buildPicturePreviewRom, useBuildInProgress} from '../hooks/rom';
import {options7800Of} from '../hooks/rom-7800';
import {useEditorZoom, ZOOM_LEVELS} from '../hooks/zoom';
import {CLOCK_ASPECT_PER_LINE_PAIR} from '../utils/pixel-aspect';
import {PICTURE_DEFAULT_DURATION_7800, PICTURE_MAX_HEIGHT_7800, newPicture7800, pictureFrameDuration7800, pictureHeight7800, pictureLoops7800, pictureMaxWidth7800,
  pictureWidth7800, processPicturesStorageDefaults} from '../utils/pictures-7800';
import {processTitleScreenStorageDefaults} from '../blocks/titlescreen';
import {loadImageFromFile, openFileDialogMultiple, sortImportedAnimationFrameFiles} from '../utils/file';
import {createFittedCanvas} from '../utils/image';
import {importSize7800} from '../utils/picture-import-7800';
import {canvasColors7800, cssToColor7800} from '../utils/palette-import-7800';
import {fitImportPalettesAsking7800, recordImportChange7800} from '../hooks/palette-import-7800';
import {resizePixelMatrixHeight} from '../utils/pixels';
import {recordFieldsChange} from '../utils/row-color-history';
import {resizeRowsToWidth, scaleRowsToWidth} from '../utils/wide-sprite';
import {FORMATS_7800, FORMAT_DESCRIPTIONS_7800, backgroundPalettes7800Of, cellColors7800Of, color7800ToCss, clampValue, formatOf, formatsOfScreen, indexColors7800Of,
  palettesShownOf, palettesUsableOf, paletteOf, widthStepOf} from '../utils/sprite-7800';

// The pixel editor's width at zoom 1 for a picture 8 pixels wide (the Sprite tab's).
const EDITOR_BASE_WIDTH = 275;
const ZOOM_LEVELS_PICTURES = [0.125, 0.25, ...ZOOM_LEVELS];
const BYTES_ESTIMATE_TITLE = 'About how many ROM bytes this picture takes; a build measures it';
// (The image copied with a card's Copy button, for Paste on any picture card: {pixels}.)
const copiedPicture = ref(null);

// The Pictures tab of a second console project (asked 2026-12-17): see utils/pictures-7800.js.
export default defineComponent({
  components: {EntryCard, CardFolderBar, ColorSwatchPicker, ConfirmDeleteMenu, EditorZoom, FrameSelectMark, GraphicBytes, GraphicEditorToolbar, Palettes7800, PixelEditor, PixelGridToggle, TransparencyCheckerToggle},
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
    // The palettes shown and edited here are the title screen's (asked 2026-12-21: "pictures tab should use the same palettes from title
    // screen"; the Title tab's copy, each color the project's until changed there or here). In the game a picture is still drawn in the
    // game's palettes.
    const titleScreenStorage = useTitleScreenStorage();
    // (The Title tab's defaults step: a project whose title was never opened gets one, so the colors set here have a place to stay.)
    const titleScreen = computed(() => processTitleScreenStorageDefaults(titleScreenStorage));
    const saveTitleScreen = () => {
      titleScreenStorage.value = titleScreenStorage.value;
    };
    const palettes = computed(() => backgroundPalettes7800Of(configurationStorage.value || {}, titleScreen.value));
    const zoom = useEditorZoom('pictures', 0.25, ZOOM_LEVELS_PICTURES);
    const showPixelGrid = usePixelGridOverlayStorage();
    const {showChecker, offColor, screenColor} = useTransparencyChecker();
    // A picture's background color (backdrop7800, a color byte, for the editor alone), else the screen color: what its see-through pixels
    // show with the checkerboard off.
    const hasBackdrop = (picture) => Number.isInteger(picture && picture.backdrop7800);
    const backdropByteOf = (picture) => (hasBackdrop(picture) ? picture.backdrop7800 : null);
    const offColorOf = (picture) => (showChecker.value ? null : hasBackdrop(picture) ? color7800ToCss(picture.backdrop7800) : offColor.value);
    const cardColumns = usePictureCardColumnsStorage();
    const {isCollapsed, toggleCollapsed} = useCollapsedIds('pictures-7800');
    const drawValue = ref(1);

    // The cards selected as on the Sprite tab (hooks/card-selection.js: Shift+click a run, Ctrl/Cmd+click one more; deleting one of
    // several selected deletes them all, dragging one moves them all); the card clicked last is the one the toolbar works on.
    const selectedCardId = ref(null);
    const {selectedCardIds, selectCard, deselectCard, idsToDelete, deleteQuestion} =
      useCardSelection(() => visibleEntries().map(({card}) => card.id), selectedCardId);
    // The selected cards' indices in the whole list (a drag moves them all, and a folder takes them all).
    const getSelectedFullIndices = () => state.value.pictures.map((picture, index) => (selectedCardIds.value.includes(picture.id) ? index : -1))
        .filter((index) => index >= 0);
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
    const handleSetBackdrop = (picture, byte) => {
      const next = byte == null ? null : byte;
      if (backdropByteOf(picture) === next) return;
      changePicture(picture, ['backdrop7800'], () => {
        if (next === null) Vue.delete(picture, 'backdrop7800');
        else Vue.set(picture, 'backdrop7800', next);
      });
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
    // Import (as the Sprite tab's): each image a frame (files numbered in their names in that order) in its colors, the picture in the
    // palette of the title's that holds them, asked about when none does (asked 2026-12-28; utils/palette-import-7800.js: the palettes
    // overwritten so are the title's). With Replace frames the frames are replaced and the picture takes the first image's size (shrunk to
    // the widest and tallest a picture can be, its width in whole bytes) and the palette; else the images are added after them at its
    // size, in its palette (one image pixel a picture pixel, see-through past the image; an image larger than that is shrunk). A pixel
    // mostly see-through is see-through, and in an image without such pixels one of the screen color too.
    // One Undo step, with the palettes.
    const importMenuOpenId = ref(null);
    const replaceFramesOnImport = ref(false);
    const handleImportFrames = (picture) => openFileDialogMultiple('image/*').then((files) => {
      if (!files || !files.length) return null;
      return Promise.all(sortImportedAnimationFrameFiles(files).map(loadImageFromFile)).then((images) => {
        const replace = replaceFramesOnImport.value;
        const {columns, rows} = replace ? importSize7800(images[0].width, images[0].height, maxWidth(picture), PICTURE_MAX_HEIGHT_7800,
            widthStep(picture)) : {columns: width(picture), rows: height(picture)};
        const frames = images.map((img) => canvasColors7800(createFittedCanvas(img, 0, 0, img.width, img.height, columns, rows)));
        return fitImportPalettesAsking7800([{name: picture.name || `Picture ${picture.id}`, format: format(picture), frames,
          palette: palette(picture), starts: replace ? null : [palette(picture)]}], palettes.value, cssToColor7800(screenColor.value)).then((result) => {
          if (!result) return;
          const {palette: picked, frames: pixels} = result.results[0];
          recordImportChange7800({palettes: result.changed ? result.palettes : null, owner: titleScreen.value,
            targets: [{owner: picture, fields: ['frames', 'palette7800']}],
            change: () => {
              const kept = replace ? [] : picture.frames;
              let id = kept.reduce((highest, frame) => Math.max(highest, Number(frame.id) || 0), 0) + 1;
              if (replace) Vue.set(picture, 'palette7800', picked);
              picture.frames = [...kept, ...pixels.map((each) => ({id: id++, pixels: each, duration: PICTURE_DEFAULT_DURATION_7800}))];
            },
            afterChange: () => {
              saveTitleScreen();
              redraw();
            }});
        });
      });
    });
    // Preview: a ROM of the picture alone, in the middle of the screen.
    const testingId = ref(null);
    const buildInProgress = useBuildInProgress();
    const handleTestPicture = async (picture) => {
      if (buildInProgress.value) return;
      testingId.value = picture.id;
      try {
        await buildPicturePreviewRom(picture.id, picture.name, width(picture), height(picture), format(picture));
      } finally {
        testingId.value = null;
      }
    };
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
      state.value.pictures.push({...newPicture7800(id, formats.value[0]), ...newCardFolder()});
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
        getSelectedFullIndices,
        {sideBySide: () => cardColumns.value},
    );

    // Folders for the cards (hooks/card-folders.js, components/CardFolderBar.vue), as on the Sprite tab: a picture keeps its ID and its
    // place in the one list, a folder is only for looking after them. The folders are `folders` of the storage, a picture's its `folder`.
    const foldersOf = () => {
      if (!Array.isArray(state.value.folders)) state.value.folders = [];
      return state.value.folders;
    };
    const {openFolderId, visibleEntries, openFolder, newCardFolder, handleAddFolder, handleDeleteFolder, draggingCardIndex, wrapHandleListeners,
      handleDropCards} = useCardFolders({
      getCards: () => state.value.pictures,
      getFolders: foldersOf,
      setFolders: (folders) => {
        state.value.folders = folders;
      },
      refresh: redraw,
      getSelectedIndices: getSelectedFullIndices,
      deselectCard,
      tab: 'pictures',
    });
    const cardHandleListeners = wrapHandleListeners(dragHandleListeners);
    // The pinned folders: the toolbar under them sticks after them (hooks/pinned-toolbar.js).
    const {folderToolbar, folderToolbarHeight, folderToolbarPinned} = usePinnedFolders();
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

    return {Vue, state, save, titleScreen, saveTitleScreen, importMenuOpenId, replaceFramesOnImport, handleImportFrames, testingId, buildInProgress,
      handleTestPicture, formats, zoom, zoomLevels: ZOOM_LEVELS_PICTURES, showPixelGrid, showChecker, offColorOf, hasBackdrop, backdropByteOf, handleSetBackdrop, cardColumns, cardColumnMin, drawValue, format,
      palette, width, height, widthStep, maxWidth, pixelWidth, frameEditorWidth, indexColors, drawColor, cellColors, normalizer, formatDescriptions,
      paletteItems, changePicture, workedPicture, paletteCardsSelected, paletteCardsUsable, paletteCardTitle, handleSelectPalette,
      handleSetFormat, handleAddPicture, handleDeletePicture, MAX_HEIGHT: PICTURE_MAX_HEIGHT_7800, CLOCK_ASPECT_PER_LINE_PAIR,
      isCollapsed, toggleCollapsed, bytesEstimate, BYTES_ESTIMATE_TITLE, copiedPicture, handleCopyFrame, handlePasteFrame,
      handleDuplicatePicture, loops, handleAddFrame, handleDeleteFrame, handleSetDuration,
      selectedCardId, selectedCardIds, selectCard, deselectCard, deleteQuestion, selectedPicture, selectFrame, isFrameSelected,
      deleteFrameQuestion, frameOwner, setActiveFrame, frameHighlightState, pixelEditorRefKey, effectiveFrameEditor,
      sizeMenuVisible, widthMenuValue, heightMenuValue, sizeMenuScaleContents, openSizeMenu, handleSetSizeHotkey, handleSetSize,
      dragAttrs, dragCardClass, dragHandleListeners, dragTargetListeners, frameDrag, frameHandleListeners, armFrameDrag, disarmFrameDrag,
      redraw, foldersOf, openFolderId, visibleEntries, openFolder, handleAddFolder, handleDeleteFolder, draggingCardIndex, handleDropCards,
      cardHandleListeners, folderToolbar, folderToolbarHeight, folderToolbarPinned};
  },
});
</script>

<style scoped src="../styles/animation-cards.css"></style>
<style scoped>
/* A picture's background color swatch, after its play buttons. */
.picture-backdrop {
  display: flex;
  align-items: center;
  gap: 4px;
  align-self: flex-end;
}

.picture-backdrop-label {
  font-size: 12px;
}

/* (Here in one column too: a picture can be as wide as the screen, wider than its card at the larger zooms; its frame shrinks to the card.) */
.pixel-editor-parent-container,
.pixel-editor-container {
  max-width: 100%;
}

/* The Import menu of a picture card (as the Playfield tab's Tiled import menu). */
.import-picture-menu {
  width: 220px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.import-picture-menu >>> .v-input--selection-controls {
  margin-top: 0;
}
</style>
