// Steps for cdp2c.cjs: tile sets on the second console's Playfield tab (asked 2026-12-20: "add ability to have multiple tile sets",
// managed by a dropdown in the tile toolbar; "a scene playfield/background can use multiple tile sets"). sets_7800.vcsgm
// (tests/projects/mksets7800.cjs: Outside, tiles 1 to 3; Inside, tiles 4 and 5): the dropdown shows Outside and its 3 tiles; Inside
// shows 2; Add a tile set makes Tile set 3, shown, with no tiles, and Add tile puts one in it; Rename names it Water; background 1's card
// picks Outside and Water (Outside cannot be taken off: its tiles are on the map); Delete takes Water, its tile and background 1's pick of
// it away; Undo brings them back.
// usage (from tests/browser): VCSGM_PATH=.../sets_7800.vcsgm STEPS=./tilesets7800.cjs node cdp2c.cjs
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
  await evaluate(`location.hash = '#/background'`);
  for (let i = 0; i < 30; i++) {
    await sleep(1000); if (await evaluate(`!!document.querySelector('.tile-map-canvas')`)) break;
  }
  await sleep(1500);
  const vm = `[...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.$options.name === 'Background7800Editor')`;
  const stored = (expr) => evaluate(`(() => { const d = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')); return JSON.stringify(${expr}); })()`);
  const cards = () => evaluate(`document.querySelectorAll('.tiles-row .tile-card').length - 1`);
  const shownSet = () => evaluate(`(document.querySelector('.tiles-7800-set .v-select__selection') || {}).textContent || ''`);
  const call = async (code) => {
    await evaluate(`(() => { const v = ${vm}; ${code}; return 1; })()`);
    await sleep(700);
  };
  ok('dropdown shows Outside', /Outside/.test(await shownSet()), await shownSet());
  ok('3 tile cards', await cards() === 3, `${await cards()}`);
  await call('v.handleTileSetMenu(2)');
  ok('Inside: 2 tile cards', await cards() === 2 && /Inside/.test(await shownSet()), `${await cards()} ${await shownSet()}`);
  await call(`v.handleTileSetMenu('add')`);
  ok('added set shown, no tiles', await cards() === 0 && /Tile set 3/.test(await shownSet()), `${await cards()} ${await shownSet()}`);
  ok('3 sets stored', JSON.parse(await stored('d.tileSets7800')).length === 3, await stored('d.tileSets7800'));
  await evaluate(`[...document.querySelectorAll('.tiles-controls button')].find((b) => /Add tile/.test(b.textContent)).click()`);
  await sleep(700);
  ok('Add tile puts one in set 3', await cards() === 1 && (await stored('d.tiles7800.map((t) => t.set7800)')) === '[1,1,1,2,2,3]',
      `${await cards()} ${await stored('d.tiles7800.map((t) => t.set7800)')}`);
  await call(`v.handleTileSetMenu('rename')`);
  ok('rename field shown', await evaluate(`!!document.querySelector('.tiles-7800-set input')`), '');
  await call(`v.tileSetName = 'Water'; v.finishRenameTileSet()`);
  ok('renamed Water', (await stored('d.tileSets7800[2].name')) === '"Water"' && /Water/.test(await shownSet()), `${await stored('d.tileSets7800')}`);
  ok('card tile sets field shown', await evaluate(`document.querySelectorAll('.map-7800-tile-sets').length`) === 3, '');
  await call('v.handleSetBackgroundSets(v.backgrounds[0], [3])');
  ok('background 1 picks Outside and Water', (await stored('d.backgrounds[0].tileSets7800')) === '[1,3]' ||
      JSON.stringify(await evaluate(`${vm}.backgroundSetIds(${vm}.backgrounds[0])`)) === '[1,3]',
      `${await stored('d.backgrounds[0].tileSets7800')} shown ${JSON.stringify(await evaluate(`${vm}.backgroundSetIds(${vm}.backgrounds[0])`))}`);
  ok('Outside locked on background 1', await evaluate(`${vm}.backgroundSetItems(${vm}.backgrounds[0])[0].disabled === true &&
    !${vm}.backgroundSetItems(${vm}.backgrounds[0])[2].disabled`), '');
  await call('v.handleDeleteTileSet()');
  ok('Water deleted with its tile', (await stored('d.tileSets7800.length')) === '2' && (await stored('d.tiles7800.length')) === '5',
      `${await stored('d.tileSets7800')} ${await stored('d.tiles7800.length')}`);
  ok('background 1 forgets Water', !/3/.test(await stored('d.backgrounds[0].tileSets7800 || []')), await stored('d.backgrounds[0].tileSets7800'));
  await evaluate(`[...document.querySelectorAll('button')].find((b) => /undo/i.test(b.title || '')).click()`);
  await sleep(900);
  ok('undo brings Water back', (await stored('d.tileSets7800.length')) === '3' && (await stored('d.tiles7800.length')) === '6' &&
      /3/.test(await stored('d.backgrounds[0].tileSets7800 || []')), `${await stored('d.tileSets7800')} ${await stored('d.backgrounds[0].tileSets7800')}`);
  console.log(failed ? `${failed} FAILED` : 'ALL PASS');
};
