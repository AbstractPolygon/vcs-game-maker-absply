// Steps for cdp2c.cjs: a right click on a second console map's cell picks its tile, and the open Tiles section's row of tiles scrolls
// to show it (components/Background7800Editor.vue, scrollToTileCard). The row is made short (ROW px high, 200 by default) so it
// scrolls; before each pick it is scrolled to the other end. For CELLS points across the first map (where the pointer reaches it, not
// under the toolbar and Tiles section pinned over it): the tile picked (the card selected), where its card is in the row, and the
// page's scroll before and after (it should not move). Then the same with Tiles folded.
// usage (from tests/browser): VCSGM_PATH=C:/.../bandtiles_7800.vcsgm [ROW=200] [CELLS=8] STEPS=./tilescroll.cjs node cdp2c.cjs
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
  await evaluate('location.hash = \'#/background\'');
  await sleep(4000);
  const rowHeight = Number(process.env.ROW || 200);
  const cellCount = Number(process.env.CELLS || 8);
  const ROW = 'document.querySelector(\'.v-main .tiles-section .tiles-row\')';
  await evaluate(`(() => { const s = document.createElement('style'); s.textContent = '.v-main .tiles-section .tiles-row { max-height: ${rowHeight}px !important; }';
    document.head.appendChild(s); })()`);
  await sleep(500);
  console.log('row', await evaluate(`(() => { const r = ${ROW}; return r ? r.clientHeight + ' of ' + r.scrollHeight + ', cards ' + r.querySelectorAll('.tile-card').length : 'none'; })()`));
  // The first map's canvas, scrolled to the bottom of the window (below the toolbar and the Tiles section pinned at the top).
  const map = JSON.parse(await evaluate(`(() => { const c = document.querySelector('.v-main .tile-map-canvas'); if (!c) return 'null';
    c.scrollIntoView({block: 'end'}); const b = c.getBoundingClientRect(); return JSON.stringify({width: b.width, height: b.height}); })()`));
  if (!map) {
    console.log('no map');
    return;
  }
  await sleep(500);
  console.log('map', Math.round(map.width), 'x', Math.round(map.height), 'px');
  const rightClick = async (x, y) => {
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'right', buttons: 2, clickCount: 1});
    await sleep(60);
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button: 'right', buttons: 0, clickCount: 1});
    await sleep(600);
  };
  const state = () => evaluate(`(() => { const r = ${ROW}; if (!r) return 'row folded';
    const card = r.querySelector('.tile-card.tile-card-selected'); if (!card) return 'none selected';
    const rb = r.getBoundingClientRect(); const cb = card.getBoundingClientRect();
    const shown = cb.top >= rb.top - 0.5 && (cb.bottom <= rb.bottom + 0.5 || cb.top <= rb.top + 4);
    return 'tile ' + card.getAttribute('data-tile-id') + ', shown ' + shown + ' (row scroll ' + Math.round(r.scrollTop) + ', card ' +
      Math.round(cb.top - rb.top) + '..' + Math.round(cb.bottom - rb.top) + ' of ' + Math.round(rb.height) + ')'; })()`);
  // How far the page is scrolled: the window and every box around the map that scrolls.
  const pageScroll = () => evaluate(`(() => { let e = document.querySelector('.v-main .tile-map-canvas'); let s = window.scrollY;
    for (; e; e = e.parentElement) s += e.scrollTop || 0; return Math.round(s); })()`);
  // A point of the map the pointer reaches in column i of n (a different height for each): null if none. (Only the part of the map
  // its frame shows: a map wider than the screen is clipped.)
  const mapPoint = (i, n) => evaluate(`(() => { const c = document.querySelector('.v-main .tile-map-canvas'); const b = c.getBoundingClientRect();
    const right = Math.min(b.right, c.closest('.tile-map-canvas-wrap').getBoundingClientRect().right);
    const x = b.left + ((${i} + 0.5) / ${n}) * (right - b.left); const ys = [];
    for (let y = Math.max(0, b.top + 2); y < Math.min(innerHeight, b.bottom - 2); y += 4) if (document.elementFromPoint(x, y) === c) ys.push(y);
    return ys.length ? JSON.stringify({x, y: ys[Math.floor(ys.length * (0.2 + 0.3 * (${i} % 3)))] || ys[0]}) : 'null'; })()`);
  const leftClick = async (x, y) => {
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1});
    await sleep(60);
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1});
    await sleep(400);
  };
  // TILES tiles in the set (blank ones added), then each point painted with a different one (its card clicked, then the map), so the
  // picks below find different tiles: the first ones and the last.
  const tileCount = Number(process.env.TILES || 10);
  for (let k = 0; k < 20 && Number(await evaluate(`${ROW}.querySelectorAll('.tile-card').length`)) < tileCount + 1; k++) {
    await evaluate('[...document.querySelectorAll(\'.v-main button\')].find((b) => b.title === \'Add a tile to this tile set\').click()');
    await sleep(500);
  }
  const ids = JSON.parse(await evaluate(`JSON.stringify([...${ROW}.querySelectorAll('.tile-card')].map((c) => c.getAttribute('data-tile-id')).filter((id) => id !== '0'))`));
  console.log('tiles', ids.join(' '), '| row', await evaluate(`${ROW}.clientHeight + ' of ' + ${ROW}.scrollHeight`));
  const painted = [];
  for (let i = 0; i < cellCount; i++) {
    const at = JSON.parse(await mapPoint(i, cellCount));
    if (!at) continue;
    const id = ids[i % 2 === 0 ? Math.floor(i / 2) % ids.length : ids.length - 1 - (Math.floor(i / 2) % ids.length)];
    await evaluate(`${ROW}.querySelector('[data-tile-id="${id}"]').click()`);
    await sleep(300);
    await leftClick(at.x, at.y);
    painted.push(id);
  }
  console.log('painted', painted.join(' '));
  const pickAll = async (label) => {
    for (let i = 0; i < cellCount; i++) {
      const at = JSON.parse(await mapPoint(i, cellCount));
      if (!at) {
        console.log(label, i, '| the map is covered here');
        continue;
      }
      // (The row scrolled to the other end first: the bottom for even picks, the top for odd ones.)
      await evaluate(`(() => { const r = ${ROW}; if (r) r.scrollTop = ${i % 2 === 0 ? 'r.scrollHeight' : '0'}; })()`);
      await sleep(100);
      const before = await pageScroll();
      await rightClick(at.x, at.y);
      const after = await pageScroll();
      console.log(label, i, '|', await state(), '| page', before, '->', after);
    }
  };
  await pickAll('open  ');
  // Folded: the pick still selects (no row to scroll).
  await evaluate('document.querySelector(\'.v-main .tiles-section .option-section-header\').click()');
  await sleep(800);
  console.log('folded', await evaluate(`!${ROW}`));
  await pickAll('folded');
};
