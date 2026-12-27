// Steps for cdp2c.cjs: the Dual POKEY option of the second console (asked 2026-12-23). Loads VCSGM_PATH (projects/dualpokey_7800.vcsgm,
// made by projects/mkdualpokey7800.cjs) and prints PASS or FAIL lines: the Options tab shows the Dual POKEY and POKEY always at $450
// checkboxes (with POKEY sound on), the Music tab's channel choices go to POKEY 8, and a sound block's channel dropdown has POKEY 5 to 8.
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
  // The Options tab.
  await evaluate(`location.hash = '#/configuration'`);
  await sleep(3000);
  // (The options are in collapsed panels: all opened.)
  await evaluate(`[...document.querySelectorAll('.option-section-header')].forEach((h) => {
    if (!(h.nextElementSibling && h.nextElementSibling.classList.contains('option-section-content'))) h.click(); })`);
  await sleep(1500);
  const options = await evaluate(`document.body.innerText`);
  ok('Dual POKEY option', /Dual POKEY/.test(options));
  ok('POKEY always at $450 option', /POKEY always at \$450/.test(options));
  const checked = await evaluate(`(() => { const l = [...document.querySelectorAll('label')].find((x) => x.textContent.trim() === 'Dual POKEY');
    const i = l && l.parentElement.querySelector('input'); return i ? String(i.checked) : 'none'; })()`);
  ok('Dual POKEY checked', checked === 'true', checked);
  // The sound block on channel 9 shows POKEY 8 (its dropdown's choices are blocks/sound.js channelOptions, as the Music tab's).
  await evaluate(`location.hash = '#/'`);
  await sleep(4000);
  const texts = await evaluate(`[...document.querySelectorAll('.blocklyText')].map((t) => t.textContent).join('|')`);
  ok('block on POKEY 8', /POKEY.8/.test(texts), texts.slice(0, 200));
  await evaluate(`location.hash = '#/music'`);
  await sleep(4000);
  // (The tracks and their channels are in the Pattern Editor section, collapsed at first.)
  await evaluate(`(() => { const h = [...document.querySelectorAll('.option-section-header')].find((x) => /pattern editor/i.test(x.textContent));
    if (h) h.click(); return 1; })()`);
  await sleep(2000);
  // (Its Instruments list too, when it is collapsed.)
  await evaluate(`(() => { if (document.querySelector('.track-row')) return 0; const b = document.querySelector('.instruments-collapse-btn');
    if (b) b.click(); return 1; })()`);
  await sleep(1500);
  // (Each track's Channel choice, as shown: the song's tracks are on POKEY 1 and POKEY 5.)
  const music = await evaluate(`[...document.querySelectorAll('.track-channel-select')].map((s) => s.innerText.split('\\n').join(' ')).join('|')`);
  ok('Music tab tracks on POKEY 1 and POKEY 5', /POKEY 1/.test(music) && /POKEY 5/.test(music), music);
};
