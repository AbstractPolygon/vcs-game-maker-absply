// Steps for cdp2c.cjs: the toolbar's Flip buttons on a second console map (asked 2026-12-22; components/Background7800Editor.vue), with real
// mouse and key events, on fliptile_7800.vcsgm (tests/projects/mkfliptile7800.cjs: row 2 has tile 2 as it is at 2, mirrored at 4, flipped at
// 6, both at 8). Tile 2's card, Y (upside down on), a click at 3,4; X (left to right on too), a click at 5,4; a right click on 4,2 (the
// mirrored cell: the buttons take its flips); a right drag over 4,2 to 6,2 (the block: the buttons go off), X, a click at 12,5 (the block
// mirrored: its cells the other way round, each mirrored). Prints the buttons and the cells after each (a cell as its tile with M and F for
// its flips), and what they should be.
// usage (from tests/browser): VCSGM_PATH=C:/.../fliptile_7800.vcsgm STEPS=./brushflip7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1600, height: 1400, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate('[...document.querySelectorAll(\'button\')].some((b) => /update rom|rom up to date/i.test(b.textContent))')) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate('location.hash = \'#/background\'');
  await sleep(4000);
  const MIRROR = 1 << 16;
  const FLIP = 1 << 17;
  const name = (cell) => (cell ? `${cell & 0xffff}${cell & MIRROR ? 'M' : ''}${cell & FLIP ? 'F' : ''}` : '0');
  const cellsOf = async () => JSON.parse(await evaluate(`(() => { const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    return JSON.stringify(b.backgrounds[0].map7800.cells.map((row) => (Array.isArray(row) ? row : String(row).split(',')).map(Number))); })()`));
  // (The middle of a cell on the page; the map scrolled so the pointer reaches it.)
  const cellPoint = async (x, y) => JSON.parse(await evaluate(`(() => { const c = document.querySelector('.v-main .tile-map-canvas');
    c.scrollIntoView({block: 'end'}); const b = c.getBoundingClientRect(); const b2 = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    const m = b2.backgrounds[0].map7800; const px = b.left + (${x} + 0.5) * b.width / m.width; const py = b.top + (${y} + 0.5) * b.height / m.height;
    return JSON.stringify({x: px, y: py, reached: document.elementFromPoint(px, py) === c}); })()`));
  const mouse = async (button, from, to = from) => {
    const a = await cellPoint(...from);
    const z = await cellPoint(...to);
    if (!a.reached || !z.reached) console.log('  (the map is covered at', from, to, ')');
    const buttons = button === 'right' ? 2 : 1;
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: a.x, y: a.y});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x: a.x, y: a.y, button, buttons, clickCount: 1});
    for (let i = 1; i <= 4; i++) {
      await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: a.x + (z.x - a.x) * i / 4, y: a.y + (z.y - a.y) * i / 4, button, buttons});
    }
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x: z.x, y: z.y, button, buttons: 0, clickCount: 1});
    await sleep(500);
  };
  const key = async (k) => {
    await evaluate('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    await send('Input.dispatchKeyEvent', {type: 'keyDown', key: k, code: `Key${k.toUpperCase()}`, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0)});
    await send('Input.dispatchKeyEvent', {type: 'keyUp', key: k, code: `Key${k.toUpperCase()}`, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0)});
    await sleep(300);
  };
  const buttons = () => evaluate(`JSON.stringify(['left to right', 'upside down'].map((what) => { const b = [...document.querySelectorAll('.v-main button')]
    .find((x) => (x.getAttribute('title') || '').startsWith('Flip the') && (x.getAttribute('title') || '').includes(what)); return b ? what + ' ' + (b.classList.contains('v-btn--active') ? 'on' : 'off') : what + ' none'; }))`);
  let wrong = 0;
  const check = async (label, list) => {
    const cells = await cellsOf();
    const got = list.map(([x, y]) => name(cells[y][x]));
    const want = list.map(([, , cell]) => name(cell));
    const same = got.join() === want.join();
    if (!same) wrong += 1;
    console.log(label, '|', await buttons(), '| cells', got.join(' '), same ? '(as they should be)' : `WRONG, want ${want.join(' ')}`);
  };
  console.log('tile 2', await evaluate('(() => { const c = document.querySelector(\'.v-main .tiles-row [data-tile-id="2"]\'); if (!c) return \'none\'; c.click(); return \'ok\'; })()'));
  await sleep(300);
  await key('y');
  await mouse('left', [3, 4]);
  await check('Y, click 3,4', [[3, 4, 2 | FLIP]]);
  await key('x');
  await mouse('left', [5, 4]);
  await check('X, click 5,4', [[3, 4, 2 | FLIP], [5, 4, 2 | MIRROR | FLIP]]);
  await mouse('right', [4, 2]);
  console.log('right click 4,2 |', await buttons(), '| selected', await evaluate('[...document.querySelectorAll(\'.v-main .tiles-row .tile-card-selected\')].map((c) => c.getAttribute(\'data-tile-id\')).join()'));
  await mouse('right', [4, 2], [6, 2]);
  console.log('right drag 4,2 to 6,2 |', await buttons());
  await key('x');
  await mouse('left', [12, 5]);
  await check('X, click 12,5', [[12, 5, 2 | MIRROR | FLIP], [13, 5, 0], [14, 5, 2]]);
  console.log(wrong ? `${wrong} checks wrong` : 'all as they should be');
};
