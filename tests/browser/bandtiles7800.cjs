// Steps for cdp2c.cjs: a tile's palette in each status band on the second console's Playfield tab (tests/projects/mkbandtiles7800.cjs
// makes the project: tile 1 in palette 7 in the top band and 5 in the bottom band), picked as its palette is: with tiles selected, a
// click on a card of the toolbar's Top band or Bottom band row. Prints, with tile 1 selected and then tile 2, the palettes each toolbar row
// shows selected and the tile cards have no band fields; the colors of each map's top and bottom rows of cells; then with tile 2
// selected clicks the Top band row's palette 3, prints the rows, tile 2's stored fields and the maps again, undoes it and prints them.
// usage (from tests/browser): VCSGM_PATH=.../bandtiles_7800.vcsgm STEPS=./bandtiles7800.cjs node cdp2c.cjs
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
  // (Each toolbar row: its label and the palettes shown selected.)
  const rows = () => evaluate(`JSON.stringify([...${toolbar}.querySelectorAll('.palettes-7800-row')].map((r) => {
    const label = r.querySelector('.palettes-7800-band-label');
    const cards = [...r.querySelectorAll('.palette-7800')];
    return (label ? label.textContent.trim() : '(no label)') + ': ' + cards.filter((c) => c.classList.contains('palette-7800-selected'))
      .map((c) => c.querySelector('.palette-7800-label').textContent.trim()).join(' '); }))`);
  const cardFields = () => evaluate(`document.querySelectorAll('.tiles-section .tile-7800-band-palette, .tiles-section .tile-7800-band-preview').length`);
  // (The most used colors of a map's top and bottom rows of cells.)
  const rowsOfMaps = () => evaluate(`JSON.stringify([...document.querySelectorAll('.tile-map-canvas')].map((c) => {
    const zone = Math.round(c.height / 11);
    const most = (y0) => { const d = c.getContext('2d').getImageData(0, y0, c.width, zone).data; const n = new Map();
      for (let i = 0; i < d.length; i += 4) { const k = '#' + [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join(''); n.set(k, (n.get(k) || 0) + 1); }
      return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => k + ' ' + v).join(', '); };
    return 'top ' + most(0) + ' | bottom ' + most(c.height - zone); }))`);
  const tileCard = (n) => `[...document.querySelectorAll('.tiles-section .tile-card')][${n}]`;
  const tile2 = () => evaluate(`JSON.stringify((() => { const vm = [...document.querySelectorAll('*')].map((el) => el.__vue__)
      .find((each) => each && each.$options.name === 'Background7800Editor');
    const t = vm.tiles[1]; return {palette7800: t.palette7800, top: t.palette7800Top, bottom: t.palette7800Bottom}; })())`);
  console.log('band fields on the tile cards:', await cardFields());
  await evaluate(`${tileCard(1)}.click()`);
  await sleep(600);
  console.log('tile 1 selected', await rows());
  console.log('maps', await rowsOfMaps());
  await evaluate(`${tileCard(2)}.click()`);
  await sleep(600);
  console.log('tile 2 selected', await rows());
  const clicked = await evaluate(`(() => { const r = [...${toolbar}.querySelectorAll('.palettes-7800-row')]
    .find((row) => /Top band/.test((row.querySelector('.palettes-7800-band-label') || {}).textContent || ''));
    if (!r) return 'no top band row'; const card = [...r.querySelectorAll('.palette-7800')][3];
    const title = card.getAttribute('title'); card.click(); return title; })()`);
  await sleep(800);
  console.log('clicked:', clicked);
  console.log('after', await rows(), await tile2());
  console.log('maps', await rowsOfMaps());
  await evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', {key: 'z', ctrlKey: true, bubbles: true}))`);
  await sleep(800);
  console.log('after undo', await rows(), await tile2());
};
