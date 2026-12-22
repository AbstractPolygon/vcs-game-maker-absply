// Steps for cdp2c.cjs (cardpartsnap): a snapshot of the card parts' computed styles on every card tab (UI cleanup item 3,
// 2026-12-21): the drag strips, fold buttons, ID badges, corner toolbars and list items, each as its classes, place and the style
// fields that tell them apart. Written as JSON to SNAP; compare two with flatbtnposdiff.cjs (page order). PARTS: another selector
// (the pinned toolbars: TOOLBARS=1); SCROLL=n: each tab scrolled n pixels first (HEIGHT=600: a shorter window, so they can);
// DARK=1, SOFT=1: Dark Mode, Soft Colors. OPEN=1: every card opened first.
// usage (from tests/browser): [VCSGM_PATH=...] SNAP=C:/tmp/before.json [TABS=player,...] [TOOLBARS=1] [SCROLL=60] STEPS=./cardpartsnap.cjs
//   node cdp2c.cjs
const fs = require('fs');
const ALL = 'titlescreen,player,pictures,background,scene,soundfx,vox,text,data';
const TOOLBARS = '.data-toolbar, .scene-toolbar, .soundfx-toolbar, .music-toolbar, .project-toolbar, .generated-code-toolbar, ' +
  '[class*="-folder-toolbar"], .graphic-editor-toolbar, .card-folder-bar';
const PARTS = process.env.PARTS || (process.env.TOOLBARS ? TOOLBARS : null) || '[class*="-drag-handle"], [class*="-collapse-btn"], [class*="-id-badge"], [class*="-corner-toolbar"], ' +
  '[class*="-toolbar-top-right"], .entry-list-item, .entry-list-item > .v-list-item__content';
const FIELDS = ['position', 'top', 'left', 'right', 'height', 'fontSize', 'fontFamily', 'opacity', 'paddingTop', 'paddingRight',
  'paddingBottom', 'paddingLeft', 'gap', 'display', 'zIndex', 'alignItems', 'boxShadow', 'cursor', 'overflow', 'minWidth', 'lineHeight',
  'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'backgroundColor', 'borderBottomWidth', 'borderBottomStyle', 'borderBottomColor',
  'transition'];
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1600, height: +(process.env.HEIGHT || 1400), deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))`)) break;
  }
  await sleep(2000);
  if (process.env.VCSGM_PATH) {
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
    await sleep(4000);
  }
  if (process.env.DARK) await evaluate(`document.querySelector('.v-application').classList.add('dark-mode')`);
  if (process.env.SOFT) await evaluate(`document.querySelector('.v-application').classList.add('desaturate-app-colors')`);
  const out = {};
  for (const tab of (process.env.TABS || ALL).split(',')) {
    await evaluate(`location.hash = '#/${tab}'`);
    await sleep(4000);
    for (let i = 0; process.env.OPEN && i < 4; i++) {
      await evaluate(`document.querySelectorAll('.v-main .card-collapse-btn').forEach((b) => { if (/^Expand/.test(b.title)) b.click(); })`);
      await sleep(1000);
    }
    if (process.env.SCROLL) {
      await evaluate(`for (const el of document.querySelectorAll('.v-main .editor-container, .v-main .code-scroll-wrapper')) el.scrollTop = ${+process.env.SCROLL}`);
      await sleep(800);
    }
    out[tab] = await evaluate(`[...document.querySelectorAll('.v-main').values()].flatMap((main) => [...main.querySelectorAll(${JSON.stringify(PARTS)})])
      .map((el) => { const r = el.getBoundingClientRect(); if (!r.width && !r.height) return null; const cs = getComputedStyle(el);
        const row = {cls: [...el.classList].filter((c) => /drag-handle|collapse-btn|id-badge|corner-toolbar|toolbar|entry-list-item|v-list-item__content|card-folder-bar|pinned/.test(c)).join('.'),
          rect: [r.x, r.y, r.width, r.height].map(Math.round).join(',')};
        for (const f of ${JSON.stringify(FIELDS)}) row[f] = cs[f];
        return row; }).filter(Boolean)`);
    console.log(tab, out[tab].length);
  }
  fs.writeFileSync(process.env.SNAP, JSON.stringify(out, null, 1));
};
