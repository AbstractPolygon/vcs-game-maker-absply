// Steps for cdp2c.cjs: colors a background sets apart from the project's, on the second console's Playfield tab (asked 2026-12-20: "tiles
// still aren't updating with colors set in palette"; a background kept colors left from the old full copy). bg_7800.vcsgm
// (tests/projects/mkbg7800.cjs: tile 3 stripes of colors 3 and 1 in palette 5). Background 1 is given colors of P5C1, P5C3 and P2C2 apart from
// the project's in the storage; with its card selected the palette cards must show 3 dots, Ctrl+click on P5C3 leaves 2 (and opens no picker) and the tile's color 3 the
// project's, the card's Use project colors button leaves none and no palettes7800 on the background; Undo puts the 2 back.
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./paldots7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  let failed = 0;
  const ok = (name, pass, detail) => {
    if (!pass) failed++;
    console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  };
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
  // (Background 1's colors: P2C2 $C6, P5C1 $36, P5C3 $86; the others the project's.)
  await evaluate(`(() => { const key = 'vcs-game-maker.backgrounds'; const b = JSON.parse(localStorage.getItem(key));
    const p = Array.from({length: 8}, () => [null, null, null]); p[2][1] = 0xC6; p[5][0] = 0x36; p[5][2] = 0x86;
    b.backgrounds[0].palettes7800 = p; localStorage.setItem(key, JSON.stringify(b)); location.hash = '#/background'; location.reload(); })()`);
  for (let i = 0; i < 30; i++) {
    await sleep(1000); if (await evaluate(`!!document.querySelector('.tile-map-canvas')`)) break;
  }
  await sleep(1500);
  const editorVm = `[...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.$options.name === 'Background7800Editor')`;
  const dots = `document.querySelectorAll('.graphic-editor-toolbar .palette-7800-color-set').length`;
  const stored = `JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[0].palettes7800 || null)`;
  ok('no dots unselected', await evaluate(dots) === 0, await evaluate(dots));
  await evaluate(`[...document.querySelectorAll('.background-card')][0].click()`);
  await sleep(800);
  ok('3 dots selected', await evaluate(dots) === 3, await evaluate(dots));
  const resetShown = `!!document.querySelector('.background-card .mdi-palette-outline')`;
  ok('reset button shown', await evaluate(resetShown), '');
  // (Ctrl+click on P5C3, the main row's sixth card, third color, on the swatch in it; asked 2026-12-20 instead of a right click: the color
  // goes back to the project's and the swatch's picker does not open.)
  const swatch = `[...document.querySelector('.graphic-editor-toolbar .palettes-7800-row').querySelectorAll('.palette-7800')][5]
    .querySelectorAll('.palette-7800-color')[2]`;
  const menus = `document.querySelectorAll('.menuable__content__active').length`;
  const pickerBefore = await evaluate(menus);
  await evaluate(`(() => { const inner = ${swatch}.querySelector('button, .color-swatch, div') || ${swatch};
    inner.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, ctrlKey: true})); })()`);
  await sleep(800);
  ok('2 dots after Ctrl+click', await evaluate(dots) === 2, `${await evaluate(dots)} ${await evaluate(stored)}`);
  ok('no picker on Ctrl+click', (await evaluate(menus)) === pickerBefore, `${pickerBefore} -> ${await evaluate(menus)}`);
  // (A plain click on another marked color opens the picker and keeps the dot.)
  const other = `[...document.querySelector('.graphic-editor-toolbar .palettes-7800-row').querySelectorAll('.palette-7800-color-set')][0]`;
  await evaluate(`(() => { const inner = ${other}.querySelector('button, .color-swatch, div') || ${other};
    inner.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true})); })()`);
  await sleep(800);
  ok('plain click keeps the dot and opens the picker', (await evaluate(dots)) === 2 && (await evaluate(menus)) > pickerBefore,
    `${await evaluate(dots)} ${await evaluate(menus)}`);
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', keyCode: 27, bubbles: true}))`);
  await sleep(500);
  const tile3 = await evaluate(`(() => { const vm = ${editorVm}; return vm.indexColors(vm.tiles[2]).join(' '); })()`);
  console.log('tile 3 colors (P5C3 the project\'s again)', tile3);
  await evaluate(`document.querySelector('.background-card .mdi-palette-outline').closest('button').click()`);
  await sleep(800);
  ok('no dots after reset', await evaluate(dots) === 0, await evaluate(dots));
  ok('stored cleared', await evaluate(stored) === 'null', await evaluate(stored));
  ok('reset button hidden', !(await evaluate(resetShown)), '');
  await evaluate(`[...document.querySelectorAll('button')].find((b) => /undo/i.test(b.title || '')).click()`);
  await sleep(800);
  ok('undo puts 2 back', await evaluate(dots) === 2, `${await evaluate(dots)} ${await evaluate(stored)}`);
  console.log(failed ? `${failed} FAILED` : 'ALL PASS');
};
