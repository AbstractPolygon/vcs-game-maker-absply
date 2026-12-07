// Steps for cdp2c.cjs: loads VCSGM_PATH, opens the Options tab's Kernel Options and prints the Kernel select's items and value, then picks
// PXE, DPC+ and Standard in turn and prints the kernel and pxe settings saved for each (and the width of the first background) and the
// page errors (printed by cdp2c.cjs as PAGE EXCEPTION / PAGE error). LABEL=text: whether an option with that text shows after each pick
// (Compiler Options opened).
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  if (process.env.VCSGM_PATH) {
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
    await sleep(4000);
  }
  await send('Page.navigate', {url: APP + '#/configuration'});
  await sleep(3000);
  // (LABEL: Compiler Options opened too, where it is collapsed.)
  if (process.env.LABEL) {
    await evaluate(`(() => { const h = [...document.querySelectorAll('.option-section-header')].find((x) => /Compiler Options/.test(x.textContent));
      const open = h && h.nextElementSibling && h.nextElementSibling.classList.contains('option-section-content');
      if (h && !open) h.click(); return 1; })()`);
    await sleep(800);
  }
  // (Kernel Options opened.)
  await evaluate(`[...document.querySelectorAll('.option-section-header')].find((h) => /Kernel Options/.test(h.textContent)).click()`);
  await sleep(1000);
  const kernelSelect = `[...document.querySelectorAll('.v-select')].find((s) => /^\\s*Kernel/.test(s.querySelector('label') ? s.querySelector('label').textContent : ''))`;
  const saved = `(() => { const key = Object.keys(localStorage).find((k) => /configuration$/i.test(k)); const c = JSON.parse(localStorage.getItem(key) || '{}');
    const bkey = Object.keys(localStorage).find((k) => /backgrounds$/i.test(k)); const b = JSON.parse(localStorage.getItem(bkey) || '{}');
    const first = b.backgrounds && b.backgrounds[0] && b.backgrounds[0].pixels && b.backgrounds[0].pixels[0];
    return 'kernel=' + c.kernel + ' pxe=' + c.pxe + ' pxePfWidth=' + c.pxePfWidth + ' first background columns=' + (first ? first.length : 'none'); })()`;
  const shown = async () => evaluate(`(() => { const s = ${kernelSelect}; return s ? s.querySelector('.v-select__selection').textContent.trim() : 'no select'; })()`);
  console.log('shown:', await shown(), '|', await evaluate(saved));
  for (const pick of (process.env.PICKS || 'PXE,DPC+,Standard').split(',')) {
    await evaluate(`${kernelSelect}.querySelector('.v-select__slot').click()`);
    await sleep(800);
    const items = await evaluate(`[...document.querySelectorAll('.menuable__content__active .v-list-item')].map((i) => i.textContent.trim()).join(' | ')`);
    await evaluate(`[...document.querySelectorAll('.menuable__content__active .v-list-item')].find((i) => i.textContent.trim().startsWith(${JSON.stringify(pick)})).click()`);
    await sleep(1500);
    console.log(`items: ${items}\npicked ${pick}: shown: ${await shown()} | ${await evaluate(saved)}`);
    // LABEL=text: whether an option with that text shows (in an open section) after the pick.
    if (process.env.LABEL) console.log(`  "${process.env.LABEL}" shown: ${await evaluate(`document.body.innerText.includes(${JSON.stringify(process.env.LABEL)})`)}`);
  }
  // BUILD=1: the project built with the last kernel picked, and the room the ROM panel shows and the assembler reported.
  if (process.env.BUILD) {
    await send('Page.navigate', {url: APP + '#/project'});
    await sleep(3000);
    await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()`);
    let text = '';
    for (let i = 0; i < 400; i++) { await sleep(500); text = await evaluate('document.body.innerText'); if (/Build succeeded|Build failed/i.test(text)) break; }
    console.log(/Build succeeded/i.test(text) ? 'BUILD SUCCEEDED' : /Build failed/i.test(text) ? 'BUILD FAILED' : 'NO RESULT');
    await sleep(1500);
    console.log('panel:', (await evaluate('document.body.innerText')).split('\n').filter((line) => /bytes free|ROM space|bank/i.test(line)).slice(0, 12).join('\n'));
  }
};
