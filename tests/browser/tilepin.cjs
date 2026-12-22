// Steps for cdp2c.cjs: the Playfield tab's toolbar and Tiles section pinned as one block. Scrolls the tab in STEP px steps (default 4) up
// to MAX (default 240) and at each prints the toolbar's top, the section's top less the toolbar's bottom (-1 at every step: one block),
// and, when the section has a top line, whether the line is what shows at its place (document.elementFromPoint). Then a click on the
// Tiles header, and again: its fold button's title before and after each (the section folds and opens).
// usage (from tests/browser): VCSGM_PATH=... [STEP=4] [MAX=240] [DARK=1] STEPS=./tilepin.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: Number(process.env.WIDTH || 1600), height: 900, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate('[...document.querySelectorAll(\'button\')].some((b) => /update rom|rom up to date/i.test(b.textContent))')) break;
  }
  await sleep(2000);
  if (process.env.VCSGM_PATH) {
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
    await sleep(4000);
  }
  if (process.env.DARK) await evaluate('document.querySelector(\'.v-application\').classList.add(\'dark-mode\')');
  await evaluate('location.hash = \'#/background\'');
  await sleep(4000);
  const lines = [];
  for (let y = 0; y <= Number(process.env.MAX || 240); y += Number(process.env.STEP || 4)) {
    lines.push(await evaluate(`(() => {
      const sec = document.querySelector('.v-main .tiles-section');
      if (!sec) return 'no tiles section';
      const box = sec.closest('.editor-container');
      box.scrollTop = ${y};
      return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
        const t = document.querySelector('.v-main .graphic-editor-toolbar').getBoundingClientRect();
        const s = sec.getBoundingClientRect();
        const d = sec.querySelector('.tiles-divider-top');
        let shown = 'no top line';
        if (d) {
          const r = d.getBoundingClientRect();
          const at = document.elementFromPoint(r.left + 40, r.top + 0.5);
          shown = at === d ? 'line shows' : 'LINE COVERED by ' + (at ? at.tagName.toLowerCase() + '.' + [...at.classList].join('.') : 'nothing');
        }
        done('scroll ' + box.scrollTop + ' toolbar top ' + t.top.toFixed(2) + ' section - toolbar bottom ' + (s.top - t.bottom).toFixed(2) + ' ' + shown);
      })));
    })()`));
  }
  // Only the lines where something changes, and the first and last.
  lines.forEach((l, i) => {
    const key = (x) => x.replace(/^scroll \d+ toolbar top [\d.-]+ /, '');
    if (i === 0 || i === lines.length - 1 || key(l) !== key(lines[i - 1]) || /COVERED|section - toolbar bottom (?!-1\.00)/.test(l)) console.log(l);
  });
  console.log('steps', lines.length, 'all one block', lines.every((l) => /section - toolbar bottom -1\.00/.test(l)), 'line covered at',
      lines.filter((l) => /COVERED/.test(l)).length);
  await evaluate('document.querySelector(\'.v-main .tiles-section\').closest(\'.editor-container\').scrollTop = 0');
  const title = () => evaluate('document.querySelector(\'.v-main .tiles-section > .option-section-header button\').title');
  const fold = [await title()];
  for (let i = 0; i < 2; i++) {
    await evaluate('document.querySelector(\'.v-main .tiles-section > .option-section-header\').click()');
    await sleep(800);
    fold.push(await title());
  }
  console.log('fold', fold.join(' > '));
};
