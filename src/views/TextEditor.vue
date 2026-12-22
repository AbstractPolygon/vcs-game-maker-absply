<template>
  <div>
    <v-card class="editor-container" :ripple="false" :style="{'--sticky-toolbar-offset': `${folderToolbarHeight}px`}" @click="deselectCard">
      <v-card-title>Text</v-card-title>
      <v-card-text class="tab-intro-section">
        <p class="v-messages theme--light v-messages__message text-intro-paragraph">
          Write messages here. Show one with a "Show text" block.
        </p>

        <!-- A 7800 project: the palette the Show text blocks draw letters in (generators/b7800/text.js). -->
        <div v-if="console7800" class="text-bkcolor-row tight-under-intro">
          <v-select
            v-model="textPalette7800"
            :items="PALETTE_ITEMS_7800"
            label="Text palette"
            hint="The palette of the letters."
            persistent-hint
            class="text-palette-7800-field"
          />
        </div>
        <div class="text-bkcolor-row tight-under-intro">
          <color-swatch-picker
            :value="textBkColor"
            :allow-clear="false"
            square
            title="Click to set the Text Minikernel's message background color"
            @input="(byte) => (textBkColor = byte)"
          />
          <span class="text-bkcolor-label">Text background color</span>
          <v-checkbox
            v-model="enableTextScrollCursor"
            label="Show a scroll cursor"
            title="Shows a mark when there is more of the message to scroll to. Costs a few lines."
            hide-details
            class="text-scroll-cursor-switch"
          />
          <v-select
            v-model="textScrollCursorBlinkSpeed"
            :items="BLINK_SPEED_OPTIONS"
            item-text="text"
            item-value="value"
            title="How fast the scroll cursor and Blink text blink."
            label="Blink speed (cursor and Blink text)"
            hide-details
            class="text-blink-speed-field"
          />
        </div>

        <!-- The folders for the messages below, pinned to the top of the tab as the toolbars of the other tabs are, with a line above and one under. -->
        <div ref="folderToolbar" class="text-folder-toolbar">
          <v-divider class="text-folder-divider" />
          <card-folder-bar
            :folders="foldersOf()"
            :current="openFolderId()"
            root-label="Text"
            noun="message"
            :accept="draggingCardIndex !== null"
            @update:current="openFolder"
            @change="refresh"
            @add-folder="handleAddFolder"
            @delete-folder="handleDeleteFolder"
            @drop-cards="handleDropCards"
          />
        </div>

        <text-font-editor />
        <text-frames-7800 v-if="console7800" />

        <div class="text-max-width-row">
          <v-select
            v-model="textMaxDisplayWidth"
            :items="TEXT_MAX_DISPLAY_WIDTH_OPTIONS"
            label="Max characters to display at once"
            hide-details
            class="text-max-width-field"
          />
          <v-checkbox
            v-model="textColumns"
            label="Columns"
            title="Cards in several columns when there is room."
            hide-details
            class="text-columns-switch"
          />
        </div>
        <p class="v-messages theme--light v-messages__message text-max-width-help">
          Characters shown of the 12, for text that does not scroll.
        </p>

        <!-- Hidden for now (the list still works for a project that has one): remove the v-if to show it again. -->
        <v-textarea
          v-if="false"
          v-model="pronunciations"
          label="Pronunciations (AtariVox)"
          rows="2"
          auto-grow
          outlined
          dense
          class="text-pronunciations-field"
          hint="Words the AtariVox should say your way: WORD = sounds."
          persistent-hint
          @change="handleChildChange"
        />

        <v-list class="text-list" :class="{'text-list--single-column': !textColumns}">
          <v-list-item class="entry-list-item" v-for="{card: entry, index} in visibleEntries()" v-bind:key="entry.id">
            <v-list-item-content>
              <entry-card
                class="text-card"
                :class="[dragCardClass(index), {'text-card-selected': selectedCardIds.includes(entry.id), 'text-card-collapsed': isCollapsed(entry)}]"
                v-on="dragTargetListeners(index)"
                noun="message"
                part="text"
                :collapsed="isCollapsed(entry)"
                :handle-attrs="dragAttrs(index)"
                :handle-listeners="cardHandleListeners(index)"
                @select="selectCard(entry.id, $event)"
                @toggle="() => toggleCollapsed(entry)"
              >
                <div class="text-id-badge card-id-badge">
                  <span title="The number for &quot;Show text ID&quot;.">ID:{{ entry.id }}</span><graphic-bytes
                    :measured="measuredGraphicBytes.text[entry.id]" :graphic="entry" :estimate="textEntryBytesEstimate(entry)" what="text"
                    :estimate-title="console7800 ? TEXT_BYTES_ESTIMATE_TITLE_7800 : 'About how many ROM bytes this text takes in the text table: a row of 12 characters for each line, and its characters again for the scrolling blocks when it is longer than the text shows; a build measures it'" />
                </div>
                <div class="text-toolbar-top-right card-corner-toolbar flat-icon-row">
                  <confirm-delete-menu
                    v-if="state.textStrings.length > 1"
                    :title="deleteQuestion(entry.id, 'message')"
                    :selected="entry.id === selectedCardId && selectedCardIds.includes(entry.id)"
                    :activator-title="deleteQuestion(entry.id, 'message').replace('?', '')"
                    icon-btn-class="text-delete-btn"
                    @confirm="handleDeleteEntry(entry)"
                  />
                  <v-btn
                    icon
                    small
                    title="Duplicate this message"
                    class="text-play-btn flat-icon-btn"
                    @click.stop="() => handleDuplicateEntry(entry)"
                  >
                    <v-icon>mdi-content-duplicate</v-icon>
                  </v-btn>
                  <v-btn
                    v-if="atariVoxOn"
                    icon
                    small
                    :title="speakingId === entry.id ? 'Speaking...' : 'Hear this message spoken'"
                    :loading="speakingId === entry.id"
                    class="text-play-btn flat-icon-btn"
                    @click.stop="() => handleSpeak(entry)"
                  >
                    <v-icon>mdi-play</v-icon>
                  </v-btn>
                </div>

                <v-card-text class="text-name-section">
                  <v-text-field
                    class="text-name-field"
                    label="Name"
                    v-model="entry.name"
                    hide-details
                    @change="handleChildChange"
                  />
                </v-card-text>

                <v-card-text v-if="!isCollapsed(entry)" class="text-message-section">
                  <v-btn-toggle
                    v-model="entry.justify"
                    mandatory
                    dense
                    class="text-justify-toggle"
                    @change="handleChildChange"
                  >
                    <v-btn value="left" small title="Left-justified: pads the message with spaces on the right.">
                      <v-icon small>mdi-format-align-left</v-icon>
                    </v-btn>
                    <v-btn value="center" small title="Centered: pads the message with spaces on both sides.">
                      <v-icon small>mdi-format-align-center</v-icon>
                    </v-btn>
                    <v-btn value="right" small title="Right-justified: pads the message with spaces on the left.">
                      <v-icon small>mdi-format-align-right</v-icon>
                    </v-btn>
                  </v-btn-toggle>
                  <v-textarea
                    label="Text"
                    v-model="entry.text"
                    :counter="entry.wrapToLine2 ? TEXT_CARD_MAX_LENGTH : 12"
                    :maxlength="TEXT_CARD_MAX_LENGTH"
                    outlined
                    rows="2"
                    :hint="`Enter for a line break. ${TEXT_CARD_MAX_LENGTH} characters max.`"
                    persistent-hint
                    @change="() => handleTextChange(entry)"
                  />
                  <v-checkbox
                    v-model="entry.wrapToLine2"
                    label="Multiline"
                    title="Shows a second line under the first instead of scrolling."
                    hide-details
                    class="text-wrap-switch"
                    @change="handleChildChange"
                  />
                  <v-text-field
                    v-if="atariVoxOn"
                    label="Spoken as (AtariVox, sounds)"
                    :value="entry.speech"
                    :placeholder="generatedSpeech(entry)"
                    clearable
                    dense
                    class="text-speech-field"
                    hint="Sounds to say instead of the text. Empty: read from the text."
                    persistent-hint
                    @change="(value) => handleSpeechChange(entry, value)"
                    @click:clear="() => handleSpeechChange(entry, '')"
                  />
                  <div v-if="atariVoxOn && speechHint(entry)" class="text-speech-time">{{ speechHint(entry) }}</div>
                  <v-btn v-if="atariVoxOn" text small class="text-speech-edit-btn" :disabled="!generatedSpeech(entry)" @click.stop="() => handleSpeechChange(entry, generatedSpeech(entry))">
                    Edit the generated words
                  </v-btn>
                </v-card-text>
              </entry-card>
            </v-list-item-content>
          </v-list-item>
        </v-list>
      </v-card-text>
    </v-card>

    <v-btn
      class="add-text-button"
      color="primary"
      title="Add text message"
      dark
      absolute
      right
      fab
      @click="handleAddEntry"
    >
      <v-icon>mdi-plus</v-icon>
    </v-btn>
  </div>
</template>
<script>
import EntryCard from '../components/EntryCard.vue';
import {computed, defineComponent, getCurrentInstance, onBeforeUnmount, onMounted, ref} from '@vue/composition-api';
import {max} from 'lodash';

import CardFolderBar from '../components/CardFolderBar.vue';
import ColorSwatchPicker from '../components/ColorSwatchPicker.vue';
import ConfirmDeleteMenu from '../components/ConfirmDeleteMenu.vue';
import GraphicBytes from '../components/GraphicBytes.vue';
import {useMeasuredGraphicBytes} from '../utils/graphic-bytes';
import {estimateTextBytes7800, TEXT_BYTES_ESTIMATE_TITLE_7800} from '../utils/graphic-bytes-7800';
import {textEntryBytes} from '../generators/bbasic/text-minikernel';
import TextFontEditor from '../components/TextFontEditor.vue';
import TextFrames7800 from '../components/TextFrames7800.vue';
import {useCollapsedIds} from '../hooks/collapse';
import {tryRedoReorder, tryUndoReorder} from '../hooks/reorder-history';
import {undoRedoKind} from '../utils/undo-hotkey';
import {useDragReorder} from '../hooks/drag-reorder';
import {useCardFolders} from '../hooks/card-folders';
import {usePinnedFolders} from '../hooks/pinned-toolbar';
import {insertCardAfter, removeCards} from '../utils/card-refs';
import {useCardSelection} from '../hooks/card-selection';
import {useBackgroundsStorage, useConfigurationStorage, useTextStringsStorage, useTextColumnsStorage} from '../hooks/project';
import {DEFAULTS_7800, is7800, options7800Of} from '../hooks/rom-7800';
import {tileClocksOf, tileFormatOf} from '../utils/tiles-7800';
import {PALETTE_ITEMS_7800, configSetting} from '../utils/console';
import {DEFAULT_TEXT_JUSTIFY, DEFAULT_TEXT_STRINGS, DEFAULT_TEXT_MAX_DISPLAY_WIDTH,
  TEXT_MAX_DISPLAY_WIDTH_OPTIONS, TEXT_CARD_MAX_LENGTH,
  processTextStringsStorageDefaults} from '../blocks/text-strings';
import {BLINK_SPEED_OPTIONS, DEFAULT_BLINK_SPEED} from '../utils/text-font';
import {encodeSpeech, voiceBytes, voiceById} from '../utils/speakjet';
import {speechWordsFor, textToSpeakJetWords} from '../utils/speakjet-text';
import {pronunciationsFor} from '../utils/speakjet-dictionary';
import {speakBytes, stopSpeech, speechTimeHint, setSpeechDurationListener} from '../utils/speech-preview';

export default defineComponent({
  components: {EntryCard, CardFolderBar, ColorSwatchPicker, ConfirmDeleteMenu, GraphicBytes, TextFontEditor, TextFrames7800},
  setup() {
    const textStringsStorage = useTextStringsStorage();
    const configurationStorage = useConfigurationStorage();
    const console7800 = computed(() => is7800(configurationStorage.value));
    const textPalette7800 = configSetting(configurationStorage, 'textPalette7800', DEFAULTS_7800.textPalette7800);

    // The Text Minikernel's  message background color (the "textbkcolor"
    // const - see generators/bbasic.js's generateConfiguration) - a single
    // project-wide setting stored alongside the rest of Configuration.vue's
    // options, not per-message, since only one Text Minikernel instance
    // can ever be active in a project. Defaults to black (0), matching the
    // same "?? 0" fallback generateConfiguration itself uses (and what
    // text12a.asm's  ifnconst fallback already defaults to).
    const textBkColor = computed({
      get() {
        try {
          const value = (configurationStorage.value || {}).textBkColor;
          return value == null ? 0 : value;
        } catch (e) {
          console.error('Error loading configuration from local storage', e);
          return 0;
        }
      },

      set(value) {
        configurationStorage.value = {
          ...(configurationStorage.value || {}),
          textBkColor: value,
        };
      },
    });

    // Whether text12b.asm's "more below" scroll cursor is compiled in at
    // all (see generators/bbasic.js's  buildRom-time
    // buildTextScrollCursorOverride splice, gated on this same field) - a
    // single project-wide toggle, same reasoning/pattern as textBkColor
    // just above.
    const enableTextScrollCursor = computed({
      get() {
        try {
          return !!(configurationStorage.value || {}).enableTextScrollCursor;
        } catch (e) {
          console.error('Error loading configuration from local storage', e);
          return false;
        }
      },

      set(value) {
        configurationStorage.value = {
          ...(configurationStorage.value || {}),
          enableTextScrollCursor: value,
        };
      },
    });

    // The scroll cursor's  blink speed (see BLINK_SPEED_OPTIONS/
    // resolveBlinkMask in utils/text-font.js) - only meaningful (and only
    // shown, see the template above) while enableTextScrollCursor is on.
    const textScrollCursorBlinkSpeed = computed({
      get() {
        try {
          const value = (configurationStorage.value || {}).textScrollCursorBlinkSpeed;
          return value == null ? DEFAULT_BLINK_SPEED : value;
        } catch (e) {
          console.error('Error loading configuration from local storage', e);
          return DEFAULT_BLINK_SPEED;
        }
      },

      set(value) {
        configurationStorage.value = {
          ...(configurationStorage.value || {}),
          textScrollCursorBlinkSpeed: value,
        };
      },
    });

    // How many of the Text Minikernel's  12 physical character positions
    // this project actually uses - see TEXT_MAX_DISPLAY_WIDTH_OPTIONS'
    // comment in blocks/text-strings.js for why this is compile-time only
    // (never a runtime-settable block) and why a narrower setting only
    // blanks the unused tail rather than shrinking storage. Same
    // project-wide, Configuration-storage-backed pattern as textBkColor
    // just above.
    const textColumns = useTextColumnsStorage();
    const textMaxDisplayWidth = computed({
      get() {
        try {
          const value = (configurationStorage.value || {}).textMaxDisplayWidth;
          return value == null ? DEFAULT_TEXT_MAX_DISPLAY_WIDTH : value;
        } catch (e) {
          console.error('Error loading configuration from local storage', e);
          return DEFAULT_TEXT_MAX_DISPLAY_WIDTH;
        }
      },

      set(value) {
        configurationStorage.value = {
          ...(configurationStorage.value || {}),
          textMaxDisplayWidth: value,
        };
      },
    });

    // Purely a visual "which card am I looking at" marker - same
    // selectCard/selectedCardId/deselectCard pattern as MusicEditor.vue's
    // song cards and SoundFXEditor.vue's  sound effect cards (see
    // MusicEditor.vue's  comment for the full reasoning): plain local
    // component state, not persisted, not wired into anything else.
    // Shift+click selects a range, Ctrl/Cmd+click adds or removes a card (see hooks/card-selection.js): deleting or
    // dragging one of several selected cards does it to all of them.
    const selectedCardId = ref(null);
    const {selectedCardIds, selectCard, deselectCard, idsToDelete, deleteQuestion, remapIds: remapSelectedIds} =
      useCardSelection(
          () => visibleEntries().map(({card}) => card.id), selectedCardId);
    // The indices, in the whole list, of the selected cards (dragging one of them moves them all).
    const getSelectedFullIndices = () => state.value.textStrings
        .map((entry, index) => (selectedCardIds.value.includes(entry.id) ? index : -1)).filter((index) => index >= 0);

    const state = computed({
      get() {
        try {
          return processTextStringsStorageDefaults(textStringsStorage);
        } catch (e) {
          console.error('Error loading text strings from local storage', e);
          return DEFAULT_TEXT_STRINGS;
        }
      },

      set(newState) {
        textStringsStorage.value = newState;
      },
    });

    const handleChildChange = () => {
      state.value = state.value;
    };

    // The AtariVox: the words the rules make of a message's text, the words written on its card, and the play button.
    const pronunciations = computed({
      get: () => state.value.pronunciations || '',
      set: (value) => {
        state.value.pronunciations = value;
      },
    });
    // The AtariVox's play button and spoken words show only while the AtariVox is on (Options tab, ROM Options).
    const atariVoxOn = computed(() => !!(configurationStorage.value || {}).enableAtariVox && !(configurationStorage.value || {}).pxe);
    const generatedSpeech = (entry) => textToSpeakJetWords(entry.text, pronunciationsFor(state.value));
    const handleSpeechChange = (entry, value) => {
      entry.speech = String(value || '').toUpperCase();
      handleChildChange();
    };
    // The bytes of a message as the first voice of the Vox tab says it (the speech blocks pick the voice): the voice's controls, then the words.
    const speechBytesFor = (entry) => [...voiceBytes(voiceById(state.value.voices, null)), ...encodeSpeech(speechWordsFor(entry, state.value)).bytes];
    const speakingId = ref(null);
    const handleSpeak = async (entry) => {
      if (speakingId.value === entry.id) {
        stopSpeech();
        return;
      }
      speakingId.value = entry.id;
      try {
        await speakBytes(speechBytesFor(entry));
      } finally {
        if (speakingId.value === entry.id) speakingId.value = null;
      }
    };
    // How long a message takes to speak (the hint under its spoken words); it shows once the chip's sound for it has been made.
    const durationTick = ref(0);
    setSpeechDurationListener(() => {
      durationTick.value += 1;
    });
    const speechHint = (entry) => {
      // eslint-disable-next-line no-unused-expressions
      durationTick.value;
      return speechTimeHint(speechBytesFor(entry)) || '';
    };
    onBeforeUnmount(() => {
      stopSpeech();
      setSpeechDurationListener(null);
    });

    // Every card starts collapsed on every visit to this tab (see
    // collapseAll's  comment in hooks/collapse.js), not just ones never
    // expanded before.
    const {isCollapsed, toggleCollapsed, ensureExpanded, collapseAll, remapIds: remapCollapsedIds} = useCollapsedIds('text', true);
    collapseAll();

    // Card reordering (see hooks/drag-reorder.js). .text-list is a CSS grid (see its comment: two or more cards can sit side by side on
    // a wide enough window), so the hook marks the left or right edge of the card the pointer is over (sideBySide). The messages
    // are numbered by their place: after a move or a delete each keeps what it holds by number (collapsed, selected) and the blocks
    // and data table cells that name a message follow.
    const renumbered = (idMap) => {
      remapSelectedIds(idMap);
      remapCollapsedIds(idMap);
    };
    const {dragAttrs, dragCardClass, dragHandleListeners, dragTargetListeners} = useDragReorder(
        () => state.value.textStrings,
        (items) => {
          state.value.textStrings = items;
          handleChildChange();
        },
        getSelectedFullIndices,
        {sideBySide: true, renumber: {kind: 'text', onRenumbered: renumbered}},
    );

    const instance = getCurrentInstance();

    // How tall the pinned folders are: the toolbar of the font editor below sticks under them, not behind them.
    const {folderToolbar, folderToolbarHeight} = usePinnedFolders();

    // Folders for the cards (see hooks/card-folders.js and components/CardFolderBar.vue): the messages keep their numbers and their place in the
    // one list, a folder is only for looking after them. The folders are `folders` of the storage, the folder a message is in its `folder`.
    const foldersOf = () => {
      const data = state.value;
      if (!Array.isArray(data.folders)) data.folders = [];
      return data.folders;
    };
    const refresh = () => {
      handleChildChange();
      instance.proxy.$forceUpdate();
    };
    const {openFolderId, visibleEntries, openFolder, newCardFolder, handleAddFolder, handleDeleteFolder, draggingCardIndex, wrapHandleListeners,
      handleDropCards} = useCardFolders({
      getCards: () => state.value.textStrings,
      getFolders: foldersOf,
      setFolders: (folders) => {
        state.value.folders = folders;
      },
      refresh,
      getSelectedIndices: getSelectedFullIndices,
      deselectCard,
      tab: 'text',
    });
    const cardHandleListeners = wrapHandleListeners(dragHandleListeners);
    const handleAddEntry = () => {
      const textStrings = state.value.textStrings;
      const maxId = max(textStrings.map((o) => o.id)) || 0;
      const newEntry = {
        id: maxId + 1,
        ...newCardFolder(),
        name: `Message ${maxId + 1}`,
        text: '',
        justify: DEFAULT_TEXT_JUSTIFY,
        wrapToLine2: false,
      };

      state.value.textStrings.push(newEntry);
      ensureExpanded(newEntry);

      handleChildChange();
      instance.proxy.$forceUpdate();
    };

    // A copy of a message (text, justify, wrap, folder) put right after it: the messages after it are numbered again.
    const handleDuplicateEntry = (entry) => {
      const copy = JSON.parse(JSON.stringify(entry));
      copy.name = `${entry.name || 'Message'} copy`;
      const idMap = insertCardAfter('text', state.value.textStrings, entry, copy);
      if (idMap) renumbered(idMap);
      ensureExpanded(copy);
      handleChildChange();
      instance.proxy.$forceUpdate();
    };

    const handleDeleteEntry = (entry) => {
      if (state.value.textStrings.length <= 1) return;
      // (At least one message is kept: the ids are of the cards listed, so the whole list is counted here.)
      let doomed = idsToDelete(entry.id);
      if (doomed.length >= state.value.textStrings.length) doomed = doomed.slice(1);
      const {remaining, idMap} = removeCards('text', state.value.textStrings, doomed);
      state.value.textStrings = remaining;
      if (idMap) renumbered(idMap);
      if (doomed.length > 1) deselectCard();
      handleChildChange();
      instance.proxy.$forceUpdate();
    };

    // No longer clamped to TEXT_MESSAGE_LENGTH (12) characters here - a
    // message longer than the project's  configured max display width
    // (see textMaxDisplayWidth below) now scrolls to show the rest instead
    // of being cut off (see encodeTextMessage in generators/bbasic/
    // text-minikernel.js), so there's no reason to stop the user from
    // typing more than that.
    const handleTextChange = (entry) => {
      entry.text = String(entry.text || '');
      handleChildChange();
    };

    // Ctrl+Z / Ctrl+Y put a reordered card back; nothing else on this tab has an
    // undo.
    const handleHistoryHotkey = (event) => {
      const history = undoRedoKind(event);
      if (!history) return;
      if (history === 'undo' ? tryUndoReorder() : tryRedoReorder()) event.preventDefault();
    };
    onMounted(() => window.addEventListener('keydown', handleHistoryHotkey));
    onBeforeUnmount(() => window.removeEventListener('keydown', handleHistoryHotkey));

    // The ROM bytes of each entry (see utils/graphic-bytes.js), beside its ID.
    const measuredGraphicBytes = useMeasuredGraphicBytes();
    // (The second console: two letters a byte when the tiles are 8 clocks wide, as generators/b7800/text.js keeps them.)
    const backgroundsStorage = useBackgroundsStorage();
    const textPairs7800 = computed(() => {
      const options = options7800Of(configurationStorage.value || {});
      return tileClocksOf(tileFormatOf(backgroundsStorage.value, options.displayMode), options.charBytes) === 8;
    });
    const textEntryBytesEstimate = (entry) => (console7800.value ? estimateTextBytes7800(entry, textPairs7800.value) :
      textEntryBytes(entry.text, entry.justify));
    return {
      console7800, textPalette7800, PALETTE_ITEMS_7800,
      measuredGraphicBytes, textEntryBytesEstimate, TEXT_BYTES_ESTIMATE_TITLE_7800,
      selectedCardId, selectedCardIds, selectCard, deselectCard, deleteQuestion,
      state, handleChildChange, handleAddEntry, handleDeleteEntry, handleDuplicateEntry, handleTextChange,
      isCollapsed, toggleCollapsed, textBkColor, enableTextScrollCursor,
      textScrollCursorBlinkSpeed, BLINK_SPEED_OPTIONS, textMaxDisplayWidth,
      TEXT_MAX_DISPLAY_WIDTH_OPTIONS, TEXT_CARD_MAX_LENGTH, textColumns,
      dragAttrs, dragCardClass, dragHandleListeners, dragTargetListeners,
      visibleEntries, foldersOf, openFolderId, openFolder, refresh, handleAddFolder, handleDeleteFolder, handleDropCards, draggingCardIndex,
      cardHandleListeners, folderToolbar, folderToolbarHeight,
      pronunciations, atariVoxOn, generatedSpeech, handleSpeechChange, speakingId, handleSpeak, speechHint,
    };
  },
});
</script>
<style scoped>
.editor-container {
  position: absolute;
  overflow: auto;
  top: 0;
  bottom: 0;
  width: 100%;
}

/* The folders stay at the top of the tab when it scrolls, across its full width like the toolbars of the other tabs (the tab's 16px of padding is
   cancelled and put back). */
.text-folder-toolbar {
  position: sticky;
  top: 0;
  z-index: 3;
  background-color: #fff;
  margin-left: -16px;
  margin-right: -16px;
  padding: 0 16px;
  --toolbar-bleed: 16px;
}

.text-folder-divider {
  /* As far above the folders as the line under them is below them. */
  margin: 8px -16px 8px;
  max-width: none;
}

.text-bkcolor-row {
  display: flex;
  align-items: center;
  gap: 8px;
  /* As far under the intro text as the Music tab's toolbar icons are (its 4px of padding above the row). */
  padding-top: 4px;
  /* As much room above the line of the folders as there is under them. */
  margin-bottom: 16px;
}

/* Same margin-top/padding-top override as .text-columns-switch below -
   Vuetify's selection-control margin-top (meant for stacking below
   other fields) otherwise leaves extra space above this switch. Sits inline
   in .text-bkcolor-row now, to the right of the color picker, so no
   margin-bottom is needed either. */
.text-scroll-cursor-switch {
  margin-top: 0 !important;
  padding-top: 0 !important;
  margin-bottom: 0;
  margin-left: 16px;
}

/* Matches the Score tab's .score-bkcolor-label size (ScoreFontEditor.vue). */
.text-bkcolor-label {
  font-size: 1rem;
}

/* Vuetify's  v-select reserves space above the input for its label,
   sitting lower than .text-scroll-cursor-switch's centered toggle+label
   row right next to it - nudged up to bring its input line back onto
   the same baseline. */
.text-palette-7800-field {
  max-width: 260px;
}

.text-blink-speed-field {
  max-width: 260px;
  margin-top: -12px;
  margin-left: 16px;
}

.text-max-width-row {
  display: flex;
  align-items: center;
  gap: 16px;
  /* The line under the controls, like the one the Sprites tab's toolbar has above its Quick colors. */
  border-bottom: 1px solid rgba(0, 0, 0, 0.12);
  padding-bottom: 8px;
}

.text-max-width-help {
  margin-top: 8px;
}

.text-max-width-field {
  max-width: 320px;
  /* Matches SoundFXEditor.vue's .soundfx-filter margin-top - without
     it, this field and .soundfx-filter sit on different baselines, and
     .text-columns-switch's offset (tuned to match .soundfx-filter's
     row) ends up too low relative to this field specifically. */
  margin-top: 8px;
}

/* Same margin-top/padding-top override as SoundFXEditor.vue's
   .soundfx-columns-switch - Vuetify's selection-control margin-top
   (meant for stacking below other fields) otherwise pushes this out of
   line with the select next to it. */
.text-columns-switch {
  flex: 0 0 auto;
  margin-top: 8px !important;
  padding-top: 0 !important;
}

/* A 12-character message doesn't need anywhere near .text-list's  full
   column width (previously capped at 640px, sized for that) - grid instead
   of the v-list's normal single-column stacking, so two (or more, on a wide
   enough window) fit side by side instead of each wasting most of a full
   row's width. */
.text-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 8px;
  /* Grid items stretch to fill their row's height by default - a collapsed
     card next to an expanded one in the same row would otherwise stretch
     tall to match it, instead of sitting flush at the top like its card
     content actually sizes to. */
  align-items: start;
  /* Matches BackgroundEditor.vue's .background-list - restores the
     space above the FIRST row that zeroing v-list-item__content's
     top padding below removes. */
  margin-top: 12px;
}

/* Single full-width column instead of the grid .text-list defaults to
   above - toggled via the "Columns" switch next to the max-width field.
   Same shape as SoundFXEditor.vue's .soundfx-list--single-column. */
.text-list--single-column {
  display: flex;
  flex-direction: column;
}

/* Grid stretches each item to fill its  column width automatically -
   flex doesn't do that for .entry-list-item (Vuetify's v-list-item, the
   actual flex child) by itself, leaving .text-card's width: 100% only
   filling 100% of that un-stretched item instead of the whole row. Same
   fix as SoundFXEditor.vue's equivalent rule. */
.text-list--single-column .entry-list-item {
  width: 100%;
}

.text-card {
  position: relative;
  width: 100%;
}

/* hooks/drag-reorder.js's  CSS_CLASS_DRAGGING (see its comment for why
   this lives per-tab instead of globally) - faded so the card being moved
   reads as "lifted" rather than duplicated. */
.drag-reorder-dragging {
  opacity: 0.4;
}

/* Which side of THIS card a dragged one would land on (see
   useDragReorder's sideBySide option) - left/right, not hooks/
   drag-reorder.js's top-border convention, since .text-list is a CSS
   grid that can put more than one card on the same row (see its
   comment) - left/right is what actually reflects reading-order position
   within it. */
.drag-reorder-side-before {
  border-left: 3px solid var(--v-primary-base, #1976d2) !important;
}

.drag-reorder-side-after {
  border-right: 3px solid var(--v-primary-base, #1976d2) !important;
}

/* Vuetify's fab+absolute+top combo centers the button on the card's top
   edge, poking half of it out (and clipped there); pull it down so the whole
   button sits inside the card instead.
   ">>>" deep combinator, not a plain selector - this class now lands on
   ConfirmDeleteMenu.vue's internal activator button (passed down via
   its "icon-btn-class" prop), a CHILD component's element that never
   carries this file's scope attribute, so a plain scoped ".text-delete-btn"
   selector would silently never match it at all - the same cross-component
   scoping gap already hit elsewhere in this app (e.g. BlocklyComponent.vue's
   deep-selector rules for Blockly's runtime-injected markup). */
.text-card >>> .text-delete-btn {
  box-shadow: none !important;
}

/* The delete icon and the play button, in the top right corner of the card (play to the right). */
.text-toolbar-top-right {
  align-items: center;
  z-index: 1;
}

.text-speech-time {
  font-size: 12px;
  opacity: 0.7;
  margin: 2px 0 4px;
}

.text-speech-field {
  margin-top: 16px;
}

.text-pronunciations-field {
  margin-top: 12px;
}

/* The card's ID (App.vue .card-id-badge), 2px lower on this tab. */
.text-id-badge {
  top: 10px;
}

/* Same margin-top as the SoundFX tab's .soundfx-name-field, for consistent
   badge-to-name spacing across every tab. */
.text-name-field {
  margin-top: 20px;
}

/* Split from the rest of the card's content (text-message-section) so the
   name field can stay visible while collapsed. padding-bottom: 0 (an
   earlier version) left almost no room below the name field's
   underline while collapsed - unlike DataEditor.vue's equivalent .data-
   name-section, whose Table name field isn't hide-details, so Vuetify
   reserves a ~22px hint/error strip below it "for free" - this
   field IS hide-details (no hint text ever needed here), so that room
   has to come from padding instead, tuned to match that same ~22px gap
   directly (confirmed against the real rendered card) rather than
   guessing. */
.text-name-section {
  padding-bottom: 8px;
}

/* A collapsed card ends with the name row: 20px under its underline, as under the last field of an expanded card. */
.text-card-collapsed .text-name-section {
  padding-bottom: 19px;
}

.text-message-section {
  padding-top: 0;
}

/* Vuetify's  v-text-field__details reserves a 12px left padding by
   default (tuned for the non-outlined variant's underline, which is inset
   from the field's edge) - the outlined Text field's hint sat 12px
   further right than the field's left border because of it, confirmed
   directly via each element's getBoundingClientRect. Zeroed here so the
   hint lines up with the outline above it instead. */
.text-message-section >>> .v-textarea .v-text-field__details {
  padding-left: 0;
}

.text-justify-toggle {
  margin-top: 12px;
  margin-bottom: 26px;
}

.text-wrap-switch {
  margin-top: 4px;
}

.add-text-button {
  bottom: 8px;
}
</style>
