// Steps for cdp2c.cjs: a trigger's "Put sprite at point" with its X or Y unchecked (asked 2026-12-29; utils/scene.js triggerLoadBlocks,
// views/SceneEditor.vue): the sprite keeps that coordinate, so neither the scene the trigger sets up nor the point sets it. Opens VCSGM_PATH
// (a project with a scene that has a sprite and a point, e.g. tests/projects/scene_7800.vcsgm or pointtrig_std.vcsgm), makes the first scene's
// first trigger set up that same scene (set off by every sprite) and put its first sprite at its first point, and writes the generated code with X and Y both on, X
// off, Y off and both off to OUTDIR/<on|nox|noy|none>.txt. Compare them with diff: each off one has the lines that set that coordinate of
// that sprite (the scene's and the point's) gone, nothing else.
// usage (from the repo root): VCSGM_PATH=<abs .vcsgm> OUTDIR=<abs dir> STEPS=<abs path of this file> node tests/browser/cdp2c.cjs
const fs = require('fs');
const path = require('path');

module.exports = async ({send, evaluate, sleep, APP}) => {
  const outdir = process.env.OUTDIR;
  fs.mkdirSync(outdir, {recursive: true});
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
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
  await evaluate(`(() => {
    window.__SE = ${ALL}.find((v) => v && typeof v.handleAddTriggerEntry === 'function');
    const chunks = Object.keys(self).filter((key) => key.startsWith('webpackChunk')).map((key) => self[key]);
    let req = null;
    chunks[0].push([[Symbol('entryxy')], {}, (r) => { req = r; }]);
    window.__gen = Object.values(req.c).map((m) => m && m.exports).find((e) => e && e.ensureGeneratedCode && e.markGeneratedStale);
  })()`);
  const S = '__SE.scenes.find((s) => s.objects.length && s.points.length)';
  const setup = await evaluate(`(() => {
    const scene = ${S};
    if (!scene) return 'no scene with a sprite and a point';
    if (!scene.triggers.length) __SE.handleAddTrigger(scene);
    return 'ok';
  })()`);
  if (setup !== 'ok') { console.log('FAIL:', setup); return; }
  await sleep(800);
  const loadKind = await evaluate(`__SE.triggerKindItems[1].value`);
  await evaluate(`(() => { const scene = ${S}; __SE.selectTrigger(scene, 0); __SE.handleTriggerKind(scene, ${JSON.stringify(loadKind)}); })()`);
  await sleep(600);
  await evaluate(`(() => { const scene = ${S}; __SE.handleTriggerScene(scene, scene.table.id); })()`);
  await sleep(600);
  // (Set off by every sprite: a trigger no sprite sets off is left out of the build.)
  await evaluate(`__SE.handleTriggerMaskAll(${S}, true)`);
  await sleep(600);
  await evaluate(`(() => { const scene = ${S}; const trigger = __SE.selectedTrigger(scene); trigger.entries.forEach(() => __SE.handleRemoveTriggerEntry(scene, 0)); })()`);
  await sleep(600);
  await evaluate(`(() => { const scene = ${S}; __SE.handleAddTriggerEntry(scene); })()`);
  await sleep(600);
  await evaluate(`(() => { const scene = ${S}; __SE.handleTriggerEntry(scene, 0, 'sprite', scene.objects[0].object); })()`);
  await sleep(600);
  await evaluate(`(() => { const scene = ${S}; __SE.handleTriggerEntry(scene, 0, 'point', scene.points[0].name); })()`);
  await sleep(800);
  console.log('entry', await evaluate(`JSON.stringify(__SE.selectedTrigger(${S}).entries)`));
  for (const [name, x, y] of [['on', true, true], ['nox', false, true], ['noy', true, false], ['none', false, false]]) {
    // (One change at a time: a change works on the scene as it was saved last.)
    await evaluate(`__SE.handleTriggerEntry(${S}, 0, 'x', ${x})`);
    await sleep(600);
    await evaluate(`__SE.handleTriggerEntry(${S}, 0, 'y', ${y})`);
    await sleep(800);
    console.log(name, 'entry', await evaluate(`JSON.stringify(__SE.selectedTrigger(${S}).entries)`));
    const text = await evaluate(`(() => { try { __gen.markGeneratedStale(); __gen.ensureGeneratedCode(); return __gen.useGeneratedBasic().value || ''; } catch (e) { return 'ERROR: ' + e.message; } })()`);
    fs.writeFileSync(path.join(outdir, `${name}.txt`), String(text));
    console.log(name, /^ERROR/.test(text) ? text.slice(0, 160) : String(text).length);
  }
};
