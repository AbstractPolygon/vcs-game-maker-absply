// Steps for cdp2c.cjs: pixels in palette colors on the second console's Title tab (asked 2026-12-17). Opens VCSGM_PATH (title_7800.vcsgm),
// takes the first graphic with row colors (page 3's 48x2, card 6, palettes 4 to 7), and with real mouse strokes of the Pencil:
// (1) Draw pixels in: the Draw color of the Palettes, color 5 of the Draw row (P5C2): row 2, x 10 to 14, are 2 + 4 (6);
// (2) Draw pixels in: their row's color: row 3, x 10 to 14, are 1;
// (3) rows 2 and 3 get new row colors ($C8): the pixels of row 2 keep 6 and their color, those of row 3 stay 1 and show the row's color;
// (4) Undo puts the row colors back, the pixels as they were; (5) P5C2 set to $86 for the title (the Palettes): row 2 stays 6, drawn
// in the new color, and the title's palettes7800 has it; (6) the Eyedropper on such a pixel picks color 5 of the Draw row.
// The Title tab shows the Palettes, no Quick colors.
// usage (from tests/browser): VCSGM_PATH=.../title_7800.vcsgm STEPS=./titlecolors7800.cjs node cdp2c.cjs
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
  await send('Page.navigate', {url: APP + '#/titlescreen'});
  await sleep(6000);
  for (let k = 0; k < 3; k++) { await evaluate("[...document.querySelectorAll('.v-icon.mdi-chevron-down')].forEach((i) => { const b = i.closest('button'); if (b) b.click(); })"); await sleep(1200); }
  const ALL = `(() => { const out = []; const walk = (v) => { out.push(v); v.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__); return out; })()`;
  const PE = `${ALL}.find((v) => v && v.$props && v.$props.ownColors && v.$props.rowColors)`;
  const TS = `${ALL}.find((v) => v && 'pixelDrawOwn7800' in v)`;
  const TB = `document.querySelector('.graphic-editor-toolbar').__vue__`;
  console.log('editor found', await evaluate(`!!(${PE})`), 'tab found', await evaluate(`!!(${TS})`), 'second console', await evaluate(`(${TS}).console7800`),
    'editors', await evaluate(`${ALL}.filter((v) => v && v.$props && 'ownColors' in v.$props).map((v) => !!v.$props.ownColors + '/' + !!v.$props.rowColors).join(' ')`));
  await evaluate(`(${PE}).$el.scrollIntoView({block: 'center'})`);
  await sleep(600);
  const g = await evaluate(`(() => { const vm = ${PE}; const c = vm.$el.querySelector('canvas.editor-canvas:not(.backdrop-canvas)'); const r = c.getBoundingClientRect(); return {x: r.x, y: r.y, w: r.width, h: r.height, rows: vm.editor.height, cols: vm.editor.width}; })()`);
  const at = (x, y) => [g.x + (x + 0.5) * g.w / g.cols, g.y + (y + 0.5) * g.h / g.rows];
  const stroke = async (y, x0, x1) => {
    let [px, py] = at(x0, y);
    await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: px, y: py});
    await send('Input.dispatchMouseEvent', {type: 'mousePressed', x: px, y: py, button: 'left', clickCount: 1, buttons: 1});
    for (let x = x0; x <= x1; x++) { [px, py] = at(x, y); await send('Input.dispatchMouseEvent', {type: 'mouseMoved', x: px, y: py, button: 'left', buttons: 1}); }
    await send('Input.dispatchMouseEvent', {type: 'mouseReleased', x: px, y: py, button: 'left', clickCount: 1, buttons: 0});
    await sleep(500);
  };
  const tool = (name) => evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('title') || '').startsWith('${name}')); b.click(); return true; })()`);
  // (A row's values at x 10 to 14, and the canvas colors there.)
  const row = (y) => evaluate(`(() => { const vm = ${PE}; const v = (vm.value[${y}] || []).slice(10, 15).join(',');
    const colors = vm.editor.pixels.filter((p) => p.y === ${y} && p.x >= 10 && p.x <= 14).map((p) => p.color);
    return v + ' | ' + [...new Set(colors)].join(' ') + ' | row color ' + (vm.rowColors || [])[${y}]; })()`);
  await tool('Pencil');
  console.log('palettes shown', await evaluate(`!!${ALL}.find((v) => v && v.$options.name === 'Palettes7800')`), 'quick colors shown',
    await evaluate(`!!${ALL}.find((v) => v && v.$options.name === 'QuickColorPalette')`));
  await evaluate(`(${TS}).pixelDrawOwn7800 = true`);
  await evaluate(`(${TS}).titleDrawValue = 5`);
  await sleep(300);
  await stroke(2, 10, 14);
  console.log('(1) palette color 5, row 2:', await row(2));
  await evaluate(`(${TS}).pixelDrawOwn7800 = false`);
  await sleep(300);
  await stroke(3, 10, 14);
  console.log('(2) row color, row 3:', await row(3));
  // (The row colors changed as the strip beside the picture changes them: its input event.)
  const strip = `${ALL}.find((v) => v && v.$options.name === 'PlayfieldColorStrip' && (${PE}).$el.contains(v.$el))`;
  console.log('strip found', await evaluate(`!!(${strip})`));
  await evaluate(`(() => { const st = ${strip}; const colors = st.value.slice(); colors[2] = 0xC8; colors[3] = 0xC8; st.$emit('input', colors); })()`);
  await sleep(800);
  console.log('(3) new row colors, row 2:', await row(2));
  console.log('(3) row 3:', await row(3));
  await evaluate(`${TB}.handleUndo()`);
  await sleep(800);
  console.log('(4) undo, row 2:', await row(2));
  console.log('(4) row 3:', await row(3));
  const PAL = `${ALL}.find((v) => v && v.$options.name === 'Palettes7800')`;
  await evaluate(`(() => { const p = ${PAL}; p.setColor(p.rows[0], 5, 1, 0x86); })()`);
  await sleep(800);
  console.log('(5) P5C2 $86, row 2:', await row(2), '| draw colors', await evaluate(`(${TS}).titleDrawColors.slice(3, 6).join(' ')`));
  console.log('(5) title palettes7800', await evaluate(`JSON.stringify((${TS}).state.palettes7800)`));
  await evaluate(`(${TS}).titleDrawValue = 1`);
  await tool('Eyedropper');
  await sleep(300);
  await stroke(2, 12, 12);
  console.log('(6) eyedropper: draw value', await evaluate(`(${TS}).titleDrawValue`));
  console.log('errors', await evaluate("(window.__errors || []).join(' | ')"));
};
