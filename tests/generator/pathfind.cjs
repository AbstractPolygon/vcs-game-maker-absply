// usage: node pathfind.cjs [count] -> the reference path finding (src/utils/pathfind.js) on random grids (count of them, 400 when not
// given, 3 to 40 cells across and down, walls at random): A* and the wave search find a path in the same cases, the wave search with the
// number of steps a breadth-first search of the grid says is the fewest, A* (for each diagonal cost, 2, 3 and 4 halves of a straight step)
// with the least cost a cheapest-first search says, its path costing that, each step one that may be taken; the wave search's steps from
// any cell it labeled get to the target. Prints each grid that does not, then the count.
const P = require('../lib/paths.cjs');
const path = require('path');
const fs = require('fs');
const os = require('os');
const esbuild = require(P.REPO + 'node_modules/esbuild');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pathfind-'));
  const out = path.join(dir, 'pf.cjs');
  await esbuild.build({stdin: {contents: "export * from './src/utils/pathfind.js';", resolveDir: P.REPO, loader: 'js'},
    bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'error'});
  const m = require(out);
  let seed = 12345;
  const rand = (n) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  // The fewest steps from start to target (breadth first, the same step rule), or -1.
  const fewest = (grid, start, target) => {
    if (!grid.passable(start.x, start.y) || !grid.passable(target.x, target.y)) return -1;
    const seen = new Map([[`${start.x},${start.y}`, 0]]);
    let frontier = [[start.x, start.y]];
    while (frontier.length) {
      const after = [];
      for (const [x, y] of frontier) {
        if (x === target.x && y === target.y) return seen.get(`${x},${y}`);
        for (let d = 0; d < 8; d++) {
          const [dx, dy] = m.PATH_DIRECTIONS[d];
          if (seen.has(`${x + dx},${y + dy}`) || !m.canStep(grid, x, y, d)) continue;
          seen.set(`${x + dx},${y + dy}`, seen.get(`${x},${y}`) + 1);
          after.push([x + dx, y + dy]);
        }
      }
      frontier = after;
    }
    return -1;
  };
  // The least cost from start to target (cheapest first, a straight step 2 and a diagonal one `diagonal`), or -1.
  const cheapest = (grid, start, target, diagonal) => {
    if (!grid.passable(start.x, start.y) || !grid.passable(target.x, target.y)) return -1;
    const cost = new Map([[`${start.x},${start.y}`, 0]]);
    const done = new Set();
    for (;;) {
      let best = null;
      cost.forEach((c, k) => {
        if (!done.has(k) && (best === null || c < cost.get(best))) best = k;
      });
      if (best === null) return -1;
      const [x, y] = best.split(',').map(Number);
      if (x === target.x && y === target.y) return cost.get(best);
      done.add(best);
      for (let d = 0; d < 8; d++) {
        const [dx, dy] = m.PATH_DIRECTIONS[d];
        const k = `${x + dx},${y + dy}`;
        const c = cost.get(best) + (dx && dy ? diagonal : 2);
        if (done.has(k) || !m.canStep(grid, x, y, d) || (cost.has(k) && cost.get(k) <= c)) continue;
        cost.set(k, c);
      }
    }
  };
  // (The cost of the cells of a path, as cheapest counts it.)
  const costOf = (cells, diagonal) => cells.slice(1).reduce((sum, [x, y], i) =>
    sum + (x !== cells[i][0] && y !== cells[i][1] ? diagonal : 2), 0);
  const count = Number(process.argv[2]) || 400;
  let bad = 0;
  let found = 0;
  for (let i = 0; i < count; i++) {
    const width = 3 + rand(38);
    const height = 3 + rand(38);
    const density = rand(45);
    const walls = Array.from({length: height}, () => Array.from({length: width}, () => rand(100) < density));
    const grid = {width, height, passable: (x, y) => x >= 0 && y >= 0 && x < width && y < height && !walls[y][x]};
    const start = {x: rand(width), y: rand(height)};
    const target = {x: rand(width), y: rand(height)};
    const best = fewest(grid, start, target);
    const w = m.waveSearch(grid, start, target);
    const problems = [];
    if (w.found !== (best >= 0)) problems.push(`wave found ${w.found}, fewest ${best}`);
    if (best >= 0) {
      found++;
      if (w.length !== best) problems.push(`wave ${w.length} steps, fewest ${best}`);
      if (!m.followPath(grid, start, target, w)) problems.push('wave path broken');
    }
    [2, 3, 4].forEach((diagonal) => {
      const a = m.aStar(grid, start, target, diagonal);
      if (a.found !== (best >= 0)) problems.push(`A* (${diagonal}) found ${a.found}, fewest ${best}`);
      if (best < 0) return;
      const least = cheapest(grid, start, target, diagonal);
      if (a.cost !== least) problems.push(`A* (${diagonal}) cost ${a.cost}, least ${least}`);
      if (diagonal === 2 && a.length !== best) problems.push(`A* (2) ${a.length} steps, fewest ${best}`);
      const cells = m.followPath(grid, start, target, a);
      if (!cells) problems.push(`A* (${diagonal}) path broken`);
      else if (costOf(cells, diagonal) !== a.cost) problems.push(`A* (${diagonal}) path costs ${costOf(cells, diagonal)}, said ${a.cost}`);
    });
    if (problems.length) {
      bad++;
      console.log(`grid ${i} ${width}x${height} start ${start.x},${start.y} target ${target.x},${target.y}: ${problems.join('; ')}`);
    }
  }
  console.log(`${count} grids, ${found} with a path: ${bad ? `${bad} WRONG` : 'all right'}`);
})();
