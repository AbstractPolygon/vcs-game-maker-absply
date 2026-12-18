// Steps for cdp2c.cjs: on the second console's Playfield tab, picks "1 zone" in the first background card's Top status band select with
// real mouse clicks (the card not selected before), then prints the palette rows of the toolbar (the card's band row should be there, so its
// palettes can be set), picks a color for that band's P0C2 with real clicks, and prints the background's band palettes.
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./bandcard7800.cjs node cdp2c.cjs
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
  // (A real click in the middle of what the expression finds, scrolled into view below the toolbar.)
  const click = async (expr) => {
    const [x, y] = JSON.parse(await evaluate(`(() => { const e = ${expr}; if (!e) return '[0,0]'; e.scrollIntoView({block: 'end'});
      const r = e.getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })()`));
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', clickCount: 1, buttons: 1});
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button: 'left', clickCount: 1, buttons: 0});
    await sleep(800);
  };
  const rows = () => evaluate(`[...document.querySelectorAll('.palettes-7800-band-label')].map((e) => e.textContent.trim()).join(' | ') || '(main only)'`);
  console.log('rows before', await rows());
  await click(`document.querySelector('.background-card .map-7800-band .v-select__slot')`);
  await click(`[...document.querySelectorAll('.menuable__content__active .v-list-item')].find((e) => /^1 zone/.test(e.textContent.trim()))`);
  console.log('card band', await evaluate(`JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[0].bands7800 || null)`));
  console.log('rows after', await rows());
  await click(`[...document.querySelectorAll('.color-swatch-picker-dot')].find((d) => /^Top band/.test(d.title || '') && /P0C2/.test(d.title))`);
  await click(`[...document.querySelectorAll('.menuable__content__active .palette-swatch')][0x35]`);
  console.log('band palettes', await evaluate(`JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[0].topBandPalettes7800 || null)`));
};
