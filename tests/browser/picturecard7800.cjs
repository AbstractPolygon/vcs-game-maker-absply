// Steps for cdp2c.cjs: the Pictures tab's cards (asked 2026-12-20: "picture card layout is sloppy", "pictures should also have copy/paste
// icons along with clear, like sprites"). pictures_7800.vcsgm (tests/projects/mkpictures7800.cjs: Checks 160A 160x40, Tall 160B 64x144).
// Copy on Checks, Paste on Tall: Tall becomes Checks's 160x40 image in 160B (the numbers past 160B's colors brought down, none here);
// Undo puts Tall back; Duplicate makes picture 3 after Checks; the collapse button hides the editor; the cards are laid out and outlined as the
// Sprite tab's.
// usage (from tests/browser): VCSGM_PATH=.../pictures_7800.vcsgm STEPS=./picturecard7800.cjs node cdp2c.cjs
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
  const stored = `JSON.parse(localStorage.getItem('vcs-game-maker.pictures7800')).pictures`;
  const sizes = `${stored}.map((p) => p.id + ':' + (p.name || '') + ':' + (p.frames ? p.frames[0].pixels : p.pixels)[0].length + 'x' + (p.frames ? p.frames[0].pixels : p.pixels).length).join(' ')`;
  console.log('start', await evaluate(sizes));
  const card = (n) => `[...document.querySelectorAll('.picture-card')][${n}]`;
  const click = (n, icon) => evaluate(`${card(n)}.querySelector('.${icon}').closest('button').click()`);
  // (The Sprite tab's layout, asked 2026-12-20: its card and frame classes, the + after the frames, the card outlined when selected and the
  // frame drawn on outlined blue in it, grey once no card is selected.)
  ok('sprite card layout', await evaluate(`(() => { const c = ${card(0)}; return c.classList.contains('animation-card') &&
    !!c.querySelector('.animation-name-field') && !!c.querySelector('.animation-7800-controls') && !!c.querySelector('.animation-frame-list') &&
    !!c.querySelector('.pixel-editor-parent-container .frame-number-badge') && !!c.querySelector('.add-frame-list-item .add-frame-buttom') &&
    !!document.querySelector('.add-animation-buttom'); })()`), '');
  await evaluate(`${card(0)}.querySelector('.animation-name-field input').click()`);
  await sleep(500);
  const outline = await evaluate(`(() => { const c = ${card(0)}; const s = getComputedStyle(c);
    return c.classList.contains('animation-card-selected') + ':' + s.outlineStyle + ':' + s.outlineWidth; })()`);
  ok('selected card outlined', outline === 'true:solid:2px', outline);
  const vm = `[...document.querySelectorAll('*')].map((el) => el.__vue__).find((each) => each && each.handleAddFrame)`;
  await evaluate(`(() => { const v = ${vm}; const p = v.state.pictures[0]; v.setActiveFrame(null, p.id, p.frames[0].id); })()`);
  await sleep(500);
  const active = (n) => evaluate(`(() => { const box = ${card(n)}.querySelector('.pixel-editor-container');
    return (box.classList.contains('pixel-editor-container-active') ? 'blue' : box.classList.contains('pixel-editor-container-active-grey') ? 'grey' : 'none') +
      ':' + getComputedStyle(box.querySelector('.v-card')).outlineStyle; })()`);
  ok('frame outlined blue', (await active(0)) === 'blue:solid', await active(0));
  await evaluate(`document.querySelector('.editor-container').click()`);
  await sleep(500);
  ok('frame grey, card not selected', (await active(0)) === 'grey:solid' &&
    !(await evaluate(`${card(0)}.classList.contains('animation-card-selected')`)), await active(0));
  await click(0, 'mdi-content-copy');
  await sleep(300);
  await click(1, 'mdi-content-paste');
  await sleep(1000);
  const pasted = await evaluate(sizes);
  ok('paste', /^1:Checks:160x40 2:Tall:160x40$/.test(pasted), pasted);
  const same = await evaluate(`JSON.stringify(${stored}[0].frames[0].pixels) === JSON.stringify(${stored}[1].frames[0].pixels)`);
  ok('paste same pixels', same, '');
  await evaluate(`[...document.querySelectorAll('button')].find((b) => /undo/i.test(b.title || '')).click()`);
  await sleep(1000);
  const undone = await evaluate(sizes);
  ok('undo', /2:Tall:64x144$/.test(undone), undone);
  await click(0, 'mdi-content-duplicate');
  await sleep(1000);
  const duplicated = await evaluate(sizes);
  ok('duplicate', /^1:Checks:160x40 3:Checks copy:160x40 2:Tall:64x144$/.test(duplicated), duplicated);
  await evaluate(`${card(0)}.querySelector('.animation-collapse-btn').click()`);
  await sleep(600);
  const hidden = await evaluate(`!${card(0)}.querySelector('.pixel-editor-container')`);
  ok('collapse', hidden, '');
  console.log('errors', await evaluate("(window.__errors || []).join(' | ')"));
  console.log(failed ? `${failed} FAILED` : 'ALL PASS');
};
