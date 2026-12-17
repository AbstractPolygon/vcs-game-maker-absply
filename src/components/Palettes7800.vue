<template>
  <!-- The 8 palettes of an Atari 7800 project (3 colors each, P0C1 to P7C3), in the toolbar of the Sprites and Playfield tabs. A click
       on a card picks that palette (the tab gives it to what is selected); a click on a color changes the color for the whole project
       (undone with the toolbar's Undo). With a status band on (Options tab), a row of the band's 8 palettes under them: what is drawn in
       palette 2 shows the band's palette 2 there (the selected background's, when its card sets the band). The section folds away like
       the Quick colors of a 2600 project (components/QuickColorPalette.vue). -->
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
    </div>
    <template v-if="!collapsed">
      <div v-for="row in rows" :key="row.key" class="palettes-7800-row">
        <div v-if="row.label" class="palettes-7800-band-label" :title="row.title">{{ row.label }}</div>
        <div class="palettes-7800">
          <div
            v-for="(colors, palette) in row.palettes"
            :key="palette"
            class="palette-7800"
            :class="{'palette-7800-selected': !row.band && selected.includes(palette), 'palette-7800-unusable': !usable.includes(palette),
              'palette-7800-band': row.band}"
            :title="row.band ? `${row.label}, palette ${palette}: the colors of palette ${palette} in the band` : cardTitle(palette)"
            @click="() => { if (!row.band) $emit('select', palette); }"
          >
            <span class="palette-7800-label">P{{ palette }}</span>
            <span v-for="(color, c) in colors" :key="c" class="palette-7800-color" @click.stop>
              <color-swatch-picker
                :value="color"
                atari7800
                square
                :allow-clear="false"
                :title="`${row.band ? row.label + ', ' : ''}P${palette}C${c + 1}: click to change`"
                @input="(byte) => setColor(row, palette, c, byte)"
              />
            </span>
          </div>
        </div>
      </div>
    </template>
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
import {computed, defineComponent} from '@vue/composition-api';

import ColorSwatchPicker from './ColorSwatchPicker.vue';
import {useConfigurationStorage} from '../hooks/project';
import {useCollapsedIds} from '../hooks/collapse';
import {recordReorder} from '../hooks/reorder-history';
import {BANDS_7800, backgroundBands7800} from '../utils/bands-7800';
import {recordFieldsChange} from '../utils/row-color-history';
import {BAND_PALETTE_FIELDS_7800, palettes7800Of} from '../utils/sprite-7800';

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
    // The view storage name the folded state is kept under.
    collapseName: {type: String, required: true},
    // The colors to draw with (CSS colors, value 1 first) and the one picked (update:drawValue); no Draw row without them.
    drawColors: {type: Array, default: null},
    drawValue: {type: Number, default: 1},
    // The background selected (Playfield tab): a band it sets on its card shows its palettes, changed for it alone (saved with
    // saveBackground); a band it leaves to the project shows the project's.
    background: {type: Object, default: null},
    saveBackground: {type: Function, default: () => {}},
  },
  setup(props) {
    const configurationStorage = useConfigurationStorage();
    const palettes = computed(() => palettes7800Of(configurationStorage.value || {}));
    // The rows of cards: the project's palettes, then the top band's and the bottom band's when they are on (the selected background's
    // when its card sets the band: utils/bands-7800.js).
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
      const banded = BANDS_7800.filter((band) => bands[band].zones);
      return [{key: 'main', band: null, label: banded.length ? 'Sprite area' : null, field: 'palettes7800', owner: null,
        palettes: palettes.value, title: 'The palettes of the screen between the bands'},
      ...banded.map((band) => bandRow(band, band === 'top' ? 'Top band' : 'Bottom band'))];
    });
    const {isCollapsed, toggleCollapsed} = useCollapsedIds(props.collapseName);
    const collapsed = computed(() => isCollapsed(ENTRY));
    const toggle = () => toggleCollapsed(ENTRY);
    // A color changed (field: the palettes it is in, the project's or a band's), recorded for the toolbar's Undo and Redo (a run of
    // changes to one color, as the picker sends while it is dragged, is one step). The configuration is a new object after each change,
    // so the step puts the field back into whatever object is there then.
    const setColor = (row, palette, c, byte) => {
      if (byte == null) return;
      const {field, owner} = row;
      if (row.palettes[palette][c] === byte) return;
      const next = row.palettes.map((colors) => colors.slice());
      next[palette][c] = byte;
      // (A background's band: its field, the colors it does not set filled in from what it shows.)
      if (owner) {
        recordFieldsChange([{owner, fields: [field]}], () => Vue.set(owner, field, next),
            {key: `${field}-${owner.id}-${palette}-${c}`, afterChange: props.saveBackground});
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
        key: `${field}-${palette}-${c}`,
        undo: () => put(before),
        redo: () => put(next),
        isCurrent: () => JSON.stringify((configurationStorage.value || {})[field]) === JSON.stringify(next),
      });
    };
    return {palettes, rows, collapsed, toggle, setColor};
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

.palettes-7800-collapsed .palettes-7800-section-label {
  margin-bottom: 0;
}

.palettes-7800-collapsed {
  margin-bottom: -4px;
}

/* A band's row: its name over its cards. */
.palettes-7800-band-label {
  font-size: 11px;
  color: rgba(0, 0, 0, 0.6);
  margin-top: 6px;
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
