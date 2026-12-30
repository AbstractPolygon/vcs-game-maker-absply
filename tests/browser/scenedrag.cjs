// Steps for cdp2c.cjs: dragging each kind of item on a Scene tab card follows the mouse the same way (asked 2026-12-28; views/SceneEditor.vue
// startDrag, dragSteps, dragTo). Opens VCSGM_PATH (scene_7800.vcsgm, pointtrig_std.vcsgm ...) and takes its first scene. For each kind (a sprite,
// a point, a trigger, an offset area) the card is left with that item alone, the spots where the pointer shows a hand are found by moving a pointer
// over every pixel and line, the item is dragged from the middle of them with real mouse events by DX scene pixels and DY lines in STEPS_N moves
// (less, or the other way, when the item has not that much room: 16 kept spare, a cell's worth), and
// the hand spots are found again: they must have moved by the drag to within half a step of the item (a pixel or Y step, an offset cell); an item
// cut off by the right or bottom edge is measured by its left or top edge.
// Then the item is dragged back: it must be where it began. A point and the sprite it moves must move by the same X and Y.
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
  const SE = `${ALL}.find((v) => v && typeof v.handleTriggerMask === 'function')`;
  const SC = `(${SE}).scenes[0]`;
  const CANVAS = `document.getElementById('scene-canvas-' + ${SC}.table.id)`;
  const DX = +(process.env.DX || 23.4); const DY = +(process.env.DY || 17.6); const STEPS = +(process.env.STEPS_N || 9);
  // (The first card opened when it is closed: its picture is drawn only then.)
  if (!await evaluate(`!!${CANVAS}`)) await evaluate(`(${SE}).handleToggle(${SC}.table)`);
  await sleep(1000);
  await evaluate(`${CANVAS}.scrollIntoView({block: 'center'})`);
  await sleep(500);
  // Every item put back as the project had it after each kind, so the next starts from the file.
  const saved = await evaluate(`JSON.stringify({objects: ${SC}.objects, points: ${SC}.points, triggers: ${SC}.triggers, offsets: ${SC}.offsets})`);
  const leaveAlone = async (kind) => {
    await evaluate(`(() => { const vm = ${SE}; const s = ${SC}; const keep = JSON.parse(${JSON.stringify(saved)});
      const all = ${JSON.stringify(kind)} === 'all';
      s.objects.splice(0, s.objects.length, ...(all ? keep.objects : ${JSON.stringify(kind)} === 'sprite' ? keep.objects.slice(0, 1) : []));
      s.points.splice(0, s.points.length, ...(all ? keep.points : ${JSON.stringify(kind)} === 'point' ? keep.points.slice(0, 1) : []));
      s.triggers.splice(0, s.triggers.length, ...(all ? keep.triggers : ${JSON.stringify(kind)} === 'trigger' ? keep.triggers.slice(0, 1) : []));
      s.offsets.splice(0, s.offsets.length, ...(all ? keep.offsets : ${JSON.stringify(kind)} === 'offset' ? keep.offsets.filter((o) => !o.whole).slice(0, 1) : []));
      vm.selected = null; })()`);
  };
  const missing = async (kind) => {
    const has = await evaluate(`(() => { const s = ${SC}; return ({sprite: s.objects, point: s.points, trigger: s.triggers, offset: s.offsets})[${JSON.stringify(kind)}].length; })()`);
    if (has) return false;
    if (kind === 'point') await evaluate(`(${SE}).handleAddPoint(${SC})`);
    else if (kind === 'trigger') await evaluate(`(${SE}).handleAddTrigger(${SC})`);
    else if (kind === 'offset') await evaluate(`(${SE}).handleAddOffset(${SC})`);
    await sleep(300);
    await evaluate(`(${SE}).selected = null`);
    return !await evaluate(`(() => { const s = ${SC}; return ({sprite: s.objects, point: s.points, trigger: s.triggers, offset: s.offsets})[${JSON.stringify(kind)}].length; })()`);
  };
  // The hand spots, in scene pixels and lines: their middle, and how many.
  const hands = () => evaluate(`(() => { const c = ${CANVAS}; const r = c.getBoundingClientRect(); const lines = (${SE}).sceneLines();
    let n = 0, sx = 0, sy = 0, minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
    for (let line = 0; line < lines; line++) for (let px = 0; px < 160; px++) {
      c.style.cursor = 'default';
      c.dispatchEvent(new PointerEvent('pointermove', {clientX: r.left + (px + 0.5) * r.width / 160, clientY: r.top + (line + 0.5) * r.height / lines, bubbles: true}));
      if (c.style.cursor !== 'grab') continue;
      n++; sx += px; sy += line; minX = Math.min(minX, px); minY = Math.min(minY, line); maxX = Math.max(maxX, px); maxY = Math.max(maxY, line);
    }
    return n ? {n, x: sx / n, y: sy / n, minX, minY, maxX, maxY, r: {left: r.left, top: r.top, width: r.width, height: r.height}, lines} : null; })()`);
  const value = (kind) => evaluate(`(() => { const s = ${SC}; const i = ({sprite: s.objects, point: s.points, trigger: s.triggers, offset: s.offsets})[${JSON.stringify(kind)}][0];
    return ${JSON.stringify(kind)} === 'trigger' ? {x: i.left, y: i.top} : ${JSON.stringify(kind)} === 'offset' ? {x: Math.min(i.left, i.right), y: Math.min(i.top, i.bottom),
      w: Math.abs(i.right - i.left) + 1, h: Math.abs(i.bottom - i.top) + 1} : {x: i.x, y: i.y}; })()`);
  const dragBy = async (spot, from, dx, dy) => {
    const at = (px, line) => ({x: spot.r.left + (px + 0.5) * spot.r.width / 160, y: spot.r.top + (line + 0.5) * spot.r.height / spot.lines});
    const start = at(from.x, from.y);
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: start.x, y: start.y});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x: start.x, y: start.y, button: 'left', clickCount: 1, buttons: 1});
    let end = start;
    for (let step = 1; step <= STEPS; step++) {
      end = at(from.x + dx * step / STEPS, from.y + dy * step / STEPS);
      await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: end.x, y: end.y, button: 'left', buttons: 1});
    }
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x: end.x, y: end.y, button: 'left', clickCount: 1, buttons: 0});
    await sleep(400);
  };
  const moves = {};
  let fails = 0;
  for (const kind of ['sprite', 'point', 'trigger', 'offset']) {
    await leaveAlone(kind);
    if (await missing(kind)) { console.log(kind, 'none on the card and none could be added: skipped'); continue; }
    await sleep(300);
    const before = await hands();
    const first = await value(kind);
    if (!before) { console.log(kind, 'FAIL no hand spot'); fails++; continue; }
    // (The middle of the hand spots, or the spot nearest it when the middle has none, as for a point's cross.)
    const grab = {x: Math.round(before.x), y: Math.round(before.y)};
    const fit = (want, low, high) => {
      const room = Math.max(low, high) - 16;
      return Math.sign(high >= low ? 1 : -1) * Math.max(0, Math.min(want, room) - (want > room ? 0.4 : 0));
    };
    const dx = fit(DX, before.minX, 159 - before.maxX);
    const dy = fit(DY, before.minY, before.lines - 1 - before.maxY);
    await dragBy(before, grab, dx, dy);
    const moved = await value(kind);
    const after = await hands();
    const cutX = before.maxX === 159 || (after && after.maxX === 159);
    const cutY = before.maxY === before.lines - 1 || (after && after.maxY === before.lines - 1);
    const shiftX = after ? (cutX ? after.minX - before.minX : after.x - before.x) : NaN;
    const shiftY = after ? (cutY ? after.minY - before.minY : after.y - before.y) : NaN;
    // The size of one step: what the hand spots moved for each step of the item (one when it did not move that way).
    const unitX = moved.x !== first.x ? Math.abs(shiftX) / Math.abs(moved.x - first.x) : 1;
    const unitY = moved.y !== first.y ? Math.abs(shiftY) / Math.abs(moved.y - first.y) : 1;
    const errX = shiftX - dx;
    const errY = shiftY - dy;
    const ok = Math.abs(errX) <= unitX / 2 + 0.01 && Math.abs(errY) <= unitY / 2 + 0.01;
    moves[kind] = {x: moved.x - first.x, y: moved.y - first.y, full: dx === DX && dy === DY};
    await dragBy(after, {x: Math.round(after.x), y: Math.round(after.y)}, -dx, -dy);
    const back = await value(kind);
    const home = back.x === first.x && back.y === first.y;
    console.log(kind, ok && home ? 'PASS' : 'FAIL', `value ${JSON.stringify(first)} -> ${JSON.stringify(moved)} -> back ${JSON.stringify(back)}`,
      `| hands moved ${shiftX.toFixed(2)}, ${shiftY.toFixed(2)}${cutX || cutY ? ' (by an edge)' : ''} for a drag of ${dx.toFixed(2)}, ${dy.toFixed(2)} (step ${unitX.toFixed(2)} x ${unitY.toFixed(2)})`);
    if (!ok || !home) fails++;
  }
  // (Only when both had room for the whole drag the same way.)
  if (moves.sprite && moves.point && moves.sprite.full && moves.point.full) {
    const same = moves.sprite.x === moves.point.x && moves.sprite.y === moves.point.y;
    delete moves.sprite.full;
    delete moves.point.full;
    console.log('sprite and point', same ? 'PASS' : 'FAIL', 'moved', JSON.stringify(moves.sprite), 'and', JSON.stringify(moves.point));
    if (!same) fails++;
  }
  await leaveAlone('all');
  console.log(fails ? `${fails} FAILED` : 'all PASS');
};
