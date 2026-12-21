// Steps for cdp2c.cjs: the colors a background's status band changes are marked on the second console (asked 2026-12-20: "top/bottom
// bands should also mark which colors are changed per-background"). bandsbg_7800.vcsgm (tests/projects/mkbands7800.cjs perbg):
// background 2's card sets the bottom band, its P0 three colors apart from the project's band colors. Playfield tab, background 2
// selected: the bottom band's row has 3 dots and the label counts them; Ctrl+click on P0C1 puts it back to the project's band color
// (2 dots, the stored color null), Undo brings it back, Reset leaves no dot and the band's zones as they were.
// usage (from tests/browser): VCSGM_PATH=.../bandsbg_7800.vcsgm STEPS=./bandmark7800.cjs node cdp2c.cjs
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
  const stored = `JSON.stringify((JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds.find((b) => b.id === 2) || {})
    .bottomBandPalettes7800 || null)`;
  const zones = `JSON.stringify((JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds.find((b) => b.id === 2) || {})
    .bands7800 || null)`;
  await evaluate(`[...document.querySelectorAll('.background-card')][1].click()`);
  await sleep(1000);
  const bandRow = `[...document.querySelectorAll('.graphic-editor-toolbar .palettes-7800-row')].find((row) =>
    /Bottom band/.test((row.querySelector('.palettes-7800-band-label') || {}).textContent || ''))`;
  const dots = (row) => evaluate(`(${row} || document.createElement('div')).querySelectorAll('.palette-7800-color-set').length`);
  const label = () => evaluate(`(document.querySelector('.graphic-editor-toolbar .palettes-7800-set-count') || {}).textContent`);
  console.log('stored', await evaluate(stored), 'zones', await evaluate(zones));
  ok('band row shown', await evaluate(`!!${bandRow}`), await evaluate(`[...document.querySelectorAll('.palettes-7800-band-label')]
    .map((el) => el.textContent).join('|')`));
  ok('3 dots in the band row', await dots(bandRow) === 3, `${await dots(bandRow)}`);
  ok('label counts them', /3 changed/.test(await label()), await label());
  const color = (p, c) => `${bandRow}.querySelectorAll('.palette-7800')[${p}].querySelectorAll('.palette-7800-color')[${c}]`;
  ok('dot title', /set by this background/.test(await evaluate(`${color(0, 0)}.querySelector('[title]').title`)),
    await evaluate(`${color(0, 0)}.querySelector('[title]').title`));
  await evaluate(`${color(0, 0)}.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, ctrlKey: true}))`);
  await sleep(800);
  ok('ctrl+click: 2 dots', await dots(bandRow) === 2, `${await dots(bandRow)} stored ${await evaluate(stored)}`);
  const after = JSON.parse(await evaluate(stored) || 'null');
  ok('P0C1 back to the project\'s', after && after[0] && after[0][0] === null && after[0][1] === 0xC8, JSON.stringify(after));
  await evaluate(`[...document.querySelectorAll('button')].find((b) => /undo/i.test(b.title || '')).click()`);
  await sleep(800);
  ok('undo: 3 dots', await dots(bandRow) === 3, `${await dots(bandRow)} stored ${await evaluate(stored)}`);
  await evaluate(`document.querySelector('.graphic-editor-toolbar .palettes-7800-reset-btn').click()`);
  await sleep(800);
  ok('reset: no dots', await dots(bandRow) === 0, `${await dots(bandRow)} stored ${await evaluate(stored)}`);
  ok('reset keeps the band', /"bottom":2/.test(await evaluate(zones)), await evaluate(zones));
  console.log(failed ? `${failed} FAILED` : 'ALL PASS');
};
