// Steps for cdp2c.cjs: a trigger set off by sprites past Sprite 31 on the second console's Scene tab (asked 2026-12-17). Opens VCSGM_PATH
// (scene128_7800.vcsgm, tests/projects/mkscene128_7800.cjs: Door set off by Sprite 100 alone, two rows after the offset areas):
// (1) the trigger's sprites read back as Sprite 100 (object 103) alone, and the list offers Sprite 0 to 127; (2) Sprite 127 (object 130) and
// Sprite 10 (object 13) checked: the stored values have their bits (row 1 byte 0 bit 0, row 2 byte 7 bit 5), header value 6 stays 2;
// (3) all past Sprite 9 unchecked but Sprite 10: one row, header value 6 is 1; (4) none past the ball: no rows, header 0; Undo puts (3) back.
// usage (from tests/browser): VCSGM_PATH=.../scene128_7800.vcsgm STEPS=./scenetrig7800.cjs node cdp2c.cjs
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
  const ALL = `(() => { const out = []; const walk = (v) => { out.push(v); v.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__); return out; })()`;
  const SE = `${ALL}.find((v) => v && typeof v.handleTriggerMask === 'function')`;
  const SC = `(${SE}).scenes.find((s) => s.table.id === 10)`;
  await evaluate(`(${SE}).selectTrigger(${SC}, 0)`);
  await sleep(500);
  const state = () => evaluate(`(() => { const vm = ${SE}; const t = vm.selectedTrigger(${SC}); const table = ${SC}.table;
    const v = table.values; const rows = v[5]; const at = 8 * (1 + v[2] + v[3] + v[4]);
    return 'mask ' + JSON.stringify(t.mask) + ' | header 6: ' + rows + ' | rows ' + JSON.stringify(v.slice(at, at + 8 * rows)) + ' | values ' + v.length +
      ' | notes ' + (table.valueNotes || []).length; })()`);
  console.log('(1)', await state(), '| list', await evaluate(`(() => { const o = (${SE}).triggerObjects(); return o.length + ' objects, ' + (${SE}).objectLabel(o[0]) + ' to ' + (${SE}).objectLabel(o.filter((x) => x >= 13).pop()); })()`));
  await evaluate(`(${SE}).handleTriggerMask(${SC}, 130, true)`);
  await sleep(300);
  await evaluate(`(${SE}).handleTriggerMask(${SC}, 13, true)`);
  await sleep(500);
  console.log('(2)', await state());
  await evaluate(`(${SE}).handleTriggerMask(${SC}, 130, false)`);
  await sleep(300);
  await evaluate(`(${SE}).handleTriggerMask(${SC}, 103, false)`);
  await sleep(500);
  console.log('(3)', await state());
  await evaluate(`(${SE}).handleTriggerMask(${SC}, 13, false)`);
  await sleep(500);
  console.log('(4)', await state());
  await evaluate(`(${SE}).handleUndo(${SC})`);
  await sleep(500);
  console.log('(4) undo', await state());
  console.log('errors', await evaluate("(window.__errors || []).join(' | ')"));
};
