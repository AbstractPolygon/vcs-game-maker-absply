<template>
  <!-- The card of a card tab (Sprites, Pictures, both Playfields, Title, Scenes, Sound, Voice, Text, Data; UI cleanup, 2026-12-22): the
       outlined card with its drag strip and fold button (App.vue .card-drag-handle, .card-collapse-btn); the tab puts the rest in it, its ID
       badge and corner buttons first. A click on the card emits select (with the event, not passed on to the cards around it), the fold
       button toggle; any other listener (the drop target's) goes on the card. -->
  <v-card
    outlined
    :ripple="false"
    v-on="cardListeners"
    @mousedown.shift="(event) => shiftSelect && event.preventDefault()"
    @click.stop="(event) => $emit('select', event)"
  >
    <div
      class="card-drag-handle"
      :class="`${part}-drag-handle`"
      title="Drag to reorder"
      v-bind="handleAttrs"
      v-on="handleListeners"
    />
    <v-btn
      :title="collapsed ? `Expand this ${noun}` : `Collapse this ${noun}`"
      icon
      small
      absolute
      top
      left
      class="card-collapse-btn"
      :class="`${part}-collapse-btn`"
      @click="handleFold"
    >
      <v-icon>{{ collapsed ? 'mdi-chevron-down' : 'mdi-chevron-up' }}</v-icon>
    </v-btn>
    <slot />
  </v-card>
</template>

<script>
import {defineComponent} from '@vue/composition-api';

export default defineComponent({
  name: 'EntryCard',
  props: {
    // What the card is, for the fold button's title ("Expand this sound effect").
    noun: {type: String, required: true},
    collapsed: {type: Boolean, default: false},
    // The tab's name for the parts, kept beside the shared classes (data → data-drag-handle, data-collapse-btn; the tests find them so).
    part: {type: String, required: true},
    // The drag strip's attributes and listeners (hooks/drag-reorder.js).
    handleAttrs: {type: Object, default: () => ({})},
    handleListeners: {type: Object, default: () => ({})},
    // The fold button's click not passed on to the card (so it doesn't select it too).
    foldStop: {type: Boolean, default: false},
    // Shift+mousedown doesn't select text (Shift+click adds a card to the selection).
    shiftSelect: {type: Boolean, default: false},
  },
  computed: {
    cardListeners() {
      // eslint-disable-next-line no-unused-vars
      const {select, toggle, ...rest} = this.$listeners;
      return rest;
    },
  },
  methods: {
    handleFold(event) {
      if (this.foldStop) event.stopPropagation();
      this.$emit('toggle');
    },
  },
});
</script>
