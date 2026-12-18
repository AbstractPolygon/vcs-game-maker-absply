// Steps for cdp2c.cjs: palette colors for each playfield on the second console's Playfield tab (tests/projects/mkbgpal7800.cjs makes the
// project: background 2's card sets palette 0's colors 1 and 2). Prints the colors each map draws (the most used of its canvas), then
// prints the toolbar's palette row (its label and the titles of P0C1 to P0C3) and what is beside the Palettes label with no background
// selected (the project's) and with background 2's card selected (its colors, each the background's or the project's), and its Screen.
// usage (from tests/browser): VCSGM_PATH=.../bgpal_7800.vcsgm STEPS=./bgpalette7800.cjs node cdp2c.cjs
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
  // (Each map's three most used colors.)
  console.log('maps', await evaluate(`JSON.stringify([...document.querySelectorAll('.tile-map-canvas')].map((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const n = new Map();
    for (let i = 0; i < d.length; i += 4) { const k = d[i] + ',' + d[i + 1] + ',' + d[i + 2]; n.set(k, (n.get(k) || 0) + 1); }
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k).join(' | '); }))`));
  // (A row of palettes: its label and the titles of P0C1 to P0C3. root: where to look, the toolbar or a card.)
  const row = (root) => evaluate(`(() => { const r = ${root}.querySelector('.palettes-7800-row'); if (!r) return '(no row: folded)';
    const label = r.querySelector('.palettes-7800-band-label');
    const swatches = [...r.querySelectorAll('.palette-7800')][0].querySelectorAll('[title]');
    return (label ? label.textContent.trim() : '(no label)') + '\\n  ' + [...swatches].map((s) => s.getAttribute('title')).filter((t) => /P0C/.test(t)).join('\\n  '); })()`);
  const toolbar = `document.querySelector('.graphic-editor-toolbar')`;
  const card2 = `[...document.querySelectorAll('.background-card')][1]`;
  const label = () => evaluate(`(() => { const l = ${toolbar}.querySelector('.palettes-7800-set-count'); return l ? l.textContent.trim() : '(none)'; })()`);
  console.log('no background selected:', await row(toolbar), '\n  beside the label:', await label());
  // (Background 2's card selected by a click on it: the toolbar shows its colors.)
  await evaluate(`${card2}.click()`);
  await sleep(800);
  console.log('background 2 selected:', await row(toolbar), '\n  beside the label:', await label());
  console.log('  screen:', await evaluate(`${toolbar}.querySelector('.draw-values-7800').getAttribute('title')`));
  // (SHOT=file.png: a picture of the toolbar's Palettes with background 2 selected.)
  if (process.env.SHOT) {
    const box = JSON.parse(await evaluate(`(() => { const r = ${toolbar}.querySelector('.palettes-7800-root').getBoundingClientRect();
      return JSON.stringify({x: r.x, y: r.y, width: r.width, height: r.height}); })()`));
    const shot = await send('Page.captureScreenshot', {format: 'png', clip: {...box, scale: 1}});
    require('fs').writeFileSync(process.env.SHOT, Buffer.from(shot.result.data, 'base64'));
  }
};
