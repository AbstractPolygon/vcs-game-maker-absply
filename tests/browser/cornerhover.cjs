// Steps for cdp2c.cjs: the hover look of the buttons in the corner of the Playfield tab's cards (asked 2026-12-21: the same as the graphic
// editor toolbar's). Loads the project VCSGM, opens the Playfield tab and prints, for each corner button (backgrounds and tiles) and for a
// toolbar tool, the icon color and the ::before overlay at rest and with :hover forced.
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))`)) break;
  }
  await sleep(1500);
  let doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM]});
  await sleep(5000);
  await send('Page.navigate', {url: APP + '#/background'});
  await sleep(5000);
  await send('DOM.enable', {});
  await send('CSS.enable', {});
  doc = await send('DOM.getDocument', {depth: -1});
  const selectors = ['.background-corner-toolbar .v-btn', '.tile-corner-toolbar .v-btn', '.get-tools .v-btn'];
  for (const selector of selectors) {
    const nodes = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector});
    const ids = nodes.result.nodeIds.slice(0, 8);
    for (let i = 0; i < ids.length; i++) {
      const look = () => evaluate(`(() => { const b = document.querySelectorAll(${JSON.stringify(selector)})[${i}]; const icon = b.querySelector('.v-icon');
        return (b.title || '').slice(0, 30) + ' | icon ' + getComputedStyle(icon).color + ' | before ' + getComputedStyle(b, '::before').display + '/' + getComputedStyle(b, '::before').opacity + ' | bg ' + getComputedStyle(b).backgroundColor; })()`);
      const rest = await look();
      await send('CSS.forcePseudoState', {nodeId: ids[i], forcedPseudoClasses: ['hover']});
      await sleep(300);
      const hover = await look();
      await send('CSS.forcePseudoState', {nodeId: ids[i], forcedPseudoClasses: []});
      console.log(selector, '\n  rest ', rest, '\n  hover', hover.replace(/^.*? \| icon/, 'icon'));
    }
  }
};
