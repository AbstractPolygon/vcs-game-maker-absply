<template>
  <div>
    <v-card class="editor-container" :ripple="false" :style="{'--sticky-toolbar-offset': `${folderToolbarHeight}px`}" @click="deselectCard">
      <v-card-title>{{ title }}</v-card-title>
      <v-card-text class="tab-intro-section">
        <p v-if="is7800Project" class="v-messages theme--light v-messages__message player-intro-paragraph">
          Draw sprite animations. Give one to a sprite with a "Sprite animation" block. Click a palette card to give it to the selected frames.
        </p>
        <p v-else class="v-messages theme--light v-messages__message player-intro-paragraph">
          Draw sprite animations. Give one to a player with a "Player animation" block.
        </p>

        <!-- The folders are pinned above the toolbar of the graphics (which sticks just under them), as on the Text tab. -->
        <div ref="folderToolbar" class="sprite-folder-toolbar tab-folder-toolbar tight-under-intro" :class="{'folder-toolbar-pinned': folderToolbarPinned}">
          <card-folder-bar
            :folders="foldersOf()"
            :current="openFolderId()"
            root-label="Sprites"
            noun="sprite"
            :accept="draggingCardIndex !== null"
            @update:current="openFolder"
            @change="refresh"
            @add-folder="handleAddFolder"
            @delete-folder="handleDeleteFolder"
            @drop-cards="handleDropCards"
          />
        </div>

        <graphic-editor-toolbar :active-editor="effectiveFrameEditor" :card-columns.sync="cardColumns" card-columns-what="animations"
          :show-color-swatch="!is7800Project" :show-eyedropper="is7800Project ? true : null" @height-hotkey="handleSetHeightHotkey">
          <template v-slot:zoom>
            <editor-zoom v-model="zoom" :levels="playerZoomLevels" />
          </template>
          <template v-slot:before-tools>
            <transparency-checker-toggle />
            <pixel-grid-toggle v-model="showPixelGrid" />
            <pixel-grid-toggle
              v-model="showPixelGridLabels"
              :icon="null"
              label="XY"
              title-on="Hide pixel coordinates (Shift+')"
              title-off="Show pixel coordinates (Shift+')"
              :disabled="!showPixelGrid"
              disabled-title="Turn on the pixel grid to show coordinates"
            />
          </template>
          <template v-slot:after-tools>
            <div class="text-center">
              <v-dialog
                v-model="heightMenuVisible"
                width="480"
              >
                <template v-slot:activator="{ on, attrs }">
                  <v-btn
                    text
                    small
                    class="unified-toolbar-height-btn"
                    :title="is7800Project ? 'Set size (H)' : 'Set height (H)'"
                    :disabled="!selectedAnimation"
                    v-bind="attrs"
                    v-on="on"
                    @click="openHeightMenu"
                  >
                    <v-icon>{{ is7800Project ? 'mdi-resize' : 'mdi-human-male-height-variant' }}</v-icon>
                  </v-btn>
                </template>

                <v-card>
                  <v-list>
                    <v-list-item>
                      <v-list-item-content>
                        <v-list-item-title>{{ is7800Project ? 'Set size' : 'Set height' }} for every frame on this card</v-list-item-title>
                      </v-list-item-content>
                    </v-list-item>
                  </v-list>

                  <v-divider></v-divider>

                  <v-list>
                    <!-- Atari 7800: the width too, in steps of the pixels a byte of the animation's format holds. -->
                    <v-list-item v-if="is7800Project && selectedAnimation">
                      <v-list-item-action>
                        <v-slider
                          v-model="widthMenuValue"
                          :min="widthStep7800(selectedAnimation)"
                          :max="MAX_WIDTH_7800"
                          :step="widthStep7800(selectedAnimation)"
                          label="Width"
                          class="align-center"
                          style="width: 400px"
                        >
                          <template v-slot:append>
                            <v-text-field
                              v-model="widthMenuValue"
                              class="mt-0 pt-0"
                              type="number"
                              :step="widthStep7800(selectedAnimation)"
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
                          :max="128"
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
                      v-model="heightMenuScaleContents"
                      label="Scale existing contents (nearest neighbor)"
                      hide-details
                      dense
                    />
                  </div>

                  <v-card-actions>
                    <v-spacer></v-spacer>

                    <v-btn
                      text
                      @click="heightMenuVisible = false"
                    >
                      Cancel
                    </v-btn>
                    <v-btn
                      color="primary"
                      text
                      @click="handleUnifiedSetHeight()"
                    >
                      {{ is7800Project ? 'Set size' : 'Set height' }}
                    </v-btn>
                  </v-card-actions>
                </v-card>
              </v-dialog>
            </div>
          </template>
          <template v-slot:extra-tools>
            <v-menu
              top
              :close-on-content-click="false"
              v-model="asepriteImportMenuOpen"
            >
              <template v-slot:activator="{ on, attrs }">
                <v-btn
                  icon
                  small
                  title="Import from Aseprite (sprite strip + .json)"
                  v-bind="attrs"
                  v-on="on"
                >
                  <v-icon>mdi-file-import-outline</v-icon>
                </v-btn>
              </template>

              <v-card>
                <v-card-text class="import-animation-menu import-aseprite-menu">
                  <v-btn
                    color="primary"
                    block
                    @click="() => { asepriteImportMenuOpen = false; handleImportAsepriteSheet(); }"
                  >
                    Choose .json + image&hellip;
                  </v-btn>
                  <v-checkbox
                    v-model="asepriteReplaceAnimations"
                    label="Replace animations"
                    hide-details
                  />
                </v-card-text>
              </v-card>
            </v-menu>
          </template>
          <template v-if="spriteColorsEnabled" v-slot:below-tools>
            <quick-color-palette v-model="selectedQuickColor" :active-editor="effectiveFrameEditor" />
          </template>
          <!-- Atari 7800: the 8 palettes of the project (3 colors each, P0C1 to P7C3) and the color to draw with, of the animation
               worked on (its format and palette). -->
          <template v-else-if="is7800Project" v-slot:below-tools>
            <palettes-7800
              collapse-name="player-7800-palettes"
              :selected="paletteCardsSelected7800"
              :usable="paletteCardsUsable7800"
              :card-title="paletteCardTitle7800"
              :draw-colors="indexColors7800(workedAnimation7800, workedFrame7800)"
              :draw-value.sync="drawValue7800"
              @select="handleSelectPalette7800"
            />
          </template>
        </graphic-editor-toolbar>
        <v-list class="animation-list" :class="{'animation-list-columns': cardColumns}" :style="cardColumns ? {'--sprite-card-min': cardColumnMin()} : null">
          <v-list-item
            class="entry-list-item"
            v-for="{card: animation, index} in visibleEntries()"
            v-bind:key="animation.id"
          >
            <v-list-item-content>
              <entry-card
                class="animation-card"
                :class="[dragCardClass(index), {'animation-card-selected': selectedCardIds.includes(animation.id), 'animation-card-open': !isCollapsed(animation)}]"
                v-on="dragTargetListeners(index)"
                noun="animation"
                part="animation"
                :collapsed="isCollapsed(animation)"
                :handle-attrs="dragAttrs(index)"
                :handle-listeners="cardHandleListeners(index)"
                @select="selectCard(animation.id, $event)"
                @toggle="() => toggleCollapsed(animation)"
              >
                <v-list-item-title>
                  <div class="animation-id-badge card-id-badge">ID:{{ animation.id }}<graphic-bytes :measured="measuredGraphicBytes.sprites[animation.id]" :graphic="animation"
                    :estimate="animationBytesEstimate(animation)" :estimate-title="is7800Project ? ANIMATION_BYTES_ESTIMATE_TITLE_7800 : null" /></div>
                  <v-text-field
                    class="animation-name-field"
                    label="Animation name"
                    v-model="animation.name"
                    @change="handleChildChange"
                  />

                  <!-- Sets this animation's real NUSIZ width (normal/double/
                       quad), not just a preview - the pixel grid still edits
                       at the real 8-pixel resolution underneath, but the
                       compiled ROM now sets player{N}size to match this
                       choice every frame the animation is active (see
                       processAnimation's comment in generators/
                       bbasic.js), overriding whatever a "Set player size"
                       block elsewhere set moments earlier for as long as
                       this animation stays selected. Per-animation, not
                       global or per-frame: different animations on the same
                       player commonly want different widths (e.g. a normal
                       walk cycle vs. a doubled-width "power-up" pose), so a
                       single shared setting couldn't represent both. -->
                  <v-btn-toggle
                    v-if="!isCollapsed(animation) && !is7800Project"
                    :value="animation.previewWidthScale || 1"
                    class="animation-preview-scale-toggle"
                    dense
                    mandatory
                    @change="(scale) => handleSetPreviewScale(animation, scale)"
                  >
                    <v-btn :value="1" x-small title="Normal (1x) width">1x</v-btn>
                    <v-btn :value="2" x-small title="Doubled (2x) width">2x</v-btn>
                    <v-btn :value="4" x-small title="Quadrupled (4x) width">4x</v-btn>
                  </v-btn-toggle>

                  <!-- A 16 pixel wide animation. Two sprites draw it, the player the left half and another sprite (a Player 2 to 9 picked
                       automatically with DPC+, the other player otherwise) the right half, which follows the player's frame, position,
                       width and flip. -->
                  <v-btn-toggle
                    v-if="!isCollapsed(animation) && !is7800Project"
                    :value="animation.wide ? 16 : 8"
                    class="animation-preview-scale-toggle"
                    dense
                    mandatory
                    @change="(width) => handleSetWide(animation, width === 16)"
                  >
                    <v-btn :value="8" x-small title="A sprite 8 pixels wide">8px</v-btn>
                    <v-btn
                      :value="16"
                      x-small
                      :title="isDpcPlus ? '16 pixels wide, drawn by two sprites' : '16 pixels wide, using the other player too'"
                    >16px</v-btn>
                  </v-btn-toggle>

                  <!-- DPC+ and PXE: each row of the animation 1 line tall (twice the rows in the same height) or 2 lines (the standard kernel's
                       look). The grid shows a 1 line row half as tall. See utils/sprite-lines.js. -->
                  <v-btn-toggle
                    v-if="!isCollapsed(animation) && isDpcPlus"
                    :value="animation.singleHeight ? 1 : 2"
                    class="animation-preview-scale-toggle"
                    dense
                    mandatory
                    @change="(lines) => handleSetSingleHeight(animation, lines === 1)"
                  >
                    <v-btn :value="1" x-small title="Each row 1 line tall: twice the rows in the same height (DPC+ and PXE)">1 LINE</v-btn>
                    <v-btn :value="2" x-small title="Each row 2 lines tall (as on the standard kernel)">2 LINE</v-btn>
                  </v-btn-toggle>

                  <!-- Atari 7800: the animation's format (of the two the screen shows), its palette and its width (in steps of the pixels
                       a byte of the format holds). See utils/sprite-7800.js. -->
                  <div v-if="!isCollapsed(animation) && is7800Project" class="animation-7800-controls">
                    <v-btn-toggle
                      :value="format7800(animation)"
                      class="animation-preview-scale-toggle"
                      dense
                      mandatory
                      @change="(format) => handleSetFormat7800(animation, format)"
                    >
                      <v-btn
                        v-for="format in formats7800"
                        :key="format"
                        :value="format"
                        x-small
                        :title="`${format}: ${formatDescriptions7800[format]}`"
                      >{{ format }}</v-btn>
                    </v-btn-toggle>
                    <v-select
                      :value="palette7800(animation)"
                      :items="paletteItems7800(animation)"
                      class="animation-7800-palette"
                      label="Palette"
                      dense
                      hide-details
                      @change="(palette) => handleSetPalette7800(animation, palette)"
                    />
                  </div>

                  <div class="animation-corner-toolbar card-corner-toolbar flat-icon-row">
                    <confirm-delete-menu
                      v-if="state.animations.length > 1"
                      :title="deleteQuestion(animation.id, 'animation')"
                      :selected="animation.id === selectedCardId && selectedCardIds.includes(animation.id)"
                      :activator-title="deleteQuestion(animation.id, 'animation').replace('?', '')"
                      @confirm="handleDeleteAnimation(animation)"
                    />
                    <v-btn
                      icon
                      small
                      title="Duplicate this animation"
                      class="titlescreen-play-btn flat-icon-btn"
                      @click.stop="() => handleDuplicateAnimation(animation)"
                    >
                      <v-icon>mdi-content-duplicate</v-icon>
                    </v-btn>
                    <v-menu
                          top
                          :close-on-content-click="false"
                          :value="importMenuOpenAnimationId === animation.id"
                          @input="(open) => { if (!open) importMenuOpenAnimationId = null; }"
                        >
                      <template v-slot:activator="{ attrs }">
                        <v-btn
                          title="Import animation frames from image files"
                          icon
                          small
                          class="import-icon-btn flat-icon-btn"
                          v-bind="attrs"
                          @click="importMenuOpenAnimationId = animation.id"
                        >
                          <v-icon>mdi-image-multiple</v-icon>
                        </v-btn>
                      </template>

                      <v-card>
                        <v-card-text class="import-animation-menu">
                          <v-btn
                            color="primary"
                            block
                            @click="() => { importMenuOpenAnimationId = null; handleImportAnimationFrames(animation); }"
                          >
                            Choose images&hellip;
                          </v-btn>
                          <v-btn
                            block
                            class="mt-2"
                            title="Frames from batari Basic sprite files, one file a frame"
                            @click="() => { importMenuOpenAnimationId = null; handleImportSpriteFiles(animation); }"
                          >
                            Choose .spr files&hellip;
                          </v-btn>
                          <v-checkbox
                            v-model="replaceFramesOnImport"
                            label="Replace frames"
                            hide-details
                          />
                          <v-checkbox
                            v-model="keepColorsOnImport"
                            label="Keep row colors"
                            :disabled="!replaceFramesOnImport"
                            hide-details
                          />
                        </v-card-text>
                      </v-card>
                    </v-menu>

                    <v-btn
                      :title="testingId === animation.id ? 'Building...' :
                        buildInProgress ? 'Another build is already running - try again once it finishes' :
                        `Test this animation (played by ${is7800Project ? 'Sprite' : 'Player'} 0) in the emulator`"
                      icon
                      small
                      :disabled="buildInProgress && testingId !== animation.id"
                      :loading="testingId === animation.id"
                      class="titlescreen-play-btn flat-icon-btn"
                      @click.stop="() => handleTestAnimation(animation)"
                    >
                      <v-icon>mdi-play</v-icon>
                    </v-btn>
                  </div>

                </v-list-item-title>
                <v-list v-if="!isCollapsed(animation)" class="animation-frame-list">
                  <v-list-item
                    v-for="(frame, frameIndex) in animation.frames"
                    v-bind:key="frame.id"
                    class="pixel-editor-parent-container"
                    :class="frameDrag(animation).dragCardClass(frameIndex)"
                    v-on="frameDrag(animation).dragTargetListeners(frameIndex)"
                  >
                    <div
                      class="pixel-editor-container"
                      :class="{
                        'pixel-editor-container-wide': zoom >= 1,
                        'pixel-editor-container-active': frameHighlightState(animation, frame) === 'blue',
                        'pixel-editor-container-active-grey': frameHighlightState(animation, frame) === 'grey',
                      }"
                      :style="{width: frameEditorWidth(animation)}"
                      v-on="frameHandleListeners(animation, frameIndex)"
                      @mousedown="(event) => armFrameDrag(event, animation, frame)"
                      @click="(event) => selectFrame(frameOwner(animation), animation.frames, frame, event)"
                      @mouseup="disarmFrameDrag"
                    >
                      <frame-select-mark :selected="() => isFrameSelected(frameOwner(animation), frame)" />
                      <v-text-field
                        label="Duration"
                        v-model.number="frame.duration"
                        hide-details
                        type="number"
                        min="1"
                        step="1"
                        @change="() => handleFrameDurationChange(frame)"
                      />
                      <pixel-editor
                        :ref="pixelEditorRefKey(animation, frame)"
                        :key="widthOf(animation)"
                        :width="widthOf(animation)"
                        :height="frame.pixels.length || 1"
                        :aspectRatio="(widthOf(animation) / (frame.pixels.length || 1)) * (is7800Project ? 1 : animation.previewWidthScale || 1) * CLOCK_ASPECT_PER_LINE_PAIR * rowAspectOf(animation)"
                        v-model="frame.pixels"
                        :fgColor="is7800Project ? drawColor7800(animation, frame) : fgColor"
                        :rowColors="is7800Project ? null : editorRowColors(frame)"
                        :indexColors="is7800Project ? indexColors7800(animation, frame) : null"
                        :cellColors="is7800Project ? cellColors7800(animation, frame) : null"
                        :cellColorsCover="is7800Project"
                        :offChecker="is7800Project || showChecker"
                        :offCheckerOver="!is7800Project"
                        :offColor="is7800Project ? offColor : null"
                        :normalizePixels="is7800Project ? normalizer7800(animation) : null"
                        @pick-value="(value) => { drawValue7800 = value; }"
                        :name="animation.name || name"
                        :showClearButton="true"
                        :showGrid="showPixelGrid"
                        :showCellIds="showPixelGrid && showPixelGridLabels"
                        :hideToolbar="true"
                        @input="handleChildChange"
                        @clear="() => handleClearRowColors(frame)"
                        @clear-colors="() => handleClearRowColors(frame)"
                        @move-rows="(move) => handleMoveRows(frame, move)"
                        @flip-rows="() => handleFlipRowColors(frame)"
                        @activate="(editorInstance) => setActiveFrame(editorInstance, animation.id, frame.id)"
                      >
                        <template v-if="spriteColorsEnabled" v-slot:sidebar>
                          <playfield-color-strip
                            :value="frame.rowColors"
                            :quickColors="spriteColorPalette"
                            :activeQuickColor="selectedQuickColor"
                            @input="(colors) => handleRowColorsInput(frame, colors)"
                          />
                        </template>
                        <template v-slot:toolbar-end>
                          <v-btn
                            icon
                            small
                            title="Copy this frame's image (and row colors, if any)"
                            class="flat-icon-btn"
                            @click="() => handleCopyFrame(frame)"
                          >
                            <v-icon>mdi-content-copy</v-icon>
                          </v-btn>
                          <v-btn
                            icon
                            small
                            :disabled="!copiedFrameData"
                            title="Paste copied image (and row colors, if any) onto this frame"
                            class="flat-icon-btn"
                            @click="() => handlePasteFrame(frame)"
                          >
                            <v-icon>mdi-content-paste</v-icon>
                          </v-btn>
                        </template>
                        <template v-slot:badge>
                          <div class="frame-number-badge">ID:{{ frameIndex + 1 }}</div>
                          <div class="frame-corner-toolbar card-corner-toolbar flat-icon-row">
                            <confirm-delete-menu
                              v-if="animation.frames.length > 1"
                              :title="() => deleteFrameQuestion(frameOwner(animation), animation.frames, frame)"
                              :selected="frameHighlightState(animation, frame) === 'blue'"
                              :select-priority="2"
                              :activator-title="() => deleteFrameQuestion(frameOwner(animation), animation.frames, frame).replace('?', '') + ' (Ctrl+click or Shift+click frames outside their pixels to select several)'"
                              @confirm="handleDeleteFrame(animation, frame)"
                            />
                            <v-btn
                              v-if="spriteColorsEnabled"
                              icon
                              small
                              title="Copy this frame's row colors only"
                              class="flat-icon-btn copy-paste-color-btn"
                              @click="() => handleCopyRowColors(frame)"
                            >
                              <v-icon>mdi-content-copy</v-icon>
                              <span class="copy-paste-color-badge">C</span>
                            </v-btn>
                            <v-btn
                              v-if="spriteColorsEnabled"
                              icon
                              small
                              :disabled="!copiedFrameRowColors"
                              title="Paste copied row colors only onto this frame"
                              class="flat-icon-btn copy-paste-color-btn"
                              @click="() => handlePasteRowColors(frame)"
                            >
                              <v-icon>mdi-content-paste</v-icon>
                              <span class="copy-paste-color-badge">C</span>
                            </v-btn>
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
                      @click="handleAddFrame(animation)"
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
      title="Add animation"
      dark
      absolute
      right
      fab
      @click="handleAddAnimation"
    >
      <v-icon>mdi-plus</v-icon>
    </v-btn>
  </div>
</template>
<script>
import EntryCard from './EntryCard.vue';
import {recordReorder} from '../hooks/reorder-history';
import {usePinnedFolders} from '../hooks/pinned-toolbar';
import Vue from 'vue';
import {computed, defineComponent, getCurrentInstance, ref} from '@vue/composition-api';
import {chunk, max} from 'lodash';

import CardFolderBar from '../components/CardFolderBar.vue';
import GraphicBytes from './GraphicBytes.vue';
import {estimateAnimationBytes, useMeasuredGraphicBytes} from '../utils/graphic-bytes';
import {ANIMATION_BYTES_ESTIMATE_TITLE_7800, estimateAnimationBytes7800} from '../utils/graphic-bytes-7800';
import ConfirmDeleteMenu from '../components/ConfirmDeleteMenu.vue';
import FrameSelectMark from '../components/FrameSelectMark';
import EditorZoom from '../components/EditorZoom.vue';
import GraphicEditorToolbar from '../components/GraphicEditorToolbar.vue';
import PixelEditor from '../components/PixelEditor.vue';
import PixelGridToggle from '../components/PixelGridToggle.vue';
import TransparencyCheckerToggle from '../components/TransparencyCheckerToggle.vue';
import {useTransparencyChecker} from '../hooks/transparency-checker';
import PlayfieldColorStrip from '../components/PlayfieldColorStrip.vue';
import QuickColorPalette from '../components/QuickColorPalette.vue';
import {useCollapsedIds} from '../hooks/collapse';
import {useDragReorder} from '../hooks/drag-reorder';
import {useCardFolders} from '../hooks/card-folders';
import {useCardSelection} from '../hooks/card-selection';
import {useFrameSelection} from '../hooks/frame-selection';
import {recordFieldsChange, recordRowColorsChange} from '../utils/row-color-history';
import {DEFAULT_ROW_COLOR, clearRowColors} from '../blocks/background';
import {DEFAULT_SPRITES, processPlayerAnimationsStorageDefaults} from '../generators/bbasic/sprites';
import {useColorPaletteStorage, useConfigurationStorage, useErrorStorage, usePixelGridLabelsStorage, usePixelGridOverlayStorage,
  useSpriteCardColumnsStorage} from '../hooks/project';
import {buildPlayerAnimationPreviewRom, useBuildInProgress} from '../hooks/rom';
import {useEditorZoom, ZOOM_LEVELS} from '../hooks/zoom';

// The Sprites tab zooms out further than the other tabs, down to 25%.
const PLAYER_ZOOM_LEVELS = [0.25, ...ZOOM_LEVELS];
import {colorByteToCss} from '../utils/palette';
import {playfieldToMatrix, resizePixelMatrixHeight, scaleRowColors, carryOverFrameColors} from '../utils/pixels';
import {rowColorsForMove} from '../utils/row-color-move';
import {loadImageFromFile, openFileDialogMultiple, sortImportedAnimationFrameFiles} from '../utils/file';
import {createCroppedResizedCanvas, createFittedCanvas, createResizedCanvas} from '../utils/image';
import {canvasColors7800, importSeeThrough7800} from '../utils/palette-import-7800';
import {fitImportPalettesAsking7800, recordImportChange7800} from '../hooks/palette-import-7800';
import {parseAsepriteSheet} from '../utils/aseprite';
import {tvFramesPerSecond} from '../utils/tv-standard';
import {escapeHtml} from '../utils/build-error';
import {clampFrameDuration} from '../utils/duration';
import {REMOVED, removeCards} from '../utils/card-refs';
import {parseSpriteFile, resizeRowsToWidth, scaleRowsToWidth, setAnimationWide, widthOfAnimation} from '../utils/wide-sprite';
import {CLOCK_ASPECT_PER_LINE_PAIR} from '../utils/pixel-aspect';
import {isSingleHeight} from '../utils/sprite-lines';
import {is7800} from '../utils/console';
import {options7800Of} from '../hooks/rom-7800';
import {FORMATS_7800, FORMAT_DESCRIPTIONS_7800, clampValue, formatOf, formatsOfScreen, framePaletteOf, palettes7800Of, palettesShownOf, palettesUsableOf, indexColors7800Of, cellColors7800Of,
  widthStepOf} from '../utils/sprite-7800';
import Palettes7800 from '../components/Palettes7800.vue';

// Width of one frame editor at 100% zoom. The container is normally sized by
// its  contents, so this pins it before the zoom factor is applied.
const EDITOR_BASE_WIDTH = 275;

// Clipboard for one frame's whole row-color list (see handleCopyRowColors/
// handlePasteRowColors) - module-scope, not a ref inside setup(), so a
// copied row-color set survives navigating away from this tab and back
// (this component is destroyed/recreated on navigation - see
// hooks/collapse.js's  comment on that lifecycle). null until the first
// copy. Same "module-scope ref shared across instances" pattern
// Configuration.vue's  collapsedSections uses for the same reason.
const copiedFrameRowColors = ref(null);

// Same reasoning/mechanism as copiedFrameRowColors just above, for the
// "standard" copy/paste pair (handleCopyFrame/handlePasteFrame) that copies
// a frame's whole image - {pixels, rowColors} together, not just one or the
// other. A separate clipboard from copiedFrameRowColors, not a shared one:
// copying a whole frame shouldn't clobber whatever the user last copied
// with the colors-only pair (or vice versa) if they're using both.
const copiedFrameData = ref(null);

export default defineComponent({
  components: {EntryCard, CardFolderBar, ConfirmDeleteMenu, EditorZoom, FrameSelectMark, GraphicBytes, GraphicEditorToolbar, PixelEditor, PixelGridToggle, Palettes7800, PlayfieldColorStrip, QuickColorPalette,
    TransparencyCheckerToggle},
  props: ['storageFactory', 'title', 'fgColor', 'name'],
  setup(props) {
    const instance = getCurrentInstance();

    // The pinned folders: the toolbar under them sticks after them (hooks/pinned-toolbar.js).
    const {folderToolbar, folderToolbarHeight, folderToolbarPinned} = usePinnedFolders();
    // 0.75, not the shared 100% default - same "this tab reads better at a
    // different starting zoom" reasoning useEditorZoom's comment already
    // documents for Text (200%) and Score (150%).
    const zoom = useEditorZoom(props.name, 0.75, PLAYER_ZOOM_LEVELS);
    // Shared across Player 0/1 AND the Background tab (see
    // PixelGridToggle.vue's  comment) - not per-player like zoom above.
    const showPixelGrid = usePixelGridOverlayStorage();
    const {showChecker, offColor} = useTransparencyChecker();
    const showPixelGridLabels = usePixelGridLabelsStorage();
    // The animation cards in several columns (the window wide enough for more than one) or in one.
    const cardColumns = useSpriteCardColumnsStorage();
    const editorWidth = computed(() => `${Math.round(EDITOR_BASE_WIDTH * zoom.value)}px`);
    // Widens the frame editor's  container by the SAME factor the
    // aspectRatio calculation below scales by, instead of just increasing
    // aspectRatio alone against a fixed-width container - confirmed as a
    // real bug that way: the proportion-wrapper's height is a PERCENTAGE OF
    // ITS WIDTH (padding-bottom: 100/aspectRatio%, see PixelEditor.vue),
    // so widening the aspect ratio while the container's  width stayed
    // fixed just made the box shorter, not wider. Scaling width and
    // aspectRatio by the same factor keeps the derived height exactly
    // where it was at 1x (height = width / aspectRatio - both the
    // numerator and denominator grow by the same factor, cancelling out),
    // so only the width actually changes as the toggle goes from 1x to 4x.
    const frameEditorWidth = (animation) =>
      `${Math.round(EDITOR_BASE_WIDTH * zoom.value * (is7800Project.value ? pixelWidth7800(animation) : (animation.previewWidthScale || 1)) * (widthOf(animation) / 8))}px`;
    // With the cards in columns, a column is as wide as the widest frame editor shown needs (zoomed in, or a wide animation), and at least
    // 520px; a card never gets wider than the list.
    const cardColumnMin = () => {
      const widest = Math.max(0, ...visibleEntries().map(({card}) => parseInt(frameEditorWidth(card), 10)));
      return `${Math.max(520, widest + 40)}px`;
    };
    const getMaxId = (elements) => {
      return max(elements.map((o) => o.id))||0;
    };

    const configurationStorage = useConfigurationStorage();

    // ---------------------------------------------------------------- Atari 7800 (Options tab: Console)
    // A sprite's pixels are numbers (0 see-through, 1 up to its format's colors), drawn in the colors its format and palette show
    // (utils/sprite-7800.js); each animation picks one of the two formats the screen (the display mode) shows, a palette, and a width.
    const is7800Project = computed(() => is7800(configurationStorage.value));
    const screen7800 = computed(() => options7800Of(configurationStorage.value || {}).displayMode);
    const formats7800 = computed(() => formatsOfScreen(screen7800.value));
    const palettes7800 = computed(() => palettes7800Of(configurationStorage.value || {}));
    const format7800 = (animation) => formatOf(animation, screen7800.value);
    // (A frame's palette: the one picked for it, or its animation's; without a frame, the animation's.)
    const palette7800 = (animation, frame) => framePaletteOf(animation, frame, format7800(animation));
    const widthStep7800 = (animation) => widthStepOf(format7800(animation));
    // (A 320 format's pixel is half as wide as a 160 one; a 7800 row is a line, half a 2600 row.)
    const pixelWidth7800 = (animation) => (format7800(animation).startsWith('320') ? 0.5 : 1);
    const MAX_WIDTH_7800 = 64;
    // The width of an animation's frames: on the 7800 its widest row (a whole number of the format's bytes when the build makes it).
    const widthOf = (animation) => (is7800Project.value ?
      Math.max(1, ...animation.frames.map((frame) => Math.max(0, ...(frame.pixels || []).map((row) => (row || []).length)))) :
      widthOfAnimation(animation));
    const rowAspectOf = (animation) => (is7800Project.value ? 2 * pixelWidth7800(animation) : (singleHeightOf(animation) ? 2 : 1));
    // The colors of an animation's numbers in its frames' pixel editors (see utils/sprite-7800.js).
    const indexColors7800 = (animation, frame) => (animation ? indexColors7800Of(format7800(animation), palette7800(animation, frame), palettes7800.value) : []);
    // The number to draw with, in every animation (the toolbar's Draw colors): an animation with fewer colors draws its last one.
    const drawValue7800 = ref(1);
    const drawColor7800 = (animation, frame) => {
      const colors = indexColors7800(animation, frame);
      return colors[Math.min(colors.length, drawValue7800.value) - 1] || colors[0];
    };
    // The pixels that do not show their number's color: the color they show over them (see utils/sprite-7800.js).
    const cellColors7800 = (animation, frame) => cellColors7800Of(format7800(animation), palette7800(animation, frame), palettes7800.value, frame.pixels);
    // After a stroke: the numbers past the format's colors brought down, and 320C's pairs given one color (the one just drawn).
    const normalizer7800 = (animation) => (after, before) => {
      const format = format7800(animation);
      return after.map((row, y) => {
        const out = row.map((value) => clampValue(format, value));
        if (format === '320C') {
          for (let x = 0; x + 1 < out.length; x += 2) {
            if (!out[x] || !out[x + 1] || out[x] === out[x + 1]) continue;
            const was = (before[y] || [])[x];
            if (was === out[x]) out[x] = out[x + 1];
            else out[x + 1] = out[x];
          }
        }
        return out;
      });
    };
    // The animation the toolbar's Draw colors are of: the one selected, or the one of the frame last worked on, or the first.
    const workedAnimation7800 = computed(() => {
      const animations = (state.value && state.value.animations) || [];
      return selectedAnimation.value || animations.find((animation) => animation.id === activeAnimationId.value) || animations[0] || null;
    });
    // Its frame the Draw colors and the palette cards are of: the one worked on, or the first.
    const workedFrame7800 = computed(() => {
      const animation = workedAnimation7800.value;
      if (!animation) return null;
      return (activeAnimationId.value === animation.id && animation.frames.find((frame) => frame.id === activeFrameId.value)) ||
        animation.frames[0] || null;
    });
    // The palette cards shown selected: the palettes the colors of that frame come from (160B: the four of its group; 320B: the group's
    // first only, the chip ignoring the low palette bits; 320C: the group's last three).
    const paletteCardsSelected7800 = computed(() => {
      const animation = workedAnimation7800.value;
      return animation ? palettesShownOf(format7800(animation), palette7800(animation, workedFrame7800.value)) : [];
    });
    // A card its format cannot take colors from (320B's 1 to 3 and 5 to 7, 320C's 0 and 4) is dimmed; a click on it picks its group.
    const paletteCardsUsable7800 = computed(() => {
      const animation = workedAnimation7800.value;
      return animation ? palettesUsableOf(format7800(animation)) : [0, 1, 2, 3, 4, 5, 6, 7];
    });
    const paletteCardTitle7800 = (palette) => {
      const animation = workedAnimation7800.value;
      if (paletteCardsUsable7800.value.includes(palette)) return `Palette ${palette}: click to use it for the selected frames`;
      const format = format7800(animation);
      const usable = palettesUsableOf(format);
      return `Palette ${palette}: a ${format} sprite takes its colors from palette ${usable.join(', ').replace(/, (\d)$/, ' or $1')} only`;
    };
    // A palette card picked: the selected frames of the animation (or the frame worked on) get that palette.
    const handleSelectPalette7800 = (palette) => {
      const animation = workedAnimation7800.value;
      if (!animation) return;
      const ids = selectedFrameIds(frameOwner(animation));
      const frames = ids.length ? animation.frames.filter((frame) => ids.includes(frame.id)) : [workedFrame7800.value].filter(Boolean);
      if (!frames.length) return;
      const saveAndRedraw = () => {
        handleChildChange();
        instance.proxy.$forceUpdate();
      };
      recordFieldsChange(frames.map((frame) => ({owner: frame, fields: ['palette7800']})), () => {
        frames.forEach((frame) => Vue.set(frame, 'palette7800', palette));
      }, {afterChange: saveAndRedraw});
      saveAndRedraw();
    };
    const formatDescriptions7800 = FORMAT_DESCRIPTIONS_7800;
    const paletteItems7800 = (animation) => {
      const step = FORMATS_7800[format7800(animation)].paletteStep;
      return Array.from({length: 8 / step}, (_, i) => i * step)
          .map((palette) => ({value: palette, text: step > 1 ? `${palette} to ${palette + step - 1}` : String(palette)}));
    };
    // A change to an animation or its frames that can be undone (see recordFieldsChange).
    const changeAnimation7800 = (animation, fields, change, frameFields = ['pixels']) => {
      const saveAndRedraw = () => {
        handleChildChange();
        instance.proxy.$forceUpdate();
      };
      recordFieldsChange([{owner: animation, fields}, ...animation.frames.map((frame) => ({owner: frame, fields: frameFields}))], change,
          {afterChange: saveAndRedraw});
      saveAndRedraw();
    };
    // A new format: the numbers past its colors brought down.
    const handleSetFormat7800 = (animation, format) => changeAnimation7800(animation, ['format7800'], () => {
      Vue.set(animation, 'format7800', format);
      animation.frames.forEach((frame) => {
        frame.pixels = (frame.pixels || []).map((row) => (row || []).map((value) => clampValue(format, value)));
      });
    });
    // The animation's palette: every frame of it takes it (the palettes picked for frames go).
    const handleSetPalette7800 = (animation, palette) => changeAnimation7800(animation, ['palette7800'], () => {
      Vue.set(animation, 'palette7800', palette);
      animation.frames.forEach((frame) => Vue.delete(frame, 'palette7800'));
    }, ['palette7800']);
    // The ROM bytes beside each animation's ID (see utils/graphic-bytes.js): one player's copy worked out from the pictures, or what the last build measured.
    const measuredGraphicBytes = useMeasuredGraphicBytes();
    const animationBytesEstimate = (animation) => (is7800(configurationStorage.value) ? estimateAnimationBytes7800(animation, configurationStorage.value) :
      estimateAnimationBytes(animation, configurationStorage.value || {}, (state.value && state.value.animations) || [animation]));
    const isDpcPlus = computed(() => (configurationStorage.value || {}).kernel === 'dpcplus' && !is7800Project.value);
    // (A 1 line animation's grid rows are half as tall: the build's rule, utils/sprite-lines.js.)
    const singleHeightOf = (animation) => isSingleHeight(animation, configurationStorage.value);
    // Per-row SPRITE colors (batari Basic playercolors/player1colors) - see
    // the Options tab's "Enable per-row Player 0/1 sprite colors"
    // toggles (still two independent, per-hardware-player toggles - see
    // generateConfiguration's  comment in generators/bbasic.js for why
    // player1colors is valid on its  but playercolors isn't). This
    // editor is now a SINGLE shared tab (one pool of animations either
    // hardware player can use - see PlayerEditorView.vue), not one instance
    // per player, so it has no "which player" context of its  anymore -
    // the row-color painting UI shows if EITHER player's  toggle is on,
    // since a shared animation's rowColors data is meaningful to show/edit
    // as long as at least one hardware player would actually render it.
    const spriteColorsEnabled = computed(() => {
      const config = configurationStorage && configurationStorage.value;
      return !!(config && !is7800(config) && (config.kernel === 'dpcplus' || config.enablePlayer0SpriteColors || config.enablePlayer1SpriteColors));
    });

    // Read-only here - components/QuickColorPalette.vue (mounted above)
    // owns writing to this same shared storage; this component only needs
    // the list itself, to pass into PlayfieldColorStrip's  quickColors
    // prop below.
    const colorPaletteStorage = useColorPaletteStorage();
    const spriteColorPalette = computed(() => colorPaletteStorage.value || []);

    // Which quick color (see components/QuickColorPalette.vue) is currently
    // "armed" for painting row colors directly - v-model'd to that
    // component above, and passed into PlayfieldColorStrip's
    // activeQuickColor prop below. Not module-scope (unlike the palette
    // data itself, which QuickColorPalette owns via shared project
    // storage) - which color is armed is closer to a live "tool selection"
    // than shared project data, so it's fine (arguably more expected) for
    // it to reset when switching between the Player 0/Player 1 tabs rather
    // than following the user across them.
    const selectedQuickColor = ref(null);

    // Same reasoning/mechanism as BackgroundEditor's  ensureRowColors -
    // fills in a missing/mismatched-length row color list (a frame's
    // height can change via "Set height", unlike a background's fixed
    // pfres-driven row count) whenever per-row sprite colors is on, without
    // clobbering colors the user already picked. Left alone while the
    // option is off, so re-enabling it doesn't lose prior work.
    const ensureRowColors = (frame, rows) => {
      if (!spriteColorsEnabled.value) return;
      const existing = frame.rowColors || [];
      if (existing.length === rows) return;
      const next = existing.slice(0, rows);
      while (next.length < rows) next.push(DEFAULT_ROW_COLOR);
      frame.rowColors = next;
    };

    // Purely a visual "which card am I looking at" marker - same
    // selectCard/selectedCardId/deselectCard pattern as MusicEditor.vue's
    // song cards and the other tabs'  entry cards (see
    // MusicEditor.vue's  comment for the full reasoning): plain local
    // component state, not persisted, not wired into anything else. Also
    // drives the shared "Set height" tool below (see selectedAnimation's
    // comment).
    // Shift+click selects a range, Ctrl/Cmd+click adds or removes a card (see hooks/card-selection.js): deleting or
    // dragging one of several selected cards does it to all of them.
    const selectedCardId = ref(null);
    const {selectedCardIds, selectCard, deselectCard, idsToDelete, deleteQuestion, remapIds: remapSelectedIds} =
      useCardSelection(
          () => visibleEntries().map(({card}) => card.id), selectedCardId);
    // The indices, in the whole list, of the selected cards (dragging one of them moves them all).
    const getSelectedFullIndices = () => state.value.animations
        .map((animation, index) => (selectedCardIds.value.includes(animation.id) ? index : -1)).filter((index) => index >= 0);

    // Tracks whichever frame's PixelEditor instance was last clicked
    // into (see its "activate" event, emitted from PixelEditor.vue's
    // handleActivate) - the single toolbar above (Eraser/Pencil/Undo/Redo/
    // Export/Import) acts on THIS frame, since every card's per-instance
    // toolbar is now hidden (hideToolbar on the pixel-editor below) in favor
    // of this one shared row. Holds the component instance itself (not just
    // an id), so the toolbar's buttons can call straight into its exposed
    // setTool/undo/redo/handleExportImage/handleImportImage methods.
    // activeAnimationId/activeFrameId (plain ids, not the objects
    // themselves) are what isFrameActive below compares against to draw the
    // "you're editing this one" outline - frame ids are only unique WITHIN
    // that animation (see handleAddFrame's getMaxId, scoped per
    // animation), so both ids are needed together to identify one frame
    // uniquely across the whole tab.
    // Several frames of an animation selected at once, to delete them together (see hooks/frame-selection.js).
    const {selectFrame, isFrameSelected, framesToDelete, deleteFrameQuestion, forgetFrames, selectedFrameIds} = useFrameSelection();
    const frameOwner = (animation) => `animation${animation.id}`;
    const activeFrameEditor = ref(null);
    const activeAnimationId = ref(null);
    const activeFrameId = ref(null);
    const setActiveFrame = (editorInstance, animationId, frameId) => {
      activeFrameEditor.value = editorInstance;
      activeAnimationId.value = animationId;
      activeFrameId.value = frameId;
    };
    const isFrameActive = (animation, frame) =>
      activeAnimationId.value === animation.id && activeFrameId.value === frame.id;

    // Whether the given frame's outline should currently draw as the
    // app's usual "selected" blue (its card is the one actually selected
    // right now - see selectedAnimation below) or a neutral grey (it's
    // still the frame the shared toolbar would act on - see
    // effectiveFrameEditor below - but its card was deselected, e.g. by
    // clicking outside every card) - confirmed as the wanted behavior
    // directly: deselecting shouldn't erase which frame is "active" (the
    // toolbar keeps acting on it), just stop implying that frame's whole
    // CARD is still the selected one.
    const frameHighlightState = (animation, frame) => {
      if (!isFrameActive(animation, frame)) return null;
      return selectedAnimation.value && selectedAnimation.value.id === animation.id ? 'blue' : 'grey';
    };

    // Unique per animation+frame (frame ids are only unique WITHIN their
    // animation - see handleAddFrame's getMaxId) - used as this frame's
    // PixelEditor.vue $ref name (see the template) so effectiveFrameEditor
    // (declared further below, once selectedAnimation itself exists) can
    // resolve straight to its component instance.
    const pixelEditorRefKey = (animation, frame) => `pixelEditor_${animation.id}_${frame.id}`;

    // Same fields as PixelEditor.vue's height-menu state, now living
    // here instead, since the menu itself moved to this shared toolbar - and
    // now always resizes every frame on the selected card together (see
    // selectedAnimation's  comment), so there's no separate "apply to
    // every frame" opt-in left to track.
    const heightMenuVisible = ref(false);
    const heightMenuValue = ref(0);
    const heightMenuScaleContents = ref(false);
    // (Atari 7800: Set size, the width as well.)
    const widthMenuValue = ref(0);
    const openHeightMenu = () => {
      if (!selectedAnimation.value) return;
      heightMenuValue.value = selectedAnimation.value.frames[0].pixels.length;
      if (is7800Project.value) widthMenuValue.value = widthOf(selectedAnimation.value);
      heightMenuScaleContents.value = false;
    };
    // The "H" hotkey (see GraphicEditorToolbar.vue's handleToolHotkey) -
    // openHeightMenu alone only prefills the dialog's fields, since normally
    // it's v-dialog's activator wiring (v-bind="attrs" v-on="on" on the
    // "Set height" button) that actually flips heightMenuVisible on; a
    // hotkey has no activator click to piggyback on, so this does both.
    const handleSetHeightHotkey = () => {
      if (!selectedAnimation.value) return;
      openHeightMenu();
      heightMenuVisible.value = true;
    };
    // Set height can be undone: every frame's rows and row colors as they were before and after.
    const heightSnapshot = (animation) => structuredClone(animation.frames.map(({id, pixels, rowColors}) => ({id, pixels, rowColors})));
    const restoreHeight = (animationId, snapshot) => {
      const current = state.value.animations.find((candidate) => candidate.id === animationId);
      if (!current) return;
      structuredClone(snapshot).forEach((saved) => {
        const frame = current.frames.find((candidate) => candidate.id === saved.id);
        if (!frame) return;
        frame.pixels = saved.pixels;
        frame.rowColors = saved.rowColors;
      });
      handleChildChange();
      instance.proxy.$forceUpdate();
    };
    const handleUnifiedSetHeight = () => {
      const animation = selectedAnimation.value;
      if (!animation) return;
      heightMenuValue.value = Math.max(1, Math.min(128, heightMenuValue.value || 0));
      // (Atari 7800: a whole number of the format's bytes wide, MAX_WIDTH_7800 at most; the rows get see-through pixels on their right,
      // or lose them, or are scaled across.)
      const step = widthStep7800(animation);
      const width = is7800Project.value ?
        Math.max(step, Math.min(MAX_WIDTH_7800, Math.round((Number(widthMenuValue.value) || step) / step) * step)) : widthOf(animation);
      const before = heightSnapshot(animation);
      animation.frames.forEach((frame) => {
        if (is7800Project.value) {
          frame.pixels = heightMenuScaleContents.value ? scaleRowsToWidth(frame.pixels || [[0]], width) : resizeRowsToWidth(frame.pixels || [[0]], width);
        }
        // Scaling the contents scales each row's color along with its pixels.
        if (heightMenuScaleContents.value && frame.rowColors) {
          frame.rowColors = scaleRowColors(frame.rowColors, frame.pixels.length, heightMenuValue.value);
        }
        frame.pixels = resizePixelMatrixHeight(frame.pixels, heightMenuValue.value, width, heightMenuScaleContents.value);
      });
      const after = heightSnapshot(animation);
      const animationId = animation.id;
      recordReorder({
        undo: () => restoreHeight(animationId, before),
        redo: () => restoreHeight(animationId, after),
        isCurrent: () => state.value.animations.some((candidate) => candidate.id === animationId),
      });
      handleChildChange();
      instance.proxy.$forceUpdate();
      heightMenuVisible.value = false;
    };

    const playerStorage = props.storageFactory();
    const state = computed({
      get() {
        try {
          const player = processPlayerAnimationsStorageDefaults(playerStorage);
          // `!animation.id` (rather than == null) would also be true for
          // animation.id === 0 - a real, already-assigned id now that new
          // animations start there (see handleAddAnimation below), not a
          // missing one - which would otherwise get silently reassigned to
          // a brand new id every single time this getter runs.
          let nextId = getMaxId(player.animations);
          for (const animation of player.animations) {
            if (animation.id == null) {
              animation.id = nextId;
              nextId++;
            }
          }
          // One-time renumbering for a project saved before animations
          // started at id 0 (see handleAddAnimation's  comment) - shifts
          // every id down by the current minimum, preserving relative order
          // and any gaps exactly as they were, so an existing project's
          // first animation reads "ID: 0" too instead of staying stuck at
          // whatever it happened to start at before. A no-op once the
          // minimum is already 0 (idempotent - safe to run on every load).
          if (player.animations.length) {
            const minId = Math.min(...player.animations.map((a) => a.id));
            if (minId > 0) {
              player.animations.forEach((animation) => {
                animation.id -= minId;
              });
            }
          }
          player.animations.forEach((animation) => {
            animation.frames.forEach((frame) => ensureRowColors(frame, frame.pixels.length));
          });
          return player;
        } catch (e) {
          console.error('Error loading player animations from local storage', e);
          return DEFAULT_SPRITES;
        }
      },

      set(newState) {
        playerStorage.value = newState;
      },
    });

    const handleChildChange = () => {
      state.value = state.value;
    };

    // A frame lasts at least one video frame, however many are typed in.
    const handleFrameDurationChange = (frame) => {
      frame.duration = clampFrameDuration(frame.duration);
      handleChildChange();
    };

    // The card the shared "Set height" tool actually acts on - null (and the
    // tool disabled) until a card is selected. Deliberately keyed off
    // selectedCardId (the same "which card am I looking at" marker every
    // other tab click already updates - see selectCard/deselectCard above),
    // not activeFrame/activeFrameEditor (the last frame actually clicked
    // INTO to draw/undo/etc.) - a resize is a whole-card action (every frame
    // on the card is set to the same height together, no per-frame choice),
    // so it should track the card the user is looking at, not risk staying
    // pointed at a stale frame from a DIFFERENT card that was merely drawn
    // on earlier and never explicitly deselected.
    const selectedAnimation = computed(
        () => state.value.animations.find((animation) => animation.id === selectedCardId.value) || null);

    // What the shared toolbar (Eraser/Pencil/Undo/Redo/Export/Import) above
    // actually acts on - the explicitly-clicked-into frame (activeFrameEditor)
    // when it still belongs to the currently SELECTED animation, otherwise
    // the selected animation's first frame, resolved via its $ref.
    // Without this fallback, the tools stayed disabled (and the "which frame"
    // outline never appeared) until a graphic was clicked directly - reported
    // as unexpected, since selecting a card (clicking its title/name field/
    // anywhere else in it) already conveys "I'm working on this one" the same
    // way every other per-card tool in this app already treats it. (Declared
    // here, not alongside activeFrameEditor above, purely for readability -
    // it reads selectedAnimation, so it makes more sense sitting next to it.)
    const effectiveFrameEditor = computed(() => {
      if (activeFrameEditor.value && selectedAnimation.value && activeAnimationId.value === selectedAnimation.value.id) {
        return activeFrameEditor.value;
      }
      if (selectedAnimation.value && selectedAnimation.value.frames.length) {
        const firstFrame = selectedAnimation.value.frames[0];
        const refs = instance.proxy.$refs[pixelEditorRefKey(selectedAnimation.value, firstFrame)];
        // Vue 2 returns an array for a ref name reused across a v-for
        // iteration - not the case here (this key is unique per frame), but
        // guarding it anyway costs nothing and avoids a subtle crash if that
        // ever changes.
        return Array.isArray(refs) ? refs[0] || null : refs || null;
      }
      return null;
    });

    // Every card starts collapsed on every visit to this tab (see
    // collapseAll's  comment in hooks/collapse.js), not just ones never
    // expanded before.
    const {isCollapsed, toggleCollapsed, collapseAll, remapIds: remapCollapsedIds} = useCollapsedIds(props.name, true);
    collapseAll();

    // The animations are numbered by their place (see utils/card-refs.js): after a move or a delete each keeps what the tab holds by
    // number (collapsed, selected, being edited) under its new number.
    const renumbered = (idMap) => {
      remapSelectedIds(idMap);
      remapCollapsedIds(idMap);
      if (activeAnimationId.value !== null && idMap.has(activeAnimationId.value)) {
        activeAnimationId.value = idMap.get(activeAnimationId.value) === REMOVED ? null : idMap.get(activeAnimationId.value);
      }
      if (importMenuOpenAnimationId.value !== null && idMap.has(importMenuOpenAnimationId.value)) {
        importMenuOpenAnimationId.value = idMap.get(importMenuOpenAnimationId.value) === REMOVED ?
          null : idMap.get(importMenuOpenAnimationId.value);
      }
    };

    // Card reordering - same hook/pattern as Text/SoundFX/Data/Music/
    // Background (see hooks/drag-reorder.js's  comment). The blocks, data table cells and title screen players that pick an animation
    // hold its place in the list: they follow it to the new place.
    const {dragAttrs, dragCardClass, dragHandleListeners, dragTargetListeners} = useDragReorder(
        () => state.value.animations,
        (items) => {
          state.value.animations = items;
          handleChildChange();
        },
        getSelectedFullIndices,
        {sideBySide: () => cardColumns.value, renumber: {kind: 'animation', onRenumbered: renumbered}},
    );

    // Folders for the cards (see hooks/card-folders.js and components/CardFolderBar.vue): the animations keep their numbers and their place in
    // the one list, a folder is only for looking after them. The folders are `folders` of the storage, the folder an animation is in its `folder`.
    const foldersOf = () => {
      const player = state.value;
      if (!Array.isArray(player.folders)) player.folders = [];
      return player.folders;
    };
    const refresh = () => {
      handleChildChange();
      instance.proxy.$forceUpdate();
    };
    const {openFolderId, visibleEntries, openFolder, newCardFolder, handleAddFolder, handleDeleteFolder, draggingCardIndex, wrapHandleListeners, handleDropCards} =
      useCardFolders({
        getCards: () => state.value.animations,
        getFolders: foldersOf,
        setFolders: (folders) => {
          state.value.folders = folders;
        },
        refresh,
        getSelectedIndices: getSelectedFullIndices,
        deselectCard,
        tab: 'sprites',
      });
    const cardHandleListeners = wrapHandleListeners(dragHandleListeners);

    // Frame reordering: one drag-reorder instance per animation, made on
    // first use (the hook is per list), dropping a frame onto another moves
    // it to that position. Frame ids don't change, so the selected frame
    // stays selected.
    const frameDragByAnimationId = new Map();
    const frameDrag = (animation) => {
      // Looked up again on every drop: the stored state can be rebuilt between renders.
      const currentAnimation = () => state.value.animations.find(({id}) => id === animation.id) || animation;
      // Kept by the animation itself, not its number, which changes when the animations are numbered again.
      if (!frameDragByAnimationId.has(animation)) {
        frameDragByAnimationId.set(animation, useDragReorder(
            () => currentAnimation().frames,
            (items) => {
              currentAnimation().frames = items;
              handleChildChange();
            },
        ));
      }
      return frameDragByAnimationId.get(animation);
    };

    // The frame's drag listeners: the hook's, plus showing the whole frame as the thing being dragged.
    // Any part of a frame that isn't the drawing, a field, a button or the row
    // color strip starts a drag: the frame only becomes draggable while the
    // mouse is pressed on such a part (a draggable frame all the time would turn
    // dragging over its labels into dragging the frame instead of selecting text).
    const FRAME_DRAG_BLOCKED = 'canvas, input, textarea, select, button, a, .v-input, .v-btn, .playfield-color-strip, .editor-sidebar';
    // (Set on the frame's box here, not through the template: a change of a value the template reads re-rendered the whole tab, on the
    // mouse going down and again on it coming up, with each click on a frame.)
    let armedFrameKey = null;
    const frameKey = (animation, frame) => `${animation.id}:${frame.id}`;
    const armFrameDrag = (event, animation, frame) => {
      const armed = event.button === 0 && !event.target.closest(FRAME_DRAG_BLOCKED);
      armedFrameKey = armed ? frameKey(animation, frame) : null;
      event.currentTarget.draggable = armed;
    };
    const disarmFrameDrag = (event) => {
      armedFrameKey = null;
      if (event && event.currentTarget) event.currentTarget.draggable = false;
    };
    const frameHandleListeners = (animation, frameIndex) => {
      const listeners = frameDrag(animation).dragHandleListeners(frameIndex);
      return {
        dragend: (event) => {
          disarmFrameDrag(event);
          listeners.dragend(event);
        },
        dragstart: (event) => {
          // Not a drag that started from a frame's drag area (say, dragged text).
          if (!armedFrameKey) return;
          listeners.dragstart(event);
          const frameBox = event.currentTarget.closest('.pixel-editor-container');
          if (frameBox && event.dataTransfer.setDragImage) {
            const box = frameBox.getBoundingClientRect();
            event.dataTransfer.setDragImage(frameBox, event.clientX - box.left, event.clientY - box.top);
          }
        },
      };
    };

    const handleAddFrame = (animation) => {
      const frames = animation.frames;
      const maxId = getMaxId(frames);
      // With a frame selected in this animation, the new frame is a copy of
      // that one, placed right after it; otherwise it copies the last frame
      // (a copy, so editing it does not change the frame it came from) and
      // goes at the end, falling back to an empty grid when there are no
      // frames yet.
      const selectedIndex = activeAnimationId.value === animation.id ?
        frames.findIndex((frame) => frame.id === activeFrameId.value) : -1;
      const previousFrame = selectedIndex >= 0 ? frames[selectedIndex] : frames[frames.length - 1];
      const pixels = previousFrame ?
        structuredClone(previousFrame.pixels) :
        Array.from({length: 8}, () => Array(widthOf(animation)).fill(0));
      const newFrame = {
        id: maxId+1,
        duration: selectedIndex >= 0 ? previousFrame.duration : 10,
        pixels,
        // Copied the same "previous frame, or nothing" way as pixels just
        // above - a brand new frame with no previous one to copy from just
        // gets ensureRowColors'  default fill (run on the next
        // state.value read) instead of an explicit empty array here.
        ...(previousFrame && previousFrame.rowColors ?
          {rowColors: structuredClone(previousFrame.rowColors)} : {}),
      };

      if (selectedIndex >= 0) frames.splice(selectedIndex + 1, 0, newFrame);
      else frames.push(newFrame);

      handleChildChange();
      instance.proxy.$forceUpdate();
    };

    // Imports batari Basic sprite files (see parseSpriteFile) as frames, one per file, in file name order: appended after the
    // animation's frames, or replacing them like the image import does. A file 16 pixels wide makes the animation wide.
    const handleImportSpriteFiles = (animation) => {
      openFileDialogMultiple('.spr,.txt,.bas').then((files) => {
        if (!files.length) return;
        const ordered = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}));
        return Promise.all(ordered.map((file) => file.text().then((text) => ({file, sprite: parseSpriteFile(text)}))))
            .then((results) => {
              const sprites = results.filter((result) => result.sprite);
              if (!sprites.length) {
                errorStorage.value = 'Import .spr files: no sprite rows (player0: %01...) found in the selected files.';
                return;
              }
              if (sprites.some((result) => result.sprite.width === 16)) {
                if (!('wide' in animation)) Vue.set(animation, 'wide', false);
                setAnimationWide(animation, true);
              }
              const width = widthOfAnimation(animation);
              const keptFrames = replaceFramesOnImport.value ? [] : animation.frames;
              let nextId = getMaxId(keptFrames) + 1;
              const newFrames = sprites.map(({sprite}) => ({
                id: nextId++, duration: 10, pixels: resizeRowsToWidth(sprite.pixels, width)}));
              animation.frames = [...keptFrames, ...newFrames];
              handleChildChange();
              instance.proxy.$forceUpdate();
            });
      });
    };

    // Whether "Import animation frames" replaces this animation's existing
    // frames instead of appending after them - one shared toggle (not
    // per-animation), read fresh at click time by handleImportAnimationFrames
    // below, same "module-scope ref, not per-instance state" reasoning as
    // copiedFrameData/copiedFrameRowColors above: there's only ever one
    // import happening at a time, so a single shared preference is simpler
    // than tracking it per animation card for no real benefit.
    const replaceFramesOnImport = ref(false);
    // With "Replace frames" on, whether the new frames keep the row colors of the frames they replace.
    const keepColorsOnImport = ref(false);

    // Which animation's "Import animation frames" popover is currently
    // open, by id (null when none is) - drives the menu's :value/@input
    // below instead of leaving it to Vuetify's default click-toggle
    // (activator slot's "on"), specifically so "Choose images..." can close
    // it immediately, right as the OS file picker takes over, rather than
    // leaving it sitting open (and now stale/pointless) behind that native
    // dialog until the user clicks elsewhere afterward.
    const importMenuOpenAnimationId = ref(null);

    // Converts one loaded image into this animation's  frame pixel
    // format - width is always forced to 8 (the fixed player-sprite width;
    // see the pixel-editor's :width="8" above, not something a frame
    // can individually override), height auto-sized to the image's
    // resolution (clamped 1-64, same range/rounding as PixelEditor.vue's
    // handleImportImage, which this otherwise mirrors exactly -
    // on/off threshold included, so a batch import looks the same as
    // importing each frame one at a time through that existing button
    // would have).
    // The actual canvas-pixels-to-frame-matrix conversion, factored out of
    // imageToFramePixels below so handleImportAsepriteSheet's per-frame
    // cropped canvases (see createCroppedResizedCanvas) can reuse the exact
    // same on/off threshold instead of duplicating it.
    const canvasToFramePixels = (canvas, width = 8) => {
      const imageData = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      const imgPixels = imageData.data;
      const pixelValues = [];
      for (let i = 0, n = imgPixels.length; i < n; i += 4) {
        const r = imgPixels[i];
        const g = imgPixels[i + 1];
        const b = imgPixels[i + 2];
        pixelValues.push((r + g + b) / 3);
      }
      return chunk(pixelValues.map((v) => v > 32 ? 1 : 0), width);
    };

    const imageToFramePixels = (img, width = 8) => {
      const targetHeight = Math.min(128, Math.max(1, Math.round(img.height)));
      const canvas = createResizedCanvas(img, width, targetHeight);
      return canvasToFramePixels(canvas, width);
    };

    // Imports several image files at once as new animation frames, in one
    // shot - one image per frame, ordered by sortImportedAnimationFrameFiles
    // (numbered filenames first, else selection order). replaceFramesOnImport
    // decides whether these land alongside this animation's existing frames
    // or replace them outright - read fresh here (not captured earlier),
    // matching how every other live toggle in this app is read at the
    // moment it's actually used.
    const handleImportAnimationFrames = (animation) => {
      openFileDialogMultiple('image/*').then((files) => {
        if (!files.length) return;
        const orderedFiles = sortImportedAnimationFrameFiles(files);
        if (is7800Project.value) return importAnimationFrames7800(animation, orderedFiles);
        return Promise.all(orderedFiles.map((file) => loadImageFromFile(file).then((img) => imageToFramePixels(img, widthOf(animation)))))
            .then((pixelMatrices) => {
              const keptFrames = replaceFramesOnImport.value ? [] : animation.frames;
              let nextId = getMaxId(keptFrames) + 1;
              let newFrames = pixelMatrices.map((pixels) => ({id: nextId++, duration: 10, pixels}));
              if (replaceFramesOnImport.value && keepColorsOnImport.value) {
                newFrames = carryOverFrameColors(animation.frames, newFrames);
              }
              animation.frames = [...keptFrames, ...newFrames];
              handleChildChange();
              instance.proxy.$forceUpdate();
            });
      });
    };

    // Whether "Import from Aseprite" overwrites an existing animation that
    // shares a new frameTag's name, instead of adding it as a separate
    // animation alongside - one shared toggle, same "there's only ever one
    // import happening at a time" reasoning as replaceFramesOnImport above.
    const asepriteReplaceAnimations = ref(false);
    const asepriteImportMenuOpen = ref(false);

    const errorStorage = useErrorStorage();

    const readFileAsText = (file) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsText(file);
    });

    // Second console (asked 2026-12-28: the colors of imported images; utils/palette-import-7800.js): each image a frame in its colors, the
    // animation in the palette that holds them (asked about when none does), one Undo step with the palettes. A frame is its image, one
    // pixel a sprite pixel, see-through past it (an image wider or taller than a sprite can be is shrunk): its animation's width when
    // added to its frames, else the image's (in whole bytes of the format). Added frames in another palette than the animation's keep
    // theirs; replaced frames give the animation theirs.
    const SPRITE_MAX_HEIGHT_7800 = 128;
    const importSize7800 = (width, height, step, columns = null) => {
      const scale = Math.min(1, (columns || MAX_WIDTH_7800) / Math.max(1, width), SPRITE_MAX_HEIGHT_7800 / Math.max(1, height));
      return {columns: columns || Math.min(MAX_WIDTH_7800, Math.max(step, Math.ceil(Math.round(width * scale) / step) * step)),
        rows: Math.max(1, Math.round(height * scale))};
    };
    const saveAndRedraw7800 = () => {
      handleChildChange();
      instance.proxy.$forceUpdate();
    };
    const importAnimationFrames7800 = async (animation, files) => {
      const images = await Promise.all(files.map(loadImageFromFile));
      const replace = replaceFramesOnImport.value;
      const format = format7800(animation);
      const step = widthStep7800(animation);
      const frames = images.map((img) => {
        const {columns, rows} = importSize7800(img.width, img.height, step, replace ? null : widthOf(animation));
        return canvasColors7800(createFittedCanvas(img, 0, 0, img.width, img.height, columns, rows));
      });
      const result = await fitImportPalettesAsking7800([{name: animation.name, format, frames, palette: palette7800(animation)}],
          palettes7800.value, importSeeThrough7800(configurationStorage.value));
      if (!result) return;
      const {palette, frames: pixels} = result.results[0];
      recordImportChange7800({palettes: result.changed ? result.palettes : null, targets: [{owner: animation, fields: ['frames', 'palette7800']}],
        change: () => {
          const kept = replace ? [] : animation.frames;
          let nextId = getMaxId(kept) + 1;
          const apart = !replace && palette !== palette7800(animation);
          if (replace) Vue.set(animation, 'palette7800', palette);
          animation.frames = [...kept, ...pixels.map((each) => ({id: nextId++, duration: 10, pixels: each, ...(apart ? {palette7800: palette} : {})}))];
        }, afterChange: saveAndRedraw7800});
    };
    // An Aseprite sheet on the second console: each frame tag an animation (as below) in the screen's first format, its frames the sheet's
    // in their colors, the tags fitted into palettes together (a tag whose colors are in a palette another tag was given shares it).
    const importAsepriteSheet7800 = async (sheet, img) => {
      const existingByName = new Map(state.value.animations.map((animation) => [animation.name, animation]));
      const graphics = sheet.tags.map((tag) => {
        const existing = asepriteReplaceAnimations.value ? existingByName.get(tag.name) : null;
        const format = existing ? format7800(existing) : formats7800.value[0];
        const step = widthStepOf(format);
        const sources = tag.frameIndexes.map((frameIndex) => sheet.frames[frameIndex]);
        const {columns} = importSize7800(Math.max(...sources.map((source) => source.w)), 1, step);
        const frames = sources.map((source) => {
          const {rows} = importSize7800(source.w, source.h, step, columns);
          return canvasColors7800(createFittedCanvas(img, source.x, source.y, source.w, source.h, columns, rows));
        });
        return {tag, existing, sources, name: tag.name, format, frames, palette: existing ? palette7800(existing) : null};
      });
      const result = await fitImportPalettesAsking7800(graphics, palettes7800.value, importSeeThrough7800(configurationStorage.value));
      if (!result) return;
      recordImportChange7800({palettes: result.changed ? result.palettes : null, targets: [{owner: state.value, fields: ['animations']}],
        change: () => {
          graphics.forEach((graphic, i) => {
            const {palette, frames: pixels} = result.results[i];
            let nextFrameId = 1;
            const frames = pixels.map((each, k) => ({id: nextFrameId++, duration: graphic.sources[k].durationFrames, pixels: each}));
            const existing = graphic.existing || (asepriteReplaceAnimations.value ? existingByName.get(graphic.name) : null);
            if (existing) {
              existing.frames = frames;
              Vue.set(existing, 'palette7800', palette);
            } else {
              const newAnimation = {id: getMaxId(state.value.animations) + 1, name: graphic.name, format7800: graphic.format, palette7800: palette, frames};
              state.value.animations.push(newAnimation);
              existingByName.set(graphic.name, newAnimation);
            }
          });
        }, afterChange: saveAndRedraw7800});
    };

    // Imports an Aseprite "Export Sprite Sheet" (File > Export Sprite
    // Sheet in Aseprite) .json plus its sprite strip image as one or more
    // whole new animations - one per frameTag in the .json, in that tag's
    // frame order/direction, each frame cropped straight out of the
    // strip image at the .json's recorded rectangle and its duration
    // converted from Aseprite's milliseconds to this app's count of video frames
    // (see utils/aseprite.js). Only offered on this tab (see
    // GraphicEditorToolbar.vue's "extra-tools" slot) - Background/Title/
    // Score/Text have no concept of a multi-pose animation a frameTag could
    // map onto.
    const handleImportAsepriteSheet = () => {
      openFileDialogMultiple('.json,image/*').then((files) => {
        if (!files.length) return;
        const jsonFile = files.find((file) => file.name.toLowerCase().endsWith('.json'));
        if (!jsonFile) {
          errorStorage.value = 'Import from Aseprite: select both the sprite sheet\'s .json file and its image.';
          return;
        }
        const imageFiles = files.filter((file) => file !== jsonFile);

        readFileAsText(jsonFile).then((text) => {
          let sheet;
          try {
            sheet = parseAsepriteSheet(JSON.parse(text), tvFramesPerSecond(configurationStorage.value));
          } catch (err) {
            errorStorage.value = `Import from Aseprite: ${escapeHtml(err.message)}.`;
            return;
          }
          if (!sheet.tags.length) {
            errorStorage.value = 'Import from Aseprite: the .json has no frame tags (animations) to import.';
            return;
          }
          // Matches by the filename the .json itself references
          // (meta.image) when it's among the selected files; falls back to
          // whichever single non-.json file was picked otherwise, so
          // selecting just the two files Aseprite actually produced always
          // works even if the image got renamed since export.
          const imageFile = imageFiles.find((file) => file.name === sheet.imageName) || imageFiles[0];
          if (!imageFile) {
            errorStorage.value = 'Import from Aseprite: couldn\'t find the sprite strip image among the selected files.';
            return;
          }

          loadImageFromFile(imageFile).then((img) => {
            if (is7800Project.value) return importAsepriteSheet7800(sheet, img);
            const existingByName = new Map(state.value.animations.map((animation) => [animation.name, animation]));
            sheet.tags.forEach((tag) => {
              let nextFrameId = 1;
              const frames = tag.frameIndexes.map((frameIndex) => {
                const sourceFrame = sheet.frames[frameIndex];
                const targetHeight = Math.min(128, Math.max(1, Math.round(sourceFrame.h)));
                const canvas = createCroppedResizedCanvas(
                    img, sourceFrame.x, sourceFrame.y, sourceFrame.w, sourceFrame.h, 8, targetHeight);
                return {id: nextFrameId++, duration: sourceFrame.durationFrames, pixels: canvasToFramePixels(canvas)};
              });

              const existing = asepriteReplaceAnimations.value ? existingByName.get(tag.name) : null;
              if (existing) {
                existing.frames = frames;
              } else {
                const newAnimation = {id: getMaxId(state.value.animations) + 1, name: tag.name, frames};
                state.value.animations.push(newAnimation);
                existingByName.set(tag.name, newAnimation);
              }
            });
            handleChildChange();
            instance.proxy.$forceUpdate();
          });
        });
      });
    };

    // The frame, or every selected frame of the animation when it is one of them (see hooks/frame-selection.js).
    const handleDeleteFrame = (animation, frame) => {
      const doomed = framesToDelete(frameOwner(animation), animation.frames, frame);
      animation.frames = animation.frames.filter(({id}) => !doomed.includes(id));
      forgetFrames(doomed);
      handleChildChange();
      instance.proxy.$forceUpdate();
    };

    // A single blank frame, not a copy of the previous animation's
    // frames - confirmed as the wanted behavior directly: a brand new
    // animation starting pre-filled with an unrelated animation's entire
    // frame set (every frame, every pose) meant deleting all of them by
    // hand was the normal first step before drawing anything new, every
    // time. Same empty 8x8 grid handleAddFrame's "no frames yet"
    // fallback uses, so a fresh animation's first frame looks the same
    // either way it was reached.
    const handleAddAnimation = () => {
      const newAnimation = {
        // Starts at 0 (not getMaxId's +1, which would start the very
        // first animation at 1) - only for the FIRST animation, where
        // getMaxId's "no elements yet" fallback of 0 would otherwise
        // still read as "id 1 is next". Every animation after that keeps
        // incrementing off the real max exactly as before.
        id: state.value.animations.length ? getMaxId(state.value.animations) + 1 : 0,
        ...newCardFolder(),
        name: `Animation ${state.value.animations.length + 1}`,
        frames: [
          {
            id: 1,
            duration: 10,
            pixels: playfieldToMatrix(
                '........\n'+
              '........\n'+
              '........\n'+
              '........\n'+
              '........\n'+
              '........\n'+
              '........\n'+
              '........'),
          },
        ],
      };
      state.value.animations.push(newAnimation);
      // Every card on this tab defaults to collapsed (see useCollapsedIds'
      // "true" default above), but a card the user just this moment
      // created should still open right away, so they can see/start
      // drawing its first frame immediately instead of having to expand it
      // themselves first. ensureExpanded (used elsewhere purely to stop a
      // brand new entry from inheriting a REUSED id's  stale override)
      // isn't enough here by itself - it only clears an existing override,
      // it doesn't fight the "true" default this tab now has, so a
      // never-before-seen id would still read as collapsed. toggleCollapsed
      // instead flips (and explicitly stores) this exact id's  state
      // starting from whatever isCollapsed currently resolves to (the
      // collapsed default, for a brand new id), landing on expanded.
      toggleCollapsed(newAnimation);

      handleChildChange();
      instance.proxy.$forceUpdate();
    };

    // Builds and loads a throwaway ROM where Player 0 plays just this
    // animation (see buildPlayerAnimationPreviewRom).
    const testingId = ref(null);
    const buildInProgress = useBuildInProgress();
    const handleTestAnimation = async (animation) => {
      if (buildInProgress.value) return;
      testingId.value = animation.id;
      try {
        // Horizontally the middle of the lit pixels over all frames, so the
        // drawing (not the 8 pixel wide box) is centered; vertically the middle
        // of the sprite's height (its tallest frame), so empty rows at the top
        // or bottom count and the sprite doesn't jump between frames.
        // (A 7800 sprite: in color clocks, a 320 format's pixel being half of one, and in lines.)
        const width = is7800Project.value ? widthOf(animation) : widthOfAnimation(animation);
        let minX = width; let maxX = -1;
        animation.frames.forEach((frame) => (frame.pixels || []).forEach((row) => row.forEach((on, x) => {
          if (!on) return;
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        })));
        const rows = Math.max(...animation.frames.map((frame) => (frame.pixels || []).length), 1);
        const middle = maxX < 0 ? width / 2 : (minX + maxX + 1) / 2;
        if (is7800Project.value) {
          await buildPlayerAnimationPreviewRom(state.value.animations.indexOf(animation), middle * pixelWidth7800(animation), rows, 1, false,
              animation.name);
          return;
        }
        // (The preview takes the height in rows of 2 lines: a 1 line animation's rows are half of that.)
        await buildPlayerAnimationPreviewRom(state.value.animations.indexOf(animation),
            middle, singleHeightOf(animation) ? rows / 2 : rows,
            animation.previewWidthScale || 1,
            // The animation's row colors show even when the Options tab's per-row sprite colors are off.
            animation.frames.some((f) => f.rowColors && f.rowColors.some((c) => c != null && c !== DEFAULT_ROW_COLOR)),
            animation.name);
      } finally {
        testingId.value = null;
      }
    };

    // A copy of an animation (every frame, with its pixels, row colors and
    // duration) added at the end of the list under a new id, so no existing
    // animation number or block that uses one changes.
    const handleDuplicateAnimation = (animation) => {
      const copy = JSON.parse(JSON.stringify(animation));
      copy.id = getMaxId(state.value.animations) + 1;
      copy.name = `${animation.name || 'Animation'} copy`;
      state.value.animations.push(copy);
      // Opened right away, like a newly added animation.
      toggleCollapsed(copy);
      handleChildChange();
      instance.proxy.$forceUpdate();
    };

    const handleDeleteAnimation = (animation) => {
      // (At least one animation is kept: the ids are of the cards listed, so the whole list is counted here.)
      let doomed = idsToDelete(animation.id);
      if (doomed.length >= state.value.animations.length) doomed = doomed.slice(1);
      const {remaining, idMap} = removeCards('animation', state.value.animations, doomed);
      state.value.animations = remaining;
      if (idMap) renumbered(idMap);
      if (doomed.length > 1) deselectCard();
      console.info('Deleted ', animation);
      handleChildChange();
      instance.proxy.$forceUpdate();
    };

    // Preview-only display setting (see the toggle's  template comment) -
    // stored on the animation itself, not a separate zoom-style hook, since
    // it's meant to persist with the project the same way every other
    // animation/frame property here already does, unlike the Player 0/1
    // zoom level, which deliberately resets every reload.
    // Makes the animation 16 pixels wide or 8 again (DPC+): every frame's rows get 8 empty pixels on their right, or lose
    // their right 8 pixels.
    const handleSetWide = (animation, wide) => {
      if (!('wide' in animation)) Vue.set(animation, 'wide', false);
      setAnimationWide(animation, wide);
      handleChildChange();
      instance.proxy.$forceUpdate();
    };

    // DPC+ and PXE: the animation's rows a line tall each, or 2 (see utils/sprite-lines.js).
    const handleSetSingleHeight = (animation, single) => {
      Vue.set(animation, 'singleHeight', single);
      handleChildChange();
      instance.proxy.$forceUpdate();
    };

    const handleSetPreviewScale = (animation, scale) => {
      animation.previewWidthScale = scale;
      handleChildChange();
      instance.proxy.$forceUpdate();
    };

    // Same reasoning/mechanism as BackgroundEditor's  handleRowColorsInput.
    const setRowColors = (frame, colors) => {
      frame.rowColors = colors;
      handleChildChange();
      // The pixel editor holds its  display state, so persisting isn't
      // enough to repaint the preview - force a re-render so it receives the
      // updated row colors and recolors its canvas.
      instance.proxy.$forceUpdate();
    };
    // A change made by the user (the color strip, Clear, Paste) can be undone; moving selected
    // pixels takes the row colors along through the pixel editor's history instead.
    const handleRowColorsInput = (frame, colors) => {
      recordRowColorsChange(frame, setRowColors, colors);
    };

    // Moving selected pixels with the Move tool takes the colors of their rows along
    // (PixelEditor.vue's 'move-rows' event - see utils/row-color-move.js).

    const handleMoveRows = (frame, move) => {
      if (!spriteColorsEnabled.value) return;
      const colors = rowColorsForMove(frame, move);
      if (colors) setRowColors(frame, colors);
    };

    // Clearing a frame (PixelEditor.vue's "clear" event, separate from
    // an ordinary pixel edit) resets its row colors back to the same
    // default every row starts at, rather than leaving old per-row picks
    // behind on an otherwise blank frame.
    // Turning the whole frame upside down turns its row colors with it (one step for Undo, see recordRowColorsChange).
    const handleFlipRowColors = (frame) => {
      if (!spriteColorsEnabled.value || !frame.rowColors) return;
      handleRowColorsInput(frame, frame.rowColors.slice().reverse());
    };
    const handleClearRowColors = (frame) => {
      if (!spriteColorsEnabled.value || !frame.rowColors) return;
      handleRowColorsInput(frame, clearRowColors(frame.rowColors));
    };

    // Copies/pastes a frame's ENTIRE row-color list at once (not one row at
    // a time) - same "copy this whole thing, paste it onto another" pattern
    // as MusicEditor's  handleCopyTrack/handlePasteTrack for an
    // instrument's notes. Pasting doesn't resize the target frame's
    // list to match the source's length - handleRowColorsInput->
    // ensureRowColors (run on the next state.value read, same as every
    // other frame mutation here) reconciles it to the target frame's
    // pixel height right afterward, padding with DEFAULT_ROW_COLOR or
    // truncating as needed, the exact same way a fresh/resized frame's row
    // colors already get filled in.
    const handleCopyRowColors = (frame) => {
      copiedFrameRowColors.value = structuredClone(frame.rowColors || []);
    };
    const handlePasteRowColors = (frame) => {
      if (!copiedFrameRowColors.value) return;
      handleRowColorsInput(frame, structuredClone(copiedFrameRowColors.value));
    };

    // "Standard" copy/paste - the frame's whole image, plus its row colors
    // too whenever per-row sprite colors is on. While that toggle is off,
    // this copies/pastes pixels ONLY (rowColors is never read or written
    // here) - the colors-only pair (handleCopyRowColors/handlePasteRowColors
    // above) is the one place row colors ever move by themselves; this pair
    // treats them as just another part of "the frame" when the feature is
    // actually in use, and ignores them entirely when it isn't.
    const handleCopyFrame = (frame) => {
      copiedFrameData.value = {
        pixels: structuredClone(frame.pixels),
        ...(spriteColorsEnabled.value && frame.rowColors ?
          {rowColors: structuredClone(frame.rowColors)} : {}),
      };
    };
    const handlePasteFrame = (frame) => {
      if (!copiedFrameData.value) return;
      const saveAndRedraw = () => {
        handleChildChange();
        instance.proxy.$forceUpdate();
      };
      // Can be undone (see recordFieldsChange): the history of the pixel editor does not see a pasted image.
      recordFieldsChange([{owner: frame, fields: ['pixels', 'rowColors']}], () => {
        frame.pixels = structuredClone(copiedFrameData.value.pixels);
        if (spriteColorsEnabled.value && copiedFrameData.value.rowColors) {
          frame.rowColors = structuredClone(copiedFrameData.value.rowColors);
        }
        saveAndRedraw();
      }, {afterChange: saveAndRedraw});
    };

    // Same reasoning/mechanism as BackgroundEditor's  editorRowColors.
    const editorRowColors = (frame) => {
      if (!spriteColorsEnabled.value || !frame.rowColors) {
        return null;
      }
      return frame.rowColors.map((byte) => {
        const css = colorByteToCss(byte);
        return css === '#000000' ? '#010101' : css;
      });
    };

    return {selectedCardId, selectedCardIds, selectCard, deselectCard, deleteQuestion,
      state, handleChildChange, handleFrameDurationChange,
      handleAddFrame, handleDeleteFrame, selectFrame, isFrameSelected, deleteFrameQuestion, frameOwner,
      handleImportAnimationFrames, replaceFramesOnImport, keepColorsOnImport, importMenuOpenAnimationId,
      handleImportAsepriteSheet, asepriteReplaceAnimations, asepriteImportMenuOpen,
      handleAddAnimation, handleDeleteAnimation, handleDuplicateAnimation, handleSetPreviewScale, handleSetWide, handleSetSingleHeight, handleImportSpriteFiles,
      widthOfAnimation, isDpcPlus, singleHeightOf, CLOCK_ASPECT_PER_LINE_PAIR,
      testingId, buildInProgress, handleTestAnimation,
      handleRowColorsInput, handleMoveRows, handleFlipRowColors, handleClearRowColors, editorRowColors, spriteColorsEnabled,
      copiedFrameRowColors, handleCopyRowColors, handlePasteRowColors,
      copiedFrameData, handleCopyFrame, handlePasteFrame,
      spriteColorPalette, selectedQuickColor,
      isCollapsed, toggleCollapsed,
      dragAttrs, dragCardClass, dragHandleListeners, dragTargetListeners, frameDrag, frameHandleListeners,
      visibleEntries, foldersOf, openFolderId, openFolder, refresh, handleAddFolder, handleDeleteFolder, handleDropCards, draggingCardIndex, cardHandleListeners,
      folderToolbar, folderToolbarHeight, folderToolbarPinned,
      frameKey, armFrameDrag, disarmFrameDrag,
      zoom, playerZoomLevels: PLAYER_ZOOM_LEVELS, showPixelGrid, showChecker, offColor, showPixelGridLabels, cardColumns, cardColumnMin, editorWidth, frameEditorWidth,
      activeFrameEditor, setActiveFrame, isFrameActive, frameHighlightState, selectedAnimation,
      effectiveFrameEditor, pixelEditorRefKey,
      heightMenuVisible, heightMenuValue, heightMenuScaleContents,
      openHeightMenu, handleUnifiedSetHeight, handleSetHeightHotkey,
      measuredGraphicBytes, animationBytesEstimate, ANIMATION_BYTES_ESTIMATE_TITLE_7800,
      is7800Project, formats7800, palettes7800, format7800, palette7800, widthStep7800, pixelWidth7800, MAX_WIDTH_7800, widthMenuValue, widthOf, rowAspectOf,
      workedFrame7800, paletteCardsSelected7800, paletteCardsUsable7800, paletteCardTitle7800, handleSelectPalette7800,
      indexColors7800, drawValue7800, drawColor7800, cellColors7800, normalizer7800, workedAnimation7800, formatDescriptions7800, paletteItems7800,
      handleSetFormat7800, handleSetPalette7800,
      props};
  },
});
</script>
<style scoped src="../styles/animation-cards.css"></style>
<style scoped>
/* A frame editor wider than its card (a very wide animation, or the list narrower than one column) shrinks to the card. */
.animation-list-columns .pixel-editor-parent-container,
.animation-list-columns .pixel-editor-container {
  max-width: 100%;
}

/* The "Choose images..."/"Choose .json + image..." button and "Replace..."
   switch inside the Import animation frames/Import from Aseprite popovers -
   a fixed width so the popover reads as a small, deliberate control rather
   than stretching to fit whatever width v-menu's default sizing would give
   it. A flex column (not just a fixed width) is what actually guarantees
   the button lines up flush with this element's left/right padding -
   v-btn--block's width (min-width: 100% against the block-level box's
   auto width) was coming out WIDER than that padded content box, bleeding
   past it on one side (clipped by the popover card's overflow: hidden -
   see App.vue's ".v-menu__content > .v-card" rule), rather than landing
   flush - confirmed as a real reported "not enough margin on the left"
   bug. Flex-column + stretch sizes every child (the button included)
   to this exact content width instead, with no such mismatch possible.
   gap (not a margin-top on the button) is what spaces the two elements
   apart now, so it stays correct however they're ordered. */
.import-animation-menu {
  width: 300px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* Vuetify's v-switch carries a default margin-top: 16px (see
   .v-input--selection-controls in vuetify.css), which stacked on top of
   the flex gap above, making the space between the button and the switch
   noticeably bigger than the space between the switch and the card's
   bottom padding - confirmed as a real reported "space above/below the
   toggle doesn't match" bug. Zeroed here so the flex gap alone controls
   that spacing, same as it already does everywhere else in this card. */
.import-animation-menu >>> .v-input--selection-controls {
  margin-top: 0;
}

/* Wider than .import-animation-menu's shared 220px - "Choose .json +
   image..." is longer than that menu's "Choose images..." and was
   getting clipped/wrapped at that width. */
.import-aseprite-menu {
  width: 300px;
}

/* The colors-only copy/paste pair uses the exact same mdi-content-copy/
   mdi-content-paste glyphs, in the same standard icon color, as the
   "standard" whole-frame pair right next to them - a small "C" badge
   overlaid on the bottom-right corner (not a color change) is what tells
   them apart at a glance, while both pairs still read as "the same kind of
   action" family. position: relative here so the badge (position: absolute)
   anchors to the button itself, not some further-out ancestor. */
.copy-paste-color-btn {
  position: relative;
}

.copy-paste-color-badge {
  position: absolute;
  bottom: 3px;
  right: -2px;
  font-size: 8px;
  font-weight: bold;
  line-height: 1;
  padding: 0 1px;
  border-radius: 2px;
  background: white;
  color: rgba(0, 0, 0, 0.7);
  pointer-events: none;
}

/* Rest/hover/no-filled-circle treatment lives in App.vue's global
   .import-icon-btn rule (shared with TitleScreenEditor.vue's identical
   button) - only the icon-size bump is per-tab, since flat-icon-btn
   is this component's sizing class. Same 21px bump as .delete-icon-btn
   above, so both corner buttons read as the exact same size at a glance. */
.import-icon-btn.flat-icon-btn >>> .v-icon {
  font-size: 21px !important;
}
</style>
