<template>
  <!-- The 8 palettes of an Atari 7800 project (3 colors each, P0C1 to P7C3), in the toolbar of the Sprites and Playfield tabs. A click
       on a card picks that palette (the tab gives it to what is selected); a click on a color changes the color for the whole project
       (undone with the toolbar's Undo). With a status band on (Options tab), a row of the band's 8 palettes under them: what is drawn in
       palette 2 shows the band's palette 2 there; on the Playfield tab a click on a band's card picks the palette the selected tiles take
       in that band (asked 2026-12-17), as a click on the cards above picks theirs. On the Playfield tab, the Screen color too. The section folds away like the Quick colors of
       a 2600 project (components/QuickColorPalette.vue).
       With a background selected (the Playfield tab, asked 2026-12-17): its colors, each the background's or the project's, changed for it
       alone, the bands its card sets and its Screen color, and beside the label how many colors it sets.
       Given colorOwner (the Title tab: the title screen's palettes), its colors, named colorOwnerName, with no bands: all 24 kept on it,
       a copy of the project's to start with (asked 2026-12-17), so a change on another tab does not reach them.
       A card dragged onto another place in its row puts its colors there (asked 2026-12-17), the others moving along; what is drawn
       keeps its palette numbers. In the main row with a background selected that is the background's order alone. -->
  <div class="palettes-7800-root" :class="{'palettes-7800-collapsed': collapsed}">
    <div class="palettes-7800-label-row">
      <v-btn
        icon
        x-small
        :title="collapsed ? 'Show palettes' : 'Hide palettes'"
        class="palettes-7800-collapse-btn"
        @click="toggle"
      >
        <v-icon small>{{ collapsed ? 'mdi-chevron-right' : 'mdi-chevron-down' }}</v-icon>
      </v-btn>
      <div class="palettes-7800-section-label">Palettes</div>
      <!-- (With a background selected: whose colors these are, and how many it sets over the project's, seen when folded too.) -->
      <div v-if="background" class="palettes-7800-set-count"
        :title="`The colors of background ${background.id}: it sets ${setCount} color${setCount === 1 ? '' : 's'} of its palettes and screen; the others are the project's (select no background to change those)`">
        background {{ background.id }}{{ setCount ? `, ${setCount} set` : '' }}
      </div>
      <div v-else-if="colorOwner" class="palettes-7800-set-count"
        :title="`The colors of ${colorOwnerName}: all 24 kept apart from the project's, a copy of them to start with; a change on the Sprites or Playfield tab does not reach them`">
        {{ colorOwnerName }}
      </div>
    </div>
    <template v-if="!collapsed">
      <div v-for="row in rows" :key="row.key" class="palettes-7800-row">
        <!-- (A row with a label, when a band is on, folds away to it by itself.) -->
        <div v-if="row.label" class="palettes-7800-band-label-row" @click="toggleRow(row)">
          <v-btn icon x-small :title="isRowCollapsed(row) ? `Show the ${row.label} palettes` : `Hide the ${row.label} palettes`"
            class="palettes-7800-collapse-btn">
            <v-icon small>{{ isRowCollapsed(row) ? 'mdi-chevron-right' : 'mdi-chevron-down' }}</v-icon>
          </v-btn>
          <div class="palettes-7800-band-label" :title="row.title">{{ row.label }}</div>
        </div>
        <div v-if="!row.label || !isRowCollapsed(row)" class="palettes-7800">
          <div
            v-for="(colors, palette) in row.palettes"
            :key="palette"
            class="palette-7800"
            :class="{'palette-7800-selected': row.band ? !!bandSelected && (bandSelected[row.band] || []).includes(palette) : selected.includes(palette),
              'palette-7800-unusable': !usable.includes(palette), 'palette-7800-band': row.band && !bandSelected, ...dragClass(row, palette)}"
            :title="(row.band ? (bandSelected ? bandCardTitle(row.label, palette) : `${row.label}, palette ${palette}: the colors of palette ${palette} in the band`) :
              cardTitle(palette)) + '. Drag to put its colors at another number'"
            draggable="true"
            @click="() => { if (!row.band) $emit('select', palette); else if (bandSelected) $emit('select-band', row.band, palette); }"
            @dragstart="(event) => dragStart(event, row, palette)"
            @dragover="(event) => dragOver(event, row, palette)"
            @dragleave="(event) => dragLeave(event, row, palette)"
            @drop="(event) => drop(event, row, palette)"
            @dragend="dragEnd"
          >
            <span class="palette-7800-label">P{{ palette }}</span>
            <span v-for="(color, c) in colors" :key="c" class="palette-7800-color" @click.stop>
              <color-swatch-picker
                :value="color"
                atari7800
                square
                :allow-clear="!!row.perColor"
                clear-label="Use the project's color"
                :title="colorTitle(row, palette, c)"
                @input="(byte) => setColor(row, palette, c, byte)"
              />
            </span>
          </div>
        </div>
      </div>
    </template>
    <!-- The screen's background color (register BACKGRND, behind every tile and sprite), on the Playfield tab; shown folded too. -->
    <div v-if="showScreenColor" class="draw-values-7800" :title="screenColorTitle">
      <span class="palette-7800-label">Screen</span>
      <color-swatch-picker
        :value="shownScreenColor"
        atari7800
        square
        clear-label="Use the default"
        :title="screenColorTitle"
        @input="setScreenColor"
      />
    </div>
    <!-- The colors to draw with (of what is worked on), shown when the palettes are folded too. -->
    <div v-if="drawColors" class="draw-values-7800" title="The color to draw with">
      <span class="palette-7800-label">Draw</span>
      <div
        v-for="(css, v) in drawColors"
        :key="v"
        class="draw-value-7800"
        :class="{'draw-value-7800-selected': v + 1 === drawValue}"
        :style="{backgroundColor: css}"
        :title="`Color ${v + 1}`"
        @click="$emit('update:drawValue', v + 1)"
      />
    </div>
  </div>
</template>

<script>
import Vue from 'vue';
import {computed, defineComponent, ref} from '@vue/composition-api';

import ColorSwatchPicker from './ColorSwatchPicker.vue';
import {useConfigurationStorage, useWorkspaceStorage} from '../hooks/project';
import {useCollapsedIds} from '../hooks/collapse';
import {moveCards} from '../hooks/drag-reorder';
import {recordReorder} from '../hooks/reorder-history';
import {BANDS_7800, backgroundBands7800} from '../utils/bands-7800';
import {recordFieldsChange} from '../utils/row-color-history';
import {BAND_PALETTE_FIELDS_7800, backgroundPaletteColor7800, backgroundPalettes7800Of, backgroundScreenColor7800Of, palettes7800Of,
  screenColor7800Of, shownScreenColor7800Of} from '../utils/sprite-7800';


// (The folded state is kept in the tab's view storage, under a fixed id just for it.)
const ENTRY = {id: 'palettes-7800'};

export default defineComponent({
  name: 'Palettes7800',
  components: {ColorSwatchPicker},
  props: {
    // The palettes shown selected (the ones the colors of what is worked on come from).
    selected: {type: Array, default: () => []},
    // The palettes what is worked on can take colors from; the others are dimmed.
    usable: {type: Array, default: () => [0, 1, 2, 3, 4, 5, 6, 7]},
    cardTitle: {type: Function, default: (palette) => `Palette ${palette}`},
    // The band rows' palettes shown selected, by band ({top, bottom}): given, a click on a band's card picks it (select-band: the band,
    // the palette), titled by bandCardTitle (the row's label, the palette); not given, the band cards only show the band's colors.
    bandSelected: {type: Object, default: null},
    bandCardTitle: {type: Function, default: (label, palette) => `${label}, palette ${palette}`},
    // The view storage name the folded state is kept under.
    collapseName: {type: String, required: true},
    // The colors to draw with (CSS colors, value 1 first) and the one picked (update:drawValue); no Draw row without them.
    drawColors: {type: Array, default: null},
    drawValue: {type: Number, default: 1},
    // The background selected (Playfield tab): its colors, changed for it alone (saved with saveBackground); a band it sets on its card
    // shows its palettes, a band it leaves to the project the project's.
    background: {type: Object, default: null},
    saveBackground: {type: Function, default: () => {}},
    // The Screen color picker (the Playfield tab).
    showScreenColor: {type: Boolean, default: false},
    // Another owner of palette colors than a background (the title screen: its palettes7800, as a background's), and its name.
    colorOwner: {type: Object, default: null},
    colorOwnerName: {type: String, default: ''},
    // The status bands' rows (off on the Title tab: the title is drawn without the bands).
    showBands: {type: Boolean, default: true},
  },
  setup(props) {
    const configurationStorage = useConfigurationStorage();
    const palettes = computed(() => palettes7800Of(configurationStorage.value || {}));
    // The rows of cards: the project's palettes (the selected background's), then the top band's and the bottom band's when they are on
    // (the selected background's when its card sets the band: utils/bands-7800.js).
    const rows = computed(() => {
      const config = configurationStorage.value || {};
      const bands = backgroundBands7800(config, props.background);
      const bandRow = (band, name) => {
        const {zones, palettes: bandPalettes, set} = bands[band];
        const where = set ? `background ${props.background.id}'s card` : 'Options tab';
        return {key: band, band, label: set ? `${name}: background ${props.background.id}` : name, field: BAND_PALETTE_FIELDS_7800[band],
          owner: set ? props.background : null, palettes: bandPalettes,
          title: `The palettes of the ${zones} zone${zones === 1 ? '' : 's'} at the ${band} of the screen (${where})`};
      };
      const background = props.background;
      const banded = props.showBands ? BANDS_7800.filter((band) => bands[band].zones) : [];
      if (!background && props.colorOwner) {
        return [{key: 'main', band: null, field: 'palettes7800', label: null, owner: props.colorOwner, perColor: true,
          palettes: backgroundPalettes7800Of(config, props.colorOwner),
          title: `The palettes of ${props.colorOwnerName}: apart from the project's, a copy of them to start with.`}];
      }
      // (With a background selected, its colors: each one it sets over the project's, set for it alone, see setColor.)
      const main = background ?
        {label: banded.length ? `Sprite area: background ${background.id}` : null, owner: background, perColor: true,
          palettes: backgroundPalettes7800Of(config, background),
          title: `Background ${background.id}'s palettes${banded.length ? ' between the bands' : ''}: a color changed here shows on it alone, ` +
            'put in when a Playfield block chooses it (sprites drawn in that palette show it too while it is on screen); the others are the ' +
            'project\'s. Select no background to change the project\'s.'} :
        {label: banded.length ? 'Sprite area' : null, owner: null, palettes: palettes.value, title: 'The palettes of the screen between the bands'};
      return [{key: 'main', band: null, field: 'palettes7800', ...main},
        ...banded.map((band) => bandRow(band, band === 'top' ? 'Top band' : 'Bottom band'))];
    });
    const {isCollapsed, toggleCollapsed} = useCollapsedIds(props.collapseName);
    const collapsed = computed(() => isCollapsed(ENTRY));
    const toggle = () => toggleCollapsed(ENTRY);
    // Each labeled row (the sprite area's and each band's) folds by itself, kept under an id for the row in the same storage.
    const rowEntry = (row) => ({id: `palettes-7800-row-${row.key}`});
    const isRowCollapsed = (row) => isCollapsed(rowEntry(row));
    const toggleRow = (row) => toggleCollapsed(rowEntry(row));
    // A color changed (field: the palettes it is in, the project's or a band's), recorded for the toolbar's Undo and Redo (a run of
    // changes to one color, as the picker sends while it is dragged, is one step). The configuration is a new object after each change,
    // so the step puts the field back into whatever object is there then.
    const setColor = (row, palette, c, byte) => {
      if (row.perColor) {
        setBackgroundColor(row.owner, palette, c, byte);
        return;
      }
      if (byte == null) return;
      if (row.palettes[palette][c] === byte) return;
      const next = row.palettes.map((colors) => colors.slice());
      next[palette][c] = byte;
      putRowPalettes(row, next, `${palette}-${c}`);
    };
    // A row's 8 palettes stored whole (the project's or a band's), one Undo step (key: a run of changes with the same key is one; none for
    // a step by itself).
    const putRowPalettes = (row, next, key = null) => {
      const {field, owner} = row;
      // (A background's band: its field, the colors it does not set filled in from what it shows.)
      if (owner) {
        recordFieldsChange([{owner, fields: [field]}], () => Vue.set(owner, field, next),
            {key: key === null ? undefined : `${field}-${owner.id}-${key}`, afterChange: props.saveBackground});
        props.saveBackground();
        return;
      }
      const config = configurationStorage.value || {};
      const before = config[field] === undefined ? undefined : JSON.parse(JSON.stringify(config[field]));
      const put = (value) => {
        const now = {...(configurationStorage.value || {})};
        if (value === undefined) delete now[field];
        else now[field] = JSON.parse(JSON.stringify(value));
        configurationStorage.value = now;
      };
      put(next);
      recordReorder({
        key: key === null ? undefined : `${field}-${key}`,
        undo: () => put(before),
        redo: () => put(next),
        isCurrent: () => JSON.stringify((configurationStorage.value || {})[field]) === JSON.stringify(next),
      });
    };
    // A background's palette color (null: the project's again), one Undo step for a run of changes to it; kept as 8 palettes of 3 colors,
    // null for the project's, taken away when it sets none.
    const setBackgroundColor = (owner, palette, c, byte) => {
      const next = byte == null ? null : byte;
      if (backgroundPaletteColor7800(owner, palette, c) === next) return;
      const colors = Array.from({length: 8}, (_, p) => [0, 1, 2].map((k) => backgroundPaletteColor7800(owner, p, k)));
      colors[palette][c] = next;
      recordFieldsChange([{owner, fields: ['palettes7800']}], () => {
        if (colors.every((row) => row.every((color) => color === null))) Vue.delete(owner, 'palettes7800');
        else Vue.set(owner, 'palettes7800', colors);
      }, {key: `palettes7800-${owner.id}-${palette}-${c}`, afterChange: props.saveBackground});
      props.saveBackground();
    };
    // Rearranging a row (asked 2026-12-17): a card dragged and dropped on the half of another card puts its colors there, before or
    // after it, and the cards between move along by one; one Undo step. Only within its row. (The palettes are numbers to what is drawn:
    // a sprite or tile in palette 2 then shows the colors that are now palette 2.)
    const dragging = ref(null);
    const dragOverMark = ref(null);
    const sideOf = (event) => {
      const rect = event.currentTarget.getBoundingClientRect();
      return event.clientX - rect.left < rect.width / 2 ? 'before' : 'after';
    };
    const dragStart = (event, row, palette) => {
      dragging.value = {row: row.key, palette};
      event.dataTransfer.effectAllowed = 'move';
      // (Firefox starts no drag without data.)
      event.dataTransfer.setData('text/plain', `P${palette}`);
    };
    const dragOver = (event, row, palette) => {
      const from = dragging.value;
      if (!from || from.row !== row.key) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      const side = sideOf(event);
      const mark = dragOverMark.value;
      if (!mark || mark.row !== row.key || mark.palette !== palette || mark.side !== side) dragOverMark.value = {row: row.key, palette, side};
    };
    const dragLeave = (event, row, palette) => {
      const mark = dragOverMark.value;
      if (event.currentTarget.contains(event.relatedTarget)) return;
      if (mark && mark.row === row.key && mark.palette === palette) dragOverMark.value = null;
    };
    const dragEnd = () => {
      dragging.value = null;
      dragOverMark.value = null;
    };
    const drop = (event, row, palette) => {
      const from = dragging.value;
      const side = sideOf(event);
      dragEnd();
      if (!from || from.row !== row.key || from.palette === palette) return;
      event.preventDefault();
      const order = moveCards([0, 1, 2, 3, 4, 5, 6, 7], [from.palette], side === 'after' ? palette + 1 : palette);
      if (order.every((p, i) => p === i)) return;
      movePalettes(row, order);
    };
    const dragClass = (row, palette) => {
      const mark = dragOverMark.value;
      const from = dragging.value;
      const over = !!mark && !!from && mark.row === row.key && mark.palette === palette && from.palette !== palette;
      return {'palette-7800-dragging': !!from && from.row === row.key && from.palette === palette,
        'palette-7800-drop-before': over && mark.side === 'before', 'palette-7800-drop-after': over && mark.side === 'after'};
    };
    // The palettes of a row put in an order (order[i]: the palette whose colors go to number i). A background's main row keeps a color
    // as the project's where the project has that color at the new number, else sets it.
    const movePalettes = (row, order) => {
      const next = order.map((p) => row.palettes[p].slice());
      if (!row.perColor) {
        putRowPalettes(row, next);
        return;
      }
      const owner = row.owner;
      const project = palettes.value;
      // (The title keeps all its colors, see titlePalettes7800ToFill; a background only those apart from the project's.)
      const colors = props.background ? next.map((shown, p) => shown.map((color, c) => (color === project[p][c] ? null : color))) : next;
      recordFieldsChange([{owner, fields: ['palettes7800']}], () => {
        if (colors.every((each) => each.every((color) => color === null))) Vue.delete(owner, 'palettes7800');
        else Vue.set(owner, 'palettes7800', colors);
      }, {afterChange: props.saveBackground});
      props.saveBackground();
    };
    const colorTitle = (row, palette, c) => {
      const name = `${(row.band || row.perColor) && row.label ? row.label + ', ' : ''}P${palette}C${c + 1}`;
      if (!row.perColor) return `${name}: click to change`;
      const whose = props.background ? 'this background' : props.colorOwnerName;
      if (!props.background) return `${name}: ${whose}'s color; click to change it (Use the project's color copies the project's in)`;
      return backgroundPaletteColor7800(row.owner, palette, c) === null ? `${name}: the project's color; click to set one for ${whose}` :
        `${name}: ${whose}'s color; click to change it (Use the project's color takes it away)`;
    };
    // The screen's background color: with a background selected, the one its card sets (put in when a Playfield block chooses it),
    // else the project's; the project's is the one set, else what a build starts with (green with no blocks, black with them). A change
    // is one Undo step; Use the default takes the setting away (a background's then shows the project's).
    const workspaceStorage = useWorkspaceStorage();
    const shownScreenColor = computed(() => shownScreenColor7800Of(configurationStorage.value, props.background, workspaceStorage.value));
    const screenColorTitle = computed(() => {
      const byte = '$' + shownScreenColor.value.toString(16).toUpperCase().padStart(2, '0');
      if (props.background) {
        return backgroundScreenColor7800Of(props.background) === null ?
          `Background ${props.background.id}'s screen color, behind its tiles and the sprites: ${byte}, the project's (the one with no background selected). ` +
            'Click to set one for this background.' :
          `Background ${props.background.id}'s screen color, behind its tiles and the sprites: ${byte}, put in when a Playfield block ` +
            'chooses it. Click to change it; Use the default goes back to the project\'s.';
      }
      return screenColor7800Of(configurationStorage.value) === null ?
        `The screen's background color for the backgrounds that do not set one (select a background to set one for it): ${byte}, the ` +
          'default (green with no blocks, black with them). Click to set one.' :
        `The screen's background color for the backgrounds that do not set one (select a background to set one for it): ${byte}. Click to ` +
          'change it.';
    });
    const setScreenColor = (byte) => {
      const next = byte == null ? null : byte;
      const owner = props.background;
      if (owner) {
        if (backgroundScreenColor7800Of(owner) === next) return;
        recordFieldsChange([{owner, fields: ['screenColor7800']}], () => {
          if (next === null) Vue.delete(owner, 'screenColor7800');
          else Vue.set(owner, 'screenColor7800', next);
        }, {key: `screenColor7800-${owner.id}`, afterChange: props.saveBackground});
        props.saveBackground();
        return;
      }
      const before = screenColor7800Of(configurationStorage.value);
      if (before === next) return;
      const put = (value) => {
        const now = {...(configurationStorage.value || {})};
        if (value === null) delete now.screenColor7800;
        else now.screenColor7800 = value;
        configurationStorage.value = now;
      };
      put(next);
      recordReorder({
        key: 'screenColor7800',
        undo: () => put(before),
        redo: () => put(next),
        isCurrent: () => screenColor7800Of(configurationStorage.value) === next,
      });
    };
    // The colors the selected background sets over the project's: of its palettes, and its screen color (a band it sets shows in its
    // band field).
    const setCount = computed(() => {
      const background = props.background || props.colorOwner;
      if (!background) return 0;
      let count = 0;
      for (let p = 0; p < 8; p++) {
        for (let c = 0; c < 3; c++) if (backgroundPaletteColor7800(background, p, c) !== null) count++;
      }
      return count + (props.background && backgroundScreenColor7800Of(background) !== null ? 1 : 0);
    });
    return {palettes, rows, collapsed, toggle, setCount, isRowCollapsed, toggleRow, setColor, colorTitle, shownScreenColor, screenColorTitle, setScreenColor,
      dragStart, dragOver, dragLeave, dragEnd, drop, dragClass};
  },
});
</script>

<style scoped>
/* The chevron and label, the same look as the Quick colors of components/QuickColorPalette.vue. */
.palettes-7800-root {
  padding-top: 6px;
}

.palettes-7800-label-row {
  display: flex;
  align-items: center;
  gap: 2px;
}

.palettes-7800-collapse-btn {
  margin-left: -4px;
  margin-top: -6px;
  min-width: 0;
  height: 16px !important;
  width: 16px !important;
}

.palettes-7800-section-label {
  font-size: 12px;
  color: rgba(0, 0, 0, 0.6);
  margin-top: -2px;
  margin-bottom: 2px;
  transform: translateY(-2px);
}

/* With a background selected: whose colors, and how many it sets, beside the label. */
.palettes-7800-set-count {
  font-size: 11px;
  color: rgba(0, 0, 0, 0.6);
  margin: -2px 0 2px 6px;
  transform: translateY(-2px);
}

.palettes-7800-collapsed .palettes-7800-section-label {
  margin-bottom: 0;
}

.palettes-7800-collapsed {
  margin-bottom: -4px;
}

/* A band's row: its name over its cards. */
.palettes-7800-band-label-row .palettes-7800-collapse-btn {
  margin-top: 0;
}

.palettes-7800-band-label-row {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-top: 4px;
  cursor: pointer;
}

.palettes-7800-band-label {
  font-size: 11px;
  color: rgba(0, 0, 0, 0.6);
}

.palette-7800-band {
  cursor: default;
}

.palettes-7800 {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  margin-top: 4px;
}

/* A palette is a card, outlined like the frame worked on when it is that frame's palette. */
.palette-7800 {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px 6px 3px 4px;
  border: 1px solid rgba(0, 0, 0, 0.24);
  border-radius: 4px;
  cursor: pointer;
}

.palette-7800-selected {
  border-color: var(--v-primary-base, #1976d2);
  outline: 2px solid var(--v-primary-base, #1976d2);
}

/* Rearranging: the card dragged, and the edge of the card it would go beside. */
.palette-7800-dragging {
  opacity: 0.4;
}

.palette-7800-drop-before {
  box-shadow: -4px 0 0 0 var(--v-primary-base, #1976d2);
}

.palette-7800-drop-after {
  box-shadow: 4px 0 0 0 var(--v-primary-base, #1976d2);
}

.palette-7800-unusable {
  opacity: 0.45;
  border-style: dashed;
}

.palette-7800-color {
  display: inline-flex;
}

.palette-7800-label {
  font-size: 12px;
  margin-right: 2px;
}

/* The Draw row: as far under the cards as the cards are apart, its squares the size of the cards' colors. */
.draw-values-7800 {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
}

.draw-value-7800 {
  width: 20px;
  height: 20px;
  border: 1px solid rgba(0, 0, 0, 0.4);
  border-radius: 2px;
  cursor: pointer;
}

.draw-value-7800-selected {
  outline: 2px solid var(--v-primary-base, #1976d2);
  outline-offset: 1px;
}
</style>
