// Steps for cdp2c.cjs: the Flip buttons on a background kept as tiles on the 2600 Playfield tab (asked 2026-12-22), with real mouse events:
// Playfield to tiles, the tile of the Tiles section that is the same no way round (the first such, else the second tile) selected, then the
// Pencil at cell 0,0 as it is, the upside down Flip (Y) on at 1,0, the left to right Flip (X) on too at 2,0, the upside down one off at 3,0.
// Prints each cell's tile and flips as kept (background.tileMap, utils/tilemap-edit.js cellParts) and whether the background's pixels there
// are the tile's turned that way, the Flip buttons' state, and the numbers shown on the cells (Show tiles: an arrow for each flip). BUILD=1
// builds the ROM after.
// usage (from tests/browser): VCSGM_PATH=C:/.../narrow_set_dpc_tiles.vcsgm STEPS=./tileflip2600.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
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
  await evaluate(`[...document.querySelectorAll('.background-collapse-btn')].filter((b) => b.getAttribute('title') === 'Expand this background').forEach((b) => b.click())`);
  await sleep(800);
  console.log('playfield to tiles', await click('Playfield to tiles'));
  await sleep(800);
  console.log('make tiles', await evaluate(`(() => { const b = [...document.querySelectorAll('.v-dialog--active button')].find((x) => x.textContent.trim() === 'Make tiles');
    if (!b) return 'none'; b.click(); return 'ok'; })()`));
  await sleep(1500);
  // (The tile to place: the first that is the same no way round.)
  const pick = Number(await evaluate(`(() => { const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    const key = (rows) => JSON.stringify(rows.map((r) => r.map((v) => (v ? 1 : 0))));
    const turns = (rows) => [rows.map((r) => r.slice().reverse()), rows.slice().reverse()];
    const i = b.tileSet.tiles.findIndex((t) => turns(t.pixels).every((r) => key(r) !== key(t.pixels)));
    return String(i < 0 ? 1 : i); })()`));
  console.log('tile placed', pick);
  const canvasOf = `[...document.querySelectorAll('canvas.editor-canvas')].find((c) => { let v = c.closest('.v-card') && c.closest('.v-card').__vue__;
    for (let i = 0; v && i < 6; i++, v = v.$parent) if (v.$props && 'stamp' in v.$props) return !!(v.stamp && v.stamp.map); return false; })`;
  const cellPoint = async (x, y) => JSON.parse(await evaluate(`(() => { const c = ${canvasOf}; c.scrollIntoView({block: 'end'});
    const r = c.getBoundingClientRect(); const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    const bg = b.backgrounds.find((x) => x.tileMap); const w = b.tileSet.width || 8; const h = b.tileSet.height;
    return JSON.stringify([r.x + (${x} * w + w / 2) * r.width / 32, r.y + (${y} * h + h / 2) * r.height / bg.pixels.length]); })()`));
  const mouse = (type, [x, y]) => send('Input.dispatchMouseEvent', {type, x, y, button: 'left', clickCount: 1, buttons: type === 'mouseReleased' ? 0 : 1});
  const clickCell = async (x, y) => {
    const at = await cellPoint(x, y);
    await mouse('mouseMoved', at);
    await mouse('mousePressed', at);
    await mouse('mouseReleased', at);
    await sleep(600);
  };
  const key = async (k) => {
    await send('Input.dispatchKeyEvent', {type: 'keyDown', key: k, code: `Key${k.toUpperCase()}`, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0)});
    await send('Input.dispatchKeyEvent', {type: 'keyUp', key: k, code: `Key${k.toUpperCase()}`, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0)});
    await sleep(300);
  };
  const flips = () => evaluate(`JSON.stringify(['left to right', 'upside down'].map((what) => { const b = [...document.querySelectorAll('button')]
    .find((x) => (x.getAttribute('title') || '').startsWith('Flip the') && (x.getAttribute('title') || '').includes(what)); return b ? what + ':' + (b.classList.contains('v-btn--active') ? 'on' : 'off') : what + ':none'; }))`);
  const tool = (title) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('${title}'));
    if (!b) return 'none'; if (!b.classList.contains('v-btn--active')) b.click(); return 'ok'; })()`);
  console.log('select', await evaluate(`(() => { const cards = [...document.querySelectorAll('.tile-card')]; if (!cards[${pick}]) return 'none'; cards[${pick}].click(); return 'ok'; })()`));
  await sleep(400);
  console.log('pencil', await tool('Pencil (B)'));
  await clickCell(0, 0);
  await key('y');
  console.log('after Y', await flips());
  await clickCell(1, 0);
  await key('x');
  console.log('after X', await flips());
  await clickCell(2, 0);
  await key('y');
  console.log('after Y', await flips());
  await clickCell(3, 0);
  console.log(await evaluate(`(() => { const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    const bg = b.backgrounds.find((x) => x.tileMap); const w = b.tileSet.width || 8; const h = b.tileSet.height;
    const order = b.tileSet.tiles.map((t) => t.id); const FLIP = 1 << 16;
    const lines = [];
    for (let x = 0; x < 4; x++) {
      const cell = bg.tileMap[0][x];
      const id = Math.abs(cell) & (FLIP - 1); const mirror = cell < 0; const flip = !!(Math.abs(cell) & FLIP);
      const tile = b.tileSet.tiles.find((t) => t.id === id);
      let want = tile.pixels.slice(0, h).map((r) => r.slice(0, w).map((v) => (v ? 1 : 0)));
      if (flip) want = want.reverse();
      if (mirror) want = want.map((r) => r.slice().reverse());
      const got = Array.from({length: h}, (_, y) => (bg.pixels[y] || []).slice(x * w, x * w + w).map((v) => (v ? 1 : 0)));
      lines.push('cell ' + x + ': tile ' + order.indexOf(id) + (mirror ? ' mirrored' : '') + (flip ? ' flipped' : '') + ', pixels ' +
        (JSON.stringify(got) === JSON.stringify(want) ? 'as they should be' : 'WRONG ' + JSON.stringify(got) + ' want ' + JSON.stringify(want)));
    }
    return lines.join('\\n'); })()`));
  // (The numbers on the cells, with Show tiles on.)
  const show = await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('Show the playfield tiles'));
    if (b) b.click(); return b ? 'ok' : 'none'; })()`);
  await sleep(800);
  console.log('show tiles', show, await evaluate(`(() => { let v = (${canvasOf}).closest('.v-card').__vue__;
    for (let i = 0; v && i < 8; i++, v = v.$parent) if (v.$props && 'tileGrid' in v.$props) return JSON.stringify(v.tileGrid && v.tileGrid.numbers[0].slice(0, 4));
    return 'no grid'; })()`));
  // (BUILD=1: Update ROM with the cells turned, and how the build went.)
  if (process.env.BUILD) {
    await evaluate(`location.hash = '#/project'`);
    await sleep(2000);
    await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()`);
    let text = '';
    for (let i = 0; i < 400; i++) {
      await sleep(500); text = await evaluate('document.body.innerText'); if (/Build succeeded|Build failed/i.test(text)) break;
    }
    console.log(/Build succeeded/i.test(text) ? 'build succeeded' : /Build failed/i.test(text) ? 'BUILD FAILED' : 'no build result');
  }
};
