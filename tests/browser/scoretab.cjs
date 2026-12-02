// Steps for cdp2c.cjs: loads VCSGM_PATH, opens the Score tab and prints the labels of its selects (the Score bars line one with a two score layout) and
// the value of Score bars line, after picking 8 in it.
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await send('Page.navigate', {url: APP + '#/' + (process.env.ROUTE || 'score')});
  await sleep(4000);
  console.log('labels:', await evaluate("[...document.querySelectorAll('.v-select label')].map((l) => l.textContent.trim()).join(' | ')"));
  console.log('bars line value:', await evaluate("(() => { const l = [...document.querySelectorAll('.v-select')].find((s) => /Score bars line/.test(s.textContent)); return l ? l.querySelector('.v-select__selection').textContent.trim() : 'none'; })()"));
};
