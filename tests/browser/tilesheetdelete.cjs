// Steps for cdp2c.cjs: deleting tiles in the tile sheet, the Tiles section zoomed below 100% (asked 2026-12-23: "user should be able to
// delete tiles when zoom is below 100%", by the Delete key only). Loads VCSGM_PATH (projects/bg_7800.vcsgm on the second console's
// Playfield tab, or projects/narrow_set_dpc_tiles.vcsgm on the 2600's), the tiles' zoom at 50%, and checks: the sheet has no delete
// button; a click on the first tile selects it and a real Delete key press opens "Delete ...?"; "Yes, delete" takes the tile out (one
// fewer). Prints PASS or FAIL lines.
module.exports = async ({send, evaluate, sleep, APP}) => {
  const ok = (name, good, detail = '') => console.log(`${good ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); localStorage.setItem('vcs-game-maker.zoom.background-7800-tiles', '0.5');
    localStorage.setItem('vcs-game-maker.zoom.background-tiles', '0.5'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1600, deviceScaleFactor: 1, mobile: false});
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
    await sleep(1000);
    if (await evaluate(`!!document.querySelector('.tiles-sheet .tile-card')`)) break;
  }
  await sleep(1500);
  const count = () => evaluate(`(() => { const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    return b.tiles7800 && b.tiles7800.length ? b.tiles7800.length : (b.tileSet ? b.tileSet.tiles.length : 0); })()`);
  const before = await count();
  const buttons = await evaluate(`document.querySelectorAll('.tiles-sheet .delete-icon-btn').length`);
  ok('sheet shown', await evaluate(`!!document.querySelector('.tiles-sheet')`));
  ok('no delete button in the sheet', buttons === 0, `${buttons}`);
  // (The first tile that is not the 7800's Empty one.)
  const at = JSON.parse(await evaluate(`(() => { const c = [...document.querySelectorAll('.tiles-sheet .tile-card')].find((x) => x.dataset.tileId !== '0');
    c.scrollIntoView({block: 'center'}); const r = c.getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })()`));
  // (The Move tool: a click selects the tile and does not draw on it.)
  await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /^Move/.test(x.getAttribute('title') || '')); if (b) b.click(); return 1; })()`);
  await sleep(300);
  const mouse = (type) => send('Input.dispatchMouseEvent', {type, x: at[0], y: at[1], button: 'left', clickCount: 1, buttons: type === 'mouseReleased' ? 0 : 1});
  await mouse('mouseMoved');
  await mouse('mousePressed');
  await mouse('mouseReleased');
  await sleep(600);
  ok('tile selected', await evaluate(`!!document.querySelector('.tiles-sheet .tile-card-selected')`));
  await send('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46});
  await send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46});
  await sleep(800);
  const question = await evaluate(`(() => { const m = document.querySelector('.v-menu__content.menuable__content__active'); return m ? m.innerText.split('\\n')[0] : ''; })()`);
  ok('Delete key asks', /^Delete/.test(question), question);
  await evaluate(`(() => { const m = document.querySelector('.v-menu__content.menuable__content__active'); const y = m && [...m.querySelectorAll('.v-list-item')].find((x) => /Yes, delete/.test(x.textContent));
    if (y) y.click(); return 1; })()`);
  await sleep(1000);
  const after = await count();
  ok('tile deleted', after === before - 1, `${before} -> ${after}`);
};
