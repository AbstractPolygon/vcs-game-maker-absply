// Steps for cdp2c.cjs: Reset and Ctrl+C / Ctrl+V of a palette on the second console (asked 2026-12-20: "add a way to reset default
// palettes back to their original colors. also, if a palette is selected, user should be able to copy/paste the colors to another
// palette"; then "just allow ctrl+c/ctrl+v as well as mac version"). bg_7800.vcsgm (tests/projects/mkbg7800.cjs), Playfield tab:
// no background selected, P1 clicked and Ctrl+C, P3 clicked and Ctrl+V (P3 then P1's colors in the project's palettes), Undo puts P3
// back, Cmd+V (metaKey) pastes again; no Reset on the project's palettes (asked the same day: "per-tab not across all tabs": the Sprites,
// Pictures and Playfield tabs all show them). Background 1 selected: P5 clicked and Ctrl+V
// gives the background P1's colors there (not the project's), Reset leaves none apart. A Ctrl+C with no card clicked (after a click
// elsewhere) copies nothing new.
// usage (from tests/browser): VCSGM_PATH=.../bg_7800.vcsgm STEPS=./palcopy7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  let failed = 0;
  const ok = (name, pass, detail) => {
    if (!pass) failed++;
    console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  };
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 2000, deviceScaleFactor: 1, mobile: false});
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
    await sleep(1000); if (await evaluate(`!!document.querySelector('.tile-map-canvas')`)) break;
  }
  await sleep(1500);
  const DEFAULTS = JSON.stringify([0x30, 0x80, 0xC0, 0x10, 0x50, 0x20, 0xA0, 0x00].map((hue) => [hue + 4, hue + 10, 0x0F]));
  const project = `JSON.stringify((JSON.parse(localStorage.getItem('vcs-game-maker.configuration')) || {}).palettes7800 || null)`;
  const background = `JSON.stringify(JSON.parse(localStorage.getItem('vcs-game-maker.backgrounds')).backgrounds[0].palettes7800 || null)`;
  const card = (p) => `[...document.querySelector('.graphic-editor-toolbar .palettes-7800-row').querySelectorAll('.palette-7800')][${p}]`;
  const click = async (p) => {
    await evaluate(`${card(p)}.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true}))`);
    await sleep(500);
  };
  const key = async (letter, meta = false) => {
    await evaluate(`document.body.dispatchEvent(new KeyboardEvent('keydown', {key: '${letter}', ${meta ? 'metaKey' : 'ctrlKey'}: true,
      bubbles: true, cancelable: true}))`);
    await sleep(600);
  };
  const shownColors = (p) => evaluate(`(() => { const vm = [...document.querySelectorAll('*')].map((el) => el.__vue__)
    .find((each) => each && each.$options.name === 'Palettes7800'); return JSON.stringify(vm.rows[0].palettes[${p}]); })()`);
  const p1 = await shownColors(1);
  const p3 = await shownColors(3);
  console.log('P1', p1, 'P3', p3, 'project', await evaluate(project));
  await click(1);
  ok('P1 marked', await evaluate(`${card(1)}.classList.contains('palette-7800-focused')`), '');
  await key('c');
  await click(3);
  ok('P3 marked, P1 not', await evaluate(`${card(3)}.classList.contains('palette-7800-focused') &&
    !${card(1)}.classList.contains('palette-7800-focused')`), '');
  await key('v');
  ok('P3 has P1 colors', await shownColors(3) === p1, `${await shownColors(3)} stored ${await evaluate(project)}`);
  await evaluate(`[...document.querySelectorAll('button')].find((b) => /undo/i.test(b.title || '')).click()`);
  await sleep(800);
  ok('undo puts P3 back', await shownColors(3) === p3, await shownColors(3));
  await key('v', true);
  ok('Cmd+V pastes', await shownColors(3) === p1, await shownColors(3));
  const reset = `document.querySelector('.graphic-editor-toolbar .palettes-7800-reset-btn')`;
  ok('no reset on the project\'s palettes', !(await evaluate(`!!${reset}`)), '');
  // (A click elsewhere lets the card go: Ctrl+C then copies nothing, and the page's usual copy goes on.)
  await evaluate(`document.querySelector('.tile-map-canvas').dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}))`);
  await sleep(300);
  ok('click elsewhere unmarks', !(await evaluate(`!!document.querySelector('.palette-7800-focused')`)), '');
  // (Background 1 selected: its colors.)
  await evaluate(`[...document.querySelectorAll('.background-card')][0].click()`);
  await sleep(800);
  await click(5);
  await key('v');
  const defaultP1 = JSON.stringify(JSON.parse(DEFAULTS)[1]);
  ok('background P5 has P1 colors', await shownColors(5) === p1, `${await shownColors(5)} stored ${await evaluate(background)}`);
  ok('project P5 unchanged', await evaluate(project) === 'null' || JSON.parse(await evaluate(project))[5].join() !== JSON.parse(p1).join(),
    `${await evaluate(project)} (default P1 ${defaultP1})`);
  ok('reset title for background', /background 1/.test(await evaluate(`${reset}.title`)), await evaluate(`${reset}.title`));
  await evaluate(`${reset}.click()`);
  await sleep(800);
  ok('background reset', await evaluate(`document.querySelectorAll('.graphic-editor-toolbar .palette-7800-color-set').length`) === 0,
    await evaluate(background));
  console.log(failed ? `${failed} FAILED` : 'ALL PASS');
};
