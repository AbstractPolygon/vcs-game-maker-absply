// Steps for cdp2c.cjs (spritereset7800): the Palettes reset buttons (asked 2026-12-21; one on each card since 2026-12-22). Loads
// VCSGM_PATH, opens tab TAB (player: Sprites) tab, drags palette card 0 after card 1 (the project's palettes change), then prints card
// 0's reset button's state and icon colors at rest and on hover, clicks the resets of cards 0 and 1 (the project's palettes back to the
// defaults; two Undo steps), and Undo.
// usage (from tests/browser): VCSGM_PATH=.../pictures_7800.vcsgm [TAB=background] STEPS=./spritereset7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1200, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000); if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))`)) break;
  }
  await sleep(2000);
  let doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate(`location.hash = '#/${process.env.TAB || 'player'}'`);
  for (let i = 0; i < 30; i++) {
    await sleep(1000); if (await evaluate(`!!document.querySelector('.palettes-7800-row .palette-7800')`)) break;
  }
  await sleep(1500);
  const stored = () => evaluate(`(() => { const c = JSON.parse(localStorage.getItem('vcs-game-maker.configuration') || '{}');
    return JSON.stringify(c.palettes7800 ? c.palettes7800.slice(0, 2) : null); })()`);
  const button = () => evaluate(`(() => { const b = document.querySelector('.palettes-7800-reset-btn');
    return JSON.stringify({disabled: b.disabled, color: getComputedStyle(b.querySelector('.v-icon')).color}); })()`);
  console.log('start', await stored(), await button());
  await evaluate(`(() => {
    const cards = [...document.querySelector('.palettes-7800-row').querySelectorAll('.palette-7800')];
    const data = new DataTransfer();
    const at = (el, right) => { const r = el.getBoundingClientRect(); return {clientX: r.left + r.width * (right ? 0.75 : 0.25), clientY: r.top + r.height / 2}; };
    const fire = (el, type, right) => el.dispatchEvent(new DragEvent(type, {bubbles: true, cancelable: true, dataTransfer: data, ...at(el, right)}));
    fire(cards[0], 'dragstart', false); fire(cards[1], 'dragover', true); fire(cards[1], 'drop', true); fire(cards[0], 'dragend', false);
  })()`);
  await sleep(800);
  console.log('moved', await stored(), await button());
  doc = await send('DOM.getDocument', {depth: -1});
  const btn = await send('DOM.querySelector', {nodeId: doc.result.root.nodeId, selector: '.palettes-7800-reset-btn'});
  await send('CSS.enable', {});
  await send('CSS.forcePseudoState', {nodeId: btn.result.nodeId, forcedPseudoClasses: ['hover']});
  await sleep(300);
  console.log('hover', await button());
  await send('CSS.forcePseudoState', {nodeId: btn.result.nodeId, forcedPseudoClasses: []});
  await evaluate(`[...document.querySelectorAll('.palettes-7800-reset-btn')].slice(0, 2).forEach((b) => b.click())`);
  await sleep(800);
  console.log('reset', await stored(), await button());
  await evaluate(`document.querySelector('.graphic-editor-toolbar').__vue__.handleUndo()`);
  await sleep(800);
  console.log('undone', await stored(), await button());
};
