// Steps for cdp2c.cjs: the drawing tools on a background kept as tiles on the 2600 Playfield tab, with real mouse events: Playfield to
// tiles first, a tile selected, then the Pencil (a click), a Line (Shift held: 45 degrees), a Rectangle, an Oval, a Fill inside the
// Rectangle with another tile, the Eraser (a drag), and the toolbar's Undo; then cells selected (Rectangle select) and moved with the Move tool, and its Undo. Prints the first background's map after each (one character
// a cell: the tile's place in the Tiles section, 0 to 9 then a to z, - for none, ~ for a flipped one).
// usage (from tests/browser): VCSGM_PATH=.../narrow_set_std_tiles.vcsgm STEPS=./tiletools2600.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  // (A tall window: the Tiles section pinned under the toolbar leaves the backgrounds room below it.)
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
    await sleep(1000); if (await evaluate(`!!document.querySelector('.editor-canvas')`)) break;
  }
  await sleep(1500);
  const click = (text) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === '${text}' ||
    (x.getAttribute('title') || '').startsWith('${text}')); if (!b) return 'none'; b.click(); return b.disabled ? 'disabled' : 'ok'; })()`);
  // (A folded background card unfolded.)
  await evaluate(`[...document.querySelectorAll('.background-collapse-btn')].filter((b) => b.getAttribute('title') === 'Expand this background').forEach((b) => b.click())`);
  await sleep(800);
  console.log('playfield to tiles', await click('Playfield to tiles'));
  await sleep(800);
  console.log('make tiles', await evaluate(`(() => { const b = [...document.querySelectorAll('.v-dialog--active button')].find((x) => x.textContent.trim() === 'Make tiles');
    if (!b) return 'none'; b.click(); return 'ok'; })()`));
  await sleep(1500);
  const map = async (label) => {
    const rows = JSON.parse(await evaluate(`(() => { const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
      const order = (b.tileSet.tiles || []).map((t) => t.id); const digit = (n) => n.toString(36);
      const bg = b.backgrounds.find((x) => x.tileMap); if (!bg) return '["no map"]';
      return JSON.stringify(bg.tileMap.slice(0, 12).map((row) => row.map((id) => { const i = order.indexOf(Math.abs(id)); return i < 0 ? '-' : (id < 0 ? '~' : '') + digit(i); }).join(' '))); })()`));
    console.log(label);
    rows.forEach((row) => console.log('  ' + row));
  };
  if (process.env.DEBUG) {
    console.log('debug', await evaluate(`(() => { const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
      const msg = [...document.querySelectorAll('div,p,span')].filter((e) => !e.children.length && /tile numbers|kept as|tiles take/.test(e.textContent)).map((e) => e.textContent.trim().slice(0, 150));
      return JSON.stringify({maps: b.backgrounds.map((x) => !!x.tileMap), tiles: (b.tileSet || {}).tiles && b.tileSet.tiles.length, msg: msg.slice(0, 3),
        dialog: [...document.querySelectorAll('.v-dialog--active')].map((d) => d.textContent.slice(0, 200))}); })()`));
  }
  await map('converted');
  if (process.env.DEBUG) {
    console.log('cards', await evaluate(`JSON.stringify({canvases: document.querySelectorAll('canvas').length, hash: location.hash,
      cards: [...document.querySelectorAll('.v-card')].filter((c) => /background/i.test(c.className)).map((c) => c.className.slice(0, 80) + ':' + c.querySelectorAll('canvas').length)})`));
    console.log('card text', await evaluate(`(() => { const c = document.querySelector('.background-card'); return c.innerText.slice(0, 300) + ' || ' + c.innerHTML.slice(0, 600); })()`));
    console.log('editors', await evaluate(`JSON.stringify([...document.querySelectorAll('canvas.editor-canvas')].map((c) => { let v = c.closest('.v-card') && c.closest('.v-card').__vue__;
      const names = []; for (let i = 0; v && i < 6; i++, v = v.$parent) { names.push(v.$options.name + (v.$props && 'stamp' in v.$props ? ':' + JSON.stringify(v.stamp && Object.keys(v.stamp)) : '')); } return names.join('>'); }))`));
  }
  // (The first background kept as tiles: its canvas, and the middle of a cell of it in the page.)
  // (The canvas whose editor has a stamp with a map: a background kept as tiles.)
  const canvasOf = `[...document.querySelectorAll('canvas.editor-canvas')].find((c) => { let v = c.closest('.v-card') && c.closest('.v-card').__vue__;
    for (let i = 0; v && i < 6; i++, v = v.$parent) if (v.$props && 'stamp' in v.$props) return !!(v.stamp && v.stamp.map); return false; })`;
  const cellPoint = async (x, y) => JSON.parse(await evaluate(`(() => { const c = ${canvasOf}; c.scrollIntoView({block: 'end'});
    const r = c.getBoundingClientRect(); const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    const bg = b.backgrounds.find((x) => x.tileMap); const w = b.tileSet.width || 8; const h = b.tileSet.height;
    return JSON.stringify([r.x + (${x} * w + w / 2) * r.width / 32, r.y + (${y} * h + h / 2) * r.height / bg.pixels.length]); })()`));
  const mouse = (type, [x, y], modifiers = 0) => send('Input.dispatchMouseEvent', {type, x, y, button: 'left', clickCount: 1,
    buttons: type === 'mouseReleased' ? 0 : 1, modifiers});
  const shiftKey = (down) => send('Input.dispatchKeyEvent', {type: down ? 'keyDown' : 'keyUp', key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16,
    modifiers: down ? 8 : 0});
  const drag = async (from, to, shift) => {
    const a = await cellPoint(...from);
    const b = await cellPoint(...to);
    if (shift) await shiftKey(true);
    await mouse('mouseMoved', a);
    await mouse('mousePressed', a, shift ? 8 : 0);
    for (let i = 1; i <= 6; i++) await mouse('mouseMoved', [a[0] + (b[0] - a[0]) * i / 6, a[1] + (b[1] - a[1]) * i / 6], shift ? 8 : 0);
    await mouse('mouseReleased', b, shift ? 8 : 0);
    if (shift) await shiftKey(false);
    await sleep(600);
  };
  // (The second tile of the Tiles section selected: what the tools put.)
  const selectTile = (n) => evaluate(`(() => { const cards = [...document.querySelectorAll('.tile-card')]; if (!cards[${n}]) return 'none'; cards[${n}].click(); return 'ok'; })()`);
  // (A tool picked: its button clicked unless it is on already, a click on it again would turn it off.)
  const tool = (title) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('${title}'));
    if (!b) return 'none'; if (b.disabled) return 'disabled'; if (!b.classList.contains('v-btn--active')) b.click(); return 'ok'; })()`);
  console.log('tile 1', await selectTile(1));
  await sleep(400);
  console.log('pencil', await tool('Pencil (B)'));
  await drag([7, 0], [7, 0]);
  await map('after pencil click at 7,0');
  console.log('line', await tool('Line (L)'));
  await drag([0, 0], [2, 2], true);
  await map('after line (Shift) from 0,0 to 2,2');
  console.log('rectangle', await tool('Rectangle (R'));
  await drag([3, 0], [6, 2]);
  await map('after rectangle 3,0 to 6,2');
  console.log('tile 2', await selectTile(2));
  await sleep(400);
  console.log('fill', await tool('Fill (G)'));
  await drag([4, 1], [4, 1]);
  await map('after fill at 4,1');
  console.log('eraser', await tool('Eraser (E'));
  await drag([3, 2], [6, 2]);
  await map('after eraser drag on row 2 from 3 to 6');
  console.log('undo', await click('Undo'));
  await sleep(600);
  await map('after undo');
  // (The selection tools: the cells 3,0 to 4,1 selected with the Rectangle select, then moved 2 right and 1 down with the Move tool.)
  console.log('rect select', await tool('Rectangle select (M'));
  await drag([3, 0], [4, 1]);
  console.log('move', await tool('Move (V'));
  await drag([3, 0], [5, 1]);
  await map('after selecting 3,0 to 4,1 and moving it by 2,1');
  console.log('undo', await click('Undo'));
  await sleep(600);
  await map('after undo of the move');
};
