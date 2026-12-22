<template>
  <pixel-grid-toggle
    v-model="showChecker"
    icon="mdi-checkerboard"
    title-on="Show the screen color in see-through pixels"
    title-off="Show a checkerboard in see-through pixels"
  />
</template>
<script>
// The checkerboard button of the graphics editors, left of the grid button (one setting for every tab: see
// hooks/transparency-checker.js).
import PixelGridToggle from './PixelGridToggle.vue';
import {useTransparencyCheckerStorage} from '../hooks/project';

export default {
  components: {PixelGridToggle},
  setup() {
    return {showChecker: useTransparencyCheckerStorage()};
  },
};
</script>
