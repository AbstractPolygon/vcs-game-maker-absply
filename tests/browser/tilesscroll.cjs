// Steps for cdp2c.cjs: the Tiles section of the Playfield tab pinned under the toolbar while the tab scrolls, with it opened and closed (and
// the toolbar's Palettes section, on the second console, opened and closed). After each step, and after scrolling a little more, prints the
// tab's scroll, the toolbar's bottom, and the Tiles section's top and bottom in the window: pinned, its top is the toolbar's bottom and stays
// there as the tab scrolls.
// usage (from tests/browser): VCSGM_PATH=.../bgpal_7800.vcsgm (or a 2600 project with tiles) STEPS=./tilesscroll.cjs node cdp2c.cjs
// (TILES2600=1 makes tiles of a 2600 project's backgrounds first; SWEEP=1, FRAMES=1 or SHOTS=folder the other checks below; WIDTH, HEIGHT
// and DPR the window.)
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: Number(process.env.WIDTH || 1400), height: Number(process.env.HEIGHT || 900), deviceScaleFactor: Number(process.env.DPR || 1), mobile: false});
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
    await sleep(1000); if (await evaluate(`!!document.querySelector('.tiles-section')`)) break;
  }
  await sleep(1500);
  if (process.env.TILES2600) {
    await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Playfield to tiles'); if (b) b.click(); })()`);
    await sleep(800);
    await evaluate(`(() => { const b = [...document.querySelectorAll('.v-dialog--active button')].find((x) => x.textContent.trim() === 'Make tiles'); if (b) b.click(); })()`);
    await sleep(1500);
  }
  // (Every scrolling element up from the Tiles section: the one that scrolls the tab.)
  const scroller = `(() => { let e = document.querySelector('.tiles-section').parentElement;
    while (e && !(e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
    return e || document.scrollingElement; })()`;
  const show = async (label) => {
    await sleep(500);
    console.log(label.padEnd(40), await evaluate(`(() => { const s = ${scroller}; const t = document.querySelector('.tiles-section').getBoundingClientRect();
      const bar = document.querySelector('.tiles-section').parentElement.querySelector('.graphic-editor-toolbar, .editor-toolbar-row') ;
      const tb = [...document.querySelectorAll('.tiles-section')][0].previousElementSibling;
      const sticky = getComputedStyle(document.querySelector('.tiles-section')).top;
      const toolbars = [...document.querySelectorAll('*')].filter((e) => getComputedStyle(e).position === 'sticky' && !e.classList.contains('tiles-section'))
        .map((e) => e.className.split(' ')[0] + ':' + Math.round(e.getBoundingClientRect().top) + '-' + Math.round(e.getBoundingClientRect().bottom));
      return 'scroll ' + Math.round(s.scrollTop) + '/' + (s.scrollHeight - s.clientHeight) + ' (' + (s.className || s.tagName).split(' ')[0] + ')  tiles ' +
        Math.round(t.top) + '-' + Math.round(t.bottom) + ' top:' + sticky + '  sticky ' + toolbars.join(' '); })()`));
  };
  const scrollBy = (n) => evaluate(`(() => { const s = ${scroller}; s.scrollTop += ${n}; })()`);
  const toggle = (selector) => evaluate(`(() => { const h = document.querySelector('${selector}'); if (!h) return 'none'; h.click(); return 'ok'; })()`);
  // (Every frame for half a second after a change: the toolbar's bottom and the Tiles section's top in the window, and the gap between them.)
  const frames = (label, action) => evaluate(`new Promise((done) => { const s = ${scroller}; const t = document.querySelector('.tiles-section');
    const bar = document.querySelector('.graphic-editor-toolbar'); const out = []; const t0 = performance.now();
    (${action})(s);
    const step = () => { const b = bar.getBoundingClientRect().bottom; const r = t.getBoundingClientRect().top;
      out.push(Math.round(performance.now() - t0) + 'ms bar ' + b.toFixed(1) + ' tiles ' + r.toFixed(1) + ' gap ' + (r - b).toFixed(1) + ' scroll ' + Math.round(s.scrollTop));
      if (performance.now() - t0 < 500) requestAnimationFrame(after); else done(out.join('\\n')); };
    const after = () => setTimeout(step, 0); requestAnimationFrame(after); })`).then((text) => console.log('--- ' + label + '\n' + text));
  // (Close-ups of the toolbar's bottom edge and the Tiles section's top, 8 times larger, at the top of the tab and pinned: SHOTS=folder.)
  if (process.env.SHOTS) {
    const fs = require('fs');
    for (const [name, top] of [['top', 0], ['scrolled 40', 40], ['pinned', 600]]) {
      await evaluate(`(() => { const s = ${scroller}; s.scrollTop = ${top}; })()`);
      await sleep(800);
      const y = await evaluate(`document.querySelector('.tiles-section').getBoundingClientRect().top`);
      const shot = await send('Page.captureScreenshot', {format: 'png', clip: {x: 0, y: y - 12, width: 400, height: 24, scale: Number(process.env.SCALE || 4)}});
      fs.writeFileSync(`${process.env.SHOTS}/${process.env.NAME || 'tiles'}-${name.replace(/ /g, '')}.png`, Buffer.from(shot.result.data, 'base64'));
      console.log(name, 'tiles top', y, await evaluate(`(() => { const e = document.elementFromPoint(200, ${y} - 1); const f = document.elementFromPoint(200, ${y});
        return (e && e.className) + ' | ' + (f && f.className); })()`));
    }
    return;
  }
  // (The tab scrolled 10 pixels at a time from the top: each step where the Tiles section moved other than with the tab (in its place in the
  // tab) or than staying put (pinned) printed, with the toolbar's and the folders' heights. SWEEP=1, twice: the section open, then closed.)
  if (process.env.SWEEP) {
    for (const state of ['open', 'closed']) {
      if (state === 'closed') {
        await evaluate(`(() => { const s = ${scroller}; s.scrollTop = 0; })()`);
        await sleep(500);
        await evaluate(`document.querySelector('.tiles-section .option-section-header').click()`);
        await sleep(800);
      }
      const out = await evaluate(`new Promise(async (done) => { const s = ${scroller}; const t = document.querySelector('.tiles-section');
        const bar = document.querySelector('.graphic-editor-toolbar'); const folders = document.querySelector('.playfield-folder-toolbar');
        const wait = () => new Promise((r) => setTimeout(r, 250)); const lines = []; let last = null;
        s.scrollTop = 0; await wait();
        for (let y = 0; y <= Math.min(900, s.scrollHeight - s.clientHeight); y += 10) {
          s.scrollTop = y; await wait();
          const top = t.getBoundingClientRect().top; const now = {y: s.scrollTop, top, bar: bar.getBoundingClientRect().height, folders: folders ? folders.getBoundingClientRect().height : 0};
          if (last) { const moved = top - last.top; const scrolled = now.y - last.y;
            if (Math.abs(moved) > 0.5 && Math.abs(moved + scrolled) > 0.5) lines.push('scroll ' + last.y + '->' + now.y + ': tiles ' + last.top.toFixed(1) + '->' + top.toFixed(1) +
              ' (moved ' + moved.toFixed(1) + ' for a scroll of ' + scrolled + ')  toolbar ' + last.bar.toFixed(1) + '->' + now.bar.toFixed(1) + '  folders ' + last.folders.toFixed(1) + '->' + now.folders.toFixed(1)); }
          last = now; }
        done(lines.join('\\n') || '(no other movement)'); })`);
      console.log('--- sweep, tiles ' + state + '\n' + out);
    }
    return;
  }
  if (process.env.FRAMES) {
    await frames('scroll 0 to 5', '(s) => { s.scrollTop = 5; }');
    await frames('scroll to 600', '(s) => { s.scrollTop = 600; }');
    await frames('close tiles', `() => document.querySelector('.tiles-section .option-section-header').click()`);
    await frames('open tiles', `() => document.querySelector('.tiles-section .option-section-header').click()`);
    await frames('scroll to 0', '(s) => { s.scrollTop = 0; }');
    await frames('close tiles at the top', `() => document.querySelector('.tiles-section .option-section-header').click()`);
    await frames('scroll to 300 closed', '(s) => { s.scrollTop = 300; }');
    await frames('open tiles at 300', `() => document.querySelector('.tiles-section .option-section-header').click()`);
    await frames('scroll to 600 again', '(s) => { s.scrollTop = 600; }');
    await frames('close palettes', `() => document.querySelector('.palettes-7800-collapse-btn').click()`);
    await frames('open palettes', `() => document.querySelector('.palettes-7800-collapse-btn').click()`);
    return;
  }
  await show('start');
  await scrollBy(600);
  await show('scrolled 600');
  for (const step of ['close tiles', 'open tiles']) {
    console.log(step, await toggle('.tiles-section > .option-section-header, .tiles-section .option-section-header'));
    await show(step);
    await scrollBy(40);
    await show(step + ', scrolled 40 more');
    await scrollBy(-80);
    await show(step + ', scrolled 80 back');
  }
  // (Opened and closed again with the tab scrolled only a little: the section in its place in the tab, not pinned. The first background card's
  // top printed too: pinned, the cards keep their place; not pinned, the section keeps its place.)
  const card = async () => evaluate(`Math.round(document.querySelector('.tiles-section').nextElementSibling.getBoundingClientRect().top)`);
  for (const at of [600, 50]) {
    await evaluate(`(() => { const s = ${scroller}; s.scrollTop = ${at}; })()`);
    await sleep(600);
    for (const step of ['close tiles', 'open tiles']) {
      const before = await card();
      await toggle('.tiles-section .option-section-header');
      await show(`${step} at ${at}`);
      console.log('   cards below the section: ' + before + ' -> ' + await card());
    }
  }
  // (The toolbar's Palettes section on the second console: its header, closed and opened.)
  const palettes = `document.querySelector('.palettes-7800-root > * > .palettes-7800-collapse-btn, .palettes-7800-collapse-btn')`;
  for (const step of ['close palettes', 'open palettes']) {
    const r = await evaluate(`(() => { const h = ${palettes}; if (!h) return 'none'; h.click(); return 'ok'; })()`);
    console.log(step, r);
    if (r === 'none') break;
    await show(step);
    await scrollBy(40);
    await show(step + ', scrolled 40 more');
  }
};
