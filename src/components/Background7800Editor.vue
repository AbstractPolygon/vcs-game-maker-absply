<template>
  <!-- The Playfield tab of an Atari 7800 project: a tile set and backgrounds painted with its tiles (see utils/tiles-7800.js). Laid out as the
       2600 tab (views/BackgroundEditor.vue): the toolbar, the Tiles section (collapsible, with its zoom, pinned under the toolbar), then the
       background cards. A click outside the cards deselects them. -->
  <div class="background-7800" :style="{'--sticky-toolbar-offset': `${folderToolbarHeight}px`}" @click="handleDeselectCards">
    <p class="v-messages theme--light v-messages__message background-intro-paragraph">
      Backgrounds are maps of tiles. Pick a tile and paint with it. Show one with a "Playfield" block.
    </p>

    <!-- The folders of the background cards, as the 2600 tab's (the same folders: they are kept with the backgrounds), pinned above the
         toolbar (which sticks just under them). -->
    <div ref="folderToolbar" class="playfield-folder-toolbar tab-folder-toolbar tight-under-intro" :class="{'folder-toolbar-pinned': folderToolbarPinned}">
      <card-folder-bar
        :folders="foldersOf()"
        :current="openFolderId()"
        root-label="Playfields"
        noun="playfield"
        :accept="draggingCardIndex !== null"
        @update:current="openFolder"
        @change="refreshFolders"
        @add-folder="handleAddFolder"
        @delete-folder="handleDeleteFolder"
        @drop-cards="handleDropCards"
      />
    </div>

    <graphic-editor-toolbar
      ref="graphicToolbar"
      class="tiles-toolbar"
      :active-editor="activeEditor"
      :card-columns.sync="cardColumns"
      card-columns-what="backgrounds"
      :show-color-swatch="false"
      :show-eyedropper="true"
      :tools-without-canvas="TILE_MAP_TOOLS"
      tile-flips
      :stamp-flip.sync="paintMirror"
      :stamp-flip-v.sync="paintFlip"
    >
      <template v-slot:zoom>
        <editor-zoom v-model="zoom" />
      </template>
      <template v-slot:before-tools>
        <transparency-checker-toggle />
        <pixel-grid-toggle v-model="showPixelGrid" />
      </template>
      <template v-slot:below-tools>
        <!-- (The palettes of the Sprites tab too: a click on a card gives the selected tiles that palette. With a background selected, its
             colors, changed for it alone: asked 2026-12-17.) -->
        <palettes-7800
          collapse-name="background-7800-palettes"
          :selected="paletteCardsSelected"
          :usable="paletteCardsUsable"
          :card-title="paletteCardTitle"
          :band-selected="paletteBandCardsSelected"
          :band-card-title="paletteBandCardTitle"
          :draw-colors="indexColors(activeTile)"
          :draw-value.sync="drawValue"
          :background="selectedBackground"
          :save-background="save"
          :show-screen-color="!selectedBackground"
          @select="handleSelectPalette"
          @select-band="handleSelectBandPalette"
        />
      </template>
    </graphic-editor-toolbar>

    <div class="tiles-section tiles-section-lined" :style="{'--tiles-sticky-top': `${folderToolbarHeight + graphicToolbarHeight}px`}">
      <!-- The line between the toolbar (its Palettes) and the section: its first pixel, on the toolbar's last (styles/playfield-cards.css). -->
      <v-divider class="tiles-divider tiles-divider-top" />
      <section-header label="Tiles" :collapsed="isTilesCollapsed(tilesEntry)" @toggle="toggleTilesInPlace" />
      <div v-if="!isTilesCollapsed(tilesEntry)" class="option-section-content">
        <p class="v-messages theme--light v-messages__message">
          The selected tile is the one you paint with. Sprites stop at Solid tiles.
          <!-- (MARIA's time for a line runs out after 64 characters of a byte: see the Double-wide tiles hint on the Options tab.) -->
          <template v-if="screenColumns > 64">
            Only 64 of the {{ screenColumns }} tiles of a row show.
          </template>
        </p>
        <div class="tiles-controls">
          <!-- The tiles' zoom, apart from the backgrounds' (the toolbar's). Below 100% the tiles are a sheet: no cards, IDs or buttons. -->
          <editor-zoom v-model="tileZoom" :levels="TILE_ZOOM_LEVELS" />
          <v-select
            class="tiles-7800-format"
            :value="format"
            :items="formatItems"
            label="Format"
            dense
            hide-details
            @change="handleSetFormat"
            @click.native.stop
          />
          <!-- The tile set whose tiles the cards below show (asked 2026-12-20: "add ability to have multiple tile sets", a dropdown in
               the tile toolbar): pick one, add one, rename the one shown; the button beside it deletes it with its tiles (the maps lose
               them). A background uses the sets its card picks and those of the tiles painted on it (utils/tiles-7800.js). -->
          <v-text-field
            v-if="renamingTileSet"
            v-model="tileSetName"
            class="tiles-7800-set"
            label="Tile set name"
            dense
            hide-details
            autofocus
            @click.native.stop
            @blur="finishRenameTileSet"
            @keyup.enter="finishRenameTileSet"
          />
          <v-select
            v-else
            :key="tileSetSelectKey"
            class="tiles-7800-set"
            :value="currentTileSetId"
            :items="tileSetItems"
            label="Tile set"
            title="The tile set shown"
            dense
            hide-details
            @change="handleTileSetMenu"
            @click.native.stop
          />
          <confirm-delete-menu
            v-if="tileSets.length > 1"
            :title="() => tileSetDeleteQuestion"
            :activator-title="() => 'Delete this tile set and its tiles (the backgrounds lose them)'"
            @confirm="handleDeleteTileSet"
          />
          <v-btn small text class="plain-btn" :disabled="tiles.length >= maxTiles" title="Add a tile to this tile set" @click.stop="handleAddTile">
            <v-icon left small>mdi-plus</v-icon>Add tile
          </v-btn>
        </div>
        <!-- Cards as the 2600's tiles: click to select (Shift for a range, Ctrl to add one), drag the top strip to move them, the corner
             buttons delete (with the confirmation) and copy them. With the Move tool chosen and no pixels selected a tile is dragged by its
             picture too, as in the tile sheet (zoomed out below 100%), which has no strip; any other tool draws. -->
        <div ref="tilesRow" class="tiles-row" :class="{'tiles-sheet': tilesSheet}">
          <div
            class="tile-card"
            data-tile-id="0"
            :class="{'tile-card-selected': isTileSelected(0)}"
            :style="tileCardStyle"
            title="The Empty tile: paints no tile (erases)"
            @click.stop="handleSelectTile(0, $event)"
          >
            <v-card outlined :ripple="false" class="tile-7800-empty-card">
              <v-card-text>
                <div v-if="!tilesSheet" class="tile-id-badge">Empty</div>
                <div class="editor-with-sidebar">
                  <div class="tile-7800-empty-picture">
                    <div class="tile-7800-empty-box" :style="{paddingBottom: `${100 / tileAspect}%`, background: tileOffColor || undefined}" />
                  </div>
                </div>
                <div v-if="!tilesSheet" class="tile-7800-note">Paints no tile: erases.</div>
              </v-card-text>
            </v-card>
          </div>
          <div
            v-for="(tile, index) in tiles"
            :key="tile.id"
            class="tile-card"
            :data-tile-id="tile.id"
            :class="[tileDragCardClass(index), {'tile-card-selected': isTileSelected(tile.id)}]"
            :style="tileCardStyle"
            :title="tilesSheet ? `Tile ${index + 1}` : undefined"
            v-bind="tileCardDragAttrs(index)"
            v-on="tileCardListeners(index)"
            @click.stop="handleSelectTile(tile.id, $event)"
          >
            <pixel-editor
              :ref="`tileEditor_${tile.id}`"
              :key="`${tile.id}-${tileWidth}`"
              :width="tileWidth"
              :height="zoneHeight"
              :aspectRatio="tileAspect"
              v-model="tile.pixels"
              :fgColor="drawColor(tile)"
              :indexColors="indexColors(tile)"
              :cellColors="cellColors(tile)"
              :cellColorsCover="true"
              :offChecker="true"
              :offColor="tileOffColor"
              :normalizePixels="normalizer"
              :allowChangingHeight="false"
              :showClearButton="!tilesSheet"
              :showGrid="showPixelGrid && tileZoom >= 0.5"
              :hideToolbar="true"
              :name="`tile${index + 1}`"
              @pick-value="(value) => { drawValue = value; }"
              @input="save"
              @activate="(editor) => handleActivate(editor, tile)"
            >
              <template v-slot:badge>
                <template v-if="!tilesSheet">
                  <div
                    class="background-drag-handle card-drag-handle"
                    title="Drag to reorder"
                    v-bind="tileDragAttrs(index)"
                    v-on="tileDragHandleListeners(index)"
                  />
                  <div class="tile-id-badge" :title="tileSets.length > 1 ? 'The number of this tile in its set' : 'The number of this tile'">ID:{{ index + 1 }}</div>
                  <div class="tile-corner-toolbar card-corner-toolbar flat-icon-row">
                    <confirm-delete-menu
                      v-if="allTiles.length > 1"
                      :title="() => tileDeleteQuestion(tile)"
                      :selected="tile.id === selectedTileId && selectedTileIds.includes(tile.id)"
                      :activator-title="() => tileDeleteQuestion(tile).replace('?', ' (the backgrounds lose it too)')"
                      @confirm="handleDeleteTile(tile)"
                    />
                    <v-btn
                      icon
                      small
                      :disabled="tiles.length >= maxTiles"
                      title="Duplicate this tile"
                      class="flat-icon-btn"
                      @click.stop="handleDuplicateTile(tile)"
                    >
                      <v-icon>mdi-content-duplicate</v-icon>
                    </v-btn>
                  </div>
                </template>
                <!-- (In the tile sheet, below 100%, the card's buttons are gone: the confirmation is kept, with no button, so the Delete key still
                     deletes the selected tiles, asked 2026-12-23; see hooks/delete-shortcut.js.) -->
                <confirm-delete-menu
                  v-else-if="allTiles.length > 1"
                  no-button
                  :title="() => tileDeleteQuestion(tile)"
                  :selected="tile.id === selectedTileId && selectedTileIds.includes(tile.id)"
                  :activator-title="() => tileDeleteQuestion(tile).replace('?', ' (the backgrounds lose it too)')"
                  @confirm="handleDeleteTile(tile)"
                />
              </template>
              <template v-slot:toolbar-end>
                <v-btn icon small title="Copy this tile's image" class="flat-icon-btn" @click="handleCopyTile(tile)">
                  <v-icon>mdi-content-copy</v-icon>
                </v-btn>
                <v-btn
                  icon
                  small
                  :disabled="!copiedTilePixels"
                  title="Paste the copied image onto this tile"
                  class="flat-icon-btn"
                  @click="handlePasteTile(tile)"
                >
                  <v-icon>mdi-content-paste</v-icon>
                </v-btn>
              </template>
              <template v-if="!tilesSheet" v-slot:below>
                <div class="tile-7800-controls">
                  <v-select
                    :value="tilePalette(tile)"
                    :items="paletteItems"
                    label="Palette"
                    dense
                    hide-details
                    @change="(palette) => handleSetTileField(tile, 'palette7800', palette)"
                  />
                  <v-checkbox
                    :input-value="tile.solid"
                    label="Solid"
                    dense
                    hide-details
                    title="Sprites stop at this tile, and the playfield collision blocks see it"
                    @change="(solid) => handleSetTileField(tile, 'solid', !!solid)"
                  />
                </div>
              </template>
            </pixel-editor>
          </div>
        </div>
      </div>
      <v-divider class="tiles-divider" />
    </div>

    <!-- The backgrounds: cards as the 2600's (select, collapse, ID, delete with the confirmation, duplicate, drag the top strip to move,
         in columns or one), numbered by their place for the Playfield blocks (utils/card-refs.js). -->
    <div class="background-list" :style="{gridTemplateColumns: cardColumns ? `repeat(auto-fill, ${mapCardWidth}px)` : '100%'}">
      <entry-card
        v-for="{card: background, index} in visibleEntries()"
        :key="background.id"
        class="background-card"
        :class="[dragCardClass(index), {'background-card-selected': selectedMapIds.includes(background.id),
                                        'background-card-open': !isMapCollapsed(background)}]"
        v-on="dragTargetListeners(index)"
        noun="background"
        part="background"
        :collapsed="isMapCollapsed(background)"
        :handle-attrs="dragAttrs(index)"
        :handle-listeners="cardHandleListeners(index)"
        @select="selectMap(background.id, $event)"
        @toggle="toggleMapCollapsed(background)"
      >
        <div class="background-id-badge card-id-badge"><span title="The number of this background for the Playfield blocks">ID:{{ background.id }}</span><graphic-bytes
          :measured="measuredGraphicBytes.backgrounds[background.id]" :graphic="background" :estimate="estimateBackgroundBytes7800(background)"
          :estimate-title="BACKGROUND_BYTES_ESTIMATE_TITLE_7800" /></div>
        <div class="background-corner-toolbar card-corner-toolbar flat-icon-row">
          <confirm-delete-menu
            v-if="backgrounds.length > 1"
            :title="() => mapDeleteQuestion(background.id, 'background', 1)"
            :selected="background.id === selectedMapId && selectedMapIds.includes(background.id)"
            :activator-title="() => mapDeleteQuestion(background.id, 'background', 1).replace('?', '')"
            @confirm="handleDeleteMap(background)"
          />
          <v-btn
            icon
            small
            title="Duplicate this background"
            class="flat-icon-btn"
            @click.stop="handleDuplicateMap(background)"
          >
            <v-icon>mdi-content-duplicate</v-icon>
          </v-btn>
          <v-btn
            icon
            small
            title="Clear this background (every cell to the Empty tile)"
            class="flat-icon-btn"
            @click.stop="handleClearMap(background)"
          >
            <v-icon>mdi-broom</v-icon>
          </v-btn>
          <!-- (Shown while the background sets palette colors: all of them back to the project's, one Undo step; asked 2026-12-20.) -->
          <v-btn
            v-if="paletteColorsSet(background)"
            icon
            small
            :title="`Use the project's palette colors (${paletteColorsSet(background)} set here)`"
            class="flat-icon-btn"
            @click.stop="handleUseProjectColors(background)"
          >
            <v-icon>mdi-palette-outline</v-icon>
          </v-btn>
          <!-- Import of a Tiled map (utils/tmx-7800.js): into this background, or a new one after it (as the Sprites tab's frame import). -->
          <v-menu
            top
            :close-on-content-click="false"
            :value="importMenuOpenId === background.id"
            @input="(open) => { if (!open) importMenuOpenId = null; }"
          >
            <template v-slot:activator="{ attrs }">
              <v-btn
                icon
                small
                title="Import a Tiled map (.tmx) with its tileset images"
                class="flat-icon-btn"
                v-bind="attrs"
                @click.stop="importMenuOpenId = background.id"
              >
                <v-icon>mdi-file-import-outline</v-icon>
              </v-btn>
            </template>
            <v-card @click.native.stop>
              <v-card-text class="import-tmx-menu">
                <v-btn
                  color="primary"
                  block
                  title="Select the .tmx together with its tileset images (.png) and any .tsx files it uses"
                  @click="() => { importMenuOpenId = null; handleImportTmx(background); }"
                >
                  Choose .tmx and images&hellip;
                </v-btn>
                <v-checkbox
                  v-model="replaceMapOnImport"
                  label="Replace this background"
                  hide-details
                />
              </v-card-text>
            </v-card>
          </v-menu>
          <!-- (A ROM of this background alone in the emulator, as the 2600 tab's: see buildBackgroundPreviewRom in hooks/rom.js.) -->
          <v-btn
            :title="testingId === background.id ? 'Building...' :
              buildInProgress ? 'Another build is already running - try again once it finishes' :
              'Test this background in the emulator'"
            icon
            small
            :disabled="buildInProgress && testingId !== background.id"
            :loading="testingId === background.id"
            class="flat-icon-btn"
            @click.stop="handleTestBackground(background)"
          >
            <v-icon>mdi-play</v-icon>
          </v-btn>
        </div>
        <div class="background-name-row">
          <v-text-field
            class="background-name-field"
            :value="background.name"
            label="Background name"
            hide-details
            @change="(name) => handleSetBackgroundName(background, name)"
          />
          <v-text-field
            :key="`width-${background.id}-${sizeFieldsKey}`"
            class="background-name-field map-7800-size"
            :value="background.map7800.width"
            type="number"
            :min="screenColumns"
            :max="maxMapWidth"
            label="Width (tiles)"
            hide-details
            @focus="handleSizeFocus(background)"
            @input="(value) => handleSizeInput(background, value, background.map7800.height)"
            @change="(value) => handleResize(background, value, background.map7800.height)"
            @blur="handleSizeBlur"
          />
          <v-text-field
            :key="`height-${background.id}-${sizeFieldsKey}`"
            class="background-name-field map-7800-size"
            :value="background.map7800.height"
            type="number"
            min="1"
            :max="maxMapHeight"
            label="Height (tiles)"
            hide-details
            @focus="handleSizeFocus(background)"
            @input="(value) => handleSizeInput(background, background.map7800.width, value)"
            @change="(value) => handleResize(background, background.map7800.width, value)"
            @blur="handleSizeBlur"
          />
          <!-- The screen color of this background (asked 2026-12-21): put in when a Playfield block chooses it; none, the project's. -->
          <div class="map-7800-screen" @click.stop>
            <span class="map-7800-screen-label">Screen</span>
            <color-swatch-picker
              :value="screenByteOf(background)"
              atari7800
              square
              clear-label="Use the project's"
              :title="backgroundScreenColor7800Of(background) === null ? 'Screen color: the project\'s' : 'Screen color of this background'"
              @input="(byte) => handleSetScreenColor(background, byte)"
            />
          </div>
        </div>
        <!-- The bands this background shows: the project's (Options tab), or the zones it sets, with their palettes in the toolbar while
             the card is selected. -->
        <div v-if="!isMapCollapsed(background)" class="background-name-row map-7800-bands">
          <v-select
            v-for="band in BANDS_7800"
            :key="band"
            class="background-name-field map-7800-band"
            :value="bandValue(background, band)"
            :items="bandItems[band]"
            :label="band === 'top' ? 'Top band' : 'Bottom band'"
            dense
            hide-details
            @change="(value) => handleSetBand(background, band, value)"
            @click.native.stop="selectBandCard(background)"
          />
        </div>
        <!-- The tile sets this background uses (with more than one set): those of the tiles on its map cannot be taken off. -->
        <div v-if="!isMapCollapsed(background) && tileSets.length > 1" class="background-name-row map-7800-bands">
          <v-select
            class="background-name-field map-7800-tile-sets"
            :value="backgroundSetIds(background)"
            :items="backgroundSetItems(background)"
            label="Tile sets"
            title="The tile sets this background uses"
            multiple
            dense
            hide-details
            @change="(ids) => handleSetBackgroundSets(background, ids)"
            @click.native.stop
          />
        </div>
        <div v-if="!isMapCollapsed(background)" class="map-7800-canvas">
          <tile-map-canvas
            :map="background.map7800"
            :tile-colors="mapTilePictures[background.id] || tilePictures"
            :row-colors="mapRowColors[background.id]"
            :cell-width="tileBoxWidth"
            :cell-height="tileBoxHeight"
            :brush="mapPaintBrush"
            :screen-width="screenColumns"
            :screen-height="screenRows"
            :show-grid="showPixelGrid"
            :background="screenCssOf(background)"
            :tool="pixelTool"
            @paint="(cell) => handlePaint(background, cell)"
            @cells="(cells) => handleSetCells(background, cells)"
            @pick="(cell) => handlePick(background, cell)"
            @stroke-end="strokeKey = null"
          />
        </div>
      </entry-card>
    </div>
  </div>
</template>

<script>
import EntryCard from './EntryCard.vue';
import CardFolderBar from './CardFolderBar.vue';
import {useCardFolders} from '../hooks/card-folders';
import {usePinnedFolders} from '../hooks/pinned-toolbar';
import Vue from 'vue';
import SectionHeader from './SectionHeader.vue';
import {computed, defineComponent, getCurrentInstance, onBeforeUnmount, onMounted, ref, watch} from '@vue/composition-api';
import ConfirmDeleteMenu from './ConfirmDeleteMenu.vue';
import GraphicEditorToolbar from './GraphicEditorToolbar.vue';
import EditorZoom from './EditorZoom.vue';
import PixelEditor from './PixelEditor.vue';
import Palettes7800 from './Palettes7800.vue';
import PixelGridToggle from './PixelGridToggle.vue';
import TransparencyCheckerToggle from './TransparencyCheckerToggle.vue';
import {useTransparencyChecker} from '../hooks/transparency-checker';
import TileMapCanvas from './TileMapCanvas.vue';
import ColorSwatchPicker from './ColorSwatchPicker.vue';
import {useBackgroundCardColumnsStorage, useBackgroundsStorage, useConfigurationStorage, useErrorStorage, usePixelGridOverlayStorage,
  useWorkspaceStorage} from '../hooks/project';
import {beginCardDelete, recordCardDelete} from '../hooks/delete-history';
import {openFileDialogMultiple} from '../utils/file';
import {importTmx7800} from '../utils/tmx-7800';
import {importSeeThrough7800} from '../utils/palette-import-7800';
import {fitImportPalettesAsking7800} from '../hooks/palette-import-7800';
import {useCardSelection} from '../hooks/card-selection';
import {toggleKeepingInPlace, useCollapsedIds} from '../hooks/collapse';
import {useDragReorder, useMoveToolCardDrag} from '../hooks/drag-reorder';
import {useEditorZoom} from '../hooks/zoom';
import {usePixelTool} from '../hooks/pixel-tool';
import {TILE_MAP_TOOLS} from '../utils/tile-shapes';
import {insertCardAfter, removeCards} from '../utils/card-refs';
import {bandZoneLimit7800, options7800Of} from '../hooks/rom-7800';
import {BANDS_7800, backgroundBands7800, backgroundSetsBand7800} from '../utils/bands-7800';
import GraphicBytes from './GraphicBytes.vue';
import {useMeasuredGraphicBytes} from '../utils/graphic-bytes';
import {BACKGROUND_BYTES_ESTIMATE_TITLE_7800, estimateBackgroundBytes7800} from '../utils/graphic-bytes-7800';
import {buildBackgroundPreviewRom, useBuildInProgress} from '../hooks/rom';
import {processBackgroundStorageDefaults} from '../blocks/background';
import {recordFieldsChange} from '../utils/row-color-history';
import {CLOCK_ASPECT} from '../utils/pixel-aspect';
import {DEFAULT_PALETTES_7800, FORMATS_7800, FORMAT_DESCRIPTIONS_7800, backgroundPaletteColor7800, backgroundPalettes7800Of, cellColors7800Of, clampValue, formatsOfScreen, indexColors7800Of,
  palettes7800Of, palettesShownOf, palettesUsableOf, shownColor, shownCss, shownScreenColor7800Of, backgroundScreenColor7800Of, color7800ToCss} from '../utils/sprite-7800';
import {MAX_MAP_HEIGHT_7800, MAX_MAP_WIDTH_7800, MAX_TILES_7800, emptyMap, ensureTiles7800, fitTilePixels,
  mapRowsOf, newMapSize7800, resizeMap, scoreShown7800, screenTileRows, screenTilesAcrossOf, solidBlockTile, tileClocksOf, tileFormatOf, tileWidthOf,
  TILE_BAND_PALETTE_FIELDS_7800, backgroundMapTileSets7800, backgroundTileSets7800, defaultTileSetName7800, tileBandPalette7800,
  tileSetOf7800, tileSets7800Of, TILE_FLIP_7800, TILE_MIRROR_7800, cellTileId7800, cellTurn7800, tileTurns7800} from '../utils/tiles-7800';

// The Tiles section's zoom steps (the 2600 tab's): below 100% the tiles are a sheet.
const TILE_ZOOM_LEVELS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

export default defineComponent({
  name: 'Background7800Editor',
  components: {EntryCard, CardFolderBar, SectionHeader, ColorSwatchPicker, ConfirmDeleteMenu, GraphicBytes, GraphicEditorToolbar, EditorZoom, Palettes7800, PixelEditor, PixelGridToggle, TileMapCanvas, TransparencyCheckerToggle},
  setup() {
    const instance = getCurrentInstance();
    const backgroundsStorage = useBackgroundsStorage();
    const configurationStorage = useConfigurationStorage();
    const config = computed(() => configurationStorage.value || {});
    // The screen's background color, behind the maps' tiles (the Screen color of the palettes).
    const workspaceStorage = useWorkspaceStorage();
    // (A background's map shows its screen color: its card's, else the project's.)
    const screenByteOf = (background) => shownScreenColor7800Of(config.value, background, workspaceStorage.value);
    const screenCssOf = (background) => color7800ToCss(screenByteOf(background));
    const options = computed(() => options7800Of(config.value));
    const zoneHeight = computed(() => options.value.zoneHeight);
    const scoreShown = computed(() => scoreShown7800(config.value));
    // The ROM bytes beside each background's ID: what the last build measured, else worked out from its map (utils/graphic-bytes-7800.js).
    const measuredGraphicBytes = useMeasuredGraphicBytes();

    // The storage's value with its 7800 parts made whole (saved when that changed it).
    const data = computed(() => backgroundsStorage.value);
    const save = () => {
      backgroundsStorage.value = data.value;
      instance.proxy.$forceUpdate();
    };
    const ensure = () => {
      const current = data.value && data.value.backgrounds && data.value.backgrounds.length ?
        data.value : processBackgroundStorageDefaults(backgroundsStorage);
      const before = JSON.stringify(current);
      ensureTiles7800(current, options.value, scoreShown.value);
      if (current !== data.value || JSON.stringify(current) !== before) backgroundsStorage.value = current;
    };
    ensure();
    watch(() => [options.value.zoneHeight, options.value.screenHeight, options.value.displayMode, options.value.charBytes, scoreShown.value], ensure);

    // Every tile, and the tiles of the tile set shown (the cards: see the tile set dropdown).
    const allTiles = computed(() => (data.value && data.value.tiles7800) || []);
    const tileSets = computed(() => tileSets7800Of(data.value));
    const currentTileSetId = ref(tileSets.value[0].id);
    watch(tileSets, (sets) => {
      if (!sets.some((set) => set.id === currentTileSetId.value)) currentTileSetId.value = sets[0].id;
    });
    const tiles = computed(() => allTiles.value.filter((tile) => tileSetOf7800(data.value, tile, tileSets.value) === currentTileSetId.value));
    const backgrounds = computed(() => (data.value && data.value.backgrounds) || []);
    const format = computed(() => tileFormatOf(data.value, options.value.displayMode));
    const formatItems = computed(() => formatsOfScreen(options.value.displayMode)
        .map((value) => ({value, text: `${value}: ${FORMAT_DESCRIPTIONS_7800[value] || ''}`})));
    // (A character's bytes: 2, or 1 with Double-wide tiles off on the Options tab.)
    const bytes = computed(() => options.value.charBytes);
    const tileWidth = computed(() => tileWidthOf(format.value, bytes.value));
    const screenColumns = computed(() => screenTilesAcrossOf(format.value, bytes.value));
    const palettes = computed(() => palettes7800Of(config.value));
    const step = computed(() => FORMATS_7800[format.value].paletteStep);
    const paletteItems = computed(() => Array.from({length: 8 / step.value}, (_, i) => i * step.value)
        .map((palette) => ({value: palette, text: step.value > 1 ? `${palette} to ${palette + step.value - 1}` : String(palette)})));
    const tilePalette = (tile) => tileBandPalette7800(tile, null, step.value);

    // On screen a tile is 8 color clocks wide, 4 in the formats of fewer pixels a byte (a clock is 1.82 times as wide as a line is tall:
    // utils/pixel-aspect.js) and a zone of lines tall; in the backgrounds a line is a CSS pixel at the zoom 1 (the toolbar's zoom,
    // remembered as the other tabs' are).
    const zoom = useEditorZoom('background-7800', 2);
    const tileAspect = computed(() => (tileClocksOf(format.value, bytes.value) * CLOCK_ASPECT) / zoneHeight.value);
    const tileBoxHeight = computed(() => zoneHeight.value * zoom.value);
    const tileBoxWidth = computed(() => Math.round(tileBoxHeight.value * tileAspect.value));
    // A background card in columns: the screen's width of the map (a wider map scrolls in it), with the card's padding and border.
    const mapCardWidth = computed(() => screenColumns.value * tileBoxWidth.value + 34);
    const cardColumns = useBackgroundCardColumnsStorage();
    // The Tiles section's zoom, apart from the backgrounds' (as the 2600 tab's). At 100% a clock is 8 CSS pixels wide (a tile of 8
    // clocks about as wide as a 2600 tile at 100%). From 100% up a tile is in a card at least as wide as its ID, corner buttons and
    // palette need (the picture in its middle); below it the tiles are a sheet: the pictures alone, side by side.
    const tileZoom = useEditorZoom('background-7800-tiles', 1, TILE_ZOOM_LEVELS);
    const tilesSheet = computed(() => tileZoom.value < 1);
    const tileCardStyle = computed(() => {
      const canvas = Math.max(8, Math.round(8 * tileClocksOf(format.value, bytes.value) * CLOCK_ASPECT * tileZoom.value));
      return {'width': `${tilesSheet.value ? canvas : Math.max(132, canvas + 34)}px`, '--tile-canvas-width': `${canvas}px`};
    });
    // (The grid's on or off kept as the other tabs keep it, asked 2026-12-20: "when i leave playfield and return, image grid is back on even if
    // I left it off".)
    const showPixelGrid = usePixelGridOverlayStorage();
    const {isCollapsed: isTilesCollapsed, toggleCollapsed: toggleTilesCollapsed} = useCollapsedIds('background-7800-tiles');
    // The Tiles section opened or closed by its header (event: the click) without a jump of the tab (hooks/collapse.js).
    const toggleTilesInPlace = (event) => toggleKeepingInPlace(event.currentTarget.closest('.tiles-section'), () => toggleTilesCollapsed({id: 'tiles'}));

    // Drawing in the tiles: the number to draw with, its color in each tile; the tile being drawn in (for the toolbar).
    const drawValue = ref(1);
    // (The tiles show a background's palettes, the colors its card sets over the project's: see shownPalettes.)
    const indexColors = (tile) => (tile ? indexColors7800Of(format.value, tilePalette(tile), shownPalettes.value) : []);
    const drawColor = (tile) => {
      const colors = indexColors(tile);
      return colors[Math.min(colors.length, drawValue.value) - 1] || colors[0];
    };
    const cellColors = (tile) => cellColors7800Of(format.value, tilePalette(tile), shownPalettes.value, tile.pixels);
    const normalizer = (after) => after.map((row) => row.map((value) => clampValue(format.value, value)));
    const activeTileId = ref(null);
    const activeEditor = ref(null);
    const activeTile = computed(() => tiles.value.find((tile) => tile.id === activeTileId.value) || tiles.value[0] || null);
    const handleActivate = (editor, tile) => {
      activeEditor.value = editor;
      activeTileId.value = tile.id;
    };

    // The tiles' pictures for the maps: what each pixel shows (utils/sprite-7800.js) in the palettes given, null where it is see-through.
    // (band: 'top' or 'bottom' for a status band's rows, the palette a tile has there.)
    const picturesIn = (palettesShown, band = null) => {
      const pictures = {};
      allTiles.value.forEach((tile) => {
        const palette = tileBandPalette7800(tile, band, step.value);
        // (A mirrored or flipped tile's too, by its cell.)
        tileTurns7800(tile).forEach(([cell, pixels]) => pictures[cell] = pixels.map((row) => row.map((_, x) => {
          const shown = shownColor(format.value, palette, row, x);
          return shown && shown.color ? shownCss(shown, palettesShown) : null;
        })));
      });
      return pictures;
    };
    const tilePictures = computed(() => picturesIn(palettes.value));
    // Each map in its background's palettes (the colors its card sets over the project's), by background id; none for one that sets none.
    const mapTilePictures = computed(() => {
      const byId = {};
      backgrounds.value.filter((background) => Array.isArray(background.palettes7800))
          .forEach((background) => byId[background.id] = picturesIn(backgroundPalettes7800Of(config.value, background)));
      return byId;
    });
    // The map rows in a status band of each background (the top band's zones, the bottom band's above the score line: utils/bands-7800.js),
    // drawn in the band's palettes, as the screen shows them before the map is scrolled; by background id.
    const mapRowColors = computed(() => {
      const rows = mapRowsOf(options.value, scoreShown.value);
      const byId = {};
      backgrounds.value.forEach((background) => {
        const {top, bottom} = backgroundBands7800(config.value, background);
        const bands = [];
        if (top.zones) bands.push({from: 0, to: Math.min(top.zones, rows) - 1, tileColors: picturesIn(top.palettes, 'top')});
        const bottomFrom = screenTileRows(options.value) - bottom.zones;
        if (bottom.zones && bottomFrom < rows) {
          bands.push({from: Math.max(bottomFrom, top.zones), to: rows - 1, tileColors: picturesIn(bottom.palettes, 'bottom')});
        }
        byId[background.id] = bands.filter((band) => band.from <= band.to);
      });
      return byId;
    });
    // A card's band selects: the project's (Options tab), off, or 1 zone up to the most a band can have.
    const bandZonesText = (zones) => (zones ? `${zones} zone${zones === 1 ? '' : 's'} (${zones * zoneHeight.value} lines)` : 'Off');
    const bandItems = computed(() => {
      const limit = bandZoneLimit7800(options.value.zoneHeight, options.value.screenHeight);
      const items = {};
      BANDS_7800.forEach((band) => {
        const projectZones = band === 'top' ? options.value.topBand : options.value.bottomBand;
        items[band] = [{value: 'project', text: `Project default: ${bandZonesText(projectZones)}`},
          ...Array.from({length: limit + 1}, (_, zones) => ({value: zones, text: bandZonesText(zones)}))];
      });
      return items;
    });
    const bandValue = (background, band) => (backgroundSetsBand7800(background, band) ? Number(background.bands7800[band]) || 0 : 'project');
    // A band select's card is selected (if it was not the one selected last): the toolbar's palettes then show its bands' rows, which a
    // band it sets is changed in.
    const selectBandCard = (background) => {
      if (selectedMapId.value !== background.id || !selectedMapIds.value.includes(background.id)) selectMap(background.id);
    };
    const handleSetBand = (background, band, value) => change([{owner: background, fields: ['bands7800']}], () => {
      selectBandCard(background);
      const bands = {...(background.bands7800 || {}), [band]: value === 'project' ? null : Number(value) || 0};
      if (BANDS_7800.every((each) => bands[each] === null || bands[each] === undefined)) Vue.delete(background, 'bands7800');
      else Vue.set(background, 'bands7800', bands);
    });

    // The tile the maps are painted with (0: Empty): the tile selected last. The tile cards are selected as the 2600 tab's (Shift for a
    // range, Ctrl to add one: hooks/card-selection.js), the Empty tile first among them; a click outside the cards leaves the tile
    // painted with marked.
    const paintTileId = ref((tiles.value[0] || {}).id || 0);
    const selectedTileId = ref(null);
    const {selectedCardIds: selectedTileIds, selectCard: selectTile, deselectCard: deselectTile, idsToDelete: tileIdsToDelete} =
      useCardSelection(() => [0, ...tiles.value.map((tile) => tile.id)], selectedTileId);
    // A block of tiles a right drag on a map picked ({width, height, cells: rows of tile ids}), painted instead of the tile selected; a
    // tile selected (a card, or a right click on one cell) puts it away.
    const mapBrush = ref(null);
    const handleSelectTile = (id, event) => {
      mapBrush.value = null;
      // (A tile picked on a map from another tile set shows that set.)
      const picked = id ? allTiles.value.find((tile) => tile.id === id) : null;
      if (picked) currentTileSetId.value = tileSetOf7800(data.value, picked, tileSets.value);
      selectTile(id, event);
      if (selectedTileId.value !== null) paintTileId.value = selectedTileId.value;
      activateSelectedTile();
    };
    // The toolbar acts on the tile selected (a click on its frame, a copy just made, a tile picked on a map), not only on the tile
    // drawn in last: its canvas once it is drawn (a new tile's after the next render).
    const activateSelectedTile = () => Vue.nextTick(() => {
      const id = selectedTileId.value;
      if (!id || !selectedTileIds.value.includes(id)) return;
      const refs = instance.proxy.$refs[`tileEditor_${id}`];
      const editor = Array.isArray(refs) ? refs[0] : refs;
      const tile = tiles.value.find((other) => other.id === id);
      if (editor && tile) handleActivate(editor, tile);
    });
    // (With a block picked, its tiles are the ones marked.)
    const isTileSelected = (id) => (mapBrush.value ? mapBrush.value.cells.some((row) => row.some((cell) => cellTileId7800(cell) === id)) : paintTileId.value === id) ||
      selectedTileIds.value.includes(id);
    // What a click on a map puts there: the Empty tile with the toolbar's Eraser picked (it removes tiles), else the block picked or the
    // tile selected.
    const pixelTool = usePixelTool();
    // The toolbar's Flip buttons turn what is painted (asked 2026-12-22): mirrored left to right, flipped upside down, a block of tiles
    // as a whole (its columns or rows the other way round too). A cell keeps its tile's id with the turn bits (utils/tiles-7800.js).
    const paintMirror = ref(false);
    const paintFlip = ref(false);
    const turnBrush = (brush) => {
      const turn = (paintMirror.value ? TILE_MIRROR_7800 : 0) | (paintFlip.value ? TILE_FLIP_7800 : 0);
      if (!turn) return brush;
      let cells = brush.cells.map((row) => row.map((cell) => (cell ? cell ^ turn : 0)));
      if (paintMirror.value) cells = cells.map((row) => row.slice().reverse());
      if (paintFlip.value) cells = cells.slice().reverse();
      return {...brush, cells};
    };
    const mapPaintBrush = computed(() => {
      if (pixelTool.value === 'eraser') return {width: 1, height: 1, cells: [[0]]};
      return turnBrush(mapBrush.value || {width: 1, height: 1, cells: [[paintTileId.value]]});
    });
    // The tiles a delete takes: the selected ones when this is one of them (never the Empty tile, and never every tile).
    const tilesToDelete = (tile) => {
      const doomed = tileIdsToDelete(tile.id).filter((id) => id !== 0);
      return doomed.length >= allTiles.value.length ? doomed.filter((id) => id !== allTiles.value[0].id) : doomed;
    };
    const tileDeleteQuestion = (tile) => {
      const count = tilesToDelete(tile).length;
      return count > 1 ? `Delete these ${count} tiles?` : 'Delete this tile?';
    };
    const {dragAttrs: tileDragAttrs, dragCardClass: tileDragCardClass, dragHandleListeners: tileDragHandleListeners,
      dragTargetListeners: tileDragTargetListeners} = useDragReorder(
        () => tiles.value,
        (items) => {
          // (The tile set's tiles in their new order, in the places its tiles had among all of them.)
          const shown = new Set(tiles.value.map((tile) => tile.id));
          const next = items.slice();
          data.value.tiles7800 = data.value.tiles7800.map((tile) => (shown.has(tile.id) ? next.shift() : tile));
          save();
        },
        () => tiles.value.map((tile, index) => (selectedTileIds.value.includes(tile.id) ? index : -1)).filter((index) => index >= 0),
        {sideBySide: true},
    );
    // (With the Move tool and no pixels selected a tile is dragged by its picture too: the tile sheet's have no strip.)
    const {cardAttrs: tileCardDragAttrs, cardListeners: tileCardListeners} = useMoveToolCardDrag(
        {dragAttrs: tileDragAttrs, dragHandleListeners: tileDragHandleListeners, dragTargetListeners: tileDragTargetListeners},
        () => Object.keys(instance.proxy.$refs).filter((key) => key.startsWith('tileEditor_')).some((key) => {
          const editor = [].concat(instance.proxy.$refs[key])[0];
          return !!(editor && editor.selection && editor.selection.size);
        }));

    // The background cards: selected, collapsed and moved as the 2600 tab's, numbered by their place (utils/card-refs.js points the
    // blocks at a card's new number).
    const selectedMapId = ref(null);
    const {selectedCardIds: selectedMapIds, selectCard: selectMap, deselectCard: deselectMap, idsToDelete: mapIdsToDelete,
      deleteQuestion: mapDeleteQuestion, getSelectedIndices: getSelectedMapIndices, remapIds: remapSelectedMapIds} =
      useCardSelection(() => visibleEntries().map(({card}) => card.id), selectedMapId);
    // (The toolbar's palettes show the band palettes of the background selected last.)
    const selectedBackground = computed(() => (selectedMapIds.value.includes(selectedMapId.value) ?
      backgrounds.value.find((background) => background.id === selectedMapId.value) || null : null));
    // The tiles are drawn in the colors of the background selected, else the one selected last, else the first: what its map and the
    // game show them in. (Before, with no background selected, a tile clicked for one, they showed the project's colors, which a
    // background that sets colors of the palettes does not: reported 2026-12-17.)
    const lastBackgroundId = ref(null);
    watch(selectedBackground, (background) => {
      if (background) lastBackgroundId.value = background.id;
    }, {immediate: true});
    const tilesBackground = computed(() => selectedBackground.value ||
      backgrounds.value.find((background) => background.id === lastBackgroundId.value) || backgrounds.value[0] || null);
    const shownPalettes = computed(() => backgroundPalettes7800Of(config.value, tilesBackground.value));
    // What the see-through pixels of the tiles show with the checkerboard off: the screen color of the background the tiles are drawn for.
    const {offColor: tileOffColor} = useTransparencyChecker(() => tilesBackground.value);
    const {isCollapsed: isMapCollapsed, toggleCollapsed: toggleMapCollapsed, remapIds: remapCollapsedMapIds} =
      useCollapsedIds('background-7800');
    const renumbered = (idMap) => {
      remapSelectedMapIds(idMap);
      remapCollapsedMapIds(idMap);
    };
    const {dragAttrs, dragCardClass, dragHandleListeners, dragTargetListeners} = useDragReorder(
        () => data.value.backgrounds,
        (items) => {
          data.value.backgrounds = items;
          save();
        },
        getSelectedMapIndices,
        {sideBySide: () => cardColumns.value, renumber: {kind: 'background', onRenumbered: renumbered}},
    );
    const handleDeselectCards = () => {
      deselectMap();
      deselectTile();
    };

    // The folders of the background cards (hooks/card-folders.js, components/CardFolderBar.vue), the 2600 tab's: `folders` of the
    // storage, a background's folder its `folder`; a background keeps its number and its place in the one list.
    const foldersOf = () => {
      if (!Array.isArray(data.value.folders)) data.value.folders = [];
      return data.value.folders;
    };
    const {openFolderId, visibleEntries, openFolder, newCardFolder, handleAddFolder, handleDeleteFolder, draggingCardIndex, wrapHandleListeners,
      handleDropCards} = useCardFolders({
      getCards: () => data.value.backgrounds,
      getFolders: foldersOf,
      setFolders: (folders) => {
        data.value.folders = folders;
      },
      refresh: save,
      getSelectedIndices: getSelectedMapIndices,
      deselectCard: deselectMap,
      tab: 'playfield',
    });
    const cardHandleListeners = wrapHandleListeners(dragHandleListeners);
    const refreshFolders = save;
    // The folders pinned at the top of the tab; the toolbar sticks under them (hooks/pinned-toolbar.js).
    const {folderToolbar, folderToolbarHeight, folderToolbarPinned} = usePinnedFolders();

    // Every change can be undone (the toolbar's Undo): the fields it touches are copied before and after (see recordFieldsChange).
    const change = (targets, makeChange, key) => {
      recordFieldsChange(targets, makeChange, {key, afterChange: save});
      save();
    };
    // A background's screen color; none (Use the project's) takes it away. One Undo step.
    const handleSetScreenColor = (background, byte) => {
      const next = byte == null ? null : byte;
      if (backgroundScreenColor7800Of(background) === next) return;
      change([{owner: background, fields: ['screenColor7800']}], () => {
        if (next === null) Vue.delete(background, 'screenColor7800');
        else Vue.set(background, 'screenColor7800', next);
      }, `screenColor7800-${background.id}`);
    };
    const allMaps = () => backgrounds.value.map((background) => ({owner: background, fields: ['map7800']}));

    // The tile sets (see the top of the Tiles section): the dropdown's sets, then Add and Rename (it shows the set picked again after).
    const tileSetSelectKey = ref(0);
    const renamingTileSet = ref(false);
    const tileSetName = ref('');
    const currentTileSet = computed(() => tileSets.value.find((set) => set.id === currentTileSetId.value) || tileSets.value[0]);
    const tileSetItems = computed(() => [...tileSets.value.map((set) => ({value: set.id, text: set.name || defaultTileSetName7800(set.id)})),
      {divider: true}, {value: 'add', text: 'Add a tile set'}, {value: 'rename', text: 'Rename this tile set'}]);
    const putTileSets = (sets) => change([{owner: data.value, fields: ['tileSets7800']}], () => Vue.set(data.value, 'tileSets7800', sets));
    const handleTileSetMenu = (value) => {
      tileSetSelectKey.value += 1;
      if (value === 'add') {
        const sets = tileSets.value.map((set) => ({...set}));
        const id = Math.max(...sets.map((set) => set.id)) + 1;
        putTileSets([...sets, {id, name: defaultTileSetName7800(id)}]);
        currentTileSetId.value = id;
        return;
      }
      if (value === 'rename') {
        tileSetName.value = currentTileSet.value.name || '';
        renamingTileSet.value = true;
        return;
      }
      currentTileSetId.value = value;
    };
    const finishRenameTileSet = () => {
      if (!renamingTileSet.value) return;
      renamingTileSet.value = false;
      const name = tileSetName.value.trim() || defaultTileSetName7800(currentTileSet.value.id);
      if (name === currentTileSet.value.name) return;
      putTileSets(tileSets.value.map((set) => (set.id === currentTileSet.value.id ? {...set, name} : {...set})));
    };
    const tileSetDeleteQuestion = computed(() => `Delete ${currentTileSet.value.name} and its ${tiles.value.length} tile${tiles.value.length === 1 ? '' : 's'}?`);
    // Deletes the tile set shown with its tiles: the maps show nothing where they were, the cards forget the set.
    const handleDeleteTileSet = () => {
      if (tileSets.value.length < 2) return;
      const setId = currentTileSet.value.id;
      const doomed = tiles.value.map((tile) => tile.id);
      change([{owner: data.value, fields: ['tileSets7800', 'tiles7800']}, ...allMaps(),
        ...backgrounds.value.map((background) => ({owner: background, fields: ['tileSets7800']}))], () => {
        // (The tiles without a set are the first set's: given it, for when the first set is the one deleted.)
        const firstId = tileSets.value[0].id;
        data.value.tiles7800.forEach((tile) => {
          if (tileSetOf7800(data.value, tile, tileSets.value) === firstId) Vue.set(tile, 'set7800', firstId);
        });
        data.value.tiles7800 = data.value.tiles7800.filter((tile) => !doomed.includes(tile.id));
        Vue.set(data.value, 'tileSets7800', tileSets.value.filter((set) => set.id !== setId).map((set) => ({...set})));
        backgrounds.value.forEach((background) => {
          background.map7800.cells = background.map7800.cells.map((row) => row.map((cell) => (doomed.includes(cellTileId7800(cell)) ? 0 : cell)));
          if (Array.isArray(background.tileSets7800)) Vue.set(background, 'tileSets7800', background.tileSets7800.filter((id) => id !== setId));
        });
      });
      if (doomed.includes(paintTileId.value)) paintTileId.value = 0;
      if (mapBrush.value && mapBrush.value.cells.some((row) => row.some((cell) => doomed.includes(cellTileId7800(cell))))) mapBrush.value = null;
      if (doomed.includes(activeTileId.value)) {
        activeTileId.value = null;
        activeEditor.value = null;
      }
      deselectTile();
    };
    // A background's tile sets on its card (those of the tiles on its map cannot be taken off).
    const backgroundSetIds = (background) => backgroundTileSets7800(data.value, background);
    const backgroundSetItems = (background) => {
      const locked = backgroundMapTileSets7800(data.value, background);
      return tileSets.value.map((set) => ({value: set.id, text: set.name || defaultTileSetName7800(set.id), disabled: locked.includes(set.id)}));
    };
    const handleSetBackgroundSets = (background, ids) => change([{owner: background, fields: ['tileSets7800']}], () =>
      Vue.set(background, 'tileSets7800', tileSets.value.map((set) => set.id).filter((id) => ids.includes(id))));

    // The Play button of a background card: a ROM showing that background alone (one build at a time).
    const testingId = ref(null);
    const buildInProgress = useBuildInProgress();
    const handleTestBackground = async (background) => {
      if (buildInProgress.value) return;
      testingId.value = background.id;
      try {
        await buildBackgroundPreviewRom(background.id, background.name);
      } finally {
        testingId.value = null;
      }
    };

    // The toolbar's palettes (components/Palettes7800.vue), as the Sprites tab's: the tiles a card gives its palette are the selected
    // ones, or the tile last drawn in; the cards shown selected are the palettes the first of them takes its colors from.
    const paletteTiles = () => {
      const selected = tiles.value.filter((tile) => selectedTileIds.value.includes(tile.id));
      return selected.length ? selected : [activeTile.value].filter(Boolean);
    };
    const paletteCardsSelected = computed(() => {
      const tile = paletteTiles()[0];
      return tile ? palettesShownOf(format.value, tilePalette(tile)) : [];
    });
    const paletteCardsUsable = computed(() => palettesUsableOf(format.value));
    const paletteCardTitle = (palette) => (paletteCardsUsable.value.includes(palette) ?
      `Palette ${palette}: click to use it for the selected tiles` :
      `Palette ${palette}: a ${format.value} tile takes its colors from palette ${paletteCardsUsable.value.join(', ').replace(/, (\d)$/, ' or $1')} only`);
    // The band rows' cards (a status band on): the palettes the tiles take in each band (utils/tiles-7800.js, their palette where they
    // set none); a click gives the selected tiles that palette in the band, as a click above gives their palette.
    const paletteBandCardsSelected = computed(() => {
      const tile = paletteTiles()[0];
      const selected = {};
      BANDS_7800.forEach((band) => selected[band] = tile ? palettesShownOf(format.value, tileBandPalette7800(tile, band, step.value)) : []);
      return selected;
    });
    const paletteBandCardTitle = (label, palette) => (paletteCardsUsable.value.includes(palette) ?
      `${label}, palette ${palette}: click to use it for the selected tiles here` :
      `${label}, palette ${palette}: a ${format.value} tile takes its colors from palette ${paletteCardsUsable.value.join(', ').replace(/, (\d)$/, ' or $1')} only`);
    const handleSelectBandPalette = (band, palette) => {
      const targets = paletteTiles();
      if (!targets.length) return;
      const field = TILE_BAND_PALETTE_FIELDS_7800[band];
      const value = palette - (palette % step.value);
      change(targets.map((tile) => ({owner: tile, fields: [field]})), () => targets.forEach((tile) => Vue.set(tile, field, value)));
    };
    const handleSelectPalette = (palette) => {
      const targets = paletteTiles();
      if (!targets.length) return;
      // (A card of a group picks the group: the tile keeps the group's first palette, as the Palette field does.)
      const value = palette - (palette % step.value);
      change(targets.map((tile) => ({owner: tile, fields: ['palette7800']})), () => targets.forEach((tile) => Vue.set(tile, 'palette7800', value)));
    };

    // (A format of narrower tiles has more across the screen: a map narrower than the screen gets empty columns on the right.)
    const handleSetFormat = (value) => change([{owner: data.value, fields: ['tileFormat7800', 'tiles7800']}, ...allMaps()], () => {
      Vue.set(data.value, 'tileFormat7800', value);
      const width = tileWidthOf(value, bytes.value);
      data.value.tiles7800.forEach((tile) => {
        tile.pixels = fitTilePixels(tile.pixels, width, zoneHeight.value).map((row) => row.map((pixel) => clampValue(value, pixel)));
        // (The part kept from a wider tile was in the other format's pixels: see utils/tiles-7800.js.)
        Vue.delete(tile, 'pixelsWide');
      });
      const across = screenTilesAcrossOf(value, bytes.value);
      backgrounds.value.forEach((background) => {
        if (background.map7800.width < across) Vue.set(background, 'map7800', resizeMap(background.map7800, across, background.map7800.height));
      });
    });
    const handleAddTile = () => change([{owner: data.value, fields: ['tiles7800']}], () => {
      const id = Math.max(0, ...allTiles.value.map((tile) => tile.id)) + 1;
      const tile = solidBlockTile(id, format.value, zoneHeight.value, bytes.value);
      tile.pixels = tile.pixels.map((row) => row.map(() => 0));
      tile.solid = false;
      if (Array.isArray(data.value.tileSets7800)) tile.set7800 = currentTileSetId.value;
      data.value.tiles7800.push(tile);
      handleSelectTile(id);
    });
    // A copy of the tile right after it.
    const handleDuplicateTile = (tile) => change([{owner: data.value, fields: ['tiles7800']}], () => {
      if (tiles.value.length >= MAX_TILES_7800) return;
      const id = Math.max(0, ...allTiles.value.map((other) => other.id)) + 1;
      const copy = {...JSON.parse(JSON.stringify(tile)), id};
      data.value.tiles7800.splice(data.value.tiles7800.indexOf(tile) + 1, 0, copy);
      handleSelectTile(id);
    });
    // Deletes the tile, or all the selected tiles when it is one of them; the maps show nothing where they were.
    const handleDeleteTile = (tile) => {
      const doomed = tilesToDelete(tile);
      change([{owner: data.value, fields: ['tiles7800']}, ...allMaps()], () => {
        data.value.tiles7800 = data.value.tiles7800.filter((other) => !doomed.includes(other.id));
        backgrounds.value.forEach((background) => {
          background.map7800.cells = background.map7800.cells.map((row) => row.map((cell) => (doomed.includes(cellTileId7800(cell)) ? 0 : cell)));
        });
      });
      if (doomed.includes(paintTileId.value)) paintTileId.value = (tiles.value[0] || data.value.tiles7800[0] || {}).id || 0;
      if (mapBrush.value && mapBrush.value.cells.some((row) => row.some((cell) => doomed.includes(cellTileId7800(cell))))) mapBrush.value = null;
      if (doomed.includes(activeTileId.value)) {
        activeTileId.value = null;
        activeEditor.value = null;
      }
      deselectTile();
    };
    // Copy and paste a tile's picture (cut or padded to the tile's size, in the values of the format).
    const copiedTilePixels = ref(null);
    const handleCopyTile = (tile) => {
      copiedTilePixels.value = JSON.parse(JSON.stringify(tile.pixels));
    };
    const handlePasteTile = (tile) => {
      if (!copiedTilePixels.value) return;
      change([{owner: tile, fields: ['pixels']}], () => {
        tile.pixels = normalizer(fitTilePixels(copiedTilePixels.value, tileWidth.value, zoneHeight.value));
      });
    };
    const handleSetTileField = (tile, field, value) => change([{owner: tile, fields: [field]}], () => Vue.set(tile, field, value));

    // Painting a map: the brush's top left corner on the cell (its cells past the map's edges left out). One Undo step a stroke.
    const strokeKey = ref(null);
    const handlePaint = (background, {x, y}) => {
      const {width, height, cells} = background.map7800;
      const brush = mapPaintBrush.value;
      const changes = [];
      for (let by = 0; by < brush.height && y + by < height; by++) {
        for (let bx = 0; bx < brush.width && x + bx < width; bx++) {
          const id = brush.cells[by][bx];
          if (cells[y + by][x + bx] !== id) changes.push({x: x + bx, y: y + by, id});
        }
      }
      if (!changes.length) return;
      if (!strokeKey.value) strokeKey.value = {};
      change([{owner: background, fields: ['map7800']}], () => {
        changes.forEach((cell) => Vue.set(cells[cell.y], cell.x, cell.id));
      }, strokeKey.value);
    };
    // The Fill, Line, Rectangle and Oval: tiles in cells, one Undo step.
    const handleSetCells = (background, list) => {
      const cells = background.map7800.cells;
      change([{owner: background, fields: ['map7800']}], () => {
        list.forEach((cell) => Vue.set(cells[cell.y], cell.x, cell.id));
      });
    };
    // The Tiles section open, its row of tiles scrolls to show a tile (only the row: the map stays where it is on the page). After the
    // next render, as a tile picked from another tile set shows that set.
    const scrollToTileCard = (id) => Vue.nextTick(() => {
      const row = instance.proxy.$refs.tilesRow;
      if (isTilesCollapsed({id: 'tiles'}) || !row) return;
      const card = row.querySelector(`[data-tile-id="${id}"]`);
      if (!card) return;
      const rowBox = row.getBoundingClientRect();
      const cardBox = card.getBoundingClientRect();
      // (The 3 pixels keep its outline, 2 pixels outside it, in sight.)
      if (cardBox.top - 3 < rowBox.top) row.scrollTop -= rowBox.top - cardBox.top + 3;
      else if (cardBox.bottom + 3 > rowBox.bottom) row.scrollTop += Math.min(cardBox.bottom + 3 - rowBox.bottom, cardBox.top - 3 - rowBox.top);
    });
    // A right click picks the tile of the cell to draw with (the Tiles row scrolls to it; the Flip buttons take the cell's turn), a right
    // drag the block of cells it covered (painted as it is: the Flip buttons go off); the Eraser gives way to the Pencil, so the next click
    // paints with it.
    const handlePick = (background, {x, y, width, height}) => {
      const cells = background.map7800.cells;
      if (pixelTool.value === 'eraser') pixelTool.value = 'pencil';
      if (width === 1 && height === 1) {
        const cell = cells[y][x] || 0;
        handleSelectTile(cellTileId7800(cell));
        scrollToTileCard(cellTileId7800(cell));
        paintMirror.value = !!(cellTurn7800(cell) & TILE_MIRROR_7800);
        paintFlip.value = !!(cellTurn7800(cell) & TILE_FLIP_7800);
        return;
      }
      paintMirror.value = false;
      paintFlip.value = false;
      deselectTile();
      mapBrush.value = {width, height, cells: cells.slice(y, y + height).map((row) => row.slice(x, x + width).map((id) => id || 0))};
    };
    // The size fields change the map at each step (the arrows, or each digit typed that makes a size it can have), from the map as it
    // was when the field was clicked: a smaller size on the way to a larger one (1 on the way to 12) loses no cells. One Undo step a field.
    const sizeEdit = ref(null);
    const handleSizeFocus = (background) => {
      sizeEdit.value = {id: background.id, map: JSON.parse(JSON.stringify(background.map7800)), key: {}};
    };
    const handleSizeBlur = () => {
      sizeEdit.value = null;
    };
    const resizeTo = (background, w, h) => {
      if (w === background.map7800.width && h === background.map7800.height) return;
      const edit = sizeEdit.value && sizeEdit.value.id === background.id ? sizeEdit.value : null;
      change([{owner: background, fields: ['map7800']}], () => Vue.set(background, 'map7800', resizeMap(edit ? edit.map : background.map7800, w, h)),
          edit ? edit.key : undefined);
    };
    const handleSizeInput = (background, width, height) => {
      const w = Number(width);
      const h = Number(height);
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < screenColumns.value || w > MAX_MAP_WIDTH_7800 || h < 1 || h > MAX_MAP_HEIGHT_7800) return;
      resizeTo(background, w, h);
    };
    // (Left or Enter: a size it can not have becomes the nearest it can, and the fields show it: made again, as a field keeps what was
    // typed when its value stays the same.)
    const sizeFieldsKey = ref(0);
    const handleResize = (background, width, height) => {
      const w = Math.max(screenColumns.value, Math.min(MAX_MAP_WIDTH_7800, Math.round(Number(width)) || screenColumns.value));
      const h = Math.max(1, Math.min(MAX_MAP_HEIGHT_7800, Math.round(Number(height)) || 1));
      resizeTo(background, w, h);
      if (String(w) !== String(width).trim() || String(h) !== String(height).trim()) sizeFieldsKey.value += 1;
    };
    const handleSetBackgroundName = (background, name) => change([{owner: background, fields: ['name']}], () => Vue.set(background, 'name', name));
    const handleAddMap = () => change([{owner: data.value, fields: ['backgrounds']}], () => {
      const id = Math.max(0, ...backgrounds.value.map((background) => background.id)) + 1;
      const template = processBackgroundStorageDefaults({value: null}).backgrounds[0];
      const size = newMapSize7800(screenColumns.value);
      data.value.backgrounds.push({...template, ...newCardFolder(), id, name: 'Background',
        map7800: emptyMap(size.width, size.height, (tiles.value[0] || {}).id || 0)});
    });
    // Deletes the background, or all the selected ones when it is one of them (at least one is kept); the ones after are numbered again
    // (removeCards keeps the Undo step).
    const handleDeleteMap = (background) => {
      const doomed = mapIdsToDelete(background.id, 1);
      const {remaining, idMap} = removeCards('background', data.value.backgrounds, doomed);
      data.value.backgrounds = remaining;
      if (idMap) renumbered(idMap);
      if (doomed.length > 1) deselectMap();
      save();
    };
    // A copy of the background right after it (the ones after are numbered again), as the 2600 tab's.
    // Clear: every cell of the map the Empty tile (its size kept). One Undo step.
    const handleClearMap = (background) => {
      const cells = background.map7800.cells;
      if (cells.every((row) => row.every((id) => !id))) return;
      change([{owner: background, fields: ['map7800']}], () => {
        background.map7800.cells = cells.map((row) => row.map(() => 0));
      });
    };
    // The palette colors a background's card sets (not the project's), and all of them given back to the project's (one Undo step).
    const paletteColorsSet = (background) => DEFAULT_PALETTES_7800.reduce((sum, colors, p) =>
      sum + colors.filter((_, c) => backgroundPaletteColor7800(background, p, c) !== null).length, 0);
    const handleUseProjectColors = (background) => {
      if (!paletteColorsSet(background)) return;
      change([{owner: background, fields: ['palettes7800']}], () => Vue.delete(background, 'palettes7800'));
    };
    const handleDuplicateMap = (background) => {
      const copy = JSON.parse(JSON.stringify(background));
      copy.name = `${background.name || 'Background'} copy`;
      const idMap = insertCardAfter('background', data.value.backgrounds, background, copy);
      if (idMap) renumbered(idMap);
      save();
    };

    // Import of a Tiled map (utils/tmx-7800.js): the tiles it needs added to the tile set, its map in this background or a new one after it
    // (named after the file). One Undo step, as a card delete's (hooks/delete-history.js: a new card numbers the ones after it again).
    const errorStorage = useErrorStorage();
    const importMenuOpenId = ref(null);
    const replaceMapOnImport = ref(false);
    const handleImportTmx = async (background) => {
      const files = await openFileDialogMultiple('.tmx,.tsx,.png,.gif,.bmp,.jpg,.jpeg,.webp');
      if (!files || !files.length) return;
      let result;
      try {
        result = await importTmx7800(files, {format: format.value, tileWidth: tileWidth.value, tileHeight: zoneHeight.value,
          palettes: palettes.value, tiles: tiles.value, minWidth: screenColumns.value},
        (graphics, palettes) => fitImportPalettesAsking7800(graphics, palettes, importSeeThrough7800(config.value)));
      } catch (err) {
        errorStorage.value = `Import .tmx: ${err.message}.`;
        return;
      }
      if (!result) return;
      // (The palettes the tiles' colors were put in, one Undo step with the tiles and the map.)
      const before = beginCardDelete(['vcs-game-maker.configuration']);
      if (result.palettes) configurationStorage.value = {...config.value, palettes7800: result.palettes};
      if (Array.isArray(data.value.tileSets7800)) result.newTiles.forEach((tile) => tile.set7800 = currentTileSetId.value);
      data.value.tiles7800.push(...result.newTiles);
      if (replaceMapOnImport.value) {
        Vue.set(background, 'map7800', result.map);
      } else {
        const copy = {...JSON.parse(JSON.stringify(background)), name: result.name, map7800: result.map};
        const idMap = insertCardAfter('background', data.value.backgrounds, background, copy);
        if (idMap) renumbered(idMap);
      }
      save();
      recordCardDelete(before);
      if (result.notes.length) errorStorage.value = `Imported ${result.name}.tmx, with these changes:\n${result.notes.join('\n')}`;
    };

    onMounted(() => {
      paintTileId.value = (tiles.value[0] || {}).id || 0;
    });

    // How tall the toolbar is: the Tiles section sticks under it when the tab scrolls (as on the 2600 tab).
    const graphicToolbarHeight = ref(0);
    let graphicToolbarObserver = null;
    onMounted(() => {
      const toolbar = instance.proxy.$refs.graphicToolbar;
      const element = toolbar && toolbar.$el;
      if (!element || typeof ResizeObserver === 'undefined') return;
      graphicToolbarObserver = new ResizeObserver(() => {
        // (Not rounded: the Tiles section under it starts on its last pixel, and pins at the same point of the scroll.)
        graphicToolbarHeight.value = Math.max(0, element.getBoundingClientRect().height - 1);
      });
      graphicToolbarObserver.observe(element, {box: 'border-box'});
    });
    onBeforeUnmount(() => {
      if (graphicToolbarObserver) graphicToolbarObserver.disconnect();
    });

    return {
      measuredGraphicBytes, estimateBackgroundBytes7800, BACKGROUND_BYTES_ESTIMATE_TITLE_7800,
      paletteCardsSelected, paletteCardsUsable, paletteCardTitle, handleSelectPalette, testingId, buildInProgress, handleTestBackground,
      bytes, tiles, allTiles, tileSets, currentTileSetId, tileSetItems, tileSetSelectKey, renamingTileSet, tileSetName, handleTileSetMenu,
      finishRenameTileSet, tileSetDeleteQuestion, handleDeleteTileSet, backgroundSetIds, backgroundSetItems, handleSetBackgroundSets,
      backgrounds, format, formatItems, tileWidth, zoneHeight, paletteItems, tilePalette, zoom,
      paletteBandCardsSelected, paletteBandCardTitle, handleSelectBandPalette, tileAspect, tileBoxWidth, tileBoxHeight,
      mapCardWidth, cardColumns, tileZoom, tilesSheet, tileCardStyle, TILE_ZOOM_LEVELS, isTilesCollapsed, toggleTilesInPlace, tilesEntry: {id: 'tiles'},
      showPixelGrid, tileOffColor, drawValue, indexColors, drawColor, cellColors, normalizer, activeTileId, activeEditor, activeTile, handleActivate,
      paintMirror, paintFlip, tilePictures, mapTilePictures, mapRowColors, screenCssOf, screenByteOf, handleSetScreenColor, backgroundScreenColor7800Of, paintTileId, mapPaintBrush, selectedTileId, selectedTileIds, handleSelectTile, isTileSelected, tileDeleteQuestion,
      tileDragAttrs, tileDragCardClass, tileDragHandleListeners, tileDragTargetListeners, tileCardDragAttrs, tileCardListeners,
      selectedMapId, selectedMapIds, selectedBackground, BANDS_7800, bandItems, bandValue, handleSetBand, selectBandCard, selectMap, mapDeleteQuestion, isMapCollapsed, toggleMapCollapsed,
      dragAttrs, dragCardClass, dragHandleListeners, dragTargetListeners, handleDeselectCards, graphicToolbarHeight,
      foldersOf, openFolderId, visibleEntries, openFolder, handleAddFolder, handleDeleteFolder, draggingCardIndex, handleDropCards,
      cardHandleListeners, refreshFolders, folderToolbar, folderToolbarHeight, folderToolbarPinned,
      strokeKey, save, handleSetFormat, handleAddTile, handleDuplicateTile, handleDeleteTile, handleSetTileField, copiedTilePixels,
      handleCopyTile, handlePasteTile, handlePaint, handleSetCells, handlePick, TILE_MAP_TOOLS, pixelTool, handleResize, sizeFieldsKey, handleSizeFocus, handleSizeInput, handleSizeBlur, handleSetBackgroundName, handleAddMap, handleDeleteMap, handleClearMap, paletteColorsSet, handleUseProjectColors,
      handleDuplicateMap, importMenuOpenId, replaceMapOnImport, handleImportTmx,
      maxTiles: MAX_TILES_7800, maxMapWidth: MAX_MAP_WIDTH_7800, maxMapHeight: MAX_MAP_HEIGHT_7800,
      screenColumns,
      screenRows: computed(() => mapRowsOf(options.value, scoreShown.value)),
    };
  },
});
</script>

<style scoped src="../styles/playfield-cards.css"></style>
<style scoped>
/* Laid out as the 2600 tab's: the rules both have are styles/playfield-cards.css (above); App.vue has the selected card's outline and
   the dark colors of the Tiles section. */

/* The Import .tmx menu of a background card, as the Sprites tab's frame import menu. */
.import-tmx-menu {
  width: 300px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.import-tmx-menu >>> .v-input--selection-controls {
  margin-top: 0;
}

/* (Its chevron and title under the Palettes header's, pinned above it in the toolbar: the space round the button put them 10 pixels further right.) */
.tiles-section > .option-section-header {
  margin-left: -8px;
}

.tiles-7800-set {
  flex: 0 0 180px;
  max-width: 180px;
}
.tiles-7800-format {
  flex: 0 1 300px;
  margin-top: 0;
  padding-top: 0;
}

/* (The padding keeps a selected tile's outline, 2 pixels outside it, inside the scrolling row.) */
.tiles-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: flex-start;
  max-height: 33vh;
  overflow-y: auto;
  padding: 3px;
}

/* A tile is the pixel editor's card (its width set from the Tiles zoom). */
.tile-card {
  position: relative;
  cursor: pointer;
}

.tile-id-badge {
  position: relative;
  text-align: left;
  font-size: 0.75rem;
  font-family: monospace;
  opacity: 0.75;
  margin-top: -8px;
  min-height: 18px;
  pointer-events: none;
}

/* The palette and Solid under the picture take the card's width. */
.tile-card >>> .editor-below .proportion-wrapper {
  flex: 1 1 auto;
}

.tile-7800-controls {
  margin-top: 12px;
}

.tile-7800-controls .v-input--checkbox {
  margin-top: 8px;
}

/* The Empty tile: a card like a tile's, the checkered box the size of a tile's picture. */
.tile-7800-empty-picture {
  flex: 0 0 var(--tile-canvas-width);
}

.tile-7800-empty-box {
  background: repeating-conic-gradient(#444 0% 25%, #222 0% 50%) 50% / 12px 12px;
}

.tile-7800-note {
  margin-top: 12px;
  font-size: 0.75rem;
  opacity: 0.6;
}

.background-card {
  position: relative;
  width: 100%;
  min-width: 0;
  padding: 12px 16px;
}

.background-card-open {
  padding-bottom: 16px;
}

/* The name and the size on one line, clear of the buttons in the corner above. */
.background-name-row {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  margin-top: 20px;
}

.background-name-row .background-name-field {
  margin-top: 0;
  padding-top: 12px;
}

.background-name-row .background-name-field:first-child {
  flex: 1 1 160px;
}

.map-7800-size {
  flex: 0 0 100px;
}

/* A card's Screen color swatch, at the end of its name row. */
.map-7800-screen {
  display: flex;
  align-items: center;
  gap: 4px;
  align-self: flex-end;
}

.map-7800-screen-label {
  font-size: 12px;
}

/* A card's band selects, side by side under its name. */
.map-7800-bands {
  margin-top: 12px;
}

.map-7800-band {
  flex: 1 1 160px;
}

.map-7800-canvas {
  margin-top: 16px;
}

/* A thin frame, so a map's edge shows where its tiles are as light as the card. */
.map-7800-canvas >>> .tile-map-canvas {
  outline: 1px solid rgba(0, 0, 0, 0.24);
  outline-offset: -1px;
}
</style>
