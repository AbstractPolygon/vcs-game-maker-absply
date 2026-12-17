<template>
  <!-- A 7800 background map: its tiles drawn in a grid (see utils/tiles-7800.js). Click or drag paints the brush given (a tile, or a
       block of tiles; tile 0 erases); a drag places it side by side from where it started. A right click (or Alt+click) picks the tile
       under the pointer, a right drag (or Alt+drag) the block of tiles it covers. The cells under the pointer show what a click puts
       there, boxed (as the 2600 Playfield tab's Stamp shows its tile), on a canvas over the map. -->
  <div class="tile-map-canvas-wrap" :style="{width: `${map.width * cellWidth}px`}">
    <canvas
      ref="canvas"
      class="tile-map-canvas"
      :width="map.width * cellWidth"
      :height="map.height * cellHeight"
      @mousedown="handleDown"
      @mousemove="handleMove"
      @mouseleave="handleLeave"
      @contextmenu.prevent
    />
    <canvas
      ref="overlay"
      class="tile-map-overlay"
      :width="map.width * cellWidth"
      :height="map.height * cellHeight"
    />
  </div>
</template>

<script>
import {defineComponent, onBeforeUnmount, onMounted, ref, watch} from '@vue/composition-api';

export default defineComponent({
  name: 'TileMapCanvas',
  props: {
    // {width, height, cells: rows of tile ids, 0 for none}.
    map: {type: Object, required: true},
    // The tiles' pictures: {tile id: rows of CSS colors, null for see-through}.
    tileColors: {type: Object, required: true},
    // A cell's size on screen, in CSS pixels.
    cellWidth: {type: Number, default: 32},
    cellHeight: {type: Number, default: 32},
    // What a click paints: {width, height, cells: rows of tile ids}, its top left corner on the cell clicked.
    brush: {type: Object, default: () => ({width: 1, height: 1, cells: [[1]]})},
    // The view of the screen drawn over the map (20 tiles across from the left), or none.
    screenWidth: {type: Number, default: 0},
    screenHeight: {type: Number, default: 0},
    showGrid: {type: Boolean, default: true},
    // Rows drawn with other pictures (the status bands' palettes): [{from, to (rows, both in), tileColors}].
    rowColors: {type: Array, default: () => []},
  },
  // paint: the cell the brush's top left corner goes on; pick: {x, y, width, height}, the cells a right click or drag covered.
  emits: ['paint', 'pick', 'stroke-end'],
  setup(props, {emit}) {
    const canvas = ref(null);
    const overlay = ref(null);
    // A stroke: the cell it started on and the last cell the brush was put on.
    let painting = null;
    // A right drag: the cell it started on and the cell under the pointer.
    let picking = null;
    // The cell under the pointer, or null.
    let hover = null;

    // The pictures the tiles of a row are drawn with.
    const colorsOfRow = (y) => (props.rowColors.find((band) => y >= band.from && y <= band.to) || {tileColors: props.tileColors}).tileColors;
    const drawPicture = (ctx, picture, left, top) => {
      if (!picture) return;
      const columns = Math.max(1, ...picture.map((row) => row.length));
      const pw = props.cellWidth / columns;
      const ph = props.cellHeight / Math.max(1, picture.length);
      picture.forEach((row, py) => row.forEach((css, px) => {
        if (!css) return;
        ctx.fillStyle = css;
        ctx.fillRect(Math.floor(left + px * pw), Math.floor(top + py * ph), Math.ceil(pw), Math.ceil(ph));
      }));
    };

    const draw = () => {
      const el = canvas.value;
      if (!el) return;
      const ctx = el.getContext('2d');
      const {width, height, cells} = props.map;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, el.width, el.height);
      for (let y = 0; y < height; y++) {
        const colors = colorsOfRow(y);
        for (let x = 0; x < width; x++) {
          drawPicture(ctx, colors[(cells[y] || [])[x]], x * props.cellWidth, y * props.cellHeight);
        }
      }
      if (props.showGrid) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 1; x < width; x++) {
          ctx.moveTo(x * props.cellWidth + 0.5, 0);
          ctx.lineTo(x * props.cellWidth + 0.5, el.height);
        }
        for (let y = 1; y < height; y++) {
          ctx.moveTo(0, y * props.cellHeight + 0.5);
          ctx.lineTo(el.width, y * props.cellHeight + 0.5);
        }
        ctx.stroke();
      }
      // (The part of the map the screen shows at the start, when the map is larger.)
      if (props.screenWidth && (props.screenWidth < width || props.screenHeight < height)) {
        ctx.strokeStyle = 'rgba(255, 214, 0, 0.9)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, props.screenWidth * props.cellWidth - 2, Math.min(height, props.screenHeight) * props.cellHeight - 2);
      }
    };

    // The cells a right drag covers, from the cell it started on to the one under the pointer.
    const pickRegion = () => {
      const x = Math.min(picking.start.x, picking.end.x);
      const y = Math.min(picking.start.y, picking.end.y);
      return {x, y, width: Math.abs(picking.end.x - picking.start.x) + 1, height: Math.abs(picking.end.y - picking.start.y) + 1};
    };
    // Where a stroke puts the brush for the cell under the pointer: side by side from the cell the stroke started on.
    const snapped = (cell) => {
      if (!painting) return cell;
      const {width, height} = props.brush;
      return {x: painting.start.x + Math.floor((cell.x - painting.start.x) / width) * width,
        y: painting.start.y + Math.floor((cell.y - painting.start.y) / height) * height};
    };
    // A box round cells, a black line round a white one (so it shows on a light tile as on a dark one).
    const drawBox = (ctx, left, top, width, height) => {
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
      ctx.strokeRect(left + 0.5, top + 0.5, width - 1, height - 1);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.strokeRect(left + 1.5, top + 1.5, width - 3, height - 3);
    };

    // What a click would put at the cell under the pointer: the brush's pictures there (an Empty tile's cell dark), with a box round
    // them; during a right drag, the cells it covers, boxed.
    const drawHover = () => {
      const el = overlay.value;
      if (!el) return;
      const ctx = el.getContext('2d');
      ctx.clearRect(0, 0, el.width, el.height);
      if (picking) {
        const {x, y, width, height} = pickRegion();
        ctx.fillStyle = 'rgba(255, 214, 0, 0.25)';
        ctx.fillRect(x * props.cellWidth, y * props.cellHeight, width * props.cellWidth, height * props.cellHeight);
        drawBox(ctx, x * props.cellWidth, y * props.cellHeight, width * props.cellWidth, height * props.cellHeight);
        return;
      }
      if (!hover) return;
      const at = snapped(hover);
      const {map, brush} = props;
      const width = Math.min(brush.width, map.width - at.x);
      const height = Math.min(brush.height, map.height - at.y);
      if (width <= 0 || height <= 0) return;
      for (let by = 0; by < height; by++) {
        for (let bx = 0; bx < width; bx++) {
          const left = (at.x + bx) * props.cellWidth;
          const top = (at.y + by) * props.cellHeight;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
          ctx.fillRect(left, top, props.cellWidth, props.cellHeight);
          drawPicture(ctx, colorsOfRow(at.y + by)[(brush.cells[by] || [])[bx]], left, top);
        }
      }
      drawBox(ctx, at.x * props.cellWidth, at.y * props.cellHeight, width * props.cellWidth, height * props.cellHeight);
    };
    const setHover = (cell) => {
      if ((cell && hover && cell.x === hover.x && cell.y === hover.y) || (!cell && !hover)) return;
      hover = cell;
      drawHover();
    };

    const cellAt = (event) => {
      const rect = canvas.value.getBoundingClientRect();
      const x = Math.floor((event.clientX - rect.left) / (rect.width / props.map.width));
      const y = Math.floor((event.clientY - rect.top) / (rect.height / props.map.height));
      return x >= 0 && y >= 0 && x < props.map.width && y < props.map.height ? {x, y} : null;
    };

    const handleDown = (event) => {
      const cell = cellAt(event);
      if (!cell) return;
      if (event.button === 2 || (event.button === 0 && event.altKey)) {
        picking = {start: cell, end: cell};
        drawHover();
        return;
      }
      if (event.button !== 0) return;
      painting = {start: cell, last: cell};
      emit('paint', cell);
      drawHover();
    };
    const handleMove = (event) => {
      const cell = cellAt(event);
      if (picking) {
        if (cell && (cell.x !== picking.end.x || cell.y !== picking.end.y)) {
          picking.end = cell;
          drawHover();
        }
        return;
      }
      setHover(cell);
      if (!painting || !cell) return;
      const at = snapped(cell);
      if (at.x === painting.last.x && at.y === painting.last.y) return;
      painting.last = at;
      emit('paint', at);
      drawHover();
    };
    const handleLeave = () => {
      setHover(null);
      if (!picking) handleUp();
    };
    const handleUp = () => {
      if (picking) {
        const region = pickRegion();
        picking = null;
        emit('pick', region);
        drawHover();
        return;
      }
      if (!painting) return;
      painting = null;
      emit('stroke-end');
      drawHover();
    };

    onMounted(() => {
      window.addEventListener('mouseup', handleUp);
      draw();
    });
    onBeforeUnmount(() => window.removeEventListener('mouseup', handleUp));
    watch(() => [props.map, props.tileColors, props.rowColors, props.cellWidth, props.cellHeight, props.showGrid, props.screenWidth,
      props.screenHeight], () => setTimeout(draw, 0), {deep: true});
    // (A new brush, or new pictures or sizes: the cells under the pointer show it.)
    watch(() => [props.brush, props.tileColors, props.rowColors, props.cellWidth, props.cellHeight], () => setTimeout(drawHover, 0));

    return {canvas, overlay, handleDown, handleMove, handleUp, handleLeave, draw};
  },
});
</script>

<style scoped>
.tile-map-canvas-wrap {
  position: relative;
  max-width: 100%;
  overflow-x: auto;
}

.tile-map-canvas {
  display: block;
  cursor: crosshair;
  image-rendering: pixelated;
}

.tile-map-overlay {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
}
</style>
