// Steps for cdp2c.cjs: on the second console's Playfield tab (a project with status bands on), prints the toolbar's palette rows and how
// many palette cards show, folds the top band's row with a real click on its chevron, prints them again, then unfolds it.
// usage (from tests/browser): VCSGM_PATH=.../bandsbg_7800.vcsgm STEPS=./palrowfold7800.cjs node cdp2c.cjs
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
  const click = async (expr) => {
    const [x, y] = JSON.parse(await evaluate(`(() => { const e = ${expr}; if (!e) return '[0,0]'; e.scrollIntoView({block: 'end'});
      const r = e.getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })()`));
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', clickCount: 1, buttons: 1});
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button: 'left', clickCount: 1, buttons: 0});
    await sleep(800);
  };
  const report = async (when) => console.log(when, await evaluate(`[...document.querySelectorAll('.palettes-7800-row')].map((r) =>
    ((r.querySelector('.palettes-7800-band-label') || {}).textContent || '(no label)').trim() + ': ' + r.querySelectorAll('.palette-7800').length + ' cards, ' +
    Math.round(r.getBoundingClientRect().height) + 'px').join(' | ')`));
  const chevron = `[...document.querySelectorAll('.palettes-7800-band-label-row')].find((r) => /^Top band/.test(r.textContent.trim())).querySelector('button')`;
  await report('before');
  await click(chevron);
  await report('folded');
  console.log('stored', await evaluate(`Object.entries(localStorage).filter(([k]) => /palettes/.test(k)).map(([k, v]) => k + '=' + v).join(' ; ')`));
  await click(chevron);
  await report('unfolded');
};
