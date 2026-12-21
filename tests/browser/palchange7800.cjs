// Steps for cdp2c.cjs: a palette color changed on the second console's Playfield tab (asked 2026-12-20: "tile colors aren't updating
// correctly on palette changes on 7800", "draw colors aren't updating on palette change either"). bg_7800.vcsgm (tests/projects/mkbg7800.cjs:
// tile 3 stripes of colors 3 and 1 in palette 5). With tile 3 selected, prints the toolbar's palette 5 card, the Draw colors, the tile's
// indexColors and its canvas colors; then P5C3 changed through the toolbar's palettes with no background selected, again; then with
// background 1's card selected, P5C1 changed, again; then palettes 5 and 0 swapped by a drag, again.
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./palchange7800.cjs node cdp2c.cjs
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
  const toolbar = `document.querySelector('.graphic-editor-toolbar')`;
  const tileCard = `[...document.querySelectorAll('.tiles-section .tile-card')][3]`;
  const editorVm = `[...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.$options.name === 'Background7800Editor')`;
  const palettesVm = `[...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.$options.name === 'Palettes7800')`;
  const colorsOf = `(c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const m = new Map();
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const k = '#' + [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
      m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => k).join(' '); }`;
  const hex = `(css) => { const m = /(\\d+), (\\d+), (\\d+)/.exec(css); return m ? '#' + m.slice(1).map((v) => Number(v).toString(16).padStart(2, '0')).join('') : css; }`;
  const report = async (label) => {
    console.log(label, await evaluate(`JSON.stringify((() => {
      const vm = ${editorVm};
      const tile = vm.tiles[2];
      const hex = ${hex};
      const row = [...${toolbar}.querySelectorAll('.palettes-7800-row')][0];
      const palette = [...row.querySelectorAll('.palette-7800')][tile.palette7800];
      const swatches = palette ? [...palette.querySelectorAll('.color-swatch-picker-dot')].map((d) => hex(getComputedStyle(d).backgroundColor)) : [];
      const draw = [...${toolbar}.querySelectorAll('.draw-value-7800')].map((d) => hex(getComputedStyle(d).backgroundColor));
      const colorsOf = ${colorsOf};
      return {selected: vm.selectedBackground && vm.selectedBackground.id, palette: tile.palette7800, card: swatches.join(' '),
        draw: draw.join(' '), index: vm.indexColors(tile).join(' '), canvas: [...${tileCard}.querySelectorAll('canvas')].map(colorsOf).filter(Boolean).join(' / ')};
    })())`));
  };
  await evaluate(`${tileCard}.click()`);
  await sleep(600);
  await report('start');
  await evaluate(`(() => { const p = ${palettesVm}; p.setColor(p.rows[0], 5, 2, 0x46); })()`);
  await sleep(1000);
  await report('P5C3 to $46, no background selected');
  await evaluate(`[...document.querySelectorAll('.background-card')][0].click()`);
  await sleep(800);
  await evaluate(`${tileCard}.click()`);
  await sleep(600);
  await report('background 1 selected');
  await evaluate(`(() => { const p = ${palettesVm}; p.setColor(p.rows[0], 5, 0, 0xC6); })()`);
  await sleep(1000);
  await report('P5C1 to $C6, background 1 selected');
  // (Palette 5's card dragged before palette 0's, through the drag handlers: palette 0 then has palette 5's colors, palette 5 palette 4's.)
  await evaluate(`(() => { const p = ${palettesVm}; const fake = {dataTransfer: {setData() {}}, preventDefault() {}, clientX: 0,
    currentTarget: {getBoundingClientRect: () => ({left: 0, width: 10})}};
    p.dragStart(fake, p.rows[0], 5); p.drop(fake, p.rows[0], 0); })()`);
  await sleep(1000);
  await report('palette 5 moved before palette 0');
  console.log('stored background 1', await evaluate(`JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[0].palettes7800 || null)`));
  console.log('errors', await evaluate("(window.__errors || []).join(' | ')"));
};
