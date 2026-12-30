'use strict';

// Path finding for the "around walls" Move to and the Find path blocks (asked 2026-12-28): the reference the consoles' routines are
// tested against (tests/unit/pathfind.cjs). The playfield is a grid of cells, each one a place a sprite can stand (passable: its whole
// box clear of walls). A path goes in 8 directions, numbered as the Fire block's 8: 0 up, 1 up-right, 2 right ... 7 up-left, and a diagonal
// step only goes between two cells that are both passable beside it (no corner of a wall is cut). A* weighs the steps in halves of a
// straight one (asked 2026-12-29): a straight step 2, a diagonal one `diagonal` (2, 3 or 4: the same, 1.5 or 2 times; 3 unless the Set path
// diagonal cost block says), so of equally short paths it takes the one with the fewest bends.
//
// A search goes from the target back to the sprite, so every cell it settles keeps the direction of its next step toward the target: the
// sprite follows these from wherever it is on the way. On the standard 2600 kernel (Superchip RAM: 2 bits a cell) a wave search does it
// (breadth first, Lee's: each cell keeps its distance from the target modulo 3, and a step goes to a neighbor one less: every step one, a
// path of the fewest steps); the others run A* (the guess the cost to the sprite with no wall in the way: a path of the least cost).

export const PATH_DIRECTIONS = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
export const PATH_NONE = 255;

// Whether a step from (x, y) in direction d may be taken: the cell it goes to passable and, for a diagonal, both cells beside the step.
export const canStep = (grid, x, y, d) => {
  const [dx, dy] = PATH_DIRECTIONS[d];
  const nx = x + dx;
  const ny = y + dy;
  if (nx < 0 || ny < 0 || nx >= grid.width || ny >= grid.height || !grid.passable(nx, ny)) return false;
  return !(dx && dy) || (grid.passable(x + dx, y) && grid.passable(x, y + dy));
};

// A* from target to start: {found, length (the steps), cost (in halves of a straight step), next: Map of "x,y" -> direction toward the
// target, expanded: cells taken from the open list}.
export const PATH_DIAGONAL_COST = 3;
// The choices of the Set path diagonal cost block (asked 2026-12-29): a diagonal step's cost in halves of a straight one, and the byte
// the 6502 search keeps for it (_pfdk, see generators/pathfind-6502.js: 0 for the cost without the block, so RAM cleared at the start
// gives it).
export const PATH_DIAGONAL_CHOICES = {SAME: {cost: 2, code: 1}, HALF: {cost: 3, code: 0}, DOUBLE: {cost: 4, code: 2}};
// The choices of the Set path bend cost block (asked 2026-12-29): the straight steps a change of direction costs more (_pfbk; 0 without
// the block). The 6502 search's alone: aStar has no bend cost.
export const PATH_BEND_CHOICES = {NONE: 0, LOW: 1, HIGH: 2};
export const aStar = (grid, start, target, diagonal = PATH_DIAGONAL_COST) => {
  const key = (x, y) => y * grid.width + x;
  const guess = (x, y) => {
    const [across, down] = [Math.abs(x - start.x), Math.abs(y - start.y)];
    return 2 * Math.max(across, down) + (diagonal - 2) * Math.min(across, down);
  };
  const next = new Map();
  if (!grid.passable(target.x, target.y) || !grid.passable(start.x, start.y)) return {found: false, length: 0, cost: 0, next, expanded: 0};
  const g = new Map([[key(target.x, target.y), 0]]);
  const closed = new Set();
  // (The open list: the lowest guess plus steps first, then the most steps, then the first put in.)
  const open = [{x: target.x, y: target.y, g: 0, steps: 0, f: guess(target.x, target.y), order: 0}];
  let order = 1;
  let expanded = 0;
  while (open.length) {
    let best = 0;
    open.forEach((item, i) => {
      const b = open[best];
      if (item.f < b.f || (item.f === b.f && (item.g > b.g || (item.g === b.g && item.order < b.order)))) best = i;
    });
    const cell = open.splice(best, 1)[0];
    const k = key(cell.x, cell.y);
    if (closed.has(k)) continue;
    closed.add(k);
    expanded++;
    if (cell.x === start.x && cell.y === start.y) return {found: true, length: cell.steps, cost: cell.g, next, expanded};
    for (let d = 0; d < 8; d++) {
      if (!canStep(grid, cell.x, cell.y, d)) continue;
      const [dx, dy] = PATH_DIRECTIONS[d];
      const nk = key(cell.x + dx, cell.y + dy);
      const cost = cell.g + (dx && dy ? diagonal : 2);
      if (closed.has(nk) || (g.has(nk) && g.get(nk) <= cost)) continue;
      g.set(nk, cost);
      // (The neighbor's step toward the target is back the way it came.)
      next.set(`${cell.x + dx},${cell.y + dy}`, (d + 4) % 8);
      open.push({x: cell.x + dx, y: cell.y + dy, g: cost, steps: cell.steps + 1, f: cost + guess(cell.x + dx, cell.y + dy), order: order++});
    }
  }
  return {found: false, length: 0, cost: 0, next, expanded};
};

// The wave search from target to start: {found, length, labels: Map "x,y" -> distance % 3 + 1, waves}.
export const waveSearch = (grid, start, target) => {
  const labels = new Map();
  if (!grid.passable(target.x, target.y) || !grid.passable(start.x, start.y)) return {found: false, length: 0, labels, waves: 0};
  labels.set(`${target.x},${target.y}`, 1);
  let frontier = [[target.x, target.y]];
  for (let wave = 0; frontier.length; wave++) {
    if (labels.has(`${start.x},${start.y}`)) return {found: true, length: wave, labels, waves: wave};
    const label = ((wave + 1) % 3) + 1;
    const after = [];
    frontier.forEach(([x, y]) => {
      for (let d = 0; d < 8; d++) {
        const [dx, dy] = PATH_DIRECTIONS[d];
        if (labels.has(`${x + dx},${y + dy}`) || !canStep(grid, x, y, d)) continue;
        labels.set(`${x + dx},${y + dy}`, label);
        after.push([x + dx, y + dy]);
      }
    });
    frontier = after;
  }
  return {found: false, length: 0, labels, waves: 0};
};

// The step a sprite at (x, y), `left` steps from the target, takes after a wave search: the first direction to a neighbor one step nearer.
export const waveStep = (grid, labels, x, y, left) => {
  if (!left) return PATH_NONE;
  const want = ((left - 1) % 3) + 1;
  for (let d = 0; d < 8; d++) {
    const [dx, dy] = PATH_DIRECTIONS[d];
    if (labels.get(`${x + dx},${y + dy}`) === want && canStep(grid, x, y, d)) return d;
  }
  return PATH_NONE;
};

// The cells of a path from start to target by a search's steps (after aStar: its next map; after waveSearch: waveStep), or null when it
// does not get there in `length` steps.
export const followPath = (grid, start, target, result) => {
  const cells = [[start.x, start.y]];
  let [x, y] = [start.x, start.y];
  for (let left = result.length; left > 0; left--) {
    const d = result.next ? result.next.get(`${x},${y}`) : waveStep(grid, result.labels, x, y, left);
    if (d === undefined || d === PATH_NONE || !canStep(grid, x, y, d)) return null;
    x += PATH_DIRECTIONS[d][0];
    y += PATH_DIRECTIONS[d][1];
    cells.push([x, y]);
  }
  return x === target.x && y === target.y ? cells : null;
};
