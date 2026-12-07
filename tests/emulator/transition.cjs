// usage: node transition.cjs rom.bin [frames] -> runs a ROM of tests/projects/mktransition.cjs: Fire (a Playfield transition to Background 2
// scrolling Up), Up held `frames` frames (default 200), then Left (to Background 1 scrolling Down) and Down held as long. Every line of the
// playfield is read as the row it shows (the row's number in binary in columns 1 to 16; Background 2's rows are numbered from 100), and for
// each frame it checks:
//   the parts: Up, the rows of Background 1 above and Background 2's from its row 0 below; Down, Background 1's above, ending with its row at
//   the bottom of its last window, and Background 2's below; each part rows one after another, each row as tall as the others;
//   the end: when only the new background shows (the scroll held goes on after it);
//   the colors: a row has the same playfield color and background color in every frame (the last line of a whole row).
// DUMP=1 prints each frame's rows (row x lines). WAIT: the frames before the first (90; 400 for a PXE ROM, *pxe* in its name).
const fs = require('fs');
const P = require('../lib/paths.cjs');
const Board = require(P.REPO + 'node_modules/6502.ts/lib/machine/stella/Board').default;
const Config = require(P.REPO + 'node_modules/6502.ts/lib/machine/stella/Config').default;
const makeCart = require('../lib/cart.cjs');
(async () => {
  const [, , rom, framesArg] = process.argv;
  const holdFrames = +(framesArg || 200);
  const cart = await makeCart(new Uint8Array(fs.readFileSync(rom)));
  const board = new Board(Config.create({tvMode: 0, enableAudio: false, randomSeed: 1}), cart);
  if (cart.setCpuTimeProvider) cart.setCpuTimeProvider(() => board.getCpuTime());
  const surf = {buf: new Uint32Array(160 * 400), getBuffer() { return this.buf; }, getWidth() { return 160; }, getHeight() { return 400; }};
  const tia = board.getVideoOutput();
  tia.setSurfaceFactory(() => surf);
  const joy = board.getJoystick0();
  let frame = 0; let last = null;
  const frames = [];
  let recording = false;
  tia.newFrame.addHandler((s) => { frame++; last = Uint32Array.from((s || surf).getBuffer()); if (recording) frames.push(last); });
  board.boot();
  const runFrames = (n) => { const end = frame + n; let g = 0; while (frame < end && g++ < 1e8) board.tick(500); };
  const columnX = (c) => 16 + c * 4 + 2;
  // A frame's lines as [row, playfield color, background color] (null: not a line of the playfield): column 0 is on in every row, columns
  // 17 to 30 off but for one.
  const readLines = (buf) => {
    const lines = [];
    for (let y = 0; y < 260; y++) {
      const at = (c) => buf[y * 160 + columnX(c)];
      const on = at(0);
      const counts = new Map();
      for (let c = 17; c <= 30; c++) counts.set(at(c), (counts.get(at(c)) || 0) + 1);
      const [off, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      if (off === on || n < 12) { lines.push(null); continue; }
      let value = 0;
      for (let b = 0; b < 8; b++) if (at(1 + 2 * b) === on && at(2 + 2 * b) === on) value |= 1 << b;
      lines.push([value, on, off]);
    }
    return lines;
  };
  // The rows of a frame from the top: [row, lines].
  const runsOf = (lines) => {
    const runs = [];
    lines.filter(Boolean).forEach(([value]) => {
      const lastRun = runs[runs.length - 1];
      if (lastRun && lastRun[0] === value) lastRun[1]++;
      else runs.push([value, 1]);
    });
    // (A last line alone is left out: with Background 2 the line under the playfield can read as a row.)
    if (runs.length > 2 && runs[runs.length - 1][1] === 1) runs.pop();
    return runs;
  };
  const text = (runs) => runs.map(([v, n]) => `${v}x${n}`).join(' ');
  const colors = new Map();
  const colorProblems = new Set();
  // (The last line of each whole row: the colors of a row can start a few lines late, on DPC+ a thin row, and by how much changes from one
  // frame to the next.) COLORS=1 prints a row's colors the first time they differ.
  let noted = 0;
  const noteColors = (lines) => {
    noted++;
    const shown = lines.filter(Boolean);
    let start = 0;
    for (let i = 1; i <= shown.length; i++) {
      if (i < shown.length && shown[i][0] === shown[start][0]) continue;
      if (start > 0 && i < shown.length && i - start === rowLines) {
        const [value, pf, bk] = shown[i - 1];
        const seen = colors.get(value);
        if (!seen) colors.set(value, [pf, bk]);
        else if (seen[0] !== pf || seen[1] !== bk) {
          if (process.env.COLORS && !colorProblems.has(value)) {
            console.log('row', value, seen.map((c) => c.toString(16)).join('/'), 'then', `${pf.toString(16)}/${bk.toString(16)}`, 'frame', noted);
          }
          colorProblems.add(value);
        }
      }
      start = i;
    }
  };

  runFrames(+(process.env.WAIT || (/pxe/.test(rom) ? 400 : 90)));
  const startRuns = runsOf(readLines(last));
  // (the height of a row: the most common run length)
  const lengths = new Map();
  startRuns.slice(1, -1).forEach(([, n]) => lengths.set(n, (lengths.get(n) || 0) + 1));
  const rowLines = [...lengths.entries()].sort((a, b) => b[1] - a[1])[0][0];
    console.log(rom.replace(/\\/g, '/').split('/').pop(), '| start', text(startRuns.slice(0, 4)), '... |', startRuns.length, 'rows on screen,', rowLines, 'lines a row');

  // Each row after the one before, or the first again (going round the background's rows).
  const next = (v, w) => w === v + 1 || w === (v < 100 ? 0 : 100);
  const check = (runs, up, during = up) => {
    const problems = [];
    const newOnes = runs.filter(([v]) => (up ? v >= 100 : v < 100));
    // (Up: the old rows on top, Down: the new ones; a part may be empty.)
    const firstNew = runs.findIndex(([v]) => (up ? v >= 100 : v < 100));
    const firstOld = runs.findIndex(([v]) => (up ? v < 100 : v >= 100));
    if (up && firstNew >= 0 && runs.slice(firstNew).some(([v]) => v < 100)) problems.push('old rows below the new');
    if (!up && firstOld >= 0 && runs.slice(firstOld).some(([v]) => v < 100)) problems.push('new rows below the old');
    for (let i = 1; i < runs.length; i++) {
      const [a] = runs[i - 1];
      const [b] = runs[i];
      if ((a >= 100) === (b >= 100) && !next(a, b)) problems.push(`${a} then ${b}`);
    }
    runs.slice(1, -1).forEach(([v, n], i) => {
      // (a row cut by the edge between the parts is the one row that can be shorter)
      if (n !== rowLines && n !== rowLines * 2) {
        const neighbours = [runs[i], runs[i + 2]];
        if (!neighbours.some(([w]) => (w >= 100) !== (v >= 100))) problems.push(`row ${v} ${n} lines`);
      }
    });
    if (up && during && newOnes.length && newOnes[0][0] !== 100) problems.push(`new rows start at ${newOnes[0][0]}, not 100`);
    return problems;
  };

  const run = (label, button, up) => {
    frames.length = 0;
    recording = true;
    button.toggle(true);
    runFrames(4);
    button.toggle(false);
    const scroll = up ? joy.getUp() : joy.getDown();
    scroll.toggle(true);
    runFrames(holdFrames);
    scroll.toggle(false);
    runFrames(10);
    recording = false;
    const all = frames.map((buf) => readLines(buf));
    all.forEach(noteColors);
    const runsList = all.map(runsOf);
    const problems = [];
    let ended = -1;
    runsList.forEach((runs, i) => {
      if (process.env.DUMP) console.log(label, i, text(runs));
      // The transition is over when only the new background shows (after it, the scroll held goes on as usual).
      if (ended < 0 && runs.length && runs.every(([v]) => (up ? v >= 100 : v < 100))) ended = i;
      check(runs, up, ended < 0).forEach((p) => problems.push(`frame ${i}: ${p}`));
    });
    const end = runsList[runsList.length - 1];
    const out = [`${label}: ${problems.length ? `${problems.length} problems (${problems.slice(0, 6).join('; ')})` : 'parts right in every frame'}`];
    out.push(ended < 0 ? 'NOT over' : `over at frame ${ended}`);
    out.push(`end ${text(end.slice(0, 3))} ... ${text(end.slice(-2))}`);
    if (!up) out.push(`bottom row ${end[end.length - 1][0]}`);
    return out.join(', ');
  };
  console.log(run('Up', joy.getFire(), true));
  // Down: Background 2 showing, Background 1 comes in from the top.
  console.log(run('Down', joy.getLeft(), false));
  console.log(colorProblems.size ? `colors: rows ${[...colorProblems].slice(0, 10).join(',')} show other colors in some frames` : 'colors: each row the same in every frame');
})();
