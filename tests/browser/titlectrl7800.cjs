// Steps for cdp2c.cjs: Ctrl+click puts a title color back to the project's on the second console's Title tab (reported 2026-12-20:
// "ctrl+left click isn't resetting colors like i asked", then "maybe reset icon hotspot is too small"). title_7800.vcsgm, Title tab:
// P2C1 changed for the title (as the picker does) gets the dot; the dot's corner past the color is the color's target too; Ctrl+click on
// it puts the project's color back (the dot gone, the title's stored color the project's); the Reset button is at least 24 pixels.
// usage (from tests/browser): VCSGM_PATH=.../title_7800.vcsgm STEPS=./titlectrl7800.cjs node cdp2c.cjs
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
  await evaluate(`location.hash = '#/titlescreen'`);
  for (let i = 0; i < 30; i++) {
    await sleep(1000); if (await evaluate(`!!document.querySelector('.palettes-7800-row')`)) break;
  }
  await sleep(1500);
  const vm = `[...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.$options.name === 'Palettes7800')`;
  const stored = `JSON.stringify((JSON.parse(localStorage.getItem('vcs-game-maker.titleScreen')) || {}).palettes7800 || null)`;
  const project = await evaluate(`JSON.stringify(${vm}.palettes)`);
  const dots = () => evaluate(`document.querySelectorAll('.palettes-7800-row .palette-7800-color-set').length`);
  console.log('project', project, 'title', await evaluate(stored), 'dots', await dots());
  const before = await dots();
  const projectColor = JSON.parse(project)[2][0];
  await evaluate(`(() => { const v = ${vm}; v.setColor(v.rows[0], 2, 0, ${projectColor === 0x1C ? 0x2C : 0x1C}); return 1; })()`);
  await sleep(800);
  ok('changed color gets a dot', await dots() === before + 1, `${await dots()} stored ${await evaluate(stored)}`);
  const color = `document.querySelectorAll('.palettes-7800-row .palette-7800')[2].querySelectorAll('.palette-7800-color')[0]`;
  ok('dot corner is the color\'s target', await evaluate(`(() => { const r = ${color}.getBoundingClientRect();
    const hit = document.elementFromPoint(r.right + 2, r.top - 2); return !!hit && hit.closest('.palette-7800-color') === ${color}; })()`),
  await evaluate(`(() => { const r = ${color}.getBoundingClientRect(); const hit = document.elementFromPoint(r.right + 2, r.top - 2);
    return hit ? hit.className : 'none'; })()`));
  ok('title mentions Ctrl+click', /Ctrl\+click/.test(await evaluate(`${color}.querySelector('[title]').title`)),
      await evaluate(`${color}.querySelector('[title]').title`));
  await evaluate(`${color}.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, ctrlKey: true}))`);
  await sleep(800);
  ok('ctrl+click: dot gone', await dots() === before, `${await dots()}`);
  ok('stored color the project\'s', JSON.parse(await evaluate(stored))[2][0] === projectColor, await evaluate(stored));
  const size = await evaluate(`(() => { const r = document.querySelector('.palettes-7800-reset-btn').getBoundingClientRect();
    return Math.min(r.width, r.height); })()`);
  ok('reset button at least 24px', size >= 24, `${size}`);
  console.log(failed ? `${failed} FAILED` : 'ALL PASS');
};
