// Steps for cdp2c.cjs: a Scene tab card's selected sprite takes another number from its Sprite choice (asked 2026-12-28; views/SceneEditor.vue
// objectNumberItems, handleObjectNumber). Opens VCSGM_PATH (scene_7800.vcsgm, pointtrig_std.vcsgm ...), takes its first scene's first sprite,
// opens the Sprite choice with real mouse events and picks the last number it lists: the sprite must then have that number, keep its X, Y and
// flags, stay selected and stay one sprite (the scene's sprite count the same); the numbers listed must all be of its kind and not in the scene.
// Then Undo must bring the number back.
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
  const SE = `${ALL}.find((v) => v && typeof v.handleObjectNumber === 'function')`;
  const SC = `(${SE}).scenes[0]`;
  if (!await evaluate(`!!(${SE})`)) { console.log('FAIL: no Scene tab with handleObjectNumber'); return; }
  if (!await evaluate(`${SC}.objects.length`)) { console.log('FAIL: the first scene has no sprites'); return; }
  if (await evaluate(`(${SE}).isCollapsed(${SC}.table)`)) await evaluate(`(${SE}).handleToggle(${SC}.table)`);
  await sleep(800);
  const before = await evaluate(`JSON.stringify(${SC}.objects[0])`);
  const count = await evaluate(`${SC}.objects.length`);
  await evaluate(`(${SE}).select(${SC}, ${SC}.objects[0].object)`);
  await sleep(800);
  const items = await evaluate(`JSON.stringify((${SE}).objectNumberItems(${SC}, ${SC}.objects[0].object))`);
  const list = JSON.parse(items);
  const sprite = JSON.parse(before);
  const kind = (o) => ((o >= 0 && o <= 9) || o >= 13 ? 'player' : o === 12 ? 'ball' : 'missile');
  const inScene = await evaluate(`JSON.stringify(${SC}.objects.map((s) => s.object))`);
  const bad = list.filter((item) => item.value !== sprite.object && (kind(item.value) !== kind(sprite.object) || JSON.parse(inScene).includes(item.value)));
  console.log('sprite', sprite.object, 'listed', list.map((item) => item.text).join(', '), bad.length ? 'FAIL: wrong numbers listed ' + JSON.stringify(bad) : 'ok');
  if (list.length < 2) { console.log('FAIL: no other number to pick'); return; }
  const target = list[list.length - 1];
  // (The Sprite choice of the card: its slot clicked, then the item in the menu that opens.)
  const box = await evaluate(`(() => { const label = [...document.querySelectorAll('.scene-fields .v-select label')].find((l) => l.textContent.trim() === 'Sprite');
    if (!label) return null; const slot = label.closest('.v-input__slot'); slot.scrollIntoView({block: 'center'}); const r = slot.getBoundingClientRect();
    return {x: r.left + r.width / 2, y: r.top + r.height / 2}; })()`);
  if (!box) { console.log('FAIL: no Sprite choice on the card'); return; }
  await sleep(300);
  const again = await evaluate(`(() => { const label = [...document.querySelectorAll('.scene-fields .v-select label')].find((l) => l.textContent.trim() === 'Sprite');
    const r = label.closest('.v-input__slot').getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2}; })()`);
  const click = async (at) => {
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: at.x, y: at.y});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1, buttons: 1});
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1, buttons: 0});
  };
  await click(again);
  await sleep(800);
  const option = await evaluate(`(() => { const menu = document.querySelector('.v-menu__content.menuable__content__active'); if (!menu) return null;
    const item = [...menu.querySelectorAll('.v-list-item')].find((i) => i.textContent.trim() === ${JSON.stringify(target.text)}); if (!item) return null;
    item.scrollIntoView({block: 'center'}); const r = item.getBoundingClientRect(); return {x: r.left + r.width / 2, y: r.top + r.height / 2}; })()`);
  if (!option) { console.log('FAIL: the menu or', target.text, 'not found'); return; }
  await click(option);
  await sleep(1200);
  const after = JSON.parse(await evaluate(`JSON.stringify(${SC}.objects.find((s) => s.object === ${target.value}) || null)`));
  const selectedNow = await evaluate(`(${SE}).isSelected(${SC}, ${target.value})`);
  const countNow = await evaluate(`${SC}.objects.length`);
  const kept = after && after.x === sprite.x && after.y === sprite.y && after.flags === sprite.flags;
  console.log('picked', target.text, after ? `now ${after.object} at ${after.x}, ${after.y}` : 'FAIL: no sprite of that number',
    kept ? 'kept' : 'FAIL: X, Y or flags changed', selectedNow ? 'selected' : 'FAIL: not selected', countNow === count ? 'count ok' : `FAIL: count ${countNow} (was ${count})`);
  await evaluate(`(${SE}).handleUndo(${SC})`);
  await sleep(1000);
  const undone = await evaluate(`${SC}.objects.some((s) => s.object === ${sprite.object}) && !${SC}.objects.some((s) => s.object === ${target.value})`);
  console.log('undo', undone ? 'ok' : 'FAIL (or no handleUndo)');
};
