// Steps for cdp2c.cjs (flatbtnsnap): a snapshot of every icon button's look on every tab (UI cleanup, 2026-12-21): for each tab of
// TABS, each visible icon button (.v-btn--icon) as its classes, its icon's color at rest and with :hover forced, its background, its
// ::before display, its size and whether it is disabled. Written as JSON to SNAP, to compare before and after a style change
// (flatbtndiff.cjs).
// usage (from tests/browser): VCSGM_PATH=... SNAP=C:/tmp/before.json [TABS=project,player,...] [DARK=1 (Dark Mode)] [SOFT=1 (Soft Colors)] STEPS=./flatbtnsnap.cjs node cdp2c.cjs
const fs = require('fs');
const ALL = 'project,titlescreen,player,pictures,background,scene,soundfx,music,scorefont,vox,text,data,configuration,generated';
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1600, height: 1400, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000); if (await evaluate(`[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))`)) break;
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
  await send('DOM.enable', {});
  await send('CSS.enable', {});
  const out = {};
  for (const tab of (process.env.TABS || ALL).split(',')) {
    await evaluate(`location.hash = '#/${tab}'`);
    await sleep(4000);
    const doc = await send('DOM.getDocument', {depth: -1});
    const nodes = (await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: '.v-main .v-btn--icon'})).result.nodeIds;
    const rows = [];
    const counts = {};
    for (const nodeId of nodes) {
      const {result} = await send('DOM.resolveNode', {nodeId});
      const call = async (fn) => (await send('Runtime.callFunctionOn', {objectId: result.object.objectId, functionDeclaration: fn, returnByValue: true})).result.result.value;
      const info = await call(`function() { const r = this.getBoundingClientRect(); if (!r.width) return null;
        const icon = this.querySelector('.v-icon'); const cs = getComputedStyle(this); const before = getComputedStyle(this, '::before');
        return {cls: [...this.classList].filter((c) => !/^(v-btn|v-btn--icon|v-btn--round|theme--light|theme--dark|v-size--.*|v-btn--is-elevated|v-btn--has-bg|v-btn--absolute|v-btn--top|v-btn--left)$/.test(c)).join('.'),
          rest: icon ? getComputedStyle(icon).color : null, bg: cs.backgroundColor, before: before.display + '/' + before.opacity,
          size: Math.round(r.width) + 'x' + Math.round(r.height), icon: icon ? getComputedStyle(icon).fontSize : null, disabled: this.disabled,
          opacity: cs.opacity}; }`);
      if (!info) continue;
      await send('CSS.forcePseudoState', {nodeId, forcedPseudoClasses: ['hover']});
      // (Past the icon's color transition, 0.15s.)
      await sleep(250);
      info.hover = await call(`function() { const icon = this.querySelector('.v-icon'); return icon ? getComputedStyle(icon).color : null; }`);
      await send('CSS.forcePseudoState', {nodeId, forcedPseudoClasses: []});
      const key = info.cls || '(none)';
      counts[key] = (counts[key] || 0) + 1;
      rows.push({key: key + '#' + counts[key], ...info});
    }
    out[tab] = rows;
    console.log(tab, rows.length);
  }
  fs.writeFileSync(process.env.SNAP, JSON.stringify(out, null, 1));
};
