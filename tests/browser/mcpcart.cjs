// Steps for cdp2c.cjs: the ROM Options' Cartridge type of the second console (asked 2026-12-24: Standard or MCP dev cart). Loads
// VCSGM_PATH (projects/mcp_128k_7800.vcsgm, made by projects/mkmcp7800.cjs) and prints PASS or FAIL lines: the Options tab shows the
// Cartridge type with MCP dev cart chosen, and no page errors (cdp2c.cjs prints those as PAGE EXCEPTION lines).
module.exports = async ({send, evaluate, sleep, APP}) => {
  const ok = (name, good, detail = '') => console.log(`${good ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false});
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
  await evaluate(`location.hash = '#/configuration'`);
  await sleep(3000);
  await evaluate(`[...document.querySelectorAll('.option-section-header')].forEach((h) => {
    if (!(h.nextElementSibling && h.nextElementSibling.classList.contains('option-section-content'))) h.click(); })`);
  await sleep(1500);
  const field = await evaluate(`(() => { const l = [...document.querySelectorAll('label')].find((x) => x.textContent.trim() === 'Cartridge type');
    const f = l && l.closest('.v-input'); return f ? f.innerText.split('\\n').join(' | ') : ''; })()`);
  ok('Cartridge type shown', !!field, JSON.stringify(field));
  ok('MCP dev cart chosen', /MCP dev cart/.test(field));
  ok('hint', /emulators switch banks the standard way only/.test(field));
  console.log('errors', await evaluate('(window.__errors || []).join(\' | \')'));
};
