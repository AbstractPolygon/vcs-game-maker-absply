<template>
  <!-- A grid of color cells to pick from (UI cleanup, 2026-12-21: this was copied into each color menu): the console's colors or a
       few chosen ones. A click emits pick with the cell's number. -->
  <div class="palette-grid" :class="{'palette-grid-wide': wide}">
    <div
      v-for="(color, index) in colors"
      :key="index"
      class="palette-swatch"
      :class="{selected: selectedOf ? selectedOf(index) : false}"
      :style="{backgroundColor: color}"
      :title="titleOf ? titleOf(index) : null"
      @click="$emit('pick', index)"
    />
  </div>
</template>

<script>
import {defineComponent} from '@vue/composition-api';

export default defineComponent({
  name: 'ColorGrid',
  props: {
    // The cells' CSS colors.
    colors: {type: Array, required: true},
    // Whether a cell (by its number) is the chosen one, and its tooltip.
    selectedOf: {type: Function, default: null},
    titleOf: {type: Function, default: null},
    // 16 smaller cells across (the second console's 256 colors), not 8.
    wide: {type: Boolean, default: false},
  },
});
</script>

<style scoped>
.palette-grid {
  display: grid;
  grid-template-columns: repeat(8, 28px);
  gap: 0;
}

.palette-grid-wide {
  grid-template-columns: repeat(16, 18px);
}

.palette-swatch {
  width: 28px;
  height: 28px;
  cursor: pointer;
}

.palette-grid-wide .palette-swatch {
  width: 18px;
  height: 18px;
}

.palette-swatch:hover {
  box-shadow: inset 0 0 0 2px rgba(0, 0, 0, 0.45);
}

.palette-swatch.selected {
  box-shadow: inset 0 0 0 2px #000;
}
</style>
