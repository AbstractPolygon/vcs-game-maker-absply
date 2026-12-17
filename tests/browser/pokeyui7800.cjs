// Steps for cdp2c.cjs: the POKEY sound option of a 7800 project in the app's tabs. VCSGM_PATH = tests/projects/pokey_7800.vcsgm (made by
// projects/mkpokey7800.cjs). Prints: the Options tab's POKEY sound box; the Sound tab's card buttons (TIA, POKEY), the POKEY waveform
// select and the Note of each card; the Music tab's Channel choices; and the cards as stored (pokeyWave, dpcFrequency, dpcShape) after the
// sounds were matched to the option.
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
  await evaluate(`location.hash = '#/configuration'`);
  await sleep(2500);
  // (The ROM Options section starts collapsed.)
  await evaluate(`(() => { const h = [...document.querySelectorAll('.option-section-header')].find((x) => /ROM Options/.test(x.textContent)); if (h) h.click(); })()`);
  await sleep(800);
  console.log('options:', await evaluate(`(() => { const l = [...document.querySelectorAll('.v-input--checkbox')].find((x) => /POKEY sound/.test(x.textContent)); return l ? 'POKEY sound box, ticked ' + !!l.querySelector('input').checked : 'no box'; })()`));
  await evaluate(`location.hash = '#/soundfx'`);
  await sleep(3000);
  // (Every card expanded.)
  await evaluate(`[...document.querySelectorAll('button')].filter((b) => /^Expand/.test(b.getAttribute('title') || '')).forEach((b) => b.click())`);
  await sleep(1500);
  console.log('sound tab:', await evaluate(`(() => [...document.querySelectorAll('.soundfx-fields')].map((f) => {
    const buttons = [...f.querySelectorAll('.soundfx-kernel-toggle .v-btn')].map((b) => b.textContent.trim() + (b.classList.contains('v-btn--active') ? '*' : '')).join('/');
    const selects = [...f.querySelectorAll('.v-select')].map((s) => (s.querySelector('label') || {}).textContent + '=' + (s.querySelector('.v-select__selection') || {}).textContent).join(', ');
    return buttons + ' ' + selects;
  }).join(' | '))()`));
  const stored = await evaluate(`(() => { const key = Object.keys(localStorage).find((k) => /soundEffects$/.test(k)); const data = JSON.parse(localStorage.getItem(key) || '{}');
    return key + ' ' + JSON.stringify((data.soundEffects || []).map((c) => [c.name, c.pokeyWave, c.dpcFrequency, c.dpcShape])); })()`);
  console.log('stored:', stored);
  // (Every card's preview played: a POKEY render error would show as PAGE EXCEPTION.)
  await evaluate(`[...document.querySelectorAll('button')].filter((b) => b.getAttribute('title') === 'Preview this sound effect').forEach((b, i) => setTimeout(() => b.click(), i * 400))`);
  await sleep(2500);
  console.log('previews played:', await evaluate(`[...document.querySelectorAll('button')].filter((b) => b.getAttribute('title') === 'Preview this sound effect').length`));
  await evaluate(`location.hash = '#/music'`);
  await sleep(3000);
  await evaluate(`[...document.querySelectorAll('button')].filter((b) => /^Expand/.test(b.getAttribute('title') || '')).forEach((b) => b.click())`);
  await sleep(1500);
  await evaluate(`[...document.querySelectorAll('.instruments-collapse-btn')].filter((b) => /^Show/.test(b.getAttribute('title') || '')).forEach((b) => b.click())`);
  await sleep(1500);
  console.log('page text has Instruments:', await evaluate(`document.querySelectorAll('.instruments-label-row').length + ' rows, ' + document.querySelectorAll('.track-row').length + ' tracks'`));
  console.log('music channels:', await evaluate(`[...document.querySelectorAll('.track-channel-select')].map((s) => (s.querySelector('.v-select__selection') || {}).textContent).join(', ')`));
  // (The choices: the first row's Channel select opened.)
  await evaluate(`(() => { const s = document.querySelector('.track-channel-select .v-input__slot'); if (s) { s.dispatchEvent(new MouseEvent('mousedown', {bubbles: true})); s.dispatchEvent(new MouseEvent('mouseup', {bubbles: true})); s.click(); } })()`);
  await sleep(800);
  console.log('channel choices:', await evaluate(`[...document.querySelectorAll('.menuable__content__active .v-list-item__title')].map((t) => t.textContent.trim()).join(', ')`));
};
