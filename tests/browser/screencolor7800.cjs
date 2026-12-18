// Steps for cdp2c.cjs: on the second console's Playfield tab, prints the Screen color swatch's title and the map's corner pixel, picks
// color $35 for the screen with real clicks, prints the setting, the title and the corner pixel again, then builds and prints the program's
// BACKGRND line; then picks "Use the default", builds again and prints the BACKGRND line. Needs tests/hooks/hook_7800.cjs on.
// SELECT=1: background 1's card selected first, so the swatch sets that background's screen color (its card's screenColor7800, the
// build's _bgscr table) instead of the project's.
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./screencolor7800.cjs node cdp2c.cjs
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
  await evaluate(`location.hash = '#/background'`);
  for (let i = 0; i < 30; i++) {
    await sleep(1000); if (await evaluate(`document.querySelectorAll('.tile-map-canvas').length`)) break;
  }
  await sleep(1500);
  const click = async (expr) => {
    const [x, y] = JSON.parse(await evaluate(`(() => { const e = ${expr}; if (!e) return '[0,0]'; e.scrollIntoView({block: 'end'});
      const r = e.getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })()`));
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', clickCount: 1, buttons: 1});
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button: 'left', clickCount: 1, buttons: 0});
    await sleep(800);
  };
  if (process.env.SELECT) {
    await evaluate(`document.querySelector('.background-card').click()`);
    await sleep(800);
    console.log('selected cards:', await evaluate(`document.querySelectorAll('.background-card-selected').length`));
  }
  const swatch = `[...document.querySelectorAll('.color-swatch-picker-dot')].find((d) => /screen's background|screen color/.test(d.title || ''))`;
  const report = async (when) => {
    console.log(when, 'title:', await evaluate(`(${swatch} || {}).title || '(no swatch)'`));
    console.log(when, 'setting:', await evaluate(`JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.configuration') || '{}').screenColor7800)`),
        'background 1:', await evaluate(`JSON.stringify(((JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds') || '{}').backgrounds || [])
          .find((b) => b.id === 1) || {}).screenColor7800)`));
    // (The colors of the map's pixels, the most common first: the empty cells show the screen color.)
    console.log(when, 'map colors:', await evaluate(`(() => { const c = document.querySelector('.tile-map-canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const n = {}; for (let i = 0; i < d.length; i += 4) { const k = d[i] + ',' + d[i + 1] + ',' + d[i + 2]; n[k] = (n[k] || 0) + 1; }
      return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k + ' x' + v).join(' | '); })()`));
  };
  const build = async (when) => {
    await sleep(3000);
    if (process.env.DEBUG) console.log(when, 'buttons:', await evaluate(`[...document.querySelectorAll('button')].map((b) => b.textContent.trim()).filter((t) => /rom/i.test(t)).join(' | ')`));
    await evaluate('window.__vcs7800src = null; window.__vcs7800files = null');
    await evaluate(`(() => { const btn = [...document.querySelectorAll('button')].find((b) => /update rom/i.test(b.textContent)); if (btn) btn.click(); return 1; })()`);
    for (let i = 0; i < 60; i++) {
      await sleep(500);
      if (await evaluate('!!window.__vcs7800src')) break;
    }
    // (Until the compile is done too, so the next click starts a new build.)
    for (let i = 0; i < 60; i++) {
      await sleep(500);
      if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /rom up to date/i.test(b.textContent))`)) break;
    }
    console.log(when, 'build:', await evaluate(`((window.__vcs7800src || '').match(/BACKGRND\\s*=\\s*\\S+|_bgscr\\s+\\.byte [^\\n]*/g) || ['(none)']).join(' | ')`));
  };
  await report('before');
  await build('before');
  await click(swatch);
  await click(`[...document.querySelectorAll('.menuable__content__active .palette-swatch')][0x35]`);
  await report('after');
  await build('after');
  await click(swatch);
  await click(`[...document.querySelectorAll('.menuable__content__active button')].find((b) => /use the default/i.test(b.textContent))`);
  await report('default');
  await build('default');
};
