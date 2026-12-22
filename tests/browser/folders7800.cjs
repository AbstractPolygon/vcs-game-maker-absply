// Steps for cdp2c.cjs: the card folders on the second console's Playfield tab (components/Background7800Editor.vue, as the 2600 tab's),
// or with TAB=pictures the Pictures tab's (views/PictureEditor.vue). With a second console project (VCSGM_PATH): a card added, a new folder, the first card dragged onto it (DragEvents with a
// DataTransfer), the folder opened, a card added there, and the top level again: the cards shown (their IDs) at each step, the
// folders kept with the cards, and the toolbar (and Tiles section) pinned under the folders when the tab scrolls.
// usage (from tests/browser): VCSGM_PATH=.../bandtiles_7800.vcsgm [TAB=pictures] STEPS=./folders7800.cjs node cdp2c.cjs
module.exports = async ({send, evaluate, sleep, APP}) => {
  await send('Page.addScriptToEvaluateOnNewDocument', {source: `if (!sessionStorage.__t) { sessionStorage.__t = '1'; localStorage.clear();
    localStorage.setItem('vcs-game-maker.showStartupTips','false'); }`});
  await send('Emulation.setDeviceMetricsOverride', {width: 1600, height: 900, deviceScaleFactor: 1, mobile: false});
  await send('Page.navigate', {url: APP + '#/project'});
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    if (await evaluate('[...document.querySelectorAll(\'button\')].some((b) => /update rom|rom up to date/i.test(b.textContent))')) break;
  }
  await sleep(2000);
  if (process.env.VCSGM_PATH) {
    const doc = await send('DOM.getDocument', {depth: -1});
    const found = await send('DOM.querySelectorAll', {nodeId: doc.result.root.nodeId, selector: 'input[type=file]'});
    await send('DOM.setFileInputFiles', {nodeId: found.result.nodeIds[0], files: [process.env.VCSGM_PATH]});
    await sleep(4000);
  }
  const pictures = process.env.TAB === 'pictures';
  await evaluate(`location.hash = '#/${pictures ? 'pictures' : 'background'}'`);
  await sleep(4000);
  const CARDS = pictures ? '[...document.querySelectorAll(\'.v-main .animation-list .picture-card\')]' :
    '[...document.querySelectorAll(\'.v-main .background-list > .background-card\')]';
  const ids = () => evaluate(`${CARDS}.map((c) => (c.querySelector('.card-id-badge span') || {}).textContent).join(' ')`);
  const bar = () => evaluate(`[...document.querySelectorAll('.v-main .card-folder-crumb, .v-main .card-folder-tile')].map((e) => e.textContent.trim()).join(' / ')`);
  const add = async () => {
    await evaluate('(() => { const b = [...document.querySelectorAll(\'.v-main .v-btn--fab\')].filter((x) => /^Add/.test(x.title)).pop(); if (b) b.click(); })()');
    await sleep(1200);
  };
  console.log('folder bar', await evaluate('!!document.querySelector(\'.v-main .card-folder-bar\')'), '|', await bar(), '| cards', await ids());
  await add();
  console.log('added      | cards', await ids());
  await evaluate('[...document.querySelectorAll(\'.v-main button\')].find((b) => b.title === \'New folder here\').click()');
  await sleep(800);
  await evaluate('(() => { const f = document.activeElement; if (f && f.tagName === \'INPUT\') { f.blur(); } })()');
  await sleep(600);
  console.log('new folder |', await bar());
  console.log('drag first card onto the folder:', await evaluate(`(() => {
    const card = ${CARDS}[0]; const handle = card.querySelector('.card-drag-handle'); const tile = document.querySelector('.v-main .card-folder-tile');
    if (!tile) return 'no folder tile';
    const dt = new DataTransfer();
    handle.dispatchEvent(new DragEvent('dragstart', {bubbles: true, cancelable: true, dataTransfer: dt}));
    return new Promise((done) => setTimeout(() => {
      tile.dispatchEvent(new DragEvent('dragenter', {bubbles: true, cancelable: true, dataTransfer: dt}));
      tile.dispatchEvent(new DragEvent('dragover', {bubbles: true, cancelable: true, dataTransfer: dt}));
      tile.dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer: dt}));
      handle.dispatchEvent(new DragEvent('dragend', {bubbles: true, cancelable: true, dataTransfer: dt}));
      done('done');
    }, 300));
  })()`));
  await sleep(1000);
  console.log('top level  | cards', await ids());
  await evaluate('document.querySelector(\'.v-main .card-folder-tile\').click()');
  await sleep(1000);
  console.log('in folder  |', await bar(), '| cards', await ids());
  await add();
  console.log('added there| cards', await ids());
  await evaluate('[...document.querySelectorAll(\'.v-main .card-folder-crumb\')][0].click()');
  await sleep(1000);
  console.log('top again  |', await bar(), '| cards', await ids());
  console.log('stored', await evaluate(`(() => { const d = JSON.parse(localStorage.getItem('vcs-game-maker.${pictures ? 'pictures7800' : 'backgrounds'}') || 'null');
    const list = d && d[${pictures ? '\'pictures\'' : '\'backgrounds\''}];
    return list ? JSON.stringify({folders: (d.folders || []).map((f) => f.name), cards: list.map((b) => b.id + ':' + (b.folder || '-'))}) : 'key?'; })()`));
  console.log('pinned:', await evaluate(`(() => {
    const box = document.querySelector('.v-main .editor-container'); box.scrollTop = 600;
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
      const r = (s) => document.querySelector('.v-main ' + s).getBoundingClientRect();
      const top = box.getBoundingClientRect().top;
      const tiles = document.querySelector('.v-main .tiles-section');
      done('folders top ' + (r('.tab-folder-toolbar').top - top).toFixed(1) + ', toolbar top - folders bottom ' + (r('.graphic-editor-toolbar').top - r('.tab-folder-toolbar').bottom).toFixed(1) +
        (tiles ? ', tiles top - toolbar bottom ' + (r('.tiles-section').top - r('.graphic-editor-toolbar').bottom).toFixed(1) : ''));
    })));
  })()`));
};
