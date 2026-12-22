<template>
  <!-- A foldable section's header (UI cleanup, 2026-12-21: this was copied into each tab): the chevron button and the label; a click
       anywhere on the row emits toggle, with the click (the Playfield tab's Tiles header finds its section by it). The default slot is for more
       on the row after the label. -->
  <div class="option-section-header" @click="(event) => $emit('toggle', event)">
    <v-btn icon small :title="collapsed ? expandTitle : collapseTitle">
      <v-icon>{{ collapsed ? 'mdi-chevron-right' : 'mdi-chevron-down' }}</v-icon>
    </v-btn>
    <span class="text-subtitle-1">{{ label }}</span>
    <slot />
  </div>
</template>

<script>
import {defineComponent} from '@vue/composition-api';

export default defineComponent({
  name: 'SectionHeader',
  props: {
    label: {type: String, required: true},
    collapsed: {type: Boolean, default: false},
    expandTitle: {type: String, default: 'Expand this section'},
    collapseTitle: {type: String, default: 'Collapse this section'},
  },
});
</script>

<style scoped>
.option-section-header {
  display: flex;
  align-items: center;
  cursor: pointer;
  user-select: none;
}
</style>
