// Steps for cdp2c.cjs: a playfield's palettes kept apart from the project's on the second console (asked 2026-12-17: "make sure palettes
// are unique to playfield background and are not being interfered with"). Opens VCSGM_PATH (a project whose background 1 sets some colors,
// e.g. Passage: P4 and P5C2): once loaded, each background stores all 24 colors (those it set, the project's for the others);
// the project's P3C1 set to $46 on the Sprites tab leaves the background's P3C1 as it was; the Playfield tab's map pictures are drawn in
// the background's colors (the tile canvases' colors counted); "Use the project's color" (null) copies the project's color in.
// usage (from tests/browser): VCSGM_PATH=... STEPS=./pfpalfull7800.cjs node cdp2c.cjs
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
  const ALL = `(() => { const out = []; const walk = (v) => { out.push(v); v.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__); return out; })()`;
  const PAL = `${ALL}.find((v) => v && v.$options.name === 'Palettes7800')`;
  const stored = () => evaluate(`(() => { const b = JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')); const c = JSON.parse(localStorage.getItem('vcs-game-maker.configuration'));
    return 'project P3 ' + JSON.stringify((c.palettes7800 || [])[3]) + ' | ' + b.backgrounds.map((g) => 'background ' + g.id + ' ' + JSON.stringify(g.palettes7800)).join(' | '); })()`);
  console.log('(1) on load:', await stored());
  await send('Page.navigate', {url: APP + '#/player'});
  await sleep(5000);
  await evaluate(`(() => { const p = ${PAL}; p.setColor(p.rows[0], 3, 0, 0x46); })()`);
  await sleep(1000);
  console.log('(2) project P3C1 $46 on the Sprites tab:', await stored());
  await send('Page.navigate', {url: APP + '#/background'});
  await sleep(6000);
  const BE = `${ALL}.find((v) => v && v.$options.name === 'Background7800Editor')`;
  console.log('(3) map pictures of background 1, P3C1 color css:', await evaluate(`(() => { const vm = ${BE}; const m = vm.mapTilePictures && vm.mapTilePictures[1];
    const tile1 = m && (m.get ? m.get(1) : m[1]); return JSON.stringify(tile1 ? (tile1.flat ? [...new Set(tile1.flat())] : tile1) : null).slice(0, 200); })()`));
  // (Background 1 selected: its row; P3C2 set, then Use the project's color on P3C1.)
  await evaluate(`(() => { const vm = ${BE}; vm.selectMap(vm.backgrounds[0].id); return 1; })()`);
  await sleep(1000);
  console.log('(4) palettes row of', await evaluate(`(() => { const p = ${PAL}; return p.rows[0].label + ' owner ' + (p.rows[0].owner && p.rows[0].owner.id) + ' | ' + p.setCount + ' changed'; })()`));
  await evaluate(`(() => { const p = ${PAL}; p.setColor(p.rows[0], 3, 0, null); })()`);
  await sleep(1000);
  console.log('(5) background 1 P3C1 to the project\'s:', await stored());
  console.log('errors', await evaluate("(window.__errors || []).join(' | ')"));
};
