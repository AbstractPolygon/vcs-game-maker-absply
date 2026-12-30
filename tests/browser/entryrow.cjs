// Steps for cdp2c.cjs: a trigger's "Put sprite at point" on a scene card (asked 2026-12-29; views/SceneEditor.vue): the X and Y checkboxes are
// right of the At point dropdown on its line, the remove button right of Put sprite, all inside the card's column at three window widths; and
// "Colliding sprite" is the first choice of the Put sprite dropdown, and what the row shows for an entry that has it. Opens VCSGM_PATH (one of
// tests/projects/mkcollpoint.cjs). Prints ok or FAIL a line, and saves PICTURE (an abs .png) of the row with the dropdown open when given.
// usage (from the repo root): VCSGM_PATH=<abs .vcsgm> STEPS=<abs path of this file> node tests/browser/cdp2c.cjs
const fs = require('fs');

module.exports = async ({send, evaluate, sleep, APP}) => {
  const say = (good, text) => console.log(good ? 'ok' : 'FAIL', text);
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  await send('Page.navigate', {url: APP + '#/scene'});
  await sleep(5000);
  const ALL = `(() => { const out = []; const walk = (v) => { out.push(v); v.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__); return out; })()`;
  await evaluate(`(() => { window.__SE = ${ALL}.find((v) => v && typeof v.handleAddTriggerEntry === 'function');
    })()`);
  // (The cards are collapsed when a project is opened.)
  await evaluate(`(() => { const scene = __SE.scenes.find((s) => s.triggers.length); if (__SE.isCollapsed(scene.table)) __SE.handleToggle(scene.table); })()`);
  await sleep(800);
  await evaluate(`__SE.selectTrigger(__SE.scenes.find((s) => s.triggers.length), 0)`);
  await sleep(1000);
  for (const width of [1600, 1280, 900]) {
    await send('Emulation.setDeviceMetricsOverride', {width, height: 900, deviceScaleFactor: 1, mobile: false});
    await sleep(800);
    const at = await evaluate(`(() => {
      const row = document.querySelector('.scene-entry');
      if (!row) return null;
      row.scrollIntoView({block: 'center'});
      const box = (el) => { const r = el.getBoundingClientRect(); return {l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom)}; };
      const selects = [...row.querySelectorAll('.v-select')];
      return {row: box(row), selects: selects.map(box), shown: selects.map((s) => s.textContent.trim().replace(/\\s+/g, ' ')),
        boxes: [...row.querySelectorAll('.scene-entry-xy .v-input--checkbox')].map(box), xy: box(row.querySelector('.scene-entry-xy')), remove: box([...row.querySelectorAll('button')].pop())};
    })()`);
    if (!at) { say(false, width + ': no row'); continue; }
    const point = at.selects[at.selects.length - 1];
    say(at.boxes.length === 2 && at.boxes[0].l >= point.r && at.boxes[1].l >= at.boxes[0].r, `${width}: X and Y right of At point`);
    say(at.xy.t < point.b && at.xy.b > point.t, `${width}: on the same line`);
    say(at.remove.l >= at.selects[0].r && at.remove.t < at.selects[0].b, `${width}: the remove button right of Put sprite`);
    say(at.remove.r <= at.row.r + 1 && at.xy.r <= at.row.r + 1 && at.selects.every((s) => s.r - s.l >= 60), `${width}: all inside the row, dropdowns ${at.selects.map((s) => s.r - s.l).join(' and ')} wide`);
    say(/Colliding sprite/.test(at.shown[0]), `${width}: the row shows "${at.shown[0]}"`);
    if (width === 1280) console.log(JSON.stringify(at));
  }
  await send('Emulation.setDeviceMetricsOverride', {width: 1280, height: 900, deviceScaleFactor: 1, mobile: false});
  await sleep(600);
  await evaluate(`document.querySelector('.scene-entry-row .v-select .v-input__slot').click()`);
  await sleep(1000);
  const items = await evaluate(`[...document.querySelectorAll('.v-menu__content.menuable__content__active .v-list-item')].map((el) => el.textContent.trim())`);
  say(items && items[0] === 'Colliding sprite' && items.filter((text) => text === 'Colliding sprite').length === 1, `the choices: ${(items || []).join(', ')}`);
  if (process.env.PICTURE) {
    const shot = await send('Page.captureScreenshot', {format: 'png'});
    fs.writeFileSync(process.env.PICTURE, Buffer.from(shot.result.data, 'base64'));
  }
};
