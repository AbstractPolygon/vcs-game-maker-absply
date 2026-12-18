// Steps for cdp2c.cjs: in the tile sheet of the Playfield tab (the tiles zoomed out to 50%), drags the first tile by its picture to the right
// half of the third (the last of fewer) with real mouse events (the drag taken over by the DevTools protocol), three times: with the Pencil
// (it draws, the order stays), with the Move tool (the tile moves, nothing drawn), and with the Move tool while the picture has pixels
// selected (the order stays). Prints the tiles (id=pixels) after each. Works for both consoles' tabs (the 2600's tileSet, the second
// console's tiles7800).
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./tilesheetdrag.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  // (ZOOM: the tiles' zoom, 0.5 by default; above 100% the tiles are cards with a drag strip, not a sheet. AT: where in the picture the
  // drag starts, a fraction of its height, 0.5 by default.)
  const ZOOM = process.env.ZOOM || '0.5';
  const AT = Number(process.env.AT || 0.5);
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false');
    localStorage.setItem('vcs-game-maker.zoom.background-7800-tiles', '${ZOOM}'); localStorage.setItem('vcs-game-maker.zoom.background-tiles', '${ZOOM}'); }`});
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
    await sleep(1000); if (await evaluate(`document.querySelectorAll('.tile-card canvas').length > 2`)) break;
  }
  await sleep(1500);
  const order = () => evaluate(`(() => { const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    const tiles = b.tiles7800 || (b.tileSet || {}).tiles || [];
    return JSON.stringify(tiles.map((t) => t.id + '=' + (t.pixels || []).map((row) => row.join('')).join('/'))); })()`);
  const cards = `[...document.querySelectorAll('.tile-card')].filter((c) => c.querySelector('canvas'))`;
  // (A drag from the middle of the first tile's picture to the right half of the third card.)
  const drag = async () => {
    const [hx, hy, tx, ty] = JSON.parse(await evaluate(`(() => { const cards = ${cards};
      cards[0].scrollIntoView({block: 'center'}); const a = cards[0].querySelector('canvas').getBoundingClientRect();
      const t = cards[Math.min(2, cards.length - 1)].getBoundingClientRect();
      return JSON.stringify([a.x + a.width / 2, a.y + a.height * ${AT}, t.x + t.width * 0.75, t.y + t.height / 2]); })()`));
    // (What is under the pointer, and the draggable elements it is in.)
    console.log('  under', await evaluate(`(() => { const e = document.elementFromPoint(${hx}, ${hy}); const d = [];
      for (let p = e; p; p = p.parentElement) if (p.draggable || p.getAttribute('draggable') === 'true') d.push(p.className);
      return e.tagName + '.' + e.className + ' draggable in: ' + JSON.stringify(d); })()`));
    await send('Input.setInterceptDrags', {enabled: true});
    global.__dragIntercepted = null;
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: hx, y: hy});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x: hx, y: hy, button: 'left', clickCount: 1, buttons: 1});
    // (A few steps inside the picture first, as a stroke would, then out to the other card.)
    for (let i = 1; i <= 3; i++) await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: hx + i, y: hy, button: 'left', buttons: 1});
    for (let i = 1; i <= 10; i++) {
      await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: hx + (tx - hx) * i / 10, y: hy + (ty - hy) * i / 10, button: 'left', buttons: 1});
    }
    await sleep(300);
    const started = !!global.__dragIntercepted;
    if (started) {
      for (const type of ['dragEnter', 'dragOver', 'drop']) await send('Input.dispatchDragEvent', {type, x: tx, y: ty, data: global.__dragIntercepted});
    }
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x: tx, y: ty, button: 'left', clickCount: 1, buttons: 0});
    await sleep(1000);
    return started;
  };
  console.log('before', await order());
  // (A tile selected first, so the toolbar has an editor: its tools are enabled.)
  await evaluate(`${cards}[1].click()`);
  await sleep(500);
  console.log('pencil drag started', await drag());
  console.log('after pencil', await order());
  console.log('move tool', await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('Move (V')); b.click(); return !b.disabled; })()`));
  await sleep(500);
  console.log('move drag started', await drag());
  console.log('after move', await order());
  // (Every pixel of the first tile selected: the Move tool is for them, no tile moves.)
  await evaluate(`(() => { let editor = ${cards}[0].querySelector('.v-card').__vue__;
    while (editor && !('selection' in editor.$data)) editor = editor.$parent;
    editor.selection = new Set(Array.from({length: editor.width * editor.height}, (_, i) => (i % editor.width) + ',' + Math.floor(i / editor.width))); })()`);
  await sleep(300);
  if (process.env.DEBUG) {
    console.log('debug', await evaluate(`(() => { let v = document.querySelector('.tiles-row .v-card').__vue__; const names = []; while (v && !Object.keys(v.$refs).some((k) => k.startsWith('tileEditor_'))) { names.push(v.$options.name); v = v.$parent; }
      if (!v) return 'no owner ' + names.join(',');
      return JSON.stringify(Object.keys(v.$refs).filter((k) => k.startsWith('tileEditor_')).map((k) => { const e = [].concat(v.$refs[k])[0]; return k + ':' + (e && e.selection ? e.selection.size : 'none'); })); })()`));
  }
  console.log('selected drag started', await drag());
  console.log('after selected', await order());
  // (Back to the Pencil after the Move tool, the selection gone: no drag, the cards not draggable.)
  await evaluate(`(() => { let editor = ${cards}[0].querySelector('.v-card').__vue__;
    while (editor && !('selection' in editor.$data)) editor = editor.$parent; editor.selection = new Set(); })()`);
  console.log('pencil again', await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('Pencil')); b.click(); return !b.disabled; })()`));
  await sleep(500);
  console.log('cards draggable', await evaluate(`${cards}.map((c) => c.getAttribute('draggable')).join(',')`));
  console.log('pencil after move drag started', await drag());
  console.log('after pencil again', await order());
};
