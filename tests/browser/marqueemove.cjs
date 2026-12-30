// Steps for cdp2c.cjs: pixels selected with the Marquee and moved (TAB, the Sprites tab by default: the first frame's editor). With
// real mouse events: a 3 by 3 block drawn with the Pencil at cell (1, 1), the Marquee dragged around it, then (MODE=move, the default)
// the Move tool picked and the block dragged 3 cells down and 2 across, or (MODE=marquee) dragged with the Marquee still picked. The
// frame's pixels (the editor's getPixels) printed after each step, as rows of # and . for the top 10 rows. REBUILD=1: the editor built
// again with the Pencil picked, then the Marquee dragged over cells that are off, and the canvas cells the drag changed printed (none).
// usage (from tests/browser): [VCSGM_PATH=C:/.../x.vcsgm] [TAB=player] [MODE=move|marquee] [PICK=n [CLICK=1]] [REBUILD=1] STEPS=./marqueemove.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1600, height: 900, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate('[...document.querySelectorAll(\'button\')].some((b) => /update rom|rom up to date/i.test(b.textContent))')) break;
  }
  await sleep(2000);
  if (process.env.VCSGM_PATH) {
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
    await sleep(4000);
  }
  await evaluate(`location.hash = '#/${process.env.TAB || 'player'}'`);
  await sleep(4000);
  // FRAME=n: the editor of frame n (from 1), frames added to the first card until it has n.
  const frameNumber = Number(process.env.FRAME || 1);
  const CANVAS = `document.querySelectorAll('.v-main canvas.editor-canvas')[${frameNumber - 1}]`;
  // (A folded card opened first.)
  if (!(await evaluate(`!!${CANVAS}`))) {
    await evaluate('(() => { const b = document.querySelector(\'.v-main .card-collapse-btn\'); if (b) b.click(); })()');
    await sleep(1500);
  }
  // The PixelEditor around the first canvas (the first Vue component up from it with getPixels).
  const EDITOR = `(() => { for (let e = ${CANVAS}; e; e = e.parentElement) { for (let vm = e.__vue__; vm; vm = vm.$parent) if (vm.getPixels) return vm; } return null; })()`;
  for (let k = 0; k < 10 && Number(await evaluate('document.querySelectorAll(\'.v-main canvas.editor-canvas\').length')) < frameNumber; k++) {
    await evaluate('(() => { const b = document.querySelector(\'.v-main .add-frame-list-item button\'); if (b) b.click(); })()');
    await sleep(800);
  }
  const size = JSON.parse(await evaluate(`(() => { const c = ${CANVAS}; if (!c) return 'null'; c.scrollIntoView({block: 'center'}); const ed = ${EDITOR};
    const p = ed.getPixels(); return JSON.stringify({rows: p.length, cols: (p[0] || []).length}); })()`));
  if (!size) {
    console.log('no editor');
    return;
  }
  await sleep(500);
  const box = JSON.parse(await evaluate(`JSON.stringify(${CANVAS}.getBoundingClientRect())`));
  console.log('editor', size.cols, 'x', size.rows, 'cells,', Math.round(box.width), 'x', Math.round(box.height), 'px');
  const at = (x, y) => ({x: box.left + ((x + 0.5) / size.cols) * box.width, y: box.top + ((y + 0.5) / size.rows) * box.height});
  const mouse = (type, p, buttons) => send('Input.dispatchMouseEvent', {type, x: p.x, y: p.y, button: 'left', buttons, clickCount: 1});
  const drag = async (from, to) => {
    await mouse('mouseMoved', at(...from), 0);
    await mouse('mousePressed', at(...from), 1);
    for (let k = 1; k <= 6; k++) {
      await mouse('mouseMoved', at(from[0] + ((to[0] - from[0]) * k) / 6, from[1] + ((to[1] - from[1]) * k) / 6), 1);
      await sleep(30);
    }
    await mouse('mouseReleased', at(...to), 0);
    await sleep(400);
  };
  const tool = async (value) => {
    console.log('tool', value, await evaluate(`(() => { const b = document.querySelector('.v-main button[value="${value}"]'); if (!b) return 'no button';
      if (b.disabled) return 'disabled'; b.click(); return 'picked'; })()`));
    await sleep(300);
  };
  const show = async (label) => {
    const rows = JSON.parse(await evaluate(`JSON.stringify(${EDITOR}.getPixels().slice(0, 10).map((r) => r.slice(0, 10).map((v) => (v ? '#' : '.')).join('')))`));
    const sel = await evaluate(`(() => { const ed = ${EDITOR}; return ed.selection ? ed.selection.size : 0; })()`);
    console.log(label, '| selected', sel);
    rows.forEach((row) => console.log('   ', row));
  };
  // A clear start: the first 10 by 10 cells off.
  await evaluate(`(() => { const ed = ${EDITOR}; const p = ed.getPixels().map((r, y) => r.map((v, x) => (x < 10 && y < 10 ? 0 : v))); ed.setPixels(p, false); })()`);
  await tool('pencil');
  for (let y = 1; y <= 3; y++) await drag([1, y], [3, y]);
  await show('drawn');
  // (REBUILD=1: the canvas's editor built again while the Pencil is picked, as a height change or a pasted frame does, then the Marquee
  // dragged over cells that are off: no cell may come on, in the data or on the canvas.)
  if (process.env.REBUILD) {
    console.log('rebuilt', await evaluate(`(() => { const ed = ${EDITOR}; ed.initEditor(ed.editor.height, ed.getPixels()); return 'yes'; })()`));
    await sleep(300);
    await tool('rect-select');
    // (The canvas read before and after: a cell whose color changed is shown as #.)
    const snap = `(() => { const c = ${CANVAS}; return JSON.stringify(Array.from(c.getContext('2d').getImageData(0, 0, c.width, Math.min(c.height, 10)).data)); })()`;
    const before = JSON.parse(await evaluate(snap));
    await drag([4, 4], [6, 6]);
    await show('marquee over empty cells');
    const after = JSON.parse(await evaluate(snap));
    console.log('canvas cells changed by the drag');
    for (let y = 0; y < Math.min(size.rows, 10); y++) {
      let row = '';
      for (let x = 0; x < Math.min(size.cols, 10); x++) {
        const i = (y * size.cols + x) * 4;
        row += [0, 1, 2, 3].some((k) => before[i + k] !== after[i + k]) ? '#' : '.';
      }
      console.log('   ', row);
    }
    return;
  }
  await tool('rect-select');
  // (PICK=n: the draw color n picked first, as the second console's palettes in the toolbar pick it: the Sprites tab's drawValue7800.)
  // (CLICK=1: by a real click on the toolbar's Draw color n instead.)
  if (process.env.PICK && process.env.CLICK) {
    const spot = JSON.parse(await evaluate(`(() => { const d = document.querySelectorAll('.v-main .draw-value-7800')[${Number(process.env.PICK) - 1}];
      if (!d) return 'null'; d.scrollIntoView({block: 'center'}); const r = d.getBoundingClientRect(); return JSON.stringify({x: r.left + r.width / 2, y: r.top + r.height / 2}); })()`));
    console.log('click draw color', spot ? 'found' : 'none');
    if (spot) {
      await mouse('mouseMoved', spot, 0);
      await mouse('mousePressed', spot, 1);
      await mouse('mouseReleased', spot, 0);
      await sleep(500);
      await evaluate(`${CANVAS}.scrollIntoView({block: 'center'})`);
      await sleep(300);
      const again = JSON.parse(await evaluate(`JSON.stringify(${CANVAS}.getBoundingClientRect())`));
      Object.assign(box, {left: again.left, top: again.top});
    }
    console.log('tool now', await evaluate(`${EDITOR}.toggledTool`));
  } else if (process.env.PICK) {
    console.log('pick', await evaluate(`(() => { for (let e = ${CANVAS}; e; e = e.parentElement) { for (let vm = e.__vue__; vm; vm = vm.$parent) {
      if ('drawValue7800' in vm) { vm.drawValue7800 = ${Number(process.env.PICK)}; return 'set ' + vm.drawValue7800; } } } return 'none'; })()`));
    await sleep(500);
  }
  await drag([0, 0], [4, 4]);
  await show('marquee');
  if ((process.env.MODE || 'move') === 'move') await tool('move');
  await drag([2, 2], [4, 5]);
  await show('moved');
};
