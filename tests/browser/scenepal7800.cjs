// Steps for cdp2c.cjs: the Scene tab's picture in the colors of the scene's background on the second console (reported 2026-12-17:
// "palette looks wrong on scenes now"). Opens VCSGM_PATH (a project whose background sets palette colors, e.g. P4), and counts on each
// scene's picture the pixels of each palette color: the background's colors are there, the project's it replaces are not.
// usage (from tests/browser): VCSGM_PATH=... STEPS=./scenepal7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1600, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await send('Page.navigate', {url: APP + '#/scene'});
  await sleep(6000);
  for (let k = 0; k < 2; k++) { await evaluate("[...document.querySelectorAll('.v-icon.mdi-chevron-down')].forEach((i) => { const b = i.closest('button'); if (b) b.click(); })"); await sleep(1200); }
  const out = await evaluate(`(() => {
    const config = JSON.parse(localStorage.getItem('vcs-game-maker.configuration'));
    const backgrounds = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds'));
    const tables = JSON.parse(localStorage.getItem('vcs-game-maker.dataTables'));
    const scenes = (tables.dataTables || tables).filter((t) => t.scene);
    const lines = [];
    lines.push('project palettes ' + JSON.stringify(config.palettes7800));
    (backgrounds.backgrounds || []).forEach((b) => lines.push('background ' + b.id + ' palettes ' + JSON.stringify(b.palettes7800 || null)));
    [...document.querySelectorAll('canvas[id^=scene-canvas-]')].forEach((canvas) => {
      const ctx = canvas.getContext('2d');
      const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const counts = {};
      for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const css = '#' + [d[i], d[i + 1], d[i + 2]].map((n) => n.toString(16).padStart(2, '0')).join(''); counts[css] = (counts[css] || 0) + 1; }
      const id = canvas.id.replace('scene-canvas-', '');
      const scene = scenes.find((t) => String(t.id) === id);
      lines.push('scene ' + id + ' background ' + (scene ? scene.values && scene.values[0] : '?') + ': ' + Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([c, n]) => c + ' ' + n).join(', '));
    });
    return lines.join('\\n');
  })()`);
  console.log(out);
  console.log('errors', await evaluate("(window.__errors || []).join(' | ')"));
};
