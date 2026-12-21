// Steps for cdp2c.cjs: picture frames on the Pictures tab (asked 2026-12-20: "pictures should also support multiple animation frames").
// pictures_7800.vcsgm (tests/projects/mkpictures7800.cjs, kept before frames: each picture its pixels alone, read as one frame).
// Checks: one frame each at the start; the + after the frames on Checks gives 2 frames (a copy; with a frame drawn on, a copy of it after it); its duration set to 12; Once; a format change to 160B
// changes both frames; delete of frame 2 leaves 1, Undo gives 2 back; the project saved as a file (the Save button's text) has frames
// with pixels as text; read back in and after a reload it has them.
// usage (from tests/browser): VCSGM_PATH=.../pictures_7800.vcsgm STEPS=./picframesui7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  let failed = 0;
  const ok = (name, pass, detail) => {
    if (!pass) failed++;
    console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  };
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1400, height: 1400, deviceScaleFactor: 1, mobile: false});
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
  await evaluate(`location.hash = '#/pictures'`);
  await sleep(4000);
  const vm = `[...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.handleAddFrame)`;
  const shape = `(() => { const v = ${vm}; return v.state.pictures.map((p) => p.id + ':' + (p.format7800 || '') + ':' + (p.loop === false ? 'once' : 'loop') +
    ':' + p.frames.map((f) => f.pixels[0].length + 'x' + f.pixels.length + '/' + f.duration).join(',')).join(' '); })()`;
  const start = await evaluate(shape);
  ok('one frame each', /^1:160A:loop:160x40\/8 2:160B:loop:64x144\/8$/.test(start), start);
  const card = `[...document.querySelectorAll('.picture-card')][0]`;
  await evaluate(`${card}.querySelector('.add-frame-buttom').click()`);
  await sleep(800);
  ok('add frame', /^1:160A:loop:160x40\/8,160x40\/8 /.test(await evaluate(shape)), await evaluate(shape));
  ok('two editors', await evaluate(`${card}.querySelectorAll('.pixel-editor-container canvas').length >= 2`), '');
  // (With a frame drawn on, as on the Sprite tab, the + puts a copy of it right after it, with its duration.)
  await evaluate(`(() => { const v = ${vm}; const p = v.state.pictures[0]; v.handleSetDuration(p, p.frames[0], 5);
    v.setActiveFrame(null, p.id, p.frames[0].id); })()`);
  await sleep(500);
  await evaluate(`${card}.querySelector('.add-frame-buttom').click()`);
  await sleep(800);
  const ids = await evaluate(`${vm}.state.pictures[0].frames.map((f) => f.id + '/' + f.duration).join(',')`);
  ok('add after the frame drawn on', ids === '1/5,3/5,2/8', ids);
  await evaluate(`(() => { const v = ${vm}; const p = v.state.pictures[0]; v.handleDeleteFrame(p, p.frames[1]); v.handleSetDuration(p, p.frames[0], 8);
    v.setActiveFrame(null, null, null); })()`);
  await sleep(500);
  await evaluate(`(() => { const v = ${vm}; const p = v.state.pictures[0]; v.handleSetDuration(p, p.frames[1], 12);
    v.changePicture(p, ['loop'], () => { p.loop = false; }); v.handleSetFormat(p, '160B'); })()`);
  await sleep(800);
  const changed = await evaluate(shape);
  ok('duration, once, format', /^1:160B:once:160x40\/8,160x40\/12 /.test(changed), changed);
  await evaluate(`(() => { const v = ${vm}; const p = v.state.pictures[0]; v.handleDeleteFrame(p, p.frames[1]); })()`);
  await sleep(800);
  ok('delete frame', /^1:160B:once:160x40\/8 /.test(await evaluate(shape)), await evaluate(shape));
  await evaluate(`[...document.querySelectorAll('button')].find((b) => /undo/i.test(b.title || '')).click()`);
  await sleep(800);
  ok('undo delete', /^1:160B:once:160x40\/8,160x40\/12 /.test(await evaluate(shape)), await evaluate(shape));
  // (The project as the Save button writes it: Project.vue's text of the project.)
  await evaluate(`location.hash = '#/project'`);
  await sleep(3000);
  const projectVm = `[...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.buildProjectYaml && each.picturesStorage !== undefined)`;
  const saved = await evaluate(`(async () => { const text = await ${projectVm}.buildProjectYaml(); window.__savedYaml = text;
    const at = text.indexOf('pictures:'); return text.slice(at, at + 400); })()`);
  ok('file has frames as text', /frames:/.test(saved) && /pixels: [|>]-/.test(saved) && !/\n\s+pixels: \[/.test(saved), JSON.stringify(saved.slice(0, 300)));
  // (The file read back in, over a cleared picture store.)
  await evaluate(`(async () => { const v = ${projectVm}; v.picturesStorage = null; await v.applyProjectYaml(window.__savedYaml); return 1; })()`);
  await sleep(2000);
  await evaluate('location.reload()');
  await sleep(8000);
  await evaluate(`location.hash = '#/pictures'`);
  await sleep(4000);
  ok('reload keeps frames', /^1:160B:once:160x40\/8,160x40\/12 /.test(await evaluate(shape)), await evaluate(shape));
  console.log('errors', await evaluate("(window.__errors || []).join(' | ')"));
  console.log(failed ? `${failed} FAILED` : 'ALL PASS');
};
