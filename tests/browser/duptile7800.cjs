// Steps for cdp2c.cjs: the toolbar acts on the tile selected on a 7800 Playfield tab (components/Background7800Editor.vue). Draws in the
// second tile (its editor gets the toolbar), duplicates it (the copy is selected) and flips horizontally: the copy changes, the original
// not; then selects the original by its card and flips it vertically: the original changes. Prints the tiles (id:rows) after each.
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./duptile7800.cjs node cdp2c.cjs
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
  await evaluate(`location.hash = '#/background'`);
  for (let i = 0; i < 30; i++) {
    await sleep(1000); if (await evaluate(`document.querySelectorAll('.tile-map-canvas').length`)) break;
  }
  await sleep(1500);
  const tiles = () => evaluate(`JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).tiles7800.map((t) => t.id + ':' + t.pixels.map((row) => row.join('')).join('/')))`);
  const tool = (title) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('${title}')); if (b) b.click(); return !!b; })()`);
  // (The second tile drawn in: its editor gets the toolbar, as a press on it does; then its card selected and duplicated.)
  await evaluate(`(() => { const card = document.querySelectorAll('.tile-card')[2]; card.querySelector('.v-card').dispatchEvent(new MouseEvent('mousedown', {bubbles: true})); card.click(); })()`);
  await sleep(500);
  console.log('before', await tiles());
  await evaluate(`document.querySelectorAll('.tile-card')[2].querySelector('button[title="Duplicate this tile"]').click()`);
  await sleep(1500);
  console.log('selected card', await evaluate(`[...document.querySelectorAll('.tile-card')].findIndex((c) => c.classList.contains('tile-card-selected'))`));
  console.log('flip', await tool('Flip horizontally'));
  await sleep(800);
  console.log('after flip', await tiles());
  // (The original selected again by its frame: the next flip is its.)
  await evaluate(`document.querySelectorAll('.tile-card')[2].click()`);
  await sleep(800);
  await tool('Flip vertically');
  await sleep(800);
  console.log('after original flipped', await tiles());
};
