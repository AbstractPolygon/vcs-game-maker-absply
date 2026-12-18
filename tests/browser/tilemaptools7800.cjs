// Steps for cdp2c.cjs: the Fill, Line, Rectangle and Oval tools on the first map of the second console's Playfield tab, with real mouse
// events: a clear map first, then a Line (Shift held: a 45 degree line), a Rectangle and an Oval dragged with the tile selected, a Fill
// inside the Rectangle with another tile, and a key press (G) to pick a tool with no tile canvas active. Prints the map after each (one
// character a cell: . for none, else the tile's id) and the Undo of the Fill; then the Rectangle's cells selected (Rectangle select)
// and moved with the Move tool, and its Undo.
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./tilemaptools7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  // (A tall window: the Tiles section pinned under the toolbar leaves the map room below it.)
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 2000, deviceScaleFactor: 1, mobile: false});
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
    await sleep(1000); if (await evaluate(`!!document.querySelector('.tile-map-canvas')`)) break;
  }
  await sleep(1500);
  const map = async (label) => {
    const rows = JSON.parse(await evaluate(`(() => { const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
      const m = b.backgrounds[0].map7800; return JSON.stringify(m.cells.slice(0, 12).map((row) => row.slice(0, 20).map((id) => id ? String(id).slice(-1) : '.').join(''))); })()`));
    console.log(label);
    rows.forEach((row) => console.log('  ' + row));
  };
  // (The middle of a cell of the first map, in the page.)
  const cellPoint = async (x, y) => JSON.parse(await evaluate(`(() => { const c = document.querySelector('.tile-map-canvas');
    c.scrollIntoView({block: 'end'}); const r = c.getBoundingClientRect(); const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[0].map7800;
    return JSON.stringify([r.x + (${x} + 0.5) * r.width / b.width, r.y + (${y} + 0.5) * r.height / b.height]); })()`));
  const mouse = (type, [x, y], modifiers = 0) => send('Input.dispatchMouseEvent', {type, x, y, button: 'left', clickCount: 1,
    buttons: type === 'mouseReleased' ? 0 : 1, modifiers});
  const key = async (k, down) => send('Input.dispatchKeyEvent', {type: down ? 'keyDown' : 'keyUp', key: k, code: k === 'Shift' ? 'ShiftLeft' : 'Key' + k.toUpperCase(),
    windowsVirtualKeyCode: k === 'Shift' ? 16 : k.toUpperCase().charCodeAt(0), modifiers: k === 'Shift' && down ? 8 : 0});
  const drag = async (from, to, shift) => {
    const a = await cellPoint(...from);
    const b = await cellPoint(...to);
    if (shift) await key('Shift', true);
    await mouse('mouseMoved', a);
    await mouse('mousePressed', a, shift ? 8 : 0);
    for (let i = 1; i <= 6; i++) await mouse('mouseMoved', [a[0] + (b[0] - a[0]) * i / 6, a[1] + (b[1] - a[1]) * i / 6], shift ? 8 : 0);
    await mouse('mouseReleased', b, shift ? 8 : 0);
    if (shift) await key('Shift', false);
    await sleep(500);
  };
  const tool = (title) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('${title}'));
    if (!b) return 'none'; b.click(); return b.disabled ? 'disabled' : 'ok'; })()`);
  // (A clear map: the Clear button's change, done in the storage as a click on it would; then the page is read again.)
  await evaluate(`(() => { const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')); const m = b.backgrounds[0].map7800;
    m.cells = m.cells.map((row) => row.map(() => 0)); localStorage.setItem('vcs-game-maker.backgrounds', JSON.stringify(b)); })()`);
  await send('Page.reload', {});
  for (let i = 0; i < 30; i++) {
    await sleep(1000); if (await evaluate(`!!document.querySelector('.tile-map-canvas')`)) break;
  }
  await sleep(1500);
  const tiles = JSON.parse(await evaluate(`JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).tiles7800.map((t) => t.id))`));
  console.log('tiles', tiles.join(','));
  await map('cleared');
  console.log('line', await tool('Line (L)'));
  // (The map's tool and brush, from its component.)
  if (process.env.DEBUG) {
    console.log('map props', await evaluate(`(() => { const v = document.querySelector('.tile-map-canvas').parentElement.__vue__;
      return JSON.stringify({tool: v.tool, brush: v.brush}); })()`));
  }
  await drag([0, 0], [6, 4], true);
  await map('after line (Shift)');
  if (process.env.DEBUG) {
    console.log('map in page', await evaluate(`(() => { const v = document.querySelector('.tile-map-canvas').parentElement.__vue__;
      return JSON.stringify(v.map.cells.slice(0, 5).map((r) => r.slice(0, 8).join(''))); })()`));
    const a = await cellPoint(1, 1);
    console.log('under', a, await evaluate(`(() => { const e = document.elementFromPoint(${a[0]}, ${a[1]}); return e.tagName + '.' + e.className; })()`));
  }
  console.log('rectangle', await tool('Rectangle (R'));
  await drag([8, 1], [14, 6]);
  await map('after rectangle');
  console.log('oval', await tool('Oval (O'));
  await drag([0, 6], [6, 11]);
  await map('after oval');
  // (Another tile for the Fill: its card clicked.)
  await evaluate(`(() => { const cards = [...document.querySelectorAll('.tile-card')]; (cards[2] || cards[1]).click(); })()`);
  await sleep(300);
  // (With a tile's canvas active the toolbar has an editor; the Fill is picked by its key with the map's tools.)
  await evaluate(`document.activeElement && document.activeElement.blur()`);
  await key('g', true);
  await key('g', false);
  await sleep(300);
  console.log('tool after G', await evaluate(`[...document.querySelectorAll('button.v-btn--active')].map((b) => b.getAttribute('title')).filter(Boolean).join(' | ')`));
  console.log('fill', await tool('Fill (G)'));
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('Fill (G)'));
    if (!b.classList.contains('v-btn--active')) b.click(); })()`);
  await sleep(300);
  const p = await cellPoint(11, 3);
  await mouse('mouseMoved', p);
  await mouse('mousePressed', p);
  await mouse('mouseReleased', p);
  await sleep(500);
  await map('after fill inside the rectangle');
  await evaluate(`[...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('Undo')).click()`);
  await sleep(500);
  await map('after undo');
  // (The selection tools: the Rectangle's cells selected with the Rectangle select, then moved 2 right and 3 down with the Move tool.)
  console.log('rect select', await tool('Rectangle select (M'));
  await drag([8, 1], [14, 6]);
  console.log('move', await tool('Move (V'));
  await drag([8, 1], [10, 4]);
  await map('after selecting 8,1 to 14,6 and moving it by 2,3');
  await evaluate(`[...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('Undo')).click()`);
  await sleep(500);
  await map('after undo of the move');
};
