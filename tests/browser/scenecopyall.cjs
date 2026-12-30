// Steps for cdp2c.cjs: Ctrl+C and Ctrl+V of every kind of item of a Scene tab card (asked 2026-12-29; views/SceneEditor.vue
// handleCopyPasteKey, pasteItem): a sprite, a trigger, an offset area and a point. Opens VCSGM_PATH (pointtrig_std.vcsgm, scene_7800.vcsgm
// ...), and in its first scene (an offset area, a point or a trigger added first where it has none) for each kind: the item selected,
// Ctrl+C, Ctrl+V twice, by key events on the page: two items more, the last one selected; the copies moved on from the one before
// (sprites and points 8 right and 8 down, triggers 8, offset areas a cell, each kept on the screen), names unique (triggers, points), a
// sprite's copies other numbers of its kind (as many as the scene has free, at most two). Then with a second scene (one added if there is none) selected, Ctrl+V: the item there, at the
// place it was copied from (a sprite with its number if that scene has not got it). Prints a line a check.
// usage (from the repo root): VCSGM_PATH=<abs .vcsgm> STEPS=<abs path of this file> node tests/browser/cdp2c.cjs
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
  await evaluate(`window.__SE = ${ALL}.find((v) => v && typeof v.handleObjectNumber === 'function' && typeof v.handleAddPoint === 'function')`);
  if (!await evaluate('!!window.__SE')) { console.log('FAIL: no Scene tab'); return; }
  const key = (letter) => evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', {key: '${letter}', ctrlKey: true, bubbles: true, cancelable: true}))`);
  while (await evaluate('__SE.scenes.length') < 2) { await evaluate('__SE.handleAddScene()'); await sleep(1500); }
  const S0 = '__SE.scenes[0]';
  const S1 = '__SE.scenes[1]';
  await evaluate(`__SE.selectCard(${S0}.table.id)`);
  await sleep(500);
  if (!await evaluate(`${S0}.offsets.length`)) await evaluate(`__SE.handleAddOffset(${S0})`);
  if (!await evaluate(`${S0}.points.length`)) await evaluate(`__SE.handleAddPoint(${S0})`);
  if (!await evaluate(`${S0}.triggers.length`)) await evaluate(`__SE.handleAddTrigger(${S0})`);
  await sleep(1000);
  const kinds = [
    {kind: 'sprite', list: 'objects', select: (s) => `__SE.select(${s}, ${s}.objects[0].object)`, at: (i) => [i.x, i.y], step: 8},
    {kind: 'trigger', list: 'triggers', select: (s) => `__SE.selectTrigger(${s}, 0)`, at: (i) => [i.left, i.top], step: 8},
    {kind: 'offset', list: 'offsets', select: (s) => `__SE.selectOffset(${s}, 0)`, at: (i) => [Math.min(i.left, i.right), Math.min(i.top, i.bottom)], step: 1},
    {kind: 'point', list: 'points', select: (s) => `__SE.selectPoint(${s}, 0)`, at: (i) => [i.x, i.y], step: 8},
  ];
  const json = async (code) => JSON.parse(await evaluate(`JSON.stringify(${code})`));
  for (const {kind, list, select, at, step} of kinds) {
    if (!await evaluate(`${S0}.${list}.length`)) { console.log(kind, 'none in the first scene: skipped'); continue; }
    await evaluate(`__SE.selectCard(${S0}.table.id)`);
    await evaluate(select(S0));
    await sleep(300);
    const original = await json(`${S0}.${list}[0]`);
    const count = await evaluate(`${S0}.${list}.length`);
    const freeBefore = kind === 'sprite' ? await evaluate(`__SE.freeObjects(${S0}).filter((o) => ((o >= 0 && o <= 9) || o >= 13 ? 'p' : o === 12 ? 'b' : 'm') ===
      ((${original.object} >= 0 && ${original.object} <= 9) || ${original.object} >= 13 ? 'p' : ${original.object} === 12 ? 'b' : 'm')).length`) : 2;
    await key('c');
    await sleep(200);
    await key('v');
    await sleep(600);
    await key('v');
    await sleep(800);
    const items = await json(`${S0}.${list}`);
    const added = items.slice(count);
    const problems = [];
    // (A sprite's copy needs a number of its kind the scene has not got: with fewer free, fewer copies.)
    const free = kind === 'sprite' ? freeBefore : 2;
    if (added.length !== Math.min(2, free)) problems.push(`${added.length} added (${free} free)`);
    const [x0, y0] = at(original);
    added.forEach((item, n) => {
      const [x, y] = at(item);
      const ok = (value, from) => value === from + step * (n + 1) || value < from + step * (n + 1);
      if (!ok(x, x0) || !ok(y, y0) || (x === x0 && y === y0 && !item.whole)) problems.push(`copy ${n + 1} at ${x}, ${y} (copied at ${x0}, ${y0})`);
    });
    if (kind === 'trigger' || kind === 'point') {
      const names = items.map((item) => item.name);
      if (new Set(names).size !== names.length) problems.push('names not unique: ' + names.join(', '));
    }
    if (kind === 'sprite') {
      const numbers = items.map((item) => item.object);
      const sort = (o) => ((o >= 0 && o <= 9) || o >= 13 ? 'player' : o === 12 ? 'ball' : 'missile');
      if (new Set(numbers).size !== numbers.length) problems.push('numbers twice: ' + numbers.join(', '));
      added.forEach((item) => { if (sort(item.object) !== sort(original.object)) problems.push(`copy is ${item.object}, copied ${original.object}`); });
    }
    const selectedLast = await evaluate(kind === 'sprite' ? `__SE.isSelected(${S0}, ${S0}.objects[${S0}.objects.length - 1].object)` :
      `__SE.selected && __SE.selected.${kind} === ${S0}.${list}.length - 1`);
    if (!selectedLast) problems.push('the last copy not selected');
    console.log(kind, 'same scene', problems.length ? 'FAIL: ' + problems.join('; ') : `ok (${added.map((item) => at(item).join(',')).join(' and ')}${kind === 'sprite' ? ', numbers ' + added.map((i) => i.object).join(', ') : ''})`);
    // Another scene: at the place copied.
    await evaluate(`__SE.selectCard(${S1}.table.id)`);
    await sleep(300);
    const otherCount = await evaluate(`${S1}.${list}.length`);
    const hadNumber = kind === 'sprite' && await evaluate(`${S1}.objects.some((s) => s.object === ${original.object})`);
    await key('v');
    await sleep(800);
    const other = await json(`${S1}.${list}`);
    const pasted = other[other.length - 1];
    const otherProblems = [];
    if (other.length !== otherCount + 1) otherProblems.push(`${other.length - otherCount} added`);
    else if (at(pasted).join(',') !== at(original).join(',') && kind !== 'offset') otherProblems.push(`at ${at(pasted)} (copied at ${at(original)})`);
    if (kind === 'sprite' && !hadNumber && pasted && pasted.object !== original.object) otherProblems.push(`number ${pasted.object}, copied ${original.object}`);
    console.log(kind, 'other scene', otherProblems.length ? 'FAIL: ' + otherProblems.join('; ') : `ok (${at(pasted).join(',')}${kind === 'sprite' ? ', number ' + pasted.object : ''})`);
  }
};
