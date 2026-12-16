// Steps for cdp2c.cjs: the toolbar's Eraser removes tiles from a 7800 background map (components/Background7800Editor.vue). Paints the
// first background's cell (1, 1) with the Pencil and the tile selected, then drags over it with the Eraser picked, and prints the cell after
// each (the tile's id, then 0), then the Undo of the erase.
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./erasetile7800.cjs node cdp2c.cjs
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
  const cell = () => evaluate(`JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[0].map7800.cells[1][1]`);
  const tool = (title) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('${title}')); if (b) b.click(); return !!b; })()`);
  // A press, a move and a release over cell (1, 1) of the first map.
  const stroke = () => evaluate(`(() => {
    const c = document.querySelector('.tile-map-canvas');
    const r = c.getBoundingClientRect();
    const map = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[0].map7800;
    const x = r.left + r.width / map.width * 1.5;
    const y = r.top + r.height / map.height * 1.5;
    c.dispatchEvent(new MouseEvent('mousedown', {clientX: x, clientY: y, button: 0, bubbles: true}));
    c.dispatchEvent(new MouseEvent('mousemove', {clientX: x + 1, clientY: y, button: 0, bubbles: true}));
    window.dispatchEvent(new MouseEvent('mouseup', {clientX: x + 1, clientY: y, button: 0, bubbles: true}));
    return true;
  })()`);
  // (The tile painted with: the first tile card after the Empty one.)
  await evaluate(`(() => { const t = document.querySelectorAll('.tile-card'); if (t[1]) t[1].click(); })()`);
  console.log('before', await cell());
  console.log('pencil', await tool('Pencil'));
  await stroke();
  await sleep(800);
  console.log('after pencil', await cell());
  console.log('eraser', await tool('Eraser'));
  await stroke();
  await sleep(800);
  console.log('after eraser', await cell());
  await tool('Undo');
  await sleep(800);
  console.log('after undo', await cell());
  await tool('Pencil');
};
