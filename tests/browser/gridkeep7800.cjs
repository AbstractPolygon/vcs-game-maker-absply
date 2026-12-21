// Steps for cdp2c.cjs: the pixel grid's on or off kept between tabs on the second console's Playfield tab (asked 2026-12-20: "when i leave
// playfield and return, image grid is back on even if I left it off"). bg_7800.vcsgm: the grid turned on, then off on the Playfield tab; to
// the Pictures tab and back: still off; on again, to the Sprite tab and back: still on.
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./gridkeep7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  let failed = 0;
  const ok = (name, pass, detail) => {
    if (!pass) failed++;
    console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  };
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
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
  const go = async (hash) => {
    await evaluate(`location.hash = '${hash}'`);
    await sleep(3000);
  };
  const gridOn = () => evaluate(`document.querySelector('.pixel-grid-toggle-btn').classList.contains('pixel-grid-toggle-btn-active')`);
  const setGrid = async (on) => {
    if ((await gridOn()) !== on) await evaluate(`document.querySelector('.pixel-grid-toggle-btn').click()`);
    await sleep(500);
  };
  await go('#/background');
  await setGrid(true);
  await setGrid(false);
  ok('off', (await gridOn()) === false, '');
  await go('#/pictures');
  await go('#/background');
  ok('still off after leaving', (await gridOn()) === false, '');
  await setGrid(true);
  await go('#/player');
  await go('#/background');
  ok('still on after leaving', (await gridOn()) === true, '');
  console.log('errors', await evaluate('(window.__errors || []).join(\' | \')'));
  console.log(failed ? `${failed} FAILED` : 'ALL PASS');
};
