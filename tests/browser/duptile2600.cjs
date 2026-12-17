// Steps for cdp2c.cjs: the toolbar acts on the tile selected in the 2600 Background tab's Tiles section (views/BackgroundEditor.vue).
// Turns the DPC+ tilemap on and gives the project two tiles (1: a corner pixel, 2: a slope), draws in tile 1 (its editor gets the toolbar),
// then selects tile 2 by its card and flips horizontally: tile 2 changes, tile 1 not; then selects a background card and flips
// vertically: no tile changes. Prints the tiles (id:rows) after each.
// usage (from tests/browser): VCSGM_PATH=.../bitpair_dpc.vcsgm STEPS=./duptile2600.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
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
  // (The tilemap on, and the two tiles, 8 pixels by 4 rows.)
  await evaluate(`(() => {
    const config = JSON.parse(localStorage.getItem('vcs-game-maker.configuration'));
    config.dpcPlusTilemap = true;
    localStorage.setItem('vcs-game-maker.configuration', JSON.stringify(config));
    const data = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    const row = (text) => text.split('').map(Number);
    data.tileSet = {height: 4, tiles: [{id: 1, pixels: ['10000000', '00000000', '00000000', '00000000'].map(row)},
      {id: 2, pixels: ['11110000', '11100000', '11000000', '10000000'].map(row)}]};
    localStorage.setItem('vcs-game-maker.backgrounds', JSON.stringify(data));
  })()`);
  await evaluate(`location.hash = '#/background'`);
  await sleep(500);
  await evaluate(`location.reload()`);
  for (let i = 0; i < 30; i++) {
    await sleep(1000);
    if (await evaluate(`document.querySelectorAll('.tiles-section .tile-card').length`)) break;
  }
  await sleep(1500);
  const tiles = () => evaluate(`JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).tileSet.tiles.map((t) => t.id + ':' + t.pixels.map((r) => r.map(Number).join('')).join('/')))`);
  const tool = (title) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('${title}')); if (b) b.click(); return !!b; })()`);
  console.log('cards', await evaluate(`document.querySelectorAll('.tiles-section .tile-card').length`));
  await evaluate(`(() => { const card = document.querySelectorAll('.tiles-section .tile-card')[0]; card.querySelector('.v-card').dispatchEvent(new MouseEvent('mousedown', {bubbles: true})); card.click(); })()`);
  await sleep(500);
  console.log('before', await tiles());
  await evaluate(`document.querySelectorAll('.tiles-section .tile-card')[1].click()`);
  await sleep(800);
  console.log('flip', await tool('Flip horizontally'));
  await sleep(800);
  console.log('after flip', await tiles());
  // (A background card selected: the toolbar leaves the tiles.)
  console.log('background card', await evaluate(`(() => { const card = document.querySelector('.background-card'); if (card) card.click(); return !!card; })()`));
  await sleep(800);
  console.log('background selected', await evaluate(`document.querySelectorAll('.background-card-selected').length + ', tiles selected ' + document.querySelectorAll('.tiles-section .tile-card-selected').length`));
  await tool('Flip vertically');
  await sleep(800);
  console.log('after background flip', await tiles());
};
