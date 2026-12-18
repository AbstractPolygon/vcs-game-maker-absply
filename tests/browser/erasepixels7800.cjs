// Steps for cdp2c.cjs: the Eraser on a tile's pixels on the second console's Playfield tab (asked 2026-12-17: it sometimes drew with the
// palette's first color). Draws a row with the Pencil in each color, then erases it in several ways (the toolbar's Eraser, the E key, after
// another tile was drawn in, after another background card was selected, after a palette color was changed), printing the tile's pixel
// values after each (0 is erased).
// usage (from tests/browser): VCSGM_PATH=.../bgpal_7800.vcsgm STEPS=./erasepixels7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1400, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))`)) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate(`location.hash = '#/background'`);
  for (let i = 0; i < 30; i++) {
    await sleep(1000); if (await evaluate(`!!document.querySelector('.tiles-section canvas.editor-canvas')`)) break;
  }
  await sleep(1500);
  // (Tile n's canvas, scrolled into view, and the middle of its cell x, y in the window.)
  // (One a tile card: a card has more than one canvas, the Empty tile's none.)
  const canvasOf = (n) => `[...document.querySelectorAll('.tiles-section .tile-card')].map((c) => c.querySelector('canvas.editor-canvas')).filter(Boolean)[${n}]`;
  const point = async (n, x, y) => JSON.parse(await evaluate(`(() => { const c = ${canvasOf(n)}; c.scrollIntoView({block: 'center'});
    const v = c.closest('.v-card').__vue__; let e = v; while (e && !e.getPixels) e = e.$parent;
    const r = c.getBoundingClientRect(); const w = e.editor.width; const h = e.editor.height;
    return JSON.stringify([r.x + (${x} + 0.5) * r.width / w, r.y + (${y} + 0.5) * r.height / h]); })()`));
  const pixels = (n) => evaluate(`(() => { const c = ${canvasOf(n)}; let e = c.closest('.v-card').__vue__; while (e && !e.getPixels) e = e.$parent;
    return e.getPixels().slice(0, 2).map((row) => row.join('')).join(' / '); })()`);
  const mouse = (type, [x, y]) => send('Input.dispatchMouseEvent', {type, x, y, button: 'left', clickCount: 1, buttons: type === 'mouseReleased' ? 0 : 1});
  // (A drag along row y of tile n, from x 0 to x 7.)
  const drag = async (n, y) => {
    const a = await point(n, 0, y);
    const b = await point(n, 7, y);
    await mouse('mouseMoved', a);
    await mouse('mousePressed', a);
    for (let i = 1; i <= 8; i++) await mouse('mouseMoved', [a[0] + (b[0] - a[0]) * i / 8, a[1]]);
    await mouse('mouseReleased', b);
    await sleep(500);
  };
  const tool = (title) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('${title}'));
    if (!b) return 'none'; if (!b.classList.contains('v-btn--active')) b.click(); return 'ok'; })()`);
  const drawValue = (v) => evaluate(`(() => { const d = [...document.querySelectorAll('.graphic-editor-toolbar .draw-value-7800')][${v - 1}]; if (!d) return 'none'; d.click(); return 'ok'; })()`);
  const key = async (k, code) => {
    await send('Input.dispatchKeyEvent', {type: 'keyDown', key: k, code, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0), text: k});
    await send('Input.dispatchKeyEvent', {type: 'keyUp', key: k, code, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0)});
    await sleep(300);
  };
  // (Whether two tiles share their pixels' arrays, the rows or the whole: then drawing in one draws in both.)
  const shared = () => evaluate(`(() => { let v = document.querySelector('.background-7800').__vue__; while (v && !v.tiles) v = v.$parent;
    const t = v.tiles; return JSON.stringify(t.map((x, i) => [x.id, t.findIndex((y) => y.pixels === x.pixels), t.findIndex((y) => y.pixels[1] === x.pixels[1])])); })()`);
  console.log('tiles [id, first with the same pixels, first with the same row 1]:', await shared());
  console.log('tiles', await evaluate(`[...document.querySelectorAll('.tiles-section .tile-card')].filter((c) => c.querySelector('canvas.editor-canvas')).length`), 'start', await pixels(0));
  if (process.env.TRACE) {
    await evaluate(`(() => { window.__toolLog = []; [...document.querySelectorAll('.tiles-section .tile-card')].map((c) => c.querySelector('canvas.editor-canvas')).filter(Boolean).forEach((c, n) => {
      let e = c.closest('.v-card').__vue__; while (e && !e.getPixels) e = e.$parent; const ed = e.editor; let tool = ed.tool;
      Object.defineProperty(ed, 'tool', {configurable: true, get: () => tool, set: (t) => { tool = t;
        window.__toolLog.push(e.toggledTool + ' | tile ' + n + ' <- ' + (t === e.eraser ? 'eraser' : t === e.pencil ? 'pencil' : t && t.constructor.name) + ' ' + new Error().stack.split('\\n').slice(2, 4).map((l) => l.trim().replace(/webpack-internal:\\/\\/\\/|\\?[a-f0-9]{8}/g, '')).join(' | ')); } }); }); })()`);
  }
  for (const value of [1, 2, 3]) {
    console.log(`pencil, color ${value}`, await tool('Pencil (B)'), await drawValue(value));
    await drag(0, 0);
    console.log('  drawn:  ', await pixels(0));
    console.log('  eraser (toolbar)', await tool('Eraser (E'));
    await drag(0, 0);
    console.log('  erased: ', await pixels(0));
  }
  // (The E key, with the tile's editor the last one used.)
  await tool('Pencil (B)');
  await drawValue(2);
  await drag(0, 0);
  await key('e', 'KeyE');
  await drag(0, 0);
  console.log('E key:', await pixels(0));
  // (Another tile drawn in, then back to tile 0 with the Eraser still on.)
  await tool('Pencil (B)');
  await drag(0, 0);
  await drag(1, 1);
  console.log('  tile 1 before the eraser:', await pixels(1));
  await tool('Eraser (E');
  const tools = () => evaluate(`JSON.stringify([...document.querySelectorAll('.tiles-section .tile-card')].map((c) => c.querySelector('canvas.editor-canvas')).filter(Boolean).map((c) => {
    let e = c.closest('.v-card').__vue__; while (e && !e.getPixels) e = e.$parent;
    const t = e.editor.tool; return e.toggledTool + ':' + (t === e.eraser ? 'eraser' : t === e.pencil ? 'pencil' : t && t.constructor.name) + ':' + (t && t.color); }))`);
  console.log('  tools after the Eraser click:', await tools());
  await drag(0, 0);
  console.log('  tools after the drag:', await tools());
  if (process.env.TRACE) console.log(await evaluate(`window.__toolLog.join('\\n')`));
  if (process.env.TRACE) {
    console.log(await evaluate(`JSON.stringify([...document.querySelectorAll('.tiles-section .tile-card')].map((c) => c.querySelector('canvas.editor-canvas')).filter(Boolean).map((c) => {
      let e = c.closest('.v-card').__vue__; while (e && !e.getPixels) e = e.$parent;
      const w = e._watchers.find((x) => x.expression === 'toggledTool'); const cw = e._computedWatchers.toggledTool;
      return {destroyed: e._isDestroyed, uid: e._uid, watcher: !!w, active: w && w.active, value: w && w.value, deps: w && w.deps.length, computedDeps: cw.deps.length, dirty: cw.dirty, lazyValue: cw.value}; }))`));
  }
  console.log('eraser after drawing in tile 1:', await pixels(0), ' tile 1:', await pixels(1));
  // (Another background's card selected: its palettes give the tiles other colors.)
  await tool('Pencil (B)');
  await drag(0, 0);
  await evaluate(`[...document.querySelectorAll('.background-card')][1].click()`);
  await sleep(800);
  await tool('Eraser (E');
  await drag(0, 0);
  console.log('eraser after selecting background 2:', await pixels(0));
  await evaluate(`[...document.querySelectorAll('.background-card')][0].click()`);
  await sleep(800);
  await tool('Pencil (B)');
  await drag(0, 0);
  await evaluate(`[...document.querySelectorAll('.background-card')][1].click()`);
  await sleep(800);
  await evaluate(`[...document.querySelectorAll('.background-card')][0].click()`);
  await sleep(800);
  await tool('Eraser (E');
  await drag(0, 0);
  console.log('eraser after selecting background 2 and back:', await pixels(0));
  console.log('tiles at the end:', await shared());
};
