<template>
  <!-- An image import of a second console project, a graphic whose colors are in no palette (hooks/palette-import-7800.js; asked
       2026-12-28: ask on each import): its colors, and what to do: draw it in the palette nearest them, or overwrite a palette with them
       (the graphics after it in the import with the same colors share that palette). Closing the dialog takes the nearest. -->
  <v-dialog :value="question.open" max-width="560" @input="(open) => { if (!open) answer({action: 'nearest'}); }">
    <v-card v-if="request" class="palette-import-7800">
      <v-card-title>Colors of {{ request.name }}</v-card-title>
      <v-card-text>
        <div class="palette-import-7800-swatches">
          <span v-for="byte in request.colors" :key="byte" class="palette-import-7800-swatch" :style="{background: css(byte)}"
            :title="hex(byte)"></span>
        </div>
        <p v-if="request.colors.length > slotCount" class="palette-import-7800-note">
          A {{ request.format }} graphic shows {{ slotCount }} color{{ slotCount === 1 ? '' : 's' }} of a palette: an overwritten palette
          gets the {{ slotCount }} most used, the other pixels the nearest of them.
        </p>
        <div class="palette-import-7800-nearest">
          <v-btn outlined class="palette-import-7800-nearest-btn" @click="answer({action: 'nearest'})">
            Draw it in {{ label(request.nearest) }}, the nearest
            <span class="palette-import-7800-swatches palette-import-7800-inline">
              <span v-for="(byte, i) in nearestColors" :key="i" class="palette-import-7800-swatch" :style="{background: css(byte)}"></span>
            </span>
          </v-btn>
        </div>
        <p class="palette-import-7800-or">Or overwrite a palette with its colors:</p>
        <div
          v-for="choice in request.choices"
          :key="choice.palette"
          class="palette-import-7800-choice"
          :title="`Overwrite ${label(choice.palette)} (what else is drawn in it changes too)`"
          @click="answer({action: 'overwrite', palette: choice.palette})"
        >
          <span class="palette-import-7800-choice-label">{{ label(choice.palette) }}</span>
          <span class="palette-import-7800-swatches">
            <span v-for="(byte, i) in choice.colors" :key="i" class="palette-import-7800-swatch" :style="{background: css(byte)}"></span>
          </span>
          <v-icon small>mdi-arrow-right</v-icon>
          <span class="palette-import-7800-swatches">
            <span v-for="(byte, i) in choice.after" :key="i" class="palette-import-7800-swatch" :style="{background: css(byte)}"></span>
          </span>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-btn text title="Stop the import: nothing is changed" @click="answer(null)">Cancel import</v-btn>
        <v-spacer></v-spacer>
        <v-btn text title="Draw this graphic and every other one of this import whose colors are in no palette in the nearest palette"
          @click="answer({action: 'nearest-all'})">Nearest for all</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script>
import {computed, defineComponent} from '@vue/composition-api';
import {answerPaletteImport7800, paletteImportQuestion7800} from '../hooks/palette-import-7800';
import {FORMATS_7800, color7800ToCss} from '../utils/sprite-7800';

export default defineComponent({
  name: 'PaletteImportDialog7800',
  setup() {
    const question = paletteImportQuestion7800;
    const request = computed(() => question.request);
    const step = computed(() => (request.value ? (FORMATS_7800[request.value.format] || FORMATS_7800['160A']).paletteStep : 1));
    const label = (palette) => (step.value > 1 ? `palettes ${palette} to ${palette + step.value - 1}` : `palette ${palette}`);
    const nearestColors = computed(() => {
      const choice = request.value && request.value.choices.find((each) => each.palette === request.value.nearest);
      return choice ? choice.colors : [];
    });
    const slotCount = computed(() => (request.value && request.value.choices.length ? request.value.choices[0].colors.length : 0));
    const css = (byte) => color7800ToCss(byte);
    const hex = (byte) => `$${(byte & 255).toString(16).toUpperCase().padStart(2, '0')}`;
    return {question, request, label, nearestColors, slotCount, css, hex, answer: answerPaletteImport7800};
  },
});
</script>

<style scoped>
.palette-import-7800-swatches {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 2px;
  vertical-align: middle;
}
.palette-import-7800-swatch {
  display: inline-block;
  width: 16px;
  height: 16px;
  border: 1px solid rgba(0, 0, 0, 0.4);
}
.palette-import-7800-inline {
  margin-left: 8px;
}
.palette-import-7800-note {
  margin-top: 8px;
}
.palette-import-7800-nearest {
  margin: 12px 0 4px;
}
.palette-import-7800-nearest-btn {
  text-transform: none;
}
.palette-import-7800-or {
  margin: 12px 0 4px;
}
.palette-import-7800-choice {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 6px;
  cursor: pointer;
  border-radius: 4px;
}
.palette-import-7800-choice:hover {
  background: rgba(0, 0, 0, 0.08);
}
.palette-import-7800-choice-label {
  min-width: 110px;
}
</style>
