// Steps for cdp2c.cjs: copying and pasting a trigger on the Scene tab (asked 2026-12-22; views/SceneEditor.vue handleCopyPasteKey), with
// real key events. Opens VCSGM_PATH (two scenes, the first with a trigger: pointtrig_std.vcsgm, scene_7800.vcsgm ...): (1) the first
// scene's trigger selected (the card's chips show only when it is open), Ctrl+C, Ctrl+V: a second trigger, "<name> copy", 8 right and 8 down, selected; (2) Ctrl+V again:
// "<name> copy 2"; (3) the second scene's card selected, Ctrl+V: the trigger there with its name, at its place;
// (4) Ctrl+Z: the second scene's trigger gone again. Prints each scene's triggers (name left,top width x height).
// usage (from tests/browser): VCSGM_PATH=.../pointtrig_std.vcsgm STEPS=./scenecopy.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1600, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000); if (await evaluate('[...document.querySelectorAll(\'button\')].some((b) => /update rom|rom up to date/i.test(b.textContent))')) break;
  }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await send('Page.navigate', {url: APP + '#/scene'});
  await sleep(6000);
  const ALL = `(() => { const out = []; const walk = (v) => { out.push(v); v.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__); return out; })()`;
  const SE = `${ALL}.find((v) => v && typeof v.handleTriggerMask === 'function')`;
  const list = () => evaluate(`JSON.stringify((${SE}).scenes.map((s) => (s.triggers || []).map((t) => t.name + ' ' + t.left + ',' + t.top + ' ' + t.width + 'x' + t.height)))`);
  const selectedNow = () => evaluate(`JSON.stringify((${SE}).selected)`);
  const ctrl = async (k) => {
    const code = k.toUpperCase().charCodeAt(0);
    await send('Input.dispatchKeyEvent', {type: 'keyDown', key: k, code: `Key${k.toUpperCase()}`, windowsVirtualKeyCode: code, modifiers: 2});
    await send('Input.dispatchKeyEvent', {type: 'keyUp', key: k, code: `Key${k.toUpperCase()}`, windowsVirtualKeyCode: code, modifiers: 2});
    await sleep(500);
  };
  console.log('start', await list());
  await evaluate(`(${SE}).selectTrigger((${SE}).scenes[0], 0)`);
  await sleep(400);
  console.log('selected', await selectedNow());
  await ctrl('c');
  await ctrl('v');
  console.log('(1)', await list(), 'selected', await selectedNow());
  await ctrl('v');
  console.log('(2)', await list());
  const second = await evaluate(`(${SE}).scenes[1].table.id`);
  await evaluate(`(${SE}).selectCard(${second})`);
  await sleep(400);
  await ctrl('v');
  console.log('(3)', await list(), 'selected', await selectedNow());
  await ctrl('z');
  console.log('(4)', await list());
};
