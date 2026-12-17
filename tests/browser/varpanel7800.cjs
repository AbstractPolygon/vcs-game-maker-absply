// Steps for cdp2c.cjs: the ROM space panel under the ROM buttons after a 7800 project is built (App.vue): the "bytes free" line, the
// Total Variables line and the Required by blocks and User defined lists (B7800.variableUsage, see variableDims in generators/b7800.js).
// usage (from tests/browser): VCSGM_PATH=.../move_7800.vcsgm STEPS=./varpanel7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))`)) break;
  }
  await sleep(1500);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()`);
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    if (await evaluate(`!!document.querySelector('.rom-capacity')`)) break;
  }
  await sleep(500);
  console.log('capacity:', await evaluate(`(document.querySelector('.rom-capacity') || {}).textContent`));
  console.log('log:', await evaluate(`((document.querySelector('.rom-capacity-log') || {}).innerText || '').split('\\n').filter((line) => !/bytes (of ROM space )?left|zone memory|stack/.test(line)).join(' | ')`));
};
