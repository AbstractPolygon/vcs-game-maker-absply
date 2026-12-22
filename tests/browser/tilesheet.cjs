// Steps for cdp2c.cjs: the Playfield tab's tile sheet (the Tiles section's zoom below 100%): each tile's place, its card's and its
// picture's (canvas) left and right edges, and the gap to the tile before, at ZOOM (default 0.5).
// usage (from tests/browser): VCSGM_PATH=... [ZOOM=0.5] STEPS=./tilesheet.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1600, height: 1400, deviceScaleFactor: 1, mobile: false});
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
  await evaluate('location.hash = \'#/background\'');
  await sleep(4000);
  const zoom = Number(process.env.ZOOM || 0.5);
  for (let i = 0; i < 8; i++) {
    const shown = await evaluate('(() => { const e = [...document.querySelectorAll(\'.v-main .tiles-controls *\')].find((x) => /^\\d+%$/.test(x.textContent.trim()) && !x.children.length); return e ? e.textContent.trim() : \'\'; })()');
    if (parseFloat(shown) / 100 <= zoom) break;
    await evaluate('(() => { const b = [...document.querySelectorAll(\'.v-main .tiles-controls button\')].find((x) => /out/i.test(x.title || x.getAttribute(\'aria-label\') || \'\') || x.querySelector(\'.mdi-magnify-minus, .mdi-magnify-minus-outline\')); if (b) b.click(); })()');
    await sleep(800);
  }
  console.log(await evaluate(`(() => {
    const row = document.querySelector('.v-main .tiles-row');
    if (!row) return 'no tiles row';
    const out = ['sheet ' + row.classList.contains('tiles-sheet') + ' zoom ' + (([...document.querySelectorAll('.v-main .tiles-controls *')].find((x) => /^\\d+%$/.test(x.textContent.trim()) && !x.children.length) || {}).textContent || '?')];
    let last = null;
    [...row.children].forEach((t, i) => {
      const r = t.getBoundingClientRect();
      const card = t.querySelector('.v-card');
      const cv = t.querySelector('canvas');
      const c = card ? card.getBoundingClientRect() : null;
      const p = cv ? cv.getBoundingClientRect() : null;
      out.push(i + ' tile ' + r.left.toFixed(2) + '-' + r.right.toFixed(2) + ' (' + r.width.toFixed(2) + ')' + (last === null ? '' : ' gap ' + (r.left - last).toFixed(2)) +
        (c ? ' card ' + c.left.toFixed(2) + '-' + c.right.toFixed(2) : '') + (p ? ' pic ' + p.left.toFixed(2) + '-' + p.right.toFixed(2) + ' top ' + p.top.toFixed(2) : '') +
        ' ' + t.className);
      last = r.right;
    });
    return out.join('\\n');
  })()`));
};
