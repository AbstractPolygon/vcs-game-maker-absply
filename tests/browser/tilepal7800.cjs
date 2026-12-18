// Steps for cdp2c.cjs: a tile's palette changed on the second console's Playfield tab (bg_7800.vcsgm, tests/projects/mkbg7800.cjs: tile 3
// stripes of colors 3 and 1 in palette 5). Prints, for tile 3, the colors of the palette it has (from the toolbar's palette cards), the
// colors its card's canvases draw and the colors of the first map's canvas; then gives it palette 2 by a click on the toolbar's P2 card
// with tile 3 selected and prints them again; then palette 6 with the card's Palette field, and again.
// Optional: TILE=n (the tile, 3 by default), FORMAT (a tile format put in first), SHEET=0.75 (the tiles zoomed out to the sheet), BGPAL=1
// (background 1 sets its palette 0's color 1 to $96: the tile and its map, with no background selected, both show it, as the build does).
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./tilepal7800.cjs node cdp2c.cjs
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
    await sleep(1000); if (await evaluate(`!!document.querySelector('.tile-map-canvas')`)) break;
  }
  await sleep(1500);
  const n = Number(process.env.TILE || 3);
  const toolbar = `document.querySelector('.graphic-editor-toolbar')`;
  const tileCard = `[...document.querySelectorAll('.tiles-section .tile-card')][${n}]`;
  // (A canvas's colors, the most used first, black left out.)
  const colorsOf = `(c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const m = new Map();
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const k = '#' + [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
      m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => k + ':' + v).join(' '); }`;
  const report = async (label) => {
    console.log(label, await evaluate(`JSON.stringify((() => {
      const vm = [...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.$options.name === 'Background7800Editor');
      const tile = vm.tiles[${n} - 1];
      const card = [...${toolbar}.querySelectorAll('.palettes-7800-row')][0];
      const palette = [...card.querySelectorAll('.palette-7800')][tile.palette7800];
      const swatches = palette ? [...palette.querySelectorAll('.color-swatch-picker-dot')].map((d) => getComputedStyle(d).backgroundColor) : [];
      const colorsOf = ${colorsOf};
      return {selectedBackground: vm.selectedBackground && vm.selectedBackground.id, format: vm.format, values: [...new Set(tile.pixels.flat())].join(','), palette7800: tile.palette7800, paletteCard: swatches.join(' '), indexColors: vm.indexColors(tile),
        card: [...${tileCard}.querySelectorAll('canvas')].map(colorsOf), map: colorsOf(document.querySelector('.tile-map-canvas'))};
    })())`));
  };
  if (process.env.FORMAT) {
    await evaluate(`[...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.$options.name === 'Background7800Editor')
      .handleSetFormat('${process.env.FORMAT}')`);
    await sleep(1500);
  }
  if (process.env.BGPAL) {
    // (Background 1 sets its palette 0's color 1 to $96, a blue: its map shows the walls blue, as the build does.)
    await evaluate(`(() => { const vm = [...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.$options.name === 'Background7800Editor');
      vm.$set(vm.backgrounds[0], 'palettes7800', Array.from({length: 8}, (_, p) => [p === 0 ? 0x96 : null, null, null])); })()`);
    await sleep(800);
  }
  if (process.env.SHEET) {
    await evaluate(`[...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.$options.name === 'Background7800Editor')
      .tileZoom = ${Number(process.env.SHEET)}`);
    await sleep(1500);
  }
  await evaluate(`${tileCard}.click()`);
  await sleep(600);
  await report('start');
  const clicked = await evaluate(`(() => { const row = [...${toolbar}.querySelectorAll('.palettes-7800-row')][0];
    const card = [...row.querySelectorAll('.palette-7800')][2]; card.click(); return card.getAttribute('title'); })()`);
  await sleep(1000);
  console.log('clicked', clicked);
  await report('P2 by the toolbar');
  await evaluate(`(() => { const vm = [...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.$options.name === 'Background7800Editor');
    vm.handleSetTileField(vm.tiles[${n} - 1], 'palette7800', 6); })()`);
  await sleep(1000);
  await report('P6 by the field');
  console.log('errors', await evaluate("(window.__errors || []).join(' | ')"));
};
