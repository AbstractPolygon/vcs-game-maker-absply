// Steps for cdp2c.cjs: the Text Box Frames of the second console's Text tab (asked 2026-12-20). Loads VCSGM_PATH
// (tests/projects/textbox_7800.vcsgm, tests/projects/mktextbox7800.cjs: Frame 1) and checks: the frame came back from the file (its 9 pieces,
// fitted to a tile's width and a zone's height), the Text tab draws its card with 9 pixel editors, Add frame makes a second, a palette
// change through the card is stored, the frames survive a reload, and the Actions tab's toolbox has the text box blocks. Prints PASS or
// FAIL lines and the console errors.
module.exports = async ({send, evaluate, sleep, APP}) => {
  const ok = (name, good, detail = '') => console.log(`${good ? 'PASS' : 'FAIL'} ${name} ${detail}`);
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear(); localStorage.setItem('vcs-game-maker.showStartupTips','false'); }
    window.__consoleErrors = []; const e = console.error; console.error = (...a) => { window.__consoleErrors.push(a.map(String).join(' ')); e(...a); };`});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) { await sleep(1000); if (await evaluate("[...document.querySelectorAll('button')].some((b) => /update rom|rom up to date/i.test(b.textContent))")) break; }
  await sleep(2000);
  const doc = await send('DOM.getDocument', {depth: -1});
  const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
  await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
  await sleep(4000);
  const stored = () => evaluate(`(() => { const p = JSON.parse(localStorage.getItem('vcs-game-maker.textFrames7800') || 'null');
    return p && p.frames.map((f) => ({id: f.id, name: f.name, palette: f.palette7800, pieces: Object.keys(f.pieces).length,
      size: f.pieces.tl[0].length + 'x' + f.pieces.tl.length, tl: f.pieces.tl.flat().reduce((a, b) => a + b, 0)})); })()`);
  const loaded = await stored();
  ok('loaded', loaded && loaded.length === 1 && loaded[0].pieces === 9 && loaded[0].tl > 0, JSON.stringify(loaded));
  await send('Page.navigate', {url: APP + '#/text'});
  await sleep(4000);
  // (The section open: its header clicked when it is folded.)
  if (!(await evaluate("!!document.querySelector('.text-frame-card')"))) {
    await evaluate("[...document.querySelectorAll('.option-section-header')].find((h) => /Text Box Frames/.test(h.textContent)).click()");
    await sleep(1500);
  }
  const cards = await evaluate("[...document.querySelectorAll('.text-frame-card')].map((card) => card.querySelectorAll('.text-frame-piece canvas').length > 0 ? card.querySelectorAll('.text-frame-piece').length : 0)");
  ok('cards', cards.length === 1 && cards[0] === 9, JSON.stringify(cards));
  const fitted = await stored();
  ok('fitted', fitted[0].size === '8x16' || fitted[0].size === '8x8', JSON.stringify(fitted[0]));
  await evaluate("[...document.querySelectorAll('button')].find((b) => /Add frame/.test(b.textContent)).click()");
  await sleep(1500);
  const added = await stored();
  ok('add', added.length === 2 && added[1].id === 2 && added[1].pieces === 9 && added[1].size === fitted[0].size, JSON.stringify(added[1]));
  await evaluate(`(() => { const out = []; const walk = (v) => { out.push(v); v.$children.forEach(walk); }; walk(document.querySelector('#inspire').__vue__);
    const vm = out.find((x) => x && x.handleAddFrame && x.changeFrame); const frame = vm.state.frames[1];
    vm.changeFrame(frame, ['palette7800'], () => vm.Vue.set(frame, 'palette7800', 5)); })()`);
  await sleep(1000);
  const changed = await stored();
  ok('palette', changed[1].palette === 5, JSON.stringify(changed[1]));
  await send('Page.reload', {});
  await sleep(6000);
  const reloaded = await stored();
  ok('reload', JSON.stringify(reloaded) === JSON.stringify(changed), JSON.stringify(reloaded));
  await send('Page.navigate', {url: APP + '#/'});
  await sleep(5000);
  const toolbox = await evaluate(`(() => {
    const host = [...document.querySelectorAll('*')].map((e) => e.__vue__).find((v) => v && v.workspace && v.workspace.getAllBlocks);
    if (!host) return 'no workspace';
    const box = host.workspace.getToolbox();
    const all = []; const walk = (items) => items.forEach((item) => { all.push(item); if (item.getChildToolboxItems) walk(item.getChildToolboxItems()); });
    walk(box.getToolboxItems());
    const item = all.find((candidate) => candidate.getName && candidate.getName() === 'Text');
    if (!item) return 'no Text category';
    box.setSelectedItem(item);
    const types = box.getFlyout().getWorkspace().getTopBlocks(false).map((b) => b.type);
    return ['text_7800_box_show', 'text_7800_box_text', 'text_7800_box_move', 'text_7800_box_resize', 'text_7800_box_hide'].filter((t) => !types.includes(t)).join(',') || 'all'; })()`).catch((e) => 'error ' + String(e && e.message || e));
  ok('toolbox', toolbox === 'all', `missing: ${toolbox}`);
  console.log('console errors', await evaluate("(window.__consoleErrors || []).filter((e) => !/403|Could not check/.test(e)).join(' | ')"));
};
