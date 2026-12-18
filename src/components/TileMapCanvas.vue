<template>
  <!-- A 7800 background map: its tiles drawn in a grid (see utils/tiles-7800.js). Click or drag paints the brush given (a tile, or a
       block of tiles; tile 0 erases); a drag places it side by side from where it started. A right click (or Alt+click) picks the tile
       under the pointer, a right drag (or Alt+drag) the block of tiles it covers. The cells under the pointer show what a click puts
       there, boxed (as the 2600 Playfield tab's Stamp shows its tile), on a canvas over the map. With the toolbar's Fill, a click fills
       the cells joined to the one clicked that have its tile; with the Line, Rectangle or Oval a drag draws the shape in tiles, shown as
       it is dragged (Shift: 45 degree lines, squares, circles). They repeat the brush from the cell they start on (utils/tile-shapes.js).
       The selection tools select cells (tinted), and the Move tool drags the tiles of the selected cells. -->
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
import {useShiftKey} from '../hooks/shift-key';
import {TILE_SELECTION_TOOLS, TILE_SHAPE_TOOLS, TileSelection, tileFillCells, tileShapeCells} from '../utils/tile-shapes';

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
    // The color behind the tiles (the screen's background color).
    background: {type: String, default: '#000'},
    // Rows drawn with other pictures (the status bands' palettes): [{from, to (rows, both in), tileColors}].
    rowColors: {type: Array, default: () => []},
    // The toolbar's tool: the Pencil and Eraser paint the brush (paint), the Fill, Line, Rectangle and Oval put tiles in cells (cells).
    tool: {type: String, default: 'pencil'},
  },
  // paint: the cell the brush's top left corner goes on; cells: [{x, y, id}], the cells a Fill or a shape puts a tile in, one change;
  // pick: {x, y, width, height}, the cells a right click or drag covered.
  emits: ['paint', 'cells', 'pick', 'stroke-end'],
  setup(props, {emit}) {
    const canvas = ref(null);
    const overlay = ref(null);
    // A stroke: the cell it started on and the last cell the brush was put on.
    let painting = null;
    // A right drag: the cell it started on and the cell under the pointer.
    let picking = null;
    // The cell under the pointer, or null.
    let hover = null;
    // A Line, Rectangle or Oval being dragged: the cell it started on and the one under the pointer.
    let shaping = null;
    const shiftHeld = useShiftKey();
    const shapeCells = () => tileShapeCells(props.tool, props.map, props.brush, shaping.start, shaping.end, shiftHeld.value);
    // (The pointer shows the whole brush only where a click puts it all: the Pencil and Eraser.)
    const placesBrush = () => !TILE_SHAPE_TOOLS.includes(props.tool) && props.tool !== 'fill';
    // The selection tools' cells and the Move's drag (selecting: a press of one of them is going on).
    const selection = new TileSelection(() => drawHover());
    let selecting = false;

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
      ctx.fillStyle = props.background;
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
      // (The selected cells tinted, the polygon's points, and a Move's tiles at their new places over their emptied cells.)
      const cw = props.cellWidth;
      const ch = props.cellHeight;
      const preview = selection.movePreview();
      if (preview) {
        ctx.fillStyle = props.background;
        preview.from.forEach(({x, y}) => ctx.fillRect(x * cw, y * ch, cw, ch));
        preview.to.forEach(({x, y, id}) => {
          ctx.fillStyle = props.background;
          ctx.fillRect(x * cw, y * ch, cw, ch);
          drawPicture(ctx, colorsOfRow(y)[id], x * cw, y * ch);
        });
      }
      if (selection.selection && !preview) {
        ctx.fillStyle = 'rgba(33, 150, 243, 0.35)';
        selection.selection.forEach((key) => {
          const [x, y] = key.split(',').map(Number);
          ctx.fillRect(x * cw, y * ch, cw, ch);
        });
      }
      if (selection.polygon) {
        ctx.fillStyle = 'rgba(33, 150, 243, 0.9)';
        selection.polygon.forEach(({x, y}) => ctx.fillRect(x * cw + cw / 3, y * ch + ch / 3, cw / 3, ch / 3));
      }
      if (selecting || preview) return;
      if (shaping) {
        shapeCells().forEach(({x, y, id}) => {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
          ctx.fillRect(x * props.cellWidth, y * props.cellHeight, props.cellWidth, props.cellHeight);
          drawPicture(ctx, colorsOfRow(y)[id], x * props.cellWidth, y * props.cellHeight);
        });
        return;
      }
      if (!hover) return;
      const at = snapped(hover);
      const {map, brush} = props;
      const width = placesBrush() ? Math.min(brush.width, map.width - at.x) : 1;
      const height = placesBrush() ? Math.min(brush.height, map.height - at.y) : 1;
      if (width <= 0 || height <= 0) return;
      // (The selection tools put nothing: the cell boxed only.)
      if (TILE_SELECTION_TOOLS.includes(props.tool)) {
        drawBox(ctx, at.x * props.cellWidth, at.y * props.cellHeight, props.cellWidth, props.cellHeight);
        return;
      }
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
      if (TILE_SELECTION_TOOLS.includes(props.tool)) {
        selecting = selection.down(props.tool, cell, props.map, 0);
        drawHover();
        return;
      }
      if (props.tool === 'fill') {
        const cells = tileFillCells(props.map, props.brush, cell);
        if (cells.length) emit('cells', cells);
        emit('stroke-end');
        return;
      }
      if (TILE_SHAPE_TOOLS.includes(props.tool)) {
        shaping = {start: cell, end: cell};
        drawHover();
        return;
      }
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
      if (selecting) {
        setHover(cell);
        if (cell) selection.move(cell);
        return;
      }
      if (shaping) {
        if (cell && (cell.x !== shaping.end.x || cell.y !== shaping.end.y)) {
          shaping.end = cell;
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
      if (!picking && !shaping && !selecting) handleUp();
    };
    const handleUp = () => {
      if (picking) {
        const region = pickRegion();
        picking = null;
        emit('pick', region);
        drawHover();
        return;
      }
      if (selecting) {
        selecting = false;
        const cells = selection.up();
        if (cells) {
          emit('cells', cells);
          emit('stroke-end');
        }
        return;
      }
      if (shaping) {
        const cells = shapeCells().filter(({x, y, id}) => ((props.map.cells[y] || [])[x] || 0) !== id);
        shaping = null;
        if (cells.length) emit('cells', cells);
        emit('stroke-end');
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
      props.screenHeight, props.background], () => setTimeout(draw, 0), {deep: true});
    // (A new brush, or new pictures or sizes: the cells under the pointer show it.)
    watch(() => [props.brush, props.tileColors, props.rowColors, props.cellWidth, props.cellHeight, props.tool], () => setTimeout(drawHover, 0));
    // (Shift pressed or let go during a drag: the shape changes at once.)
    watch(shiftHeld, () => {
      if (shaping) drawHover();
    });
    // (Another tool than the selection tools takes the selection away; so does a map of another size.)
    watch(() => props.tool, (tool) => {
      if (!TILE_SELECTION_TOOLS.includes(tool) && (selection.selection || selection.polygon)) selection.clear();
    });
    watch(() => [props.map.width, props.map.height], () => selection.clear());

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
