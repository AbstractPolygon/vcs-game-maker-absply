'use strict';

// The Fill, Line, Rectangle and Oval tools on a map of tiles (components/TileMapCanvas.vue): the cells each puts a tile in, worked
// out as the pixel tools work out pixels (utils/bucket-tool.js, line-tool.js, rectangle-tool.js, oval-tool.js), with a tile in place
// of a color. The brush (the tile picked, or a block of tiles picked from a map) is repeated across the map from the cell the tool
// started on, so a block makes a pattern along a line or round a box. A map: {width, height, cells: rows of tile ids, 0 for none}.
import {plotLine, snapEndpoint} from './line-tool';
import {ellipseOutline, squareEndpoint} from './oval-tool';
import {rectangleOutline} from './rectangle-tool';
import {CircleSelect, PolygonSelect, RectangleSelect} from './selection-tools';

export const TILE_SHAPE_TOOLS = ['line', 'rectangle', 'oval'];
export const TILE_MAP_TOOLS = ['pencil', 'eraser', 'fill', ...TILE_SHAPE_TOOLS, 'rect-select', 'circle-select', 'polygon-select', 'move'];

// The tile the brush puts in a cell, the brush repeated from the start cell.
const brushTileAt = (brush, start, x, y) => {
  const by = (((y - start.y) % brush.height) + brush.height) % brush.height;
  const bx = (((x - start.x) % brush.width) + brush.width) % brush.width;
  return (brush.cells[by] || [])[bx] || 0;
};
const cellOf = (map, x, y) => (map.cells[y] || [])[x] || 0;
const inMap = (map, x, y) => x >= 0 && y >= 0 && x < map.width && y < map.height;

// The cells of a Line, Rectangle or Oval dragged from start to end (Shift: a line at a multiple of 45 degrees, a square, a circle),
// in the map, each with the brush's tile: [{x, y, id}].
export const tileShapeCells = (tool, map, brush, start, end, shift) => {
  let points;
  if (tool === 'line') {
    const to = shift ? snapEndpoint(start.x, start.y, end.x, end.y) : end;
    points = plotLine(start.x, start.y, to.x, to.y);
  } else {
    const to = shift ? squareEndpoint(start.x, start.y, end.x, end.y) : end;
    const box = [Math.min(start.x, to.x), Math.min(start.y, to.y), Math.max(start.x, to.x), Math.max(start.y, to.y)];
    points = tool === 'rectangle' ? rectangleOutline(...box) : ellipseOutline(...box);
  }
  return points.filter(({x, y}) => inMap(map, x, y)).map(({x, y}) => ({x, y, id: brushTileAt(brush, start, x, y)}));
};

// The Fill from a cell: the cells joined to it (up, down, left or right) that have its tile, each with the brush's tile. Nothing when a
// one-tile brush has that tile already.
export const tileFillCells = (map, brush, start) => {
  const target = cellOf(map, start.x, start.y);
  if (brush.width === 1 && brush.height === 1 && brushTileAt(brush, start, start.x, start.y) === target) return [];
  const seen = new Set();
  const cells = [];
  const stack = [[start.x, start.y]];
  while (stack.length) {
    const [x, y] = stack.pop();
    if (!inMap(map, x, y)) continue;
    const key = x + y * map.width;
    if (seen.has(key)) continue;
    seen.add(key);
    if (cellOf(map, x, y) !== target) continue;
    cells.push({x, y, id: brushTileAt(brush, start, x, y)});
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return cells;
};

// The selection tools on a map of tiles (asked 2026-12-17): the Rectangle, Circle and Polygon select pick cells as they pick pixels
// (utils/selection-tools.js, in cells; Shift adds to the selection, a click with no drag takes it away), and the Move tool drags the
// tiles of the selected cells (not the empty ones, as the pixel Move leaves the background's pixels), leaving the empty tile where they
// were. One per map canvas (components/TileMapCanvas.vue, and PixelEditor.vue for a 2600 background kept as tiles); redraw is called
// when what it shows changes.
export const TILE_SELECT_TOOLS = ['rect-select', 'circle-select', 'polygon-select'];
export const TILE_SELECTION_TOOLS = [...TILE_SELECT_TOOLS, 'move'];
/** The selection of a map canvas. */
export class TileSelection {
  /** @param {function(): void} redraw */
  constructor(redraw) {
    this.redraw = redraw;
    // The selected cells ("x,y"), or null; the polygon's points while it is clicked out; the Move's drag: {start, dx, dy, snapshot: the
    // tiles it moves, [{x, y, id}], emptyId}.
    this.selection = null;
    this.polygon = null;
    this.moving = null;
    this.tools = {};
    this.active = null;
  }
  /**
   * @param {string} name A selection tool.
   * @return {Object} Its tool (kept, so the Polygon select keeps its points between clicks).
   */
  toolFor(name) {
    if (!this.tools[name]) {
      const set = (cells) => {
        this.selection = cells && cells.size ? cells : null;
        this.redraw();
      };
      const get = () => this.selection;
      this.tools[name] = name === 'rect-select' ? new RectangleSelect(set, get) : name === 'circle-select' ? new CircleSelect(set, get) :
        new PolygonSelect(set, (points) => {
          this.polygon = points;
          this.redraw();
        }, get);
    }
    return this.tools[name];
  }
  /**
   * A press on a cell with a tool (a Move outside the selection does nothing).
   * @param {string} tool
   * @param {{x: number, y: number}} cell
   * @param {Object} map
   * @param {*} emptyId The empty tile's id.
   * @return {boolean} Whether the tool is one of these.
   */
  down(tool, cell, map, emptyId) {
    if (TILE_SELECT_TOOLS.includes(tool)) {
      if (tool !== 'polygon-select' && this.tools['polygon-select']) this.tools['polygon-select'].cancel();
      this.active = this.toolFor(tool);
      this.active.handlePointerDown(cell);
      return true;
    }
    if (tool !== 'move') return false;
    if (!this.selection || !this.selection.has(`${cell.x},${cell.y}`)) return true;
    const snapshot = [...this.selection].map((key) => key.split(',').map(Number))
        .map(([x, y]) => ({x, y, id: (map.cells[y] || [])[x]})).filter(({id}) => id && id !== emptyId);
    this.moving = {start: cell, dx: 0, dy: 0, snapshot, emptyId, width: map.width, height: map.height};
    return true;
  }
  /** @param {{x: number, y: number}} cell The cell under the pointer. */
  move(cell) {
    if (this.active) {
      this.active.handlePointerMove(cell);
      return;
    }
    const moving = this.moving;
    if (!moving) return;
    const dx = cell.x - moving.start.x;
    const dy = cell.y - moving.start.y;
    if (dx === moving.dx && dy === moving.dy) return;
    moving.dx = dx;
    moving.dy = dy;
    this.redraw();
  }
  /**
   * The press let go. The selection goes with the tiles.
   * @return {Array|null} The cells a Move changes ([{x, y, id}], the moved tiles over the empty tile where they were), else null.
   */
  up() {
    if (this.active) {
      this.active.handlePointerUp();
      this.active = null;
      return null;
    }
    const moving = this.moving;
    if (!moving) return null;
    this.moving = null;
    const {dx, dy} = moving;
    if (!dx && !dy) {
      this.redraw();
      return null;
    }
    const inside = ({x, y}) => x >= 0 && y >= 0 && x < moving.width && y < moving.height;
    const cells = new Map();
    moving.snapshot.forEach(({x, y}) => cells.set(`${x},${y}`, {x, y, id: moving.emptyId}));
    moving.snapshot.map(({x, y, id}) => ({x: x + dx, y: y + dy, id})).filter(inside).forEach((cell) => cells.set(`${cell.x},${cell.y}`, cell));
    this.selection = new Set([...this.selection].map((key) => key.split(',').map(Number)).map(([x, y]) => ({x: x + dx, y: y + dy}))
        .filter(inside).map(({x, y}) => `${x},${y}`));
    if (!this.selection.size) this.selection = null;
    this.redraw();
    return [...cells.values()];
  }
  /** @return {Object|null} What a Move drag shows: the cells it empties (from) and the tiles at their new places (to, in the map). */
  movePreview() {
    const moving = this.moving;
    if (!moving) return null;
    const inside = ({x, y}) => x >= 0 && y >= 0 && x < moving.width && y < moving.height;
    return {from: moving.snapshot, to: moving.snapshot.map(({x, y, id}) => ({x: x + moving.dx, y: y + moving.dy, id, fromX: x, fromY: y})).filter(inside)};
  }
  /** Takes the selection away. */
  clear() {
    this.selection = null;
    if (this.tools['polygon-select']) this.tools['polygon-select'].cancel();
    this.redraw();
  }
}
