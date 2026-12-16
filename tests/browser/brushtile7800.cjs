// Steps for cdp2c.cjs: picking tiles from a 7800 background map (components/Background7800Editor.vue, TileMapCanvas.vue). On the first
// map: paints (1,1) and (2,1) with the first two tiles and (1,2) with the second; with the Eraser picked, a right click on (1,1) picks its
// tile and the Pencil (a click on (5,5) paints it); a right drag from (1,1) to (2,2) picks the block, a click on (6,3) places it, a drag
// from (6,6) to (9,6) places it twice side by side ((6,6) and (8,6)); then a tile card puts the block away; then the card's Clear and its Undo. Prints the cells and the tool.
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./brushtile7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate(`location.hash = '#/background'`);
  for (let i = 0; i < 30; i++) { await sleep(1000); if (await evaluate("document.querySelectorAll('.tile-map-canvas').length")) break; }
  await sleep(1500);
  const rows = (y0, y1, x1) => evaluate(`(() => {
    const cells = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[0].map7800.cells;
    return cells.slice(${y0}, ${y1} + 1).map((row) => row.slice(0, ${x1} + 1).join(',')).join(' / ');
  })()`);
  const tool = (title) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('${title}')); if (b) b.click(); return !!b; })()`);
  const activeTool = () => evaluate(`(() => { const b = [...document.querySelectorAll('button.v-btn--active')].map((x) => x.getAttribute('title') || '').filter((t) => /^(Pencil|Eraser)/.test(t)); return b.join(','); })()`);
  // Mouse events on the first map: a press on the first cell, moves through the others, a release on the last.
  const mouse = (button, cells, alt) => evaluate(`(() => {
    const c = document.querySelector('.tile-map-canvas');
    const r = c.getBoundingClientRect();
    const map = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[0].map7800;
    const at = ([x, y]) => ({clientX: r.left + r.width / map.width * (x + 0.5), clientY: r.top + r.height / map.height * (y + 0.5), button: ${button}, altKey: ${!!alt}, bubbles: true});
    const cells = ${JSON.stringify(cells)};
    c.dispatchEvent(new MouseEvent('mousedown', at(cells[0])));
    cells.slice(1).forEach((cell) => c.dispatchEvent(new MouseEvent('mousemove', at(cell))));
    window.dispatchEvent(new MouseEvent('mouseup', at(cells[cells.length - 1])));
    return map.width + 'x' + map.height;
  })()`);
  const card = (n) => evaluate(`(() => { const t = document.querySelectorAll('.tile-card'); if (t[${n}]) t[${n}].click(); return !!t[${n}]; })()`);
  const step = async (name) => {
    await sleep(600);
    console.log(name, '|', await rows(1, 7, 10), '| tool', await activeTool());
  };
  await card(1);
  console.log('map', await mouse(0, [[1, 1]]));
  await card(2);
  await mouse(0, [[2, 1]]);
  await mouse(0, [[1, 2]]);
  await step('painted');
  await tool('Eraser');
  await mouse(2, [[1, 1]]);
  await step('right click (1,1) with the Eraser');
  await mouse(0, [[5, 5]]);
  await step('click (5,5)');
  await mouse(2, [[1, 1], [2, 1], [2, 2]]);
  await mouse(0, [[6, 3]]);
  await step('right drag (1,1)-(2,2), click (6,3)');
  await mouse(0, [[6, 6], [7, 6], [8, 6], [9, 6]]);
  await step('drag (6,6)-(9,6)');
  await mouse(0, [[3, 5]], true);
  await mouse(0, [[0, 7]]);
  await step('Alt+click (3,5) (empty), click (0,7)');
  await card(1);
  await mouse(0, [[10, 7]]);
  await step('tile card 1, click (10,7)');
  await tool('Undo');
  await step('undo');
  await evaluate(`document.querySelector('.background-card button[title^="Clear this background"]').click()`);
  await step('Clear');
  await tool('Undo');
  await step('undo');
};
